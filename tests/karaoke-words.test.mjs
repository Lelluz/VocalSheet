import test from 'node:test';
import assert from 'node:assert/strict';
import { savedVerses } from '../src/karaoke-alignment.js';
import { emptyLine, timeline, timingDraft } from '../src/karaoke-session.js';
import { exportLrc, validateDocument } from '../src/karaoke.js';
import { isLayout, isSettings } from '../src/model.js';
import { readWorkspace } from '../server/db.mjs';
import { prepare, upload } from './helpers/karaoke.mjs';
import { testBackend } from './helpers/database.mjs';

function example(lyrics) {
  const verses = savedVerses(lyrics);
  const lines = verses.map(emptyLine);
  const hash = 'a'.repeat(64);
  const doc = { ...timingDraft(), lines, recording: { id: 'song', hash, durationMs: 30000 },
    revision: 1, textHash: hash, textRevision: 1 };
  function marker(row, i, start, end) {
    const { from, to } = verses[row].tokens[i];
    return { from: verses[row].from + from, to: verses[row].from + to, start, end };
  }
  function track(mode = 'auto') {
    validateDocument(doc, lyrics, hash);
    return timeline(lyrics, doc, verses, mode);
  }
  return { doc, lines, track, marker };
}

test('modi di canto, priorità alle correzioni, fine ricavata LRCLIB, lacune e offset applicato una volta', () => {
  const lyrics = 'Io canto anche per te';
  const { doc, lines, track, marker } = example(lyrics);
  doc.origin = { source: 'lrclib', externalId: '4' };
  doc.offsetMs = 100;
  const held = { ...marker(0, 1, 600, 5400), corrected: true };
  const attack = { ...marker(0, 2, 5700, null), corrected: true };
  Object.assign(lines[0], { start: 200, end: 8800, words: [
    marker(0, 0, 200, null), held, attack, marker(0, 4, 8000, 8500),
  ] });
  const original = structuredClone(doc);
  const phrase = track('lines'), precise = track('precise'), auto = track();
  assert.ok(phrase.at(3100).active);
  assert.equal(phrase.at(3100).word, undefined);
  for (const index of [precise, auto]) {
    assert.equal(index.at(299).active, undefined);
    assert.ok(index.at(300).word.derived);
    assert.equal(index.at(700).word, held);
    assert.equal(index.at(3100).progress, .5);
    assert.equal(index.at(5500).word, undefined);
    assert.equal(index.at(5500).sung, 2);
    assert.equal(index.at(8100).word.start, 8000);
    assert.equal(index.at(8600).word, undefined);
    assert.equal(index.at(8900).active, undefined);
  }
  assert.equal(precise.at(5800).word, undefined);
  assert.deepEqual(auto.at(5800).word, { ...attack, end: auto.wordsAt(0)[3].start, estimatedStart: false, estimatedEnd: true });
  assert.equal(auto.at(8099).word.estimatedStart, true);
  assert.equal(auto.at(8099).word.end, 8000);
  assert.equal(auto.at(3100).sung, 1);
  assert.deepEqual(doc, original);
  assert.deepEqual(exportLrc(lyrics, doc), exportLrc(lyrics, original));
});

test('sillabe, punteggiatura, spazi e Unicode, con intervalli disgiunti e pause di respiro', () => {
  const lyrics = '  E\u0300,   primavera… l’amore!  🌙';
  const { lines, track } = example(lyrics);
  Object.assign(lines[0], { start: 100, end: 4100 });
  const auto = track();
  const [a, b, c] = auto.wordsAt(0);
  assert.deepEqual(auto.wordsAt(0).map(w => lyrics.slice(w.from, w.to)), ['E\u0300', 'primavera', 'l’amore']);
  assert.equal(a.start, 100);
  assert.ok(b.end - b.start > c.end - c.start && c.end - c.start > a.end - a.start);
  assert.ok(a.end < b.start && c.start - b.end > b.start - a.end);
  assert.equal(auto.at(a.end).word, undefined);
  assert.equal(auto.at(b.start).word, b);
  assert.equal(c.end, 4100);
  assert.ok(track('precise').at(200).active);
  assert.equal(track('precise').at(200).word, undefined);
});

test('frammenti originali e fini isolate vincolano la stima anche senza intervallo della riga', () => {
  const { lines, marker, track } = example('Città di luce');
  lines[0].fragments = [{ from: 0, to: 3, start: 100, end: 300 }, { from: 3, to: 5, start: 300, end: 700 }];
  lines[0].words = [marker(0, 2, null, 1900)];
  const precise = track('precise');
  assert.equal(precise.at(300).word.fragment, true);
  assert.equal(precise.at(700).word, undefined);
  const auto = track();
  assert.equal(auto.wordsAt(0).length, 4);
  assert.equal(auto.at(700).word.from, 6);
  assert.equal(auto.at(1899).word.estimatedEnd, false);
  assert.equal(auto.at(1900).word, undefined);
  lines[0].fragments[1].end = null;
  assert.equal(track().at(800).word, undefined);
});

