import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { testBackend, apiSession } from './helpers/database.mjs';
import { readWorkspace } from '../server/db.mjs';

test('workspace supports create, edit, reorder, library search, PDF selection and reload persistence', async t => {
  const backend = await testBackend();
  const session = apiSession(backend.origin); await session.login();
  t.after(() => backend.close());
  const dom = new JSDOM('<div id="app"></div><div id="modal-root"></div><div id="toast"></div><div id="print-root"></div>', {url:'http://localhost', pretendToBeVisual:true});
  const win = dom.window;
  for (const key of ['window','document','localStorage','HTMLElement','HTMLImageElement','SVGElement','Node','Event','MouseEvent','FormData','navigator']) {
    Object.defineProperty(globalThis, key, {value:win[key],configurable:true,writable:true});
  }
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = callback => { callback(); return 0; };
  win.HTMLCanvasElement.prototype.getContext = () => ({measureText: text => ({width:[...text].length * 8})});
  document.fonts = {ready:Promise.resolve()};
  const extensionMessages = [];
  let extensionResponse = () => ({ok:true,data:{installed:true,tabOpen:false}});
  win.postMessage = message => {
    if (message.direction !== 'request') return;
    extensionMessages.push(message);
    queueMicrotask(() => win.dispatchEvent(new win.MessageEvent('message', {
      source:win,origin:win.location.origin,
      data:{channel:message.channel,direction:'response',id:message.id,response:extensionResponse(message)},
    })));
  };
  const nativeFetch = globalThis.fetch;
  let unavailable = false;
  let requestsInFlight = 0;
  globalThis.fetch = async (path, options = {}) => {
    assert.ok(!/^\/api\/(search|lyrics)/.test(path), 'Musixmatch must use the extension');
    if (unavailable) throw new Error('offline');
    requestsInFlight++;
    try { return await nativeFetch(backend.origin + path, { ...options, headers: { ...options.headers, Cookie: session.cookie, Origin: backend.origin } }); }
    finally { requestsInFlight--; }
  };
  t.after(() => { globalThis.fetch = nativeFetch; });
  Object.defineProperty(win.Storage.prototype, 'getItem', { value() { throw new Error('Legacy storage must never be read'); } });
  Object.defineProperty(win.Storage.prototype, 'setItem', { value() { throw new Error('Legacy storage must never be written'); } });
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const temporary = new URL('../src/.ui-test-main.mjs', import.meta.url);
  await writeFile(temporary, main.replace("import './style.css';", '').replace('import.meta.env.VITE_API_BASE', "'/api'"));
  t.after(async () => { await unlink(temporary); win.close(); });
  await import(temporary.href + '?test=1');
  await new Promise(resolve => setTimeout(resolve, 0));
  const settled = async () => {
    await new Promise(resolve => setTimeout(resolve, 40));
    for (let i = 0; i < 300 && (requestsInFlight || document.querySelector('#save-status')?.textContent.includes('in corso')); i++) await new Promise(resolve => setTimeout(resolve, 10));
  };
  await settled();
  const click = async selector => { const el = document.querySelector(selector); assert.ok(el, `Missing element: ${selector}`); el.click(); await settled(); };
  const submit = async selector => { document.querySelector(selector).dispatchEvent(new win.Event('submit', {bubbles:true,cancelable:true})); await settled(); };
  const input = (selector, value) => { const el = document.querySelector(selector); el.value = value; el.dispatchEvent(new win.Event('input', {bubbles:true})); };
  const saved = () => readWorkspace(backend.db, backend.admin.id);
  assert.equal(document.querySelector('h1').textContent, 'Le mie scalette');
  assert.equal(document.querySelectorAll('.song-card').length, 0);
  assert.equal(document.querySelectorAll('.paper').length, 0);
  assert.equal(saved().setlists.length, 0);
  assert.equal(saved().songs.length, 0);
  assert.equal(saved().activeSetId, null);
  assert.equal(saved().selectedSongId, null);

  await click('[data-action="toggle-theme"]');
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(saved().settings.theme, 'dark');

  await click('[data-action="view-library"]');
  for (const [title, artist] of [['Brano uno', 'Sofia'], ['Brano due', 'Lorenzo']]) {
    await click('[data-action="new-song"]');
    input('#song-form [name="title"]', title);
    input('#song-form [name="artist"]', artist);
    input('#song-form [name="lyrics"]', '[STROFA]\nUn testo personale.');
    await submit('#song-form');
  }
  const [firstSong, secondSong] = saved().songs;

  await click('[data-action="new-setlist"]');
  assert.equal(document.querySelector('#setlist-form [name="date"]'), null);
  assert.equal(document.querySelector('#setlist-form [name="venue"]'), null);
  input('#setlist-form [name="name"]', 'Concerto di prova');
  input('#setlist-form [name="description"]', 'Una serata speciale');
  await submit('#setlist-form');
  assert.equal(document.querySelector('h1').textContent, 'Concerto di prova');
  assert.equal(document.querySelectorAll('.song-card').length, 0);
  assert.equal(saved().setlists.length, 1);
  assert.equal('date' in saved().setlists[0], false);
  assert.equal('venue' in saved().setlists[0], false);
  assert.doesNotMatch(document.querySelector('.setlist-meta').textContent, /Aggiungi data|Aggiungi luogo/);
  await click('[data-action="setlist-menu"]');
  await click('[data-action="edit-setlist"]');
  assert.equal(document.querySelector('#setlist-form [name="date"]'), null);
  assert.equal(document.querySelector('#setlist-form [name="venue"]'), null);
  input('#setlist-form [name="description"]', 'Descrizione aggiornata');
  await submit('#setlist-form');
  assert.equal(saved().setlists[0].description, 'Descrizione aggiornata');

  await click('[data-action="add-song"]');
  await click(`[data-action="add-result"][data-id="${firstSong.id}"]`);
  await click(`[data-action="add-result"][data-id="${secondSong.id}"]`);
  await click('[data-action="close-modal"]');
  assert.equal(document.querySelectorAll('.song-card').length, 2);
  assert.equal(document.querySelector('.paper-header h2').textContent, 'Brano due');

  await click(`[data-action="song-menu"][data-id="${secondSong.id}"]`);
  await click('[data-action="move-up"]');
  assert.equal(saved().setlists.at(-1).songIds[0], secondSong.id);
  assert.equal(document.querySelector('.song-card').dataset.songId, secondSong.id);

  await click(`[data-action="song-menu"][data-id="${secondSong.id}"]`);
  await click('[data-action="edit-song"]');
  const longLyrics = Array.from({length:170}, (_,i) => `Riga numero ${i+1} della canzone`).join('\n');
  input('#song-form [name="lyrics"]', longLyrics);
  assert.equal(document.querySelector('#song-form [name="key"]'), null);
  assert.equal(document.querySelector('#song-form [name="notes"]'), null);
  assert.equal(document.querySelector('#song-form [name="bpm"]'), null);
  assert.equal(document.querySelector('#song-form [name="duration"]'), null);
  await submit('#song-form');
  assert.equal(saved().songs.find(s => s.id === secondSong.id).key, undefined);
  assert.equal(saved().songs.find(s => s.id === secondSong.id).lyrics, longLyrics);
  assert.doesNotMatch(document.querySelector('.paper-header').textContent, /TONALITÀ|BPM/);
  assert.ok(Number(document.querySelector('.page-navigation span').textContent.match(/di (\d+)/)[1]) > 5);

  await click('[data-action="export"]');
  await click('input[value="range"]');
  input('input[name="range"]', '999');
  await submit('#export-form');
  assert.match(document.querySelector('#export-error').textContent, /comprese/);
  await click('[data-action="close-modal"]');

  await click('[data-action="layout"]');
  document.querySelector('input[name="columns"][value="2"]').checked = true;
  await submit('#layout-form');
  assert.equal(saved().setlists.find(set => set.id === saved().activeSetId).layout.columns, 2);
  assert.equal(saved().settings.theme, 'dark', 'Changing the page layout must preserve the theme');
  assert.equal(document.querySelectorAll('.lyric-column').length, 2);

  await click('[data-action="view-library"]');
  assert.equal(document.querySelectorAll('.library-card').length, 2);
  input('#library-search', 'Sofia');
  assert.equal(document.querySelectorAll('.library-card').length, 1);
  await click('[data-action="view-setlist"]');
  assert.equal(document.querySelector('h1').textContent, 'Le mie scalette');
  await click('.setlists-entry');
  assert.equal(document.querySelector('h1').textContent, 'Concerto di prova');

  await click('[data-action="stage"]');
  assert.ok(document.body.classList.contains('stage-mode'));
  await click('.stage-controls [data-action="next-page"]');
  assert.match(document.querySelector('.continuation').textContent, /continua 2/);
  await click('.stage-controls [data-action="stage"]');
  assert.ok(!document.body.classList.contains('stage-mode'));

  await click('[data-action="add-song"]');
  await click('[data-source="musixmatch"]');
  assert.equal(document.querySelector('.musixmatch-connection'), null);
  assert.match(document.querySelector('[data-musixmatch-alert]').textContent, /collega Musixmatch/);
  input('#musixmatch-search [name="title"]', 'Ricerca da conservare');
  await click('[data-action="show-musixmatch-connection"]');
  assert.equal(document.querySelector('#add-song-search').hidden, true);
  assert.ok(document.querySelector('[data-action="connect-musixmatch"]'));
  await click('[data-action="install-musixmatch"]');
  assert.match(document.querySelector('.extension-install').textContent, /vocalsheet-musixmatch/);
  await click('[data-action="return-to-search"]');
  assert.equal(document.querySelector('#musixmatch-search [name="title"]').value, 'Ricerca da conservare');
  assert.equal(document.querySelector('.musixmatch-connection'), null);
  extensionResponse = () => ({ok:true,data:{installed:true,tabOpen:true,needsLogin:true}});
  win.dispatchEvent(new win.Event('focus'));
  await settled();
  assert.match(document.querySelector('[data-musixmatch-alert]').textContent, /Completa il login/);
  await click('[data-action="close-modal"]');

  extensionResponse = message => {
    const data = message.action === 'SEARCH'
      ? {tracks:[{id:'mxm-42',trackId:42,lyricsPath:'/lyrics/21/84',title:'Brano online',artist:'Artista online',album:'Album online',lyrics:'',source:'musixmatch',shareUrl:'https://www.musixmatch.com/lyrics/21/84'}]}
      : message.action === 'LYRICS' ? {lyrics:'Prima riga\n\nSeconda riga è così',copyright:'© Autore',partial:false}
      : {installed:true,tabOpen:true};
    return {ok:true,data};
  };
  await click('[data-action="add-song"]');
  await click('[data-source="musixmatch"]');
  assert.doesNotMatch(document.querySelector('#add-song-content').textContent,/MUSIXMATCH_API_KEY/);
  assert.equal(document.querySelector('[data-musixmatch-alert]').hidden, true);
  assert.equal(document.querySelector('.musixmatch-connection'), null);
  input('#musixmatch-search [name="title"]','Brano online');
  input('#musixmatch-search [name="artist"]','Artista online');
  await submit('#musixmatch-search');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(document.querySelectorAll('.search-result').length,1);
  const connectedResponse = extensionResponse;
  extensionResponse = () => ({ok:true,data:{installed:true,tabOpen:true,needsLogin:true}});
  win.dispatchEvent(new win.Event('focus'));
  await settled();
  await click('[data-musixmatch-alert] button');
  await click('[data-action="return-to-search"]');
  assert.equal(document.querySelectorAll('.search-result').length, 1);
  assert.equal(document.querySelector('#musixmatch-search [name="artist"]').value, 'Artista online');
  extensionResponse = connectedResponse;
  await click('[data-action="add-result"][data-id="mxm-42"]');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(extensionMessages.find(message => message.action === 'LYRICS').payload.path,'/lyrics/21/84');
  assert.deepEqual(extensionMessages.find(message => message.action === 'SEARCH').payload,{title:'Brano online',artist:'Artista online'});
  const imported = saved().songs.find(song => song.id === 'mxm-42');
  assert.equal(imported.lyrics,'Prima riga\n\nSeconda riga è così');
  assert.equal(imported.copyright,'© Autore');
  assert.ok(saved().setlists.at(-1).songIds.includes('mxm-42'));
  await click('[data-action="close-modal"]');

  // Reload the saved workspace: personal songs and setlists must survive startup.
  const requestsBeforeSync = extensionMessages.filter(message => message.action === 'LYRICS').length;
  await click('[data-action="song-menu"][data-id="mxm-42"]');
  await click('[data-action="sync-musixmatch"]');
  assert.equal(extensionMessages.filter(message => message.action === 'LYRICS').length, requestsBeforeSync);
  assert.match(document.querySelector('.modal').textContent, /anche se modificati a mano/);
  await click('[data-action="close-modal"]');
  assert.equal(saved().songs.find(song => song.id === 'mxm-42').lyrics, imported.lyrics);
  extensionResponse = message => message.action === 'LYRICS'
    ? { ok: true, data: { lyrics: 'Testo aggiornato 🌟', copyright: '© Nuovo', partial: false, track: { trackId: 42, title: 'Titolo nuovo', album: 'Album nuovo' } } }
    : { ok: true, data: { installed: true, tabOpen: true } };
  await click('[data-action="song-menu"][data-id="mxm-42"]');
  await click('[data-action="sync-musixmatch"]');
  await click('#confirm-sync');
  assert.equal(saved().songs.find(song => song.id === 'mxm-42').lyrics, 'Testo aggiornato 🌟');
  assert.equal(saved().songs.find(song => song.id === 'mxm-42').title, 'Titolo nuovo');
  extensionResponse = message => message.action === 'LYRICS'
    ? { ok: false, error: { code: 'LYRICS_UNAVAILABLE', message: 'Testo non disponibile' } }
    : { ok: true, data: { installed: true, tabOpen: true } };
  await click('[data-action="song-menu"][data-id="mxm-42"]');
  await click('[data-action="sync-musixmatch"]');
  await click('#confirm-sync');
  assert.match(document.querySelector('#sync-feedback').textContent, /Testo non disponibile/);
  assert.equal(saved().songs.find(song => song.id === 'mxm-42').lyrics, 'Testo aggiornato 🌟');
  await click('[data-action="close-modal"]');
  extensionResponse = message => message.action === 'SEARCH'
    ? { ok: true, data: { tracks: [{ ...imported, id: 'mxm-43', trackId: 43, lyrics: '', lyricsPath: '/lyrics/21/85' }] } }
    : message.action === 'LYRICS' ? { ok: false, error: { code: 'LYRICS_UNAVAILABLE', message: 'Testo non disponibile' } }
    : { ok: true, data: { installed: true, tabOpen: true } };
  await click('[data-action="add-song"]');
  await click('[data-source="musixmatch"]');
  input('#musixmatch-search [name="title"]', 'Altro brano');
  await submit('#musixmatch-search');
  await click('[data-action="add-result"][data-id="mxm-43"]');
  assert.equal(saved().songs.some(song => song.id === 'mxm-43'), false);
  assert.match(document.querySelector('.lyrics-import-error').textContent, /Testo non disponibile/);
  await click('[data-action="add-without-lyrics"][data-id="mxm-43"]');
  assert.equal(saved().songs.find(song => song.id === 'mxm-43').lyrics, '');
  assert.equal(saved().songs.find(song => song.id === 'mxm-43').source, 'musixmatch');
  await click('[data-action="close-modal"]');
  const beforeReload = saved();
  assert.deepEqual((await session.request('/workspace')).data.workspace, beforeReload);
  assert.equal(document.querySelector('h1').textContent, 'Concerto di prova');
  assert.equal(document.querySelectorAll('.song-card').length, 4);
  assert.deepEqual(saved(), beforeReload);
  // The editor remains intact after a stale revision; no false save or overwrite.
  const outsider = apiSession(backend.origin); await outsider.login(); await outsider.request('/workspace');
  await outsider.request('/settings', { method: 'PATCH', body: { settings: { ...saved().settings, theme: 'light' } } });
  await click('[data-action="song-menu"][data-id="' + secondSong.id + '"]');
  await click('[data-action="edit-song"][data-id="' + secondSong.id + '"]');
  input('#song-form [name="lyrics"]', 'Input da conservare dopo conflitto');
  await submit('#song-form');
  assert.equal(document.querySelector('#song-form [name="lyrics"]').value, 'Input da conservare dopo conflitto');
  assert.match(document.querySelector('#save-banner').textContent, /altra scheda/);
  assert.notEqual(saved().songs.find(song => song.id === secondSong.id).lyrics, 'Input da conservare dopo conflitto');

});
