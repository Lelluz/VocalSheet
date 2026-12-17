import test from 'node:test';
import assert from 'node:assert/strict';
import { createLyricsSearch } from '../server/lyrics/index.mjs';
import { parseTiming } from '../server/lyrics/timing.mjs';
import { rankTimings } from '../src/lyrics-ranking.js';
import { exportLrc, timingProposal, validateDocument } from '../src/karaoke.js';
import { timeline } from '../src/karaoke-session.js';
import { appleTrackId } from '../src/lyrics-search.js';
import { isLyricsOrigin } from '../src/model.js';

const hash = 'a'.repeat(64);
const expected = { textRevision: 1, textHash: hash, original: { id: 'song', hash, durationMs: 8000 } };
const validate = (content, lyrics) => validateDocument({ ...content, revision: 1, recording: expected.original,
  textRevision: 1, textHash: hash }, lyrics, hash);
const lookup = { source: 'unison', title: 'Riva', artist: 'Isole' };
const pax = { source: 'paxsenix', externalId: '252' };
const xml = `<tt xmlns:ttm="http://www.w3.org/ns/ttml#metadata">
  <head><metadata><songwriters><songwriter>Autore</songwriter></songwriters></metadata></head>
  <body dur="8s"><p begin="0.121" end="4.792"><span begin="121ms" dur="0.409s">Cit</span><span begin="0.530" end="1.090">tà</span> <span begin="1.2" end="4.792">l'eco</span><span ttm:role="x-bg"><span begin="2" end="3">coro</span></span></p>
  <p begin="5.1" end="6.100"></p><p begin="6.2" end="7.5">Vai</p></body></tt>`;
const entry = { id: 8, song: 'Riva', artist: 'Isole', videoId: 'abcdefg_-12', format: 'ttml', lyrics: xml,
  submitter: { keyId: hash, displayName: 'Ada', avatarUrl: 'https://example.test/ignore' } };
const search = (data, input = lookup) => createLyricsSearch({ parseTiming, fetchImpl: async () => Response.json(data) })(input);
const unison = (...data) => search({ success: true, data });

test('solo tempi, due domini fissi, niente credenziali, richieste minime e limiti indipendenti', async () => {
  const calls = [];
  const find = createLyricsSearch({ fetchImpl: async (url, options) => {
    calls.push(url.href);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return url.hostname === 'lyrics.paxsenix.org' ? Response.json({ ttmlContent: xml })
      : Response.json({ success: true, data: [] });
  } });
  for (const input of [lookup, pax]) await assert.rejects(find(input), { code: 'LYRICS_QUERY' });
  const timing = input => find(input, { timing: parseTiming });
  for (const input of [{ ...lookup, artist: '' }, { ...lookup, lyrics: 'privato' }, { ...lookup, audio: 'x' },
    { ...pax, title: 'x' }, { ...pax, externalId: '1&track=7' }, { ...pax, externalId: '00' }]) {
    await assert.rejects(timing(input), { code: 'LYRICS_QUERY' });
  }
  assert.deepEqual((await timing(lookup)).results, []);
  await assert.rejects(timing(lookup), { code: 'LYRICS_RATE' });
  assert.equal((await timing(pax)).results[0].metadata.duration, 8);
  assert.deepEqual(calls, ['https://unison.betterlyrics.org/lyrics/search?song=Riva&artist=Isole&limit=5',
    'https://lyrics.paxsenix.org/apple-music/lyrics?id=252']);
});

test('ID Apple Music senza link esterni arbitrari o ID album', () => {
  for (const value of ['252', 'https://music.apple.com/it/song/riva/252', 'https://music.apple.com/it/album/riva/1?i=252&at=test']) {
    assert.equal(appleTrackId(value), '252');
  }
  for (const value of ['https://music.apple.com/it/album/riva/1', 'https://music.apple.com.example/song/riva/252',
    'http://music.apple.com/it/song/riva/252', '252#', '12345678901234567890']) assert.equal(appleTrackId(value), null);
});

