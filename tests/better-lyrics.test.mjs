import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { createLyricsSearch } from '../server/lyrics/index.mjs';
import { apiSession, testBackend } from './helpers/database.mjs';

const query = { title: 'Fari & città', artist: 'Isole + 海', album: 'Riva #2', duration: 181.6 };
const search = (source, data) => createLyricsSearch({ fetchImpl: async () => Response.json(data) })({ ...query, source });
const xml = body => '<tt xmlns="http://www.w3.org/ns/ttml"><body>' + body + '</body></tt>';
const qrc = content => '<?xml version="1.0"?><QrcInfos><LyricInfo><Lyric_1 LyricType="1" LyricContent="'
  + content + '"/></LyricInfo></QrcInfos>';
const qq = lyrics => ({ provider: 'qq', lyrics });
const kugou = lyrics => ({ provider: 'kugou', lyrics });
const invalid = { status: 502, code: 'LYRICS_INVALID' };

test('una ricerca per solo titolo omette artista e album anche quando mancano nella risposta', async () => {
  let params;
  const find = createLyricsSearch({ fetchImpl: async url => {
    params = Object.fromEntries(url.searchParams);
    return Response.json({ ttml: xml('<p>Qui</p>') });
  } });
  const result = await find({ source: 'better-lyrics', title: query.title });
  assert.deepEqual(params, { s: query.title });
  assert.deepEqual(result.requested, { title: query.title });
  assert.deepEqual(result.results[0].metadata, {});
});

test('una richiesta esplicita con soli metadati, percorsi fissi e durata arrotondata solo in uscita', async () => {
  for (const [source, path, data] of [['better-lyrics', '', { ttml: xml('<p>Qui</p>') }],
    ['qq', 'qq/', qq(qrc('[15,90]Qui(15,90)'))], ['kugou', 'kugou/', kugou('[00:01]Qui')]]) {
    let calls = 0;
    const find = createLyricsSearch({ fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url.origin + url.pathname, 'https://api.betterlyrics.org/' + path + 'getLyrics');
      assert.deepEqual(Object.fromEntries(url.searchParams), { s: query.title, a: query.artist, al: query.album, d: '182' });
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(Object.keys(options.headers).sort(), ['Accept', 'User-Agent']);
      return Response.json({ ...data, id: 'privato', score: 0.9, artist: query.artist });
    } });
    for (const body of [{ source, externalId: '37' }, { ...query, source, lyrics: 'privato' }, { ...query, source: [source] }]) {
      await assert.rejects(find(body), { code: 'LYRICS_QUERY' });
    }
    assert.deepEqual(await find({ source, ...query }), { source, requested: query, results: [
      { source, externalId: null, metadata: {}, lyrics: 'Qui', credits: null, status: 'available' },
    ] });
    assert.equal(calls, 1);
  }
});

test('TTML con sillabe, spazi tra span, voci, strofe e crediti espliciti, senza traduzioni di testa', async () => {
  const ttml = '<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata">'
    + '<head><metadata><ttm:title>Fari &amp; città</ttm:title><ttm:agent><ttm:name>Voce</ttm:name></ttm:agent>'
    + '<iTunesMetadata><translations><p>Altra lingua</p></translations><songwriters>'
    + '<songwriter>A &amp; B</songwriter><songwriter>Zoë</songwriter></songwriters></iTunesMetadata></metadata></head>'
    + '<body dur="3:01.123"><div><p begin="0.5"><span>Cit</span><span>tà</span>  <span>海</span>'
    + '<br/><span ttm:role="x-bg"><span>(È qui)</span></span></p></div>'
    + '<div><p><![CDATA[  Resta 🌙]]></p><p>  Resta &#x1F319;</p></div></body></tt>';
  const { results: [record] } = await search('better-lyrics', { ttml });
  assert.deepEqual(record.metadata, { title: query.title, duration: 181.123 });
  assert.equal(record.credits, 'A & B · Zoë');
  assert.equal(record.lyrics, 'Città  海\n(È qui)\n\n  Resta 🌙\n  Resta 🌙');
});

