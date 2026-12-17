import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { createLyricsSearch } from '../server/lyrics/index.mjs';
import { lrclibTerm, rankLrclib } from '../src/lyrics-ranking.js';
import { apiSession, testBackend } from './helpers/database.mjs';

const query = { source: 'lrclib', title: 'È qui & ora?', artist: 'Città + 海' };
const detail = { source: 'lrclib', externalId: '37' };
const track = { id: 37, trackName: 'È qui & ora? (Live)', artistName: 'Città', albumName: 'Isola',
  duration: 182.5, instrumental: false, plainLyrics: 'È sera  🌙\r\n\r\n  Qui\rQui', syncedLyrics: '[00:01.00] Altro' };
const fixture = value => createLyricsSearch({ fetchImpl: async () => Response.json(value) });

test('Misty, tag LRCLIB separati da U+001F nella lista e nel dettaglio', async () => {
  const misty = { ...track, trackName: 'Misty\u001fMisty', artistName: 'Sarah Vaughan',
    albumName: 'Vaughan and Violins\u001fVaughan and Violins' };
  const { results } = await fixture([misty, { ...track, artistName: 'Isole\u001fVoci' }])(query);
  assert.equal(results[0].metadata.title, 'Misty');
  assert.equal(results[0].metadata.album, 'Vaughan and Violins');
  assert.equal(results[1].metadata.artist, 'Isole / Voci');
  assert.deepEqual((await fixture(misty)(detail)).results[0], results[0]);
  await assert.rejects(fixture([{ ...misty, trackName: 'Misty\n\u001fMisty' }])(query), { code: 'LYRICS_INVALID' });
  await assert.rejects(fixture([{ ...misty, plainLyrics: 'a\u001fb' }])(query), { code: 'LYRICS_INVALID' });
});

test('LRCLIB, titolo e artista senza duplicazioni, ID prima degli indizi e ordine stabile a parità', () => {
  const song = { title: 'Misty', artist: 'Sarah Vaughan', album: 'Vaughan And Violins', duration: 183, lyrics: 'Città!' };
  assert.equal(lrclibTerm(song), 'Misty - Sarah Vaughan');
  assert.equal(lrclibTerm({ ...song, title: 'Misty - Sarah Vaughan' }), 'Misty - Sarah Vaughan');
  assert.equal(lrclibTerm({ ...song, title: 'Misty - Live' }), 'Misty - Live - Sarah Vaughan');
  const item = (externalId, metadata, lyrics = 'Altro') => ({ externalId, status: 'available', lyrics,
    metadata: { title: song.title, artist: song.artist, ...metadata } });
  const results = [item('1', { artist: 'Altra voce' }), item('2', { duration: 356 }),
    item('3', { duration: 183 }), item('4', { duration: 183, album: 'vaughan and violins' }),
    item('5', { duration: 183, album: song.album }), item('6', { duration: 182 }, 'citta')];
  const ids = options => rankLrclib(results, options).map(item => item.externalId);
  assert.deepEqual(ids(song), ['6', '4', '5', '3', '2', '1']);
  assert.deepEqual(ids({ ...song, originId: '1' }), ['1', '6', '4', '5', '3', '2']);
  assert.equal(results[0].externalId, '1');
});

test('per la sincronizzazione contano i versi con tempi e il loro testo, anche se il testo semplice differisce', () => {
  const song = { title: 'Misty', artist: 'Sarah Vaughan', lyrics: 'Ora qui', timing: true };
  const results = [[], [{ text: 'Altro', start: 20 }], [{ text: 'Ora qui', start: 20 }]].map((lines, index) =>
    ({ externalId: String(index + 1), status: 'available', metadata: {}, lyrics: 'Ora qui', timing: { lines } }));
  assert.deepEqual(rankLrclib(results, song).map(item => item.externalId), ['3', '2', '1']);
});

test('ricerca libera per parole in qualsiasi ordine senza dedurre titolo, artista o album', async () => {
  const q = '海 & Città + È qui? #1';
  const calls = [];
  const find = createLyricsSearch({ fetchImpl: async url => {
    calls.push(url);
    return Response.json([{ ...track, albumName: null }]);
  } });
  const result = await find({ source: 'lrclib', q: '  ' + q + '  ' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].origin + calls[0].pathname, 'https://lrclib.net/api/search');
  assert.deepEqual([...calls[0].searchParams], [['q', q]]);
  assert.deepEqual(result.requested, { q });
  assert.deepEqual(result.results[0].metadata, { title: track.trackName, artist: track.artistName, duration: track.duration });
});

