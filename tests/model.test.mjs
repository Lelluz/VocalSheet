import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from '../src/data.js';
import { isWorkspace, normalizeWorkspace, moveSong, parsePageRange, formatDuration } from '../src/model.js';
import { wrapText, paginateSong, PAPER } from '../src/pagination.js';

test('backup validation rejects dangling references and duplicate IDs', () => {
  const state = createInitialState();
  assert.equal(isWorkspace(state), true);
  state.setlists[0].songIds.push('missing');
  assert.equal(isWorkspace(state), false);
  state.setlists[0].songIds.pop();
  state.songs.push(state.songs[0]);
  assert.equal(isWorkspace(state), false);
});

test('normalization restores safe settings and an existing active setlist', () => {
  const state = createInitialState();
  state.activeSetId = 'missing';
  state.settings = { fontSize: 999, columns: 7, font: '<script>' };
  const result = normalizeWorkspace(state);
  assert.equal(result.activeSetId, state.setlists[0].id);
  assert.deepEqual(result.settings, { fontSize: 24, columns: 1, font: 'sans', showNotes: true });
});

test('page ranges accept combinations, remove duplicates and reject invalid pages', () => {
  assert.deepEqual(parsePageRange('1–3, 5, 2', 6), [0,1,2,4]);
  for (const input of ['', '0', '1-7', '4-2', '-1', '1,,2', 'hello', '1.2', '3-']) {
    assert.throws(() => parsePageRange(input, 6));
  }
});

test('reordering preserves songs and ignores out-of-range movement', () => {
  const initial = ['a','b','c'];
  assert.deepEqual(moveSong(initial, 0, 2), ['b','c','a']);
  assert.deepEqual(moveSong(initial, 1, 0), ['b','a','c']);
  assert.deepEqual(moveSong(initial, 0, -1), initial);
  assert.deepEqual(initial, ['a','b','c']);
  assert.equal(formatDuration(234), '3:54');
});

test('long Unicode words are wrapped without losing any character', () => {
  const word = '🌟'.repeat(90) + 'è'.repeat(20);
  const lines = wrapText(word, 40, text => [...text].length * 10);
  assert.equal(lines.join(''), word);
  assert.ok(lines.every(line => [...line].length <= 4));
});

test('pagination preserves all lyrics in both column configurations', () => {
  const source = Array.from({length: 180}, (_, i) => `Riga ${i + 1}: il nostro prossimo concerto.`);
  for (const columns of [1, 2]) {
    const settings = { fontSize: 24, columns };
    const result = paginateSong({id:'long', lyrics:source.join('\n')}, settings, text => text.length * 11);
    assert.ok(result.length > 1);
    const allLines = result.flatMap(page => page.columns.flat()).map(line => line.text);
    assert.equal(allLines.join(' ').replace(/\s+/g, ' '), source.join(' '));
    assert.ok(result.every((page, index) => page.continuation === index));
    assert.ok(result.every(page => page.columns.length === columns));
    assert.ok(result.every(page => page.columns.every(col => col.length * page.lineHeight <= PAPER.bodyBottom - PAPER.bodyTop)));
  }
});

test('section headings remain with the first lines of their verse', () => {
  const size = 20;
  const capacity = Math.floor((PAPER.bodyBottom - PAPER.bodyTop) / (size * 1.63));
  const lyrics = [...Array(capacity - 1).fill('Una riga'), '[RITORNELLO]', 'La prima riga', 'La seconda riga'].join('\n');
  const result = paginateSong({id:'s', lyrics}, {fontSize:size, columns:1}, text => text.length * 8);
  assert.equal(result[1].columns[0][0].text, '[RITORNELLO]');
  assert.equal(result[1].columns[0][1].text, 'La prima riga');
  assert.equal(result[0].columns[0].some(line => line.label), false);
});

test('empty lyrics still produce an editable page', () => {
  assert.equal(paginateSong({id:'empty',lyrics:''}, {fontSize:17,columns:1}, () => 0).length, 1);
});
