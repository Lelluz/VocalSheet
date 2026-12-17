import assert from 'node:assert/strict';
import test from 'node:test';
import { createLyricsSearch } from '../server/lyrics/index.mjs';
import { parseTiming } from '../server/lyrics/timing.mjs';
import { timingCoverage } from '../src/karaoke-alignment.js';
import { timeline } from '../src/karaoke-session.js';
import { timingProposal, validateDocument } from '../src/karaoke.js';
import { rankLrclib } from '../src/lyrics-ranking.js';

const request = { source: 'lrclib', q: 'Riva Isole' };
const track = { id: 8, trackName: 'Riva', artistName: 'Isole', instrumental: false, duration: 10,
  plainLyrics: 'È qui, qui!\nAncora', syncedLyrics: '[00:01.00]È qui qui\n[00:04.25]Ancora' };
const yaml = [
  "version: '1.0'",
  'metadata:',
  '  language: it',
  'lines:',
  '- text: È qui qui',
  '  start_ms: 100',
  '  end_ms: 2200',
  '  words:',
  "  - text: 'È '",
  '    start_ms: 100',
  "  - text: 'qui '",
  '    start_ms: 700',
  '    end_ms: 1100',
  '  - text: qui',
  '    start_ms: 1500',
  "- text: ''",
  '  start_ms: 2200',
  '  end_ms: 4100',
  '- text: Ancora',
  '  start_ms: 4100',
  '  end_ms: 9300',
  '  words: [{text: Ancora, start_ms: 4150}]',
].join('\n');
const parse = lyricsfile => parseTiming({ source: 'lrclib', status: 'available', externalId: '8' }, track.syncedLyrics, lyricsfile);
const scan = (tracks, timing = parseTiming) => createLyricsSearch({
  parseTiming: timing, fetchImpl: async () => Response.json(tracks),
});
const validate = (content, lyrics) => {
  const hash = 'a'.repeat(64);
  return validateDocument({ ...content, recording: { id: 'song', hash, durationMs: 10000 },
    textHash: hash, revision: 1, textRevision: 1 }, lyrics, hash);
};

test('Lyricsfile solo nella richiesta dei tempi, flag non vincolante, ID e LRC indipendente', async () => {
  const data = { ...track, hasWordSync: false, lyricsfile: yaml };
  const ordinary = await scan([data], null)(request);
  const { results: [result] } = await scan([data])(request);
  const { timing, ...plain } = result;
  assert.deepEqual(ordinary.results, [plain]);
  assert.equal(plain.lyrics, track.plainLyrics);
  assert.deepEqual((await scan(data)({ source: 'lrclib', externalId: '8' })).results, [result]);
  assert.equal(timing.origin.format, 'lyricsfile');
  assert.equal(timing.lines[0].start, 100);
  assert.equal(timing.lrc.lines[0].start, 1000);
  assert.equal(timing.lrc.lines[0].end, null);
  assert.deepEqual(timingCoverage(timing), { label: 'Parola per parola', total: 4, starts: 4, intervals: 1,
    lineStarts: 2, lines: 2, verses: 2, fragments: 0 });
  const only = { ...data, syncedLyrics: null, plainLyrics: null };
  assert.equal((await scan([only])(request)).results[0].status, 'available');
  assert.equal((await scan([{ ...only, instrumental: true }])(request)).results[0].status, 'instrumental');
});

