import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { attachBackend, login } from './backend.mjs';
import { lyrics, path, prepare, source, timing, upload } from '../helpers/karaoke.mjs';
import { wav } from '../helpers/audio.mjs';
import { timingProposal } from '../../src/karaoke.js';
import { parseTiming } from '../../server/lyrics/timing.mjs';
import { createLyricsSearch } from '../../server/lyrics/index.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('sincronizzazione guidata, ritorno tra i passaggi e bozza conservata senza nuove richieste', async ({ page, context }) => {
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    calls.push(url.search);
    return Response.json([{ id: 21, trackName: 'Luna', artistName: 'Isole', instrumental: false, syncedLyrics: source }]);
  } }) });
  try {
    const client = await prepare(backend);
    const song = { id: 'luna', title: 'Luna', artist: 'Isole', lyrics: lyrics + '\nAltri versi'.repeat(50) };
    expect((await client.request('/songs', { method: 'POST', body: song })).status).toBe(200);
    expect(await upload(backend, client, '/songs/luna/audio/original', wav(5))).toBe(200);
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="edit-song"][data-id="luna"]').click();
    const trigger = page.locator('[data-action="song-timing"]');
    const box = await trigger.boundingBox();
    expect(box.x).toBe((await page.locator('#song-form [name=title]').boundingBox()).x);
    expect(box.y).toBe((await page.locator('[data-action="search-lyrics"]').boundingBox()).y);
    await page.setViewportSize({ width: 360, height: 740 });
    const draft = page.locator('#song-form [name=lyrics]');
    await draft.fill('Parole in bozza');
    await trigger.press('Enter');
    const step = page.getByRole('list', { name: 'Passaggi della sincronizzazione' }).locator('[aria-current=step]');
    const back = page.getByRole('button', { name: 'Torna alla modifica' });
    await expect(step).toContainText('Brano');
    await expect(back.locator('svg')).toBeVisible();
    await expect(page.locator('.timing-files .lyrics-text')).toBeHidden();
    const search = page.locator('[data-online]');
    await search.press('Enter');
    await expect(step).toContainText('Versione');
    expect(calls).toEqual([]);
    await page.getByRole('searchbox', { name: 'Titolo, artista o album' }).press('Enter');
    const preview = page.getByRole('button', { name: /Confronta tempi 1/ });
    await preview.press('Enter');
    await expect(step).toContainText('Verifica');
    await expect(page.locator('.timing-rows')).toBeHidden();
    await expect(page.locator('.timing-player')).toBeInViewport();
    await page.locator('[data-offset]').fill('120');
    await page.getByRole('button', { name: 'Torna ai risultati' }).press('Enter');
    await expect(preview).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();
    await search.press('Enter');
    await preview.press('Enter');
    await expect(page.locator('[data-offset]')).toHaveValue('120');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Torna al brano' }).press('Enter');
    await back.press('Enter');
    await expect(trigger).toBeFocused();
    await expect(trigger.locator('svg')).toBeVisible();
    await expect(draft).toHaveValue('Parole in bozza');
    expect(calls).toEqual(['?q=Luna+-+Isole']);
    expect(readWorkspace(backend.db, backend.admin.id).songs.find(s => s.id === song.id)).toMatchObject(song);
  } finally { await backend.close(); }
});