test('una fine isolata non anticipa di un millisecondo il confine arrotondato tra parole', () => {
  const { lines, marker, track } = example('Vento vento');
  Object.assign(lines[0], { start: 0, end: 231, words: [marker(0, 1, null, 231)] });
  const auto = track();
  const [a, b] = auto.wordsAt(0);
  assert.equal(a.end, b.start);
  assert.equal(auto.at(a.end - 1).word, a);
  assert.equal(auto.at(a.end).word, b);
  assert.equal(b.end, 231);
});

test('attacchi LRC, ritornelli, pausa senza fine, intermezzo e coda del file', () => {
  const { lines, doc, track } = example('Qui\nQui\nQui\nQui\nQui');
  for (const [i, start] of [500, 1400, 2500, 20000, 29600].entries()) lines[i].start = start;
  doc.offsetMs = -100;
  doc.pauses = [{ start: 1800, end: null }];
  doc.ambiguous = [3];
  doc.lines.splice(3, 1);
  const auto = track();
  assert.equal(auto.at(400).word.end, 1400);
  assert.equal(auto.at(1300).row, 1);
  assert.equal(auto.at(1300).word.end, 1800);
  assert.equal(auto.at(1700).word, undefined);
  assert.equal(auto.at(2400).row, 2);
  assert.equal(auto.at(20000).word, undefined);
  assert.deepEqual(auto.wordsAt(3), []);
  assert.equal(auto.at(29999).word.end, 30100);
  assert.equal(auto.at(30000).word, undefined);
  doc.pauses = [{ start: null, end: 2300 }];
  assert.equal(track().at(1500).word, undefined);
});

test('nessuna stima se mancano gli estremi o se lo spazio non consente attacchi leggibili', () => {
  const { lines, track, marker } = example('Io e te\nIo e te');
  lines[0].end = 1200;
  Object.assign(lines[1], { start: 1500, end: 1600, words: [marker(1, 2, 1570, 1600)] });
  assert.equal(track().at(600).word, undefined);
  assert.equal(track().at(1550).word, undefined);
  assert.equal(track().at(1570).word.start, 1570);
});

test('una nota lunga delimitata usa tutta la frase, un attacco solitario non copre la coda', () => {
  const { lines, track } = example('Mai\nMai');
  Object.assign(lines[0], { start: 200, end: 8200 });
  lines[1].start = 9000;
  const auto = track();
  assert.equal(auto.at(4200).progress, .5);
  assert.equal(auto.at(8199).word.estimatedEnd, true);
  assert.equal(auto.at(8200).active, undefined);
  assert.equal(auto.at(9000).word.estimatedStart, true);
  assert.equal(auto.at(15000).word, undefined);
});

test('conto alla rovescia sul prossimo attacco salvato, senza attraversare i versi non sincronizzati', () => {
  const { lines, doc, track } = example('Uno\nDue\nTre\nQuattro');
  Object.assign(lines[0], { start: 3100, end: 4400 });
  Object.assign(lines[1], { start: 10000, end: 11300 });
  lines[3].start = 18000;
  doc.lines.splice(2, 1);
  doc.offsetMs = 100;
  const { at } = track();
  assert.equal(at(1200).countdown, 2);
  assert.deepEqual(at(4500), { row: 1, countdown: 6 });
  assert.equal(at(10100).countdown, undefined);
  assert.equal(at(12000).countdown, undefined);
});

test('salti lontani fra mille versi identici, senza riutilizzare i tempi di altre occorrenze', () => {
  const { doc, lines, track } = example(Array(1000).fill('Vento di primavera').join('\r\n'));
  doc.recording.durationMs = 3000000;
  for (const [i, line] of lines.entries()) Object.assign(line, { start: 3000 * i, end: 3000 * i + 2600 });
  const { at } = track();
  for (const row of [999, 0, 500, 301, 1, 980, 25]) {
    const time = lines[row].start;
    assert.equal(at(time).row, row);
    assert.equal(at(time).word.from, lines[row].from);
    assert.equal(at(time + 2599).word.to, lines[row].to);
    assert.equal(at(time + 2600).word, undefined);
  }
});

test('preferenza privata in SQLite e archivio v2, compatibile con le impostazioni precedenti', async t => {
  const backend = await testBackend();
  t.after(() => backend.close());
  const client = await prepare(backend);
  const patch = settings => client.request('/settings', { method: 'PATCH', body: { settings } });
  assert.ok(isSettings({ theme: 'dark' }));
  assert.equal(isLayout({ karaokeMode: 'auto' }), false);
  for (const karaokeMode of ['other', 2, null]) assert.equal((await patch({ karaokeMode })).status, 400);
  assert.equal((await patch({ karaokeMode: 'precise' })).status, 200);
  assert.equal((await patch({ theme: 'dark' })).status, 200);
  const archive = (await client.request('/backup/archive')).data;
  for (const karaokeMode of ['lines', 'auto']) assert.equal((await patch({ karaokeMode })).status, 200);
  assert.equal(await upload(backend, client, '/restore/archive', archive, true), 200);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).settings, { theme: 'dark', karaokeMode: 'precise' });
  assert.equal(readWorkspace(backend.db, backend.ordinary.id).settings.karaokeMode, undefined);
});