test('testo esatto, ripetizioni, limiti solo visivi, offset e pausa lunga', () => {
  const lyrics = '[Voce]\n🌙 E\u0300, qui! QUI\nAncora';
  const { content } = timingProposal(lyrics, parse(yaml), 10000);
  content.offsetMs = 100;
  assert.equal(validate(content, lyrics), 'complete');
  assert.deepEqual(content.pauses, [{ start: 2200, end: 4100 }]);
  const before = structuredClone(content);
  const { at, wordCount } = timeline(lyrics, content);
  assert.equal(wordCount, 3);
  const word = ms => at(ms).word && lyrics.slice(at(ms).word.from, at(ms).word.to);
  assert.equal(word(199), undefined);
  assert.equal(word(200), 'E\u0300');
  assert.equal(at(799).word.derived, true);
  assert.equal(word(800), 'qui');
  assert.equal(at(800).word.derived, undefined);
  assert.equal(word(1200), undefined);
  assert.equal(word(1600), 'QUI');
  assert.equal(word(2299), 'QUI');
  assert.equal(at(2300).active, undefined);
  assert.equal(at(4000).active, undefined);
  assert.equal(word(5000), undefined);
  assert.deepEqual(content, before);
  const ambiguous = timingProposal('È qui qui\nÈ qui qui\nAncora', parse(yaml), 10000).content;
  assert.deepEqual(ambiguous.ambiguous, [0, 1]);
  assert.deepEqual(ambiguous.lines.map(row => row.index), [2]);
});

test('sillabe e parole su grafemi interi, attacchi mancanti, nessun salto oltre la lacuna', () => {
  const lyrics = 'Città l’eco è qui\nVia via ora';
  const doc = parse([
    'lines:',
    '- text: Città l’eco è qui',
    '  start_ms: 100',
    '  words:',
    '  - {text: Cit, start_ms: 100, end_ms: 200}',
    "  - {text: 'tà ', start_ms: 200, end_ms: 320}",
    "  - {text: 'l’eco ', start_ms: 340}",
    "  - {text: 'è '}",
    '  - {text: qui, start_ms: 800}',
    '- text: Via via ora',
    '  words: [{text: Via, start_ms: 1050}, {text: ora, start_ms: 1200, end_ms: 1400}]',
  ].join('\n'));
  const { content } = timingProposal(lyrics, doc, 10000);
  assert.equal(validate(content, lyrics), 'partial');
  const [a, b] = content.lines;
  assert.deepEqual(a.fragments.map(p => [p.start, p.end]), [[100, 200], [200, 320]]);
  assert.deepEqual(a.words.map(p => p.start), [340, 800]);
  assert.deepEqual(b.words.map(p => p.start), [1200]);
  assert.equal(timingCoverage(content, lyrics, true).starts, 3);
  assert.equal(timingCoverage(content, lyrics, true).total, 7);
  const { at } = timeline(lyrics, content);
  assert.equal(at(400).word, undefined);
  assert.equal(at(800).word, undefined);
  assert.equal(at(1240).word.end, 1400);
  const edited = "CITTA\u0300, L'ECO e QUI";
  const other = timingProposal(edited, doc, 10000).content.lines[0];
  assert.equal(other.fragments.length, 0);
  assert.equal(edited.slice(other.words[0].from, other.words[0].to), "L'ECO");
});

test('tempi fuori riga, duplicati e voci in sovrapposizione conservano le altre occorrenze', () => {
  const doc = parse([
    'lines:',
    '- text: Uno due tre quattro cinque sei',
    '  start_ms: 100',
    '  end_ms: 900',
    '  words:',
    '  - {text: Uno, start_ms: -1}',
    '  - {text: due, start_ms: 86400001}',
    '  - {text: tre, start_ms: 300, end_ms: 290}',
    '  - {text: quattro, start_ms: 300}',
    '  - {text: cinque, start_ms: 500, end_ms: 730}',
    '  - {text: sei, start_ms: 900}',
    '- {text: Poi, start_ms: 800, end_ms: 1100}',
    '- {text: Poi, start_ms: 1200, end_ms: 1800}',
  ].join('\n'));
  const lyrics = doc.lines.map(l => l.text).join('\n');
  const { content } = timingProposal(lyrics, doc, 10000);
  assert.equal(validate(content, lyrics), 'partial');
  assert.deepEqual(content.lines.map(l => l.index), [0, 2]);
  assert.deepEqual(content.lines[0].words.map(w => [w.start, w.end]), [[300, null], [500, 730]]);
  assert.equal(timingCoverage(doc).label, 'Sincronizzazione parziale');
});