test('Unison per video associato invia solo l’ID, verifica la risposta e attribuisce l’LRC senza aggiungere versi', async () => {
  const input = { source: 'unison', videoId: entry.videoId };
  const data = { ...entry, submitter: { ...entry.submitter, displayName: 'Ada][00:05]Ciao' } };
  const find = createLyricsSearch({ parseTiming, fetchImpl: async url => {
    assert.equal(url.href, 'https://unison.betterlyrics.org/lyrics?v=' + entry.videoId);
    return Response.json({ success: true, data });
  } });
  await assert.rejects(find({ ...input, title: 'Riva' }), { code: 'LYRICS_QUERY' });
  await assert.rejects(find({ ...input, videoId: '../test' }), { code: 'LYRICS_QUERY' });
  await assert.rejects(search({ success: true, data: { ...entry, videoId: '12345678901' } }, input), { code: 'LYRICS_INVALID' });
  const { results } = await find(input);
  const { content } = timingProposal('Vai', results[0].timing, 8000);
  const lrc = exportLrc('Vai', content);
  assert.equal(lrc.missing, 0);
  assert.ok(lrc.text.includes('Lyrics from Unison (https://unison.betterlyrics.org/song/' + entry.videoId + ')'));
  assert.ok(lrc.text.includes('/curator/' + hash));
  assert.equal(lrc.text.includes('[00:05]'), false);
  assert.equal(lrc.text.split('\n')[1], '[00:06.20]Vai');
});

test('assenza, servizio occupato, scadenza, annullamento e limiti delle risposte dei due cataloghi', async () => {
  for (const input of [pax, lookup]) {
    let now = 0;
    const fetchImpl = async () => new Response(null, { status: now === 0 ? 503 : 404, headers: { 'Retry-After': '8' } });
    const find = createLyricsSearch({ parseTiming, fetchImpl, now: () => now });
    await assert.rejects(find(input), { code: 'LYRICS_BUSY', retryAfter: 8 });
    now = 2000;
    await assert.rejects(find(input), { code: 'LYRICS_RATE', retryAfter: 6 });
    now = 8000;
    await assert.rejects(find(input), { code: 'LYRICS_NOT_FOUND' });
    const pending = async (_, { signal }) => {
      await new Promise(resolve => setTimeout(resolve, 20));
      signal.throwIfAborted();
    };
    const controller = new AbortController();
    const call = createLyricsSearch({ parseTiming, fetchImpl: pending })(input, { signal: controller.signal });
    controller.abort();
    await assert.rejects(call, { name: 'AbortError' });
    await assert.rejects(createLyricsSearch({ parseTiming, fetchImpl: pending, timeoutMs: 1 })(input), { code: 'LYRICS_TIMEOUT' });
    const large = async () => Response.json({}, { headers: { 'Content-Length': '2097153' } });
    await assert.rejects(createLyricsSearch({ parseTiming, fetchImpl: large })(input), { code: 'LYRICS_INVALID' });
  }
});

test('TTML Unison e Paxsenix conserva note lunghe, sillabe, grafemi, pause e crediti indipendenti', async () => {
  const lyrics = 'Citta\u0300, L’ECO!\nVai';
  for (const response of [await unison(entry), await search({ ttmlContent: xml, lrc: '[00:01]Altro' }, pax)]) {
    const item = response.results[0];
    const { content } = timingProposal(lyrics, item.timing, 8000);
    assert.equal(validate(content, lyrics), 'complete');
    assert.equal(isLyricsOrigin(content.origin), false);
    assert.equal(content.origin.credits, 'Autore');
    assert.equal(JSON.stringify(item).includes('avatarUrl'), false);
    assert.deepEqual(content.pauses, [{ start: 5100, end: 6100 }]);
    const row = content.lines[0];
    assert.deepEqual(row.fragments.map(p => [lyrics.slice(p.from, p.to), p.start, p.end]),
      [['Cit', 121, 530], ['ta\u0300', 530, 1090]]);
    assert.deepEqual(row.words, [{ from: 8, to: 13, start: 1200, end: 4792 }]);
    const track = timeline(lyrics, content, undefined, 'precise');
    assert.equal(track.at(600).word.fragment, true);
    assert.equal(track.at(4700).word.end, 4792);
    assert.equal(track.at(5500).word, undefined);
    assert.throws(() => validate({ ...content, origin: { ...content.origin, curatorId: '../x' } }, lyrics));
  }
});