test('ricerca una sola volta, separa i metadati richiesti e conserva versioni, strofe e spazi', async () => {
  const calls = [];
  const find = createLyricsSearch({ fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return Response.json([{ ...track, secret: 'privato' }, { ...track, id: 42, albumName: null, duration: null }]);
  } });
  const result = await find({ ...query, title: '  È qui & ora? ', album: 'Stagioni #1', duration: 175 });
  assert.equal(calls.length, 1);
  const [{ url, options }] = calls;
  assert.equal(url.origin + url.pathname, 'https://lrclib.net/api/search');
  assert.deepEqual(Object.fromEntries(url.searchParams), { artist_name: query.artist, track_name: query.title, album_name: 'Stagioni #1' });
  assert.equal(options.redirect, 'error');
  assert.equal(options.credentials, 'omit');
  assert.deepEqual(Object.keys(options.headers).sort(), ['Accept', 'User-Agent']);
  assert.match(options.headers['User-Agent'], /^VocalSheet\/\d/);
  assert.equal(result.source, query.source);
  assert.deepEqual(result.requested, { title: query.title, artist: query.artist, album: 'Stagioni #1', duration: 175 });
  assert.deepEqual(result.results[0], { source: query.source, externalId: '37', status: 'available', credits: null,
    metadata: { title: track.trackName, artist: 'Città', album: 'Isola', duration: 182.5 }, lyrics: 'È sera  🌙\n\n  Qui\nQui' });
  assert.deepEqual(result.results[1].metadata, { title: track.trackName, artist: 'Città' });
  assert.equal(result.results[1].externalId, '42');
});

test('distingue elenco vuoto, strumentale, testo assente e solo LRC senza esportare i tempi', async () => {
  assert.deepEqual((await fixture([])(query)).results, []);
  const { results } = await fixture([
    { ...track, instrumental: true },
    { ...track, id: 38, plainLyrics: null, syncedLyrics: null },
    { ...track, id: 39, plainLyrics: ' ', syncedLyrics: '[ar:Città]\r\n[00:00.31] [STROFA]\n[00:01.02] <00:01.02>Là  <00:01.20>su\n[00:03.00]\n[00:05]   Qui\n[00:06]   Qui' },
  ])(query);
  assert.deepEqual(results.map(r => [r.status, r.lyrics]), [
    ['instrumental', ''], ['missing', ''], ['available', '[STROFA]\nLà  su\n\n  Qui\n  Qui'],
  ]);
});

test('il dettaglio usa soltanto l’ID selezionato e respinge un’identità diversa', async () => {
  let address;
  const find = createLyricsSearch({ fetchImpl: async url => { address = url.href; return Response.json(track); } });
  const result = await find(detail);
  assert.equal(address, 'https://lrclib.net/api/get/37');
  assert.deepEqual(result.requested, { externalId: '37' });
  assert.deepEqual(result.results, (await fixture([track])(query)).results);
  await assert.rejects(fixture({ ...track, id: 38 })(detail), { code: 'LYRICS_INVALID' });
});

test('rifiuta fonti, parametri privati, campi fuori limite e ID ambigui prima della rete', async () => {
  let calls = 0;
  const find = createLyricsSearch({ fetchImpl: async () => { calls++; } });
  for (const body of [null, {}, { source: 'qq', q: 'test' }, { ...query, q: 'test' }, { ...detail, q: 'test' },
    { source: 'lrclib', q: 'test', lyrics: 'privato' },
    ...[null, [], '  ', 'a\nb', '\ud800', 'a'.repeat(2607)].map(q => ({ source: 'lrclib', q })),
    ...[{ source: 'constructor' }, { source: 'https://example.test' }, { title: ' ' },
    { title: 'a'.repeat(301) }, { title: 'a\nb' }, { artist: null }, { artist: '\ud800' }, { album: [] },
    { duration: '180' }, { duration: -1 }, { lyrics: 'privato' }, { externalId: '1' }].map(fields => ({ ...query, ...fields })),
    ...[37, '037', '0', '-1', '1e2', '1/2', '9007199254740992', ' 37', null].map(externalId => ({ ...detail, externalId }))]) {
    await assert.rejects(find(body), { code: 'LYRICS_QUERY', status: 400 });
  }
  assert.equal(calls, 0);
});

test('rifiuta record malformati, markup, JSON o UTF-8 invalidi e corpi troppo grandi anche senza Content-Length', async () => {
  for (const data of [{}, [null], Array(21).fill(track), ...[{ id: -1 }, { trackName: ' ' }, { artistName: 1 },
    { instrumental: 'false' }, { duration: -1 }, { plainLyrics: {} }, { plainLyrics: '<b>testo</b>' },
    { plainLyrics: 'a'.repeat(200001) }].map(fields => [{ ...track, ...fields }])]) {
    await assert.rejects(fixture(data)(query), { code: 'LYRICS_INVALID' });
  }
  const headers = { 'Content-Type': 'application/json' };
  let cancelled = false;
  const stream = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array(1024 * 1024)); },
    cancel() { cancelled = true; } });
  for (const response of [new Response('[]'), new Response('{', { headers }),
    new Response(Buffer.from([91, 34, 255, 34, 93]), { headers }), new Response(stream, { headers }),
    new Response('[]', { headers: { ...headers, 'Content-Length': '3000000' } })]) {
    await assert.rejects(createLyricsSearch({ fetchImpl: async () => response })(query), { code: 'LYRICS_INVALID' });
  }
  assert.ok(cancelled);
});