test('fini isolate, confini Unicode e correzioni manuali restano distinti dai limiti visivi', () => {
  const endOnly = parse('lines: [{text: Sole, words: [{text: Sole, end_ms: 500}]}]');
  assert.equal(timingCoverage(endOnly).label, 'Sincronizzazione parziale');
  const { content: partial } = timingProposal('Sole', endOnly, 10000);
  assert.equal(validate(partial, 'Sole'), 'partial');
  assert.equal(timeline('Sole', partial).at(350).word, undefined);
  const doc = parse([
    'lines:',
    '- text: E\u0300 світ',
    '  start_ms: 200',
    '  end_ms: 3200',
    '  words:',
    '  - {text: E, start_ms: 200}',
    "  - {text: '\u0300 ', start_ms: 300}",
    '  - {text: світ, start_ms: 1100, end_ms: 3200}',
    '- {text: Sole, end_ms: 5000, words: [{text: Sole, start_ms: 3900, end_ms: 5001}]}',
  ].join('\n'));
  const lyrics = 'E\u0300 світ\nSole';
  const { content } = timingProposal(lyrics, doc, 10000);
  assert.equal(validate(content, lyrics), 'partial');
  assert.equal(content.lines[0].fragments.length, 0);
  assert.equal(content.lines[0].words.length, 1);
  assert.equal(timeline(lyrics, content).at(3180).word.end, 3200);
  const word = content.lines[1].words[0];
  assert.deepEqual([word.start, word.end], [3900, null]);
  assert.equal(timeline(lyrics, content).at(4300).word.derived, true);
  word.corrected = true;
  assert.equal(timeline(lyrics, content).at(4300).word, undefined);
});

test('YAML ostile, troppo grande, incompleto o malformato conserva testo e LRC', async () => {
  const bad = ['lines: []', 'lines: {}', 'lines: [null]', 'lines: [{text: Via, start_ms: "10"}]',
    'lines: [{text: "<b>Via</b>", start_ms: 20}]', 'lines: [{text: Via, start_ms: 1, start_ms: 2}]',
    'lines: [', 'lines: [{text: Via, start_ms: 30, words: !!seq []}]', 'lines: &a [*a]',
    'meta: &a [1]\nref: *a\n' + yaml, 'meta: !foo "x"\n' + yaml, yaml + '\n---\n' + yaml,
    'meta: ' + '['.repeat(15) + '1' + ']'.repeat(15) + '\n' + yaml,
    'meta: ' + 'x'.repeat(250000) + '\n' + yaml, 'meta: [' + '1,'.repeat(26000) + ']\n' + yaml,
    'meta: {' + Array.from({ length: 65 }, (_, i) => 'k' + i + ': 1').join(',') + '}\n' + yaml, {}];
  const { results } = await scan(bad.map((lyricsfile, i) => ({ ...track, id: i + 1, lyricsfile, hasWordSync: true })))(request);
  for (const [i, item] of results.entries()) {
    assert.equal(item.lyrics, track.plainLyrics);
    assert.equal(item.timing.origin.format, 'lrc', 'caso ' + i);
    assert.deepEqual(item.timing.lines.map(l => l.start), [1000, 4250]);
  }
});

test('la precisione dei marcatori decide solo a parità di registrazione e corrispondenza', async () => {
  const phrase = 'lines: [{text: È qui qui, start_ms: 100, end_ms: 2200}, {text: Ancora, start_ms: 4100, end_ms: 9300}]';
  const { results } = await scan([{ ...track, id: 1 }, { ...track, id: 2, lyricsfile: phrase },
    { ...track, id: 3, lyricsfile: yaml }, { ...track, id: 4, lyricsfile: yaml, duration: 180 },
    { ...track, id: 5, syncedLyrics: null }])(request);
  assert.deepEqual(results.map(r => timingCoverage(r.timing, r.lyrics).label), ['Sincronizzazione parziale',
    'Sincronizzazione per frase', 'Parola per parola', 'Parola per parola', 'Solo testo']);
  const options = { title: 'Riva', artist: 'Isole', lyrics: track.plainLyrics, timing: true, duration: 10 };
  assert.deepEqual(rankLrclib(results, options).map(r => r.externalId), ['3', '2', '1', '4', '5']);
  assert.equal(rankLrclib(results, { ...options, originId: '5' })[0].externalId, '5');
});
