import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { STORAGE_KEY } from '../src/model.js';

test('workspace supports create, edit, reorder, library search, PDF selection and reload persistence', async t => {
  const dom = new JSDOM('<div id="app"></div><div id="modal-root"></div><div id="toast"></div><div id="print-root"></div>', {url:'http://localhost', pretendToBeVisual:true});
  const win = dom.window;
  for (const key of ['window','document','localStorage','HTMLElement','HTMLImageElement','SVGElement','Node','Event','MouseEvent','FormData','navigator']) {
    Object.defineProperty(globalThis, key, {value:win[key],configurable:true,writable:true});
  }
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = callback => { callback(); return 0; };
  win.HTMLCanvasElement.prototype.getContext = () => ({measureText: text => ({width:[...text].length * 8})});
  document.fonts = {ready:Promise.resolve()};
  globalThis.fetch = async () => new Response(JSON.stringify({configured:false}), {headers:{'Content-Type':'application/json'}});
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const temporary = new URL('../src/.ui-test-main.mjs', import.meta.url);
  await writeFile(temporary, main.replace("import './style.css';", '').replace('import.meta.env.VITE_API_BASE', "'/api'"));
  t.after(async () => { await unlink(temporary); win.close(); });
  await import(temporary.href + '?test=1');
  await new Promise(resolve => setTimeout(resolve, 0));
  const click = selector => { const el = document.querySelector(selector); assert.ok(el, `Missing element: ${selector}`); el.click(); };
  const submit = selector => document.querySelector(selector).dispatchEvent(new win.Event('submit', {bubbles:true,cancelable:true}));
  const input = (selector, value) => { const el = document.querySelector(selector); el.value = value; el.dispatchEvent(new win.Event('input', {bubbles:true})); };
  const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
  assert.equal(document.querySelector('h1').textContent, 'Serata acustica');
  assert.equal(document.querySelectorAll('.song-card').length, 5);
  assert.ok(document.querySelectorAll('.paper').length === 1);
  assert.equal(saved().setlists.length, 3);

  click('[data-action="new-setlist"]');
  input('#setlist-form [name="name"]', 'Concerto di prova');
  input('#setlist-form [name="description"]', 'Una serata speciale');
  submit('#setlist-form');
  assert.equal(document.querySelector('h1').textContent, 'Concerto di prova');
  assert.equal(document.querySelectorAll('.song-card').length, 0);
  assert.equal(saved().setlists.length, 4);

  click('[data-action="add-song"]');
  click('[data-action="add-result"][data-id="song-light"]');
  click('[data-action="add-result"][data-id="song-sea"]');
  click('[data-action="close-modal"]');
  assert.equal(document.querySelectorAll('.song-card').length, 2);
  assert.equal(document.querySelector('.paper-header h2').textContent, 'Dove torna il mare');

  click('[data-action="song-menu"][data-id="song-sea"]');
  click('[data-action="move-up"]');
  assert.equal(saved().setlists.at(-1).songIds[0], 'song-sea');
  assert.equal(document.querySelector('.song-card').dataset.songId, 'song-sea');

  click('[data-action="song-menu"][data-id="song-sea"]');
  click('[data-action="edit-song"]');
  const longLyrics = Array.from({length:170}, (_,i) => `Riga numero ${i+1} della canzone`).join('\n');
  input('#song-form [name="lyrics"]', longLyrics);
  input('#song-form [name="key"]', 'Fa min');
  submit('#song-form');
  assert.equal(saved().songs.find(s => s.id === 'song-sea').key, 'Fa min');
  assert.equal(saved().songs.find(s => s.id === 'song-sea').lyrics, longLyrics);
  assert.match(document.querySelector('.paper-tags').textContent, /Fa min/);
  assert.ok(Number(document.querySelector('.page-navigation span').textContent.match(/di (\d+)/)[1]) > 5);

  click('[data-action="export"]');
  click('input[value="range"]');
  input('input[name="range"]', '999');
  submit('#export-form');
  assert.match(document.querySelector('#export-error').textContent, /comprese/);
  click('[data-action="close-modal"]');

  click('[data-action="layout"]');
  document.querySelector('input[name="columns"][value="2"]').checked = true;
  submit('#layout-form');
  assert.equal(saved().settings.columns, 2);
  assert.equal(document.querySelectorAll('.lyric-column').length, 2);

  click('[data-action="view-library"]');
  assert.equal(document.querySelectorAll('.library-card').length, 6);
  input('#library-search', 'Sofia');
  assert.equal(document.querySelectorAll('.library-card').length, 2);
  click('[data-action="view-setlist"]');
  assert.equal(document.querySelector('h1').textContent, 'Concerto di prova');

  click('[data-action="stage"]');
  assert.ok(document.body.classList.contains('stage-mode'));
  click('.stage-controls [data-action="next-page"]');
  assert.match(document.querySelector('.continuation').textContent, /continua 2/);
  click('.stage-controls [data-action="stage"]');
  assert.ok(!document.body.classList.contains('stage-mode'));

  click('[data-action="select-setlist"][data-id="set-acoustic"]');
  assert.equal(document.querySelector('h1').textContent, 'Serata acustica');
  assert.equal(document.querySelectorAll('.song-card').length, 5);
  assert.equal(saved().setlists.length, 4);
});