test('Misty, ricerca breve e accesso esplicito alla versione LRCLIB importata fuori elenco', async ({ page, context }) => {
  const calls = [];
  const song = { title: 'Misty', artist: 'Sarah Vaughan', album: 'Vaughan And Violins',
    lyricsOrigin: { source: 'lrclib', externalId: '37' } };
  const track = { id: 37, trackName: song.title, artistName: song.artist, albumName: song.album,
    duration: 5, instrumental: false, syncedLyrics: source };
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({
    now: () => calls.length * 1500,
    fetchImpl: async url => {
      calls.push(url.pathname + url.search);
      if (url.pathname === '/api/get/37') return Response.json(track);
      return Response.json([{ ...track, id: 42, duration: 200 }, { ...track, id: 43 }]);
    },
  }) });
  try {
    const client = await prepare(backend);
    expect((await client.request(path, { method: 'PATCH', body: song })).status).toBe(200);
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="edit-song"]').click();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.locator('[data-action="song-timing"]').press('Enter');
    await page.locator('[data-online]').press('Enter');
    const field = page.locator('#lyrics-search input');
    const lookup = page.getByRole('button', { name: /Cerca la versione importata · ID 37/ });
    const select = page.getByLabel('Fonte dei tempi');
    await expect(field).toHaveValue('Misty - Sarah Vaughan');
    await select.selectOption('qq');
    await expect(lookup).toBeHidden();
    await expect(field).toHaveValue('Misty - Sarah Vaughan - Vaughan And Violins');
    await select.selectOption('lrclib');
    expect(calls).toEqual([]);
    await field.press('Enter');
    const rows = page.locator('.lyrics-results article');
    await expect(rows.first()).toContainText('LRCLIB · 43');
    await expect(rows).toHaveCount(2);
    await lookup.press('Enter');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('37 · Versione importata');
    await expect(page.locator('[data-preview]')).toBeFocused();
    expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-jump]')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-preview]')).toBeFocused();
    expect(calls).toEqual(['/api/search?q=Misty+-+Sarah+Vaughan', '/api/get/37']);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].timing).toBeUndefined();
  } finally { await backend.close(); }
});

