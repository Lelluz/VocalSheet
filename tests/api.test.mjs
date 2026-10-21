import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { apiHandler, parseMusixmatchPage, requestMusixmatchPage } from '../server/api.mjs';

// Synthetic page data mirrors the downloaded pages without retaining lyrics or session data.
const page = data => `<html><script>throw new Error('Must not execute');</script><script type="application/json" id="__NEXT_DATA__">${JSON.stringify({props:{pageProps:{data}}})}</script></html>`;
const searchPage = (tracks, bestMatch) => page({openSearch:{data:{opensearchTrackSearch:{header:{status_code:200},body:{tracks,bestMatch}}}}});
const lyricsPage = (lyrics, track = {}) => page({trackInfo:{data:{lyrics,track}}});
const track = {track_id:42,commontrack_id:84,artist_id:21,track_name:'Un brano',artist_name:'Un artista',album_name:'Un album',album_coverart_100x100:'https://example.com/cover.jpg',track_length:200};
async function proxy(t, fetcher) {
  const server = createServer(apiHandler(fetcher));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, options) => {
    const response = await fetch(base + path, options);
    return {status:response.status,data:await response.json()};
  };
}
const lyricsRequest = path => '/lyrics?' + new URLSearchParams({path});

test('parser reads only embedded Next.js data, accepts attribute ordering and never executes scripts', () => {
  assert.deepEqual(parseMusixmatchPage(page({sample:1})), {sample:1});
  assert.deepEqual(parseMusixmatchPage("<script id='__NEXT_DATA__' type='application/json'>" + JSON.stringify({props:{pageProps:{data:{sample:2}}}}) + '</script>'), {sample:2});
  for (const html of ['<html>Verify you are human</html>', '<script id="__NEXT_DATA__">invalid JSON</script>', '<script id="__NEXT_DATA__">{}</script>']) {
    assert.throws(() => parseMusixmatchPage(html));
  }
});

test('website request handles HTTP errors, network errors and unexpected HTML', async () => {
  for (const status of [403,404,429,500]) {
    const result = await requestMusixmatchPage('/search?query=example', async () => new Response('', {status}));
    assert.equal(result.status, status === 500 ? 502 : status);
    assert.ok(result.data.error);
  }
  assert.equal((await requestMusixmatchPage('/search', async () => {throw new Error('Network');})).status,502);
  const invalid = await requestMusixmatchPage('/search', async () => new Response('<html>Challenge</html>'));
  assert.equal(invalid.status,502);
  assert.match(invalid.data.error,/dati attesi/);
});

test('search uses website query, includes best match, deduplicates and retains correct lyrics path', async t => {
  const requests = [];
  const get = await proxy(t, async (url, options) => {
    requests.push({url,options});
    return new Response(searchPage([track,{...track,track_id:43,track_name:'Altro brano'}],track));
  });
  const result = await get('/search?' + new URLSearchParams({title:'Un brano & altro',artist:'Un artista'}));
  assert.equal(result.status,200);
  assert.equal(result.data.tracks.length,2);
  const song = result.data.tracks[0];
  assert.equal(song.id,'mxm-42');
  assert.equal(song.cover,'https://example.com/cover.jpg');
  assert.equal(song.lyricsPath,'/lyrics/21/84');
  assert.equal(song.shareUrl,'https://www.musixmatch.com/lyrics/21/84');
  assert.equal(song.lyrics,'');
  const {url,options} = requests[0];
  assert.equal(url.origin,'https://www.musixmatch.com');
  assert.equal(url.pathname,'/search');
  assert.deepEqual([...url.searchParams], [['query','Un brano & altro Un artista']]);
  assert.equal(options.redirect,'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(options.headers.Cookie,undefined);
  assert.equal((await get('/search?artist=Artista')).status,200);
  assert.equal(requests[1].url.searchParams.get('query'),'Artista');
});

test('search handles empty results, slug links and malformed data', async t => {
  const responses = [
    searchPage([],null),
    searchPage([{...track,artist_id:undefined,commontrack_id:undefined,track_share_url:'https://www.musixmatch.com/lyrics/An-Artist/A-Song?utm_source=test'}]),
    searchPage([{...track,artist_id:undefined,commontrack_id:undefined,track_share_url:'https://example.com/lyrics/Artist/Song'},null,{}]),
    page({openSearch:{data:{opensearchTrackSearch:{body:{}}}}}),
    page({openSearch:{data:{opensearchTrackSearch:{header:{status_code:429}}}}}),
  ];
  const get = await proxy(t, async () => new Response(responses.shift()));
  assert.deepEqual((await get('/search?title=x')).data,{tracks:[]});
  assert.equal((await get('/search?title=x')).data.tracks[0].lyricsPath,'/lyrics/An-Artist/A-Song');
  assert.deepEqual((await get('/search?title=x')).data,{tracks:[]});
  assert.equal((await get('/search?title=x')).status,502);
  assert.equal((await get('/search?title=x')).status,429);
});

test('lyrics import preserves line breaks, Unicode, attribution and partial flags', async t => {
  const requests = [];
  const body = 'Una riga\n\nUn’altra riga: è così & <ancora>\n******* Testo parziale';
  const get = await proxy(t, async url => {
    requests.push(url);
    return new Response(lyricsPage({body,copyright:'© Autore',pixelTrackingUrl:'https://example.com/pixel'}));
  });
  const result = await get(lyricsRequest('/lyrics/21/84'));
  assert.equal(result.status,200);
  assert.deepEqual(result.data,{lyrics:body,partial:true,copyright:'© Autore',trackingUrl:'https://example.com/pixel'});
  assert.equal(requests[0].href,'https://www.musixmatch.com/lyrics/21/84');
});

test('lyrics report missing, restricted or malformed data without falling back to previews', async t => {
  const responses = [
    lyricsPage({body:'Testo completo di prova',copyright:'© Autore'}),
    lyricsPage({body:''}), lyricsPage(null),
    lyricsPage({body:'Preview'}, {hasPreReleaseRestricted:true}), page({previewImage:{data:'Preview'}}),
  ];
  const get = await proxy(t, async () => new Response(responses.shift()));
  assert.equal((await get(lyricsRequest('/lyrics/21/84'))).data.partial,false);
  assert.equal((await get(lyricsRequest('/lyrics/21/84'))).status,404);
  assert.equal((await get(lyricsRequest('/lyrics/21/84'))).status,404);
  assert.equal((await get(lyricsRequest('/lyrics/21/84'))).status,404);
  assert.equal((await get(lyricsRequest('/lyrics/21/84'))).status,502);
});

test('status needs no key and invalid requests never contact upstream', async t => {
  const get = await proxy(t, () => {throw new Error('Must not fetch');});
  assert.deepEqual((await get('/status')).data,{configured:true,mode:'website'});
  assert.equal((await get('/search')).status,400);
  assert.equal((await get('/lyrics')).status,400);
  assert.equal((await get('/lyrics/42')).status,404);
  for (const path of ['https://example.com/lyrics/Artist/Song','//example.com/lyrics/A/B','/search?query=x','/lyrics/A/B/edit','/lyrics/A%2FB/C','/lyrics/A%5CB/C']) {
    assert.equal((await get(lyricsRequest(path))).status,400,path);
  }
  assert.equal((await get('/search', {method:'POST'})).status,405);
});
