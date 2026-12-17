import test from 'node:test';
import assert from 'node:assert/strict';
import { savedVerses } from '../src/karaoke-alignment.js';
import { backingTime, checkDraft, editPart, emptyLine, mapDraft, moveSelection, originalTime, putLine, timeline,
  timingDraft, transferPosition } from '../src/karaoke-session.js';
import { exportLrc } from '../src/karaoke.js';

const lyrics = '[Rit.]\r\n\n  E\u0300 l’estate 🌙\nAncora\nAncora';
const verses = savedVerses(lyrics);
const original = { id: 'one', hash: '0'.repeat(64), durationMs: 18000 };
const instrumental = { id: 'two', hash: '1'.repeat(64), durationMs: 19000 };
const expected = { original, instrumental, revision: 1, mapRevision: 0, textHash: 'a'.repeat(64), textRevision: 1 };
const first = { ...emptyLine(verses[0]), start: 1000, end: 2400 };
const word = { from: first.from + 2, to: first.from + 4 };
const doc = { ...timingDraft(), revision: 1, recording: original, offsetMs: 100,
  lines: [{ ...first, words: [{ ...word, start: 1000, end: 1300 }] }, { ...emptyLine(verses[1]), start: 13000 }],
  pauses: [{ start: 2400, end: 12000 }], ambiguous: [4] };
const snapshot = { document: doc, lyrics, expected };

test('intervalli semiaperti, Unicode, pause e ripetizioni, senza assegnare fini mancanti', () => {
  const draft = timingDraft(doc);
  assert.equal(checkDraft(snapshot, draft), 'partial');
  const { at } = timeline(lyrics, doc);
  assert.equal(at(1099).active, undefined);
  assert.equal(lyrics.slice(at(1100).word.from, at(1100).word.to), 'E\u0300');
  assert.equal(at(1400).word, undefined);
  assert.ok(at(2499).active);
  for (const ms of [2500, 9000, 13100, 14000, 15000]) assert.ok(!at(ms).active);
  const partial = { ...first, start: null, end: null, words: doc.lines[0].words };
  assert.ok(timeline(lyrics, { ...doc, lines: [partial] }).at(1200).word);
  const next = putLine(draft, { ...emptyLine(verses[2]), start: 15000, end: 17000 });
  assert.deepEqual(next.ambiguous, []);
  assert.equal(next.lines[1].end, null);
  assert.deepEqual(doc.ambiguous, [4]);
  assert.equal(exportLrc(lyrics, next).missing, 0);
  assert.equal(checkDraft(snapshot, next), 'partial');
});

test('spostamento senza deformare pause, frammenti o estremi ignoti', () => {
  const fragment = { from: first.to - 2, to: first.to, start: 2200, end: null };
  const draft = putLine(timingDraft(doc), { ...doc.lines[0], fragments: [fragment] });
  const shifted = moveSelection(draft, 2, 3, 500);
  assert.equal(checkDraft(snapshot, shifted), 'partial');
  assert.equal(shifted.lines[0].words[0].start, 1500);
  assert.equal(shifted.lines[0].fragments[0].start, 2700);
  assert.equal(shifted.lines[0].fragments[0].end, null);
  assert.deepEqual(shifted.pauses, [{ start: 2900, end: 12500, corrected: true }]);
  assert.equal(shifted.lines[1].start, 13500);
  assert.equal(shifted.lines[1].end, null);
  assert.equal(doc.pauses[0].start, 2400);
  assert.throws(() => checkDraft(snapshot, moveSelection(draft, 2, 2, 100)), /sovrapposti/);
  assert.throws(() => checkDraft(snapshot, moveSelection(draft, 2, 3, -1200)), /durata/);
  assert.throws(() => editPart(draft.lines[0], 'words', fragment, 'end', 2250), /frammento/);
});

test('tempi diretti nelle due direzioni, senza mappa o con ancoraggi non verificati', () => {
  const proposal = { ...mapDraft(), segments: [[[200, 300], [2000, 2500]]] };
  for (const map of [null, proposal]) {
    const data = { ...snapshot, map };
    for (const ms of [0, 1200.75, 13500, 17999]) {
      assert.equal(backingTime(map, ms), ms);
      assert.equal(originalTime(data, 'instrumental', ms), ms);
      for (const role of ['original', 'instrumental']) assert.deepEqual(transferPosition(data, role, ms), { time: ms });
    }
    const solo = { ...data, expected: { ...expected, original: null } };
    assert.equal(originalTime(solo, 'instrumental', 1200), 1200);
    assert.equal(originalTime(solo, 'original', 1200), null);
    assert.equal(originalTime({ ...data, document: null }, 'instrumental', 1200), null);
    assert.equal(backingTime(map, NaN), null);
  }
  const incompatible = { ...snapshot, map: { ...proposal, status: 'incompatible' } };
  assert.equal(backingTime(incompatible.map, 1200), null);
  for (const role of ['original', 'instrumental']) assert.deepEqual(transferPosition(incompatible, role, 1200), { time: null });
});

test('mappa, lacune e ripresa proposta, registrazione rimossa o diversa, identità per hash', () => {
  const map = { ...mapDraft(), status: 'verified', segments: [[[200, 300], [2000, 2100], [3000, 3600]], [[12000, 14000], [13000, 15000]]] };
  checkDraft(snapshot, map);
  const data = { ...snapshot, map };
  assert.equal(transferPosition(data, 'instrumental', 2500).time, 2850);
  assert.equal(transferPosition(data, 'original', 2850).time, 2500);
  assert.deepEqual(transferPosition(data, 'original', 3700), { time: null, suggestion: 12000 });
  assert.deepEqual(transferPosition(data, 'instrumental', 3001), { time: null, suggestion: 14000 });
  assert.equal(originalTime(data, 'instrumental', 13500), null);
  for (const other of [null, instrumental]) {
    const changed = { ...data, expected: { ...expected, original: other } };
    assert.equal(originalTime(changed, 'original', 1100), null);
    assert.equal(originalTime(changed, 'instrumental', 1200), 1100);
    assert.equal(transferPosition(changed, 'instrumental', 1100).time, null);
  }
  assert.equal(originalTime({ ...data, expected: { original: { ...original, id: 'new' } } }, 'original', 1100), 1100);
  assert.equal(originalTime({ ...data, map: { ...map, status: 'incompatible' } }, 'instrumental', 1200), null);
});