test('tempi online, ascolto, bozza, riapertura, LRC, conferma superata in due schede', async ({ page, context }) => {
  const urls = [];
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    urls.push(url.search);
    return Response.json([{ id: 21, trackName: 'Riva', artistName: 'Isole', instrumental: false, syncedLyrics: source }]);
  } }) });
  try {
    await prepare(backend);
    const saved = () => readWorkspace(backend.db, backend.admin.id).songs[0];
    const open = async tab => {
      await tab.locator('[data-action="view-library"]').click();
      await tab.locator('[data-action="edit-song"]').click();
    };
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await open(page);
    await page.setViewportSize({ width: 360, height: 740 });
    const text = page.locator('#song-form [name=lyrics]');
    await text.fill('Bozza non inviata');
    const panel = page.locator('[data-action="song-timing"]');
    await panel.press('Enter');
    await page.locator('[data-online]').press('Enter');
    await page.locator('#lyrics-search [name=q]').press('Enter');
    await page.locator('[data-preview]').press('Enter');
    await expect(page.locator('.timing-rows')).toContainText('L’estate');
    await expect(page.locator('.timing-row')).toHaveCount(3);
    expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.locator('[data-close]').click();
    expect(saved().timing).toBeUndefined();
    await page.locator('[data-preview]').click();
    const save = page.locator('[data-save]');
    await expect(save).toBeEnabled();
    const audio = page.locator('audio');
    await expect(audio).toHaveCount(1);
    await audio.evaluate(audio => { audio.muted = true; });
    const mini = page.getByRole('group', { name: 'Traccia con voce' });
    const seek = mini.getByRole('slider');
    await expect(seek).toHaveAttribute('aria-valuetext', '0:00 di 0:05');
    await seek.press('ArrowRight');
    await expect(seek).toHaveValue('0.1');
    await expect(audio).toHaveJSProperty('paused', true);
    await mini.getByRole('button', { name: 'Riproduci traccia con voce' }).press('Enter');
    await expect.poll(() => audio.evaluate(audio => audio.currentTime)).toBeGreaterThan(.2);
    await mini.getByRole('button', { name: 'Pausa' }).press('Enter');
    await expect(audio).toHaveJSProperty('paused', true);
    await seek.press('Home');
    await expect(audio).toHaveJSProperty('currentTime', 0);
    await page.getByText('Confronta verso per verso').press('Enter');
    await page.locator('[data-jump]').nth(1).press('Enter');
    await expect.poll(() => audio.evaluate(audio => audio.currentTime)).toBeGreaterThan(1.1);
    await mini.getByRole('button', { name: 'Pausa' }).click();
    await expect.poll(async () => Number(await seek.inputValue())).toBeGreaterThanOrEqual(1);
    await save.click();
    await expect(text).toHaveValue('Bozza non inviata');
    await expect(panel).toContainText('Parziale');
    expect(saved()).toMatchObject({ lyrics, copyright: 'Miei', lyricsOrigin: { source: 'qq' }, timing: { revision: 1 } });
    expect(urls).toEqual(['?q=Riva+-+Isole']);
    await page.setViewportSize({ width: 1280, height: 850 });
    await page.reload();
    await expect(page.locator('.paper-lyrics')).toContainText('L’estate');
    await expect(page.locator('.paper-lyrics')).not.toContainText('[00:');
    await open(page);
    await panel.click();
    const download = page.waitForEvent('download');
    await page.getByText('Esporta LRC · Originale').click();
    const file = await download;
    expect(await readFile(await file.path(), 'utf8')).toContain('[00:00.11]  L’estate 🌙');
    await page.keyboard.press('Escape');
    await text.fill('  ' + lyrics);
    await page.locator('#song-form [type=submit]').click();
    await expect(page.getByText('Eliminare la sincronizzazione?')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(text).toHaveValue('  ' + lyrics.replace('\r', ''));
    await page.locator('#song-form [type=submit]').click();
    const other = await context.newPage();
    await other.goto('/');
    const status = await other.evaluate(async path => {
      const current = await (await fetch('/api' + path)).json();
      const { csrf } = await (await fetch('/api/auth/me')).json();
      const { version, origin, lines, pauses } = current.document;
      return (await fetch('/api' + path, { method: 'PATCH', headers: { 'Content-Type': 'application/json',
        'X-CSRF-Token': csrf, 'If-Match': current.etag }, body: JSON.stringify({ expected: current.expected,
        content: { version, origin, lines, pauses, offsetMs: 42 } }) })).status;
    }, timing);
    expect(status).toBe(200);
    await page.getByText('Salva ed elimina sincronizzazione').click();
    await expect(page.locator('#modal-save-feedback')).toContainText('altra scheda');
    await expect(page.locator('.timing-panel')).toContainText('Ritardo 42 ms');
    await expect(text).toHaveValue('  ' + lyrics.replace('\r', ''));
    expect(saved().timing.revision).toBe(2);
    expect(saved().lyrics).toBe(lyrics);
    await other.reload();
    await open(other);
    await other.locator('#song-form [name=copyright]').fill('Nuovo credito');
    await other.locator('#song-form [type=submit]').click();
    await expect.poll(() => saved().copyright).toBe('Nuovo credito');
    expect(saved().lyrics).toBe(lyrics);
    expect(saved().timing.revision).toBe(2);
    await other.locator('[data-action="edit-song"]').click();
    await other.locator('#song-form [name=lyrics]').fill('Nuovo testo');
    await other.locator('#song-form [type=submit]').click();
    await other.getByText('Salva ed elimina sincronizzazione').click();
    await expect.poll(() => saved().lyrics).toBe('Nuovo testo');
    expect(saved().timing).toBeUndefined();
  } finally { await backend.close(); }
});

