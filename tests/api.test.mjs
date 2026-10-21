import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { apiHandler, requestMusixmatch } from '../server/api.mjs';

test('missing key gives an actionable error and does not contact Musixmatch', async () => {
  const result = await requestMusixmatch('track.search', {}, '', () => { throw new Error('Must not fetch'); });
  assert.equal(result.status, 503);
  assert.ok(result.data.error.includes('MUSIXMATCH_API_KEY'));
});

test('Musixmatch quota errors and network errors are normalized without exposing the key', async () => {
  const result = await requestMusixmatch('track.search', {}, 'secret-key', async () => new Response(JSON.stringify({message:{header:{status_code:402}}})));
  assert.equal(result.status, 402);
  assert.ok(!JSON.stringify(result).includes('secret-key'));
  assert.equal((await requestMusixmatch('track.search', {}, 'secret-key', async () => { throw new Error('Network'); })).status, 502);
});

test('proxy maps search metadata, keeps title and artist distinct, and preserves attribution', async t => {
  const requests = [];
  const server = createServer(apiHandler(() => 'test-key', async url => {
    requests.push(url);
    const body = url.pathname.endsWith('track.search')
      ? {track_list:[{track:{track_id:42,track_name:'Un brano',artist_name:'Un artista',album_name:'Un album',album_coverart_100x100:'https://example.com/cover.jpg',track_length:200}}]}
      : {lyrics:{lyrics_body:'Una riga\n******* Testo parziale',lyrics_copyright:'© Autore',pixel_tracking_url:'https://example.com/pixel'}};
    return new Response(JSON.stringify({message:{header:{status_code:200},body}}));
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const tracks = await (await fetch(`${base}/search?title=Un%20brano&artist=Un%20artista`)).json();
  assert.equal(tracks.tracks[0].id, 'mxm-42');
  assert.equal(tracks.tracks[0].cover, 'https://example.com/cover.jpg');
  assert.equal(requests[0].searchParams.get('q_track'), 'Un brano');
  assert.equal(requests[0].searchParams.get('q_artist'), 'Un artista');
  assert.equal(requests[0].searchParams.get('apikey'), 'test-key');
  const lyrics = await (await fetch(`${base}/lyrics/42`)).json();
  assert.equal(lyrics.partial, true);
  assert.equal(lyrics.copyright, '© Autore');
  assert.equal((await fetch(`${base}/search`)).status, 400);
  assert.equal((await fetch(`${base}/lyrics/nope`)).status, 404);
  assert.equal((await fetch(`${base}/search`, {method:'POST'})).status, 405);
});