test('QRC conserva la versione omonima, i crediti, le righe dell’attributo e gli spazi delle parole', async () => {
  const content = '[ti:Fari &amp; città]\r\n[ar:Altri]\r\n[al:Notte]\r\n[by:Ada]\r\n[offset:3]\r\n'
    + '[0,10]Fari &amp; città - Altri(0,10)\n[10,20]Lyrics (10,10)by：Èlia(20,10)\n'
    + '[30,10]作曲: Lu(30,10)&#10;[100,100]  È  (100,70)&quot;qui&quot;(170,30)\r\n\r\n'
    + '[250,10]海(250,10)\r\n[270,10]海(270,10)';
  const { results: [record] } = await search('qq', qq(qrc(content)));
  assert.deepEqual(record.metadata, { title: query.title, artist: 'Altri', album: 'Notte' });
  assert.equal(record.credits, 'by: Ada · Lyrics by：Èlia · 作曲: Lu');
  assert.equal(record.lyrics, '  È  "qui"\n\n海\n海');
});

test('LRC espande i tempi ripetuti in ordine senza cancellare strofe, sezioni e Unicode', async () => {
  const { results: [record] } = await search('kugou', kugou('\uFEFF[ar:Città]\n[au:Èlia]\n[offset:-20]\n'
    + '[00:01.01][00:05.99]   Luce  <00:01.15>海\r\n[00:02.30]\r\n[00:03.10] [STROFA]\n[00:04] Qui'));
  assert.equal(record.lyrics, '  Luce  海\n\n[STROFA]\nQui\n  Luce  海');
  assert.deepEqual(record.metadata, { artist: 'Città' });
  assert.equal(record.credits, 'au: Èlia');
});

test('nessuna corrispondenza, testo vuoto e dichiarazione esplicita di strumentale restano distinti', async () => {
  for (const [source, data] of [['better-lyrics', { ttml: xml('<div/>') }], ['qq', qq(qrc('[ti:Notte]'))],
    ['kugou', kugou('[00:00.00]')], ['better-lyrics', { ttml: null }], ['kugou', kugou(' ')]]) {
    const find = createLyricsSearch({ fetchImpl: async () => new Response(null, { status: 404 }) });
    assert.deepEqual((await find({ source, ...query })).results, []);
    assert.equal((await search(source, data)).results[0].status, 'missing');
    assert.equal((await search(source, { ...data, instrumental: true })).results[0].status, 'instrumental');
  }
});

test('rifiuta XML troncato, namespace invalidi, DTD, entità, markup, profondità e dimensioni eccessive', async () => {
  for (const ttml of [xml('<p>È</div>'), xml('<p>&altra;</p>'), xml('<p a="x" a="y"/>'),
    xml('<p><z:span/></p>'), xml('<p>&lt;script&gt;</p>'), xml('<p><img/></p>'), '<html/>',
    '<!DOCTYPE tt SYSTEM "https://example.test/">' + xml('<p/>'),
    '<!DOCTYPE tt [<!ENTITY x "test">]>' + xml('<p>&x;</p>'),
    xml('<div>'.repeat(34) + '</div>'.repeat(34)), xml('<p/>'.repeat(30001)),
    xml('<p>' + 'x'.repeat(200001) + '</p>'), xml(' '.repeat(500001))]) {
    await assert.rejects(search('better-lyrics', { ttml }), invalid);
  }
  for (const input of [qrc('[1,2]Ciao').slice(0, -1), '<QrcInfos/>', qrc('corrotto'), qrc('[1,2]&x;'),
    '<!DOCTYPE QrcInfos [<!ENTITY x SYSTEM "file:///test">]>' + qrc('[1,2]&x;')]) {
    await assert.rejects(search('qq', qq(input)), invalid);
  }
});

test('rifiuta risposte ambigue, formati errati e ripetizioni LRC oltre il limite di uscita', async () => {
  for (const data of [null, {}, { lyrics: '' }, qq(''), kugou(3), kugou('<html/>'), kugou('[00:01]a<b>'),
    kugou('[00:10]ciao[00:xx]'), kugou('[00:10]'.repeat(300) + 'x'.repeat(1000)),
    { ...kugou(''), instrumental: 'yes' }, { ...kugou(''), error: 'privato' }]) {
    await assert.rejects(search('kugou', data), invalid);
  }
  const find = createLyricsSearch({ fetchImpl: async () => Response.json(kugou(''), { headers: { 'X-Provider': 'qq' } }) });
  await assert.rejects(find({ source: 'kugou', ...query }), invalid);
});