test('base senza originale, fogli e PDF leggono solo il testo, esito incerto della cancellazione', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    const get = async () => (await client.request(timing)).data;
    const take = await get();
    const content = timingProposal(lyrics, parseTiming({ source: 'lrclib', externalId: '44', status: 'available' }, source), 5000).content;
    expect((await client.request(timing, { method: 'POST', body: { expected: take.expected, content } })).status).toBe(200);
    expect(await upload(backend, client, path + '/audio/instrumental', wav(6))).toBe(200);
    const map = { version: 1, method: 'manual', status: 'verified', segments: [[[0, 100], [1500, 1600]]] };
    expect((await client.request(timing + '/map', { method: 'PUT', body: { expected: (await get()).expected, content: map } })).status).toBe(200);
    await client.request(path + '/audio/original', { method: 'DELETE' });
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await page.evaluate(() => {
      window.print = () => { window.printed = document.querySelector('#print-root .paper-lyrics').textContent; };
      const draw = CanvasRenderingContext2D.prototype.fillText;
      window.drawn = [];
      CanvasRenderingContext2D.prototype.fillText = function(...args) { window.drawn.push(args[0]); return draw.apply(this, args); };
    });
    await page.locator('[data-action="print"]').click();
    await page.locator('#export-submit').click();
    await expect.poll(() => page.evaluate(() => window.printed)).toContain('L’estate');
    expect(await page.evaluate(() => window.printed)).not.toContain('[00:');
    await page.locator('[data-action="export"]').click();
    const download = page.waitForEvent('download');
    await page.locator('#export-submit').click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
    const sheet = await page.evaluate(() => window.drawn.join(' '));
    expect(sheet).toContain('L’estate');
    expect(sheet).not.toContain('[00:');
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="edit-song"]').click();
    await page.locator('#song-form [name=lyrics]').fill('Bozza');
    await page.locator('[data-action="song-timing"]').click();
    await expect(page.locator('.timing-panel')).toContainText('Base · Personalizzata');
    await expect(page.locator('[data-online]')).toHaveCount(0);
    const lrc = page.waitForEvent('download');
    await page.getByText('Esporta LRC · Base · Parziale').click();
    expect(await readFile(await (await lrc).path(), 'utf8')).toBe('[00:00.21]  L’estate 🌙\n[00:01.10]Citta\u0300\n');
    await page.evaluate(() => {
      const send = window.fetch;
      window.writes = 0;
      window.fetch = async (url, options) => {
        const response = await send(url, options);
        if (url.endsWith('/timing') && options.method === 'DELETE') {
          window.writes++;
          throw new TypeError('Risposta persa');
        }
        return response;
      };
    });
    await page.locator('.timing-delete summary').click();
    await page.locator('[data-delete]').click();
    await expect(page.locator('[data-comparison]')).toContainText('Nessuna sincronizzazione salvata');
    await page.locator('#modal-save-feedback [data-action="retry-save"]').click();
    await expect(page.locator('#modal-save-feedback')).toContainText('modifiche più recenti');
    await expect(page.locator('#song-form [name=lyrics]')).toHaveValue('Bozza');
    expect(await page.evaluate(() => window.writes)).toBe(1);
    expect((await get()).document).toBeNull();
    expect((await get()).lyrics).toBe(lyrics);
  } finally { await backend.close(); }
});

test('Cerca testo conserva la sincronizzazione fino alla conferma anche con tempi della fonte malformati', async ({ page, context }) => {
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async () => Response.json([
    { id: 17, trackName: 'Riva', artistName: 'Isole', instrumental: false, plainLyrics: 'Testo nuovo', syncedLyrics: {} },
  ]) }) });
  try {
    const client = await prepare(backend);
    const get = async () => (await client.request(timing)).data;
    const content = timingProposal(lyrics, parseTiming({ source: 'lrclib', externalId: '44', status: 'available' }, source), 5000).content;
    expect((await client.request(timing, { method: 'POST', body: { expected: (await get()).expected, content } })).status).toBe(200);
    const initial = await get();
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="edit-song"]').click();
    await page.locator('#song-form [name=title]').fill('Riva live');
    await page.locator('[data-action="search-lyrics"]').click();
    await page.locator('#lyrics-search [name=q]').press('Enter');
    await page.locator('[data-preview]').click();
    await page.locator('[data-choose]').click();
    const submit = page.locator('#song-form [type=submit]');
    await submit.click();
    await page.locator('.timing-panel').getByRole('button', { name: 'Annulla' }).click();
    expect(await get()).toEqual(initial);
    await expect(page.locator('#song-form [name=lyrics]')).toHaveValue('Testo nuovo');
    await expect(page.locator('#song-form [name=title]')).toHaveValue('Riva live');
    await submit.click();
    await page.getByText('Salva ed elimina sincronizzazione').click();
    await expect(page.locator('#song-form')).toHaveCount(0);
    const [song] = readWorkspace(backend.db, backend.admin.id).songs;
    expect(song).toMatchObject({ title: 'Riva live', lyrics: 'Testo nuovo', copyright: 'Miei',
      lyricsOrigin: { source: 'lrclib', externalId: '17' }, audio: { original: { id: initial.expected.original.id } } });
    expect((await get()).document).toBeNull();
  } finally { await backend.close(); }
});