test('gli errori del servizio non espongono risposte grezze e non invalidano la sessione locale', async () => {
  for (const [status, code] of [[401, 'LYRICS_AUTH'], [403, 'LYRICS_FORBIDDEN'], [404, 'LYRICS_NOT_FOUND'],
    [302, 'LYRICS_UNAVAILABLE'], [500, 'LYRICS_UNAVAILABLE'], [0, 'LYRICS_UNAVAILABLE']]) {
    const find = createLyricsSearch({ fetchImpl: async () => {
      if (!status) throw new Error('dettagli privati');
      return new Response('dettagli privati', { status });
    } });
    await assert.rejects(find(detail), error => error.code === code && error.status === (status === 404 ? 404 : 502)
      && !error.message.includes('privati'));
  }
});

test('ricerca e dettaglio condividono il limite e rispettano Retry-After in secondi e data HTTP', async () => {
  for (const status of [429, 503]) {
    let time = Date.UTC(2026, 1, 1), calls = 0;
    const find = createLyricsSearch({ now: () => time, fetchImpl: async () => {
      if (++calls > 1) return Response.json(track);
      return new Response(null, { status, headers: { 'Retry-After': status === 429 ? '7' : new Date(time + 7000).toUTCString() } });
    } });
    await assert.rejects(find(query), { status: 429, retryAfter: 7 });
    time += 6999;
    await assert.rejects(find(detail), { code: 'LYRICS_RATE', retryAfter: 1 });
    assert.equal(calls, 1);
    time++;
    assert.equal((await find(detail)).results.length, 1);
    await assert.rejects(find(query), { code: 'LYRICS_RATE' });
    assert.equal(calls, 2);
  }
});

test('annullamento prima o durante la richiesta, scadenza e risposte tardive', async () => {
  let calls = 0;
  const controller = new AbortController();
  const find = createLyricsSearch({ fetchImpl: async () => { calls++; controller.abort(); return Response.json([track]); } });
  await assert.rejects(find(query, { signal: AbortSignal.abort() }), { name: 'AbortError' });
  await assert.rejects(find(query, { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 1);
  const slow = createLyricsSearch({ timeoutMs: 10, fetchImpl: async (_, { signal }) => {
    await wait(1000, null, { signal });
    return Response.json([]);
  } });
  await assert.rejects(slow(query), { status: 504, code: 'LYRICS_TIMEOUT' });
});

test('API privata di sola lettura, con origine, CSRF, limiti e verifica sessione dopo la rete', async t => {
  let calls = 0, time = 0;
  const findLyrics = createLyricsSearch({ now: () => time, fetchImpl: async () => {
    if (++calls === 2) backend.db.prepare('DELETE FROM sessions WHERE user_id=?').run(backend.ordinary.id);
    return Response.json([track]);
  } });
  const backend = await testBackend({ findLyrics });
  t.after(() => backend.close());
  const client = apiSession(backend.origin);
  const search = (body = query, headers) => client.request('/lyrics/search', { method: 'POST', body, headers });
  assert.equal((await search()).status, 401);
  await client.login('user@example.test');
  const before = await client.request('/workspace');
  assert.equal((await search(query, { Origin: 'https://example.test' })).status, 403);
  assert.equal((await search(query, { 'X-CSRF-Token': '' })).status, 403);
  assert.equal((await search({ ...query, userId: 'altro' })).status, 400);
  assert.equal((await search({ ...query, album: 'a'.repeat(17000) })).status, 413);
  assert.equal(calls, 0);
  const response = await search();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.data.results[0].externalId, '37');
  const blocked = await search();
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('retry-after'), '1');
  const after = await client.request('/workspace');
  assert.deepEqual(after.data, before.data);
  assert.equal(after.headers.get('etag'), before.headers.get('etag'));
  time += 1000;
  assert.equal((await search()).status, 401);
});

test('chiudere la connessione locale interrompe la lettura dal provider', { timeout: 10000 }, async t => {
  const started = Promise.withResolvers();
  const cancelled = Promise.withResolvers();
  const findLyrics = createLyricsSearch({ fetchImpl: async (_, { signal }) => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(Buffer.from('['));
        signal.addEventListener('abort', () => {
          controller.error(signal.reason);
          cancelled.resolve();
        }, { once: true });
        started.resolve();
      },
    });
    return new Response(body, { headers: { 'Content-Type': 'application/json' } });
  } });
  const backend = await testBackend({ findLyrics });
  t.after(() => backend.close());
  const client = apiSession(backend.origin);
  await client.login('user@example.test');
  const controller = new AbortController();
  const request = fetch(backend.origin + '/api/lyrics/search', { method: 'POST', signal: controller.signal,
    headers: { Cookie: client.cookie, Origin: backend.origin, 'Content-Type': 'application/json', 'X-CSRF-Token': client.csrf },
    body: JSON.stringify(query) });
  await started.promise;
  controller.abort();
  await assert.rejects(request, { name: 'AbortError' });
  await cancelled.promise;
});