test('un limite condiviso su tre fonti non blocca LRCLIB, anche con una richiesta pendente', async () => {
  for (const status of [429, 503]) {
    const pending = Promise.withResolvers();
    let time = Date.UTC(2026, 11, 15), calls = 0;
    const find = createLyricsSearch({ now: () => time, fetchImpl: async url => {
      if (url.hostname === 'lrclib.net') return Response.json([]);
      if (++calls === 1) return pending.promise;
      return Response.json(kugou('[00:01]Luce'));
    } });
    const first = find({ ...query, source: 'better-lyrics' });
    time += 2000;
    await assert.rejects(find({ ...query, source: 'qq' }), { code: 'LYRICS_RATE' });
    pending.resolve(new Response(null, { status, headers: { 'Retry-After': new Date(time + 7000).toUTCString() } }));
    await assert.rejects(first, { status: 429, retryAfter: 7 });
    assert.deepEqual((await find({ ...query, source: 'lrclib' })).results, []);
    time += 6500;
    await assert.rejects(find({ ...query, source: 'kugou' }), { retryAfter: 1 });
    assert.equal(calls, 1);
    time += 500;
    assert.equal((await find({ ...query, source: 'kugou' })).results[0].lyrics, 'Luce');
  }
});

test('scarta risposte tardive dopo annullamento o timeout senza applicarne il limite', async () => {
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    let time = 0;
    const find = createLyricsSearch({ now: () => time, timeoutMs: 20, fetchImpl: async () => {
      if (time) return Response.json(qq(qrc('[1,1]È')));
      if (cancel) controller.abort();
      await wait(50);
      return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
    } });
    await assert.rejects(find({ ...query, source: 'kugou' }, { signal: controller.signal }),
      cancel ? { name: 'AbortError' } : { code: 'LYRICS_TIMEOUT' });
    time = 1000;
    assert.equal((await find({ ...query, source: 'qq' })).results[0].lyrics, 'È');
  }
});

test('API autenticata, errori esterni isolati dalla sessione e nessuna modifica al workspace', async t => {
  let time = 0, calls = 0;
  const findLyrics = createLyricsSearch({ now: () => time, fetchImpl: async url => {
    calls++;
    assert.deepEqual(Object.fromEntries(url.searchParams), { s: query.title, a: query.artist });
    if (calls === 1) return new Response('privato', { status: 401 });
    if (calls === 2) return new Response('privato', { status: 403 });
    if (calls === 3) throw new Error('privato');
    if (calls === 4) return new Response(null, { status: 503, headers: { 'Retry-After': '3' } });
    return Response.json(qq(qrc('[1,2]Riparti')));
  } });
  const backend = await testBackend({ findLyrics });
  t.after(() => backend.close());
  const client = apiSession(backend.origin);
  const post = (source, headers) => client.request('/lyrics/search', { method: 'POST', headers,
    body: { source, title: query.title, artist: query.artist } });
  assert.equal((await post('qq')).status, 401);
  await client.login('user@example.test');
  const before = await client.request('/workspace');
  assert.equal((await post('kugou', { Origin: 'https://example.test' })).status, 403);
  assert.equal((await post('better-lyrics', { 'X-CSRF-Token': '' })).status, 403);
  assert.equal(calls, 0);
  for (const [source, code] of [['kugou', 'LYRICS_AUTH'], ['qq', 'LYRICS_FORBIDDEN'], ['better-lyrics', 'LYRICS_UNAVAILABLE']]) {
    const response = await post(source);
    assert.equal(response.status, 502);
    assert.equal(response.data.error.code, code);
    assert.doesNotMatch(response.data.error.message, /privato/);
    time += 1000;
  }
  assert.equal((await post('kugou')).headers.get('retry-after'), '3');
  time += 3000;
  const recovered = await post('qq');
  assert.equal(recovered.data.results[0].lyrics, 'Riparti');
  assert.equal(recovered.headers.get('cache-control'), 'no-store');
  const after = await client.request('/workspace');
  assert.deepEqual(after.data, before.data);
  assert.equal(after.headers.get('etag'), before.headers.get('etag'));
});