test('risposte non valide, varianti scartate, testo semplice e LRC arricchito senza fini inventate', async () => {
  for (const bad of [{ ...entry, videoId: '../secret' }, { ...entry, submitter: null }, { ...entry, lyrics: '<!DOCTYPE tt>' + xml },
    { ...entry, lyrics: '<tt><body><p>errore' }, { ...entry, lyrics: 'x'.repeat(500001) }, { ...entry, id: -1 }]) {
    await assert.rejects(unison(bad), { code: 'LYRICS_INVALID' });
  }
  await assert.rejects(unison(...Array(6).fill(entry)), { code: 'LYRICS_INVALID' });
  await assert.rejects(search({ error: true, ttmlContent: xml }, pax), { code: 'LYRICS_INVALID' });
  const lyrics = 'Luce blu';
  const data = await unison({ ...entry, format: 'lrc', lyrics: '[00:01]<00:01.017>Luce <00:01.990>blu' },
    { ...entry, id: 9, format: 'plain', lyrics }, null);
  assert.equal(data.rejected, 1);
  assert.equal(data.results[1].timing.lines.length, 0);
  const { content } = timingProposal(lyrics, data.results[0].timing, 8000);
  assert.deepEqual(content.lines[0].words.map(p => [p.start, p.end]), [[1017, null], [1990, null]]);
  assert.equal(timeline(lyrics, content).at(1500).word.derived, true);
  assert.equal(timeline(lyrics, content).at(2000).word, undefined);
  const { results } = await search({ elrc: '[00:01]<00:01.017>Luce <00:01.990>blu<00:03.089>' }, pax);
  const closed = timingProposal(lyrics, results[0].timing, 8000).content;
  assert.equal(closed.lines[0].end, 3089);
  assert.equal(closed.lines[0].words[1].end, null);
  assert.equal(timeline(lyrics, closed).at(2000).word.derived, true);
});

test('a capo diversi, nessuna frase sintetica, nessun trasferimento su ripetizioni ambigue', async () => {
  const row = '<p begin="1" end="5"><span begin="1" end="2">A</span> <span begin="2" end="3">B</span> <span begin="3" end="5">C</span></p>';
  const ttmlContent = '<tt><body>' + row + '</body></tt>';
  const { timing } = (await search({ ttmlContent }, pax)).results[0];
  const { content } = timingProposal('A B\nC', timing, 8000);
  assert.deepEqual(content.lines.map(l => [l.start, l.end, l.words.length]), [[null, null, 2], [null, null, 1]]);
  assert.equal(validate(content, 'A B\nC'), 'partial');
  assert.deepEqual(timingProposal('A B C\nA B C', timing, 8000).content.ambiguous, [0, 1]);
  assert.equal(timingProposal('A B\nC\nA B\nC', timing, 8000).content.lines.length, 0);
});

test('confronto per registrazione, testo e tempi salvabili, duplicati e ID importato separati per fonte', async () => {
  const ttmlContent = '<tt><body dur="8"><p begin="0" end="4"><span begin="0" end="4">Qui</span></p></body></tt>';
  const rich = { ...entry, lyrics: ttmlContent };
  const { results } = await unison({ ...rich, id: 1, artist: 'Altro' }, rich, { ...rich, id: 9 },
    { ...rich, id: 2, lyrics: ttmlContent.replace('dur="8"', 'dur="100"') }, { ...rich, id: 3, song: 'Riva (Live)' });
  const lrc = (await search([{ id: 8, trackName: 'Riva', artistName: 'Isole', duration: 8,
    syncedLyrics: '[00:01]Qui', instrumental: false }], { source: 'lrclib', q: 'Riva' })).results[0];
  const context = { ...lookup, lyrics: 'QUI!', expected };
  const ranked = rankTimings([lrc, ...results], context);
  assert.equal(ranked.length, 5);
  assert.ok(ranked.find(item => item.externalId === '3').assessment.warnings.includes('Edizione diversa'));
  assert.equal(ranked[0].source, 'unison');
  assert.equal(ranked[0].assessment.recommended, true);
  assert.equal(ranked[1].source, 'lrclib');
  assert.equal(rankTimings([...results, lrc], { ...context, originId: '8' })[0].source, 'lrclib');
});
