import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { lyrics, prepare, source, timing, upload } from '../helpers/karaoke.mjs';
import { timingProposal } from '../../src/karaoke.js';
import { parseTiming } from '../../server/lyrics/timing.mjs';
import { wav } from '../helpers/audio.mjs';
import { createLyricsSearch } from '../../server/lyrics/index.mjs';
import { readTiming } from '../../server/karaoke.mjs';
import { readWorkspace } from '../../server/db.mjs';
import { savedVerses } from '../../src/karaoke-alignment.js';
import { emptyLine } from '../../src/karaoke-session.js';

const manual = '/songs/manual';
const text = '[Intro]\n\n  È qui 🌙\nAncora qui';
const open = async page => {
  await page.locator('[data-action="karaoke"]').press('Enter');
  await expect(page.locator('[data-manual]')).toBeVisible();
  await page.locator('audio').evaluate(audio => { audio.muted = true; });
};
const setTime = async (page, ms) => {
  await page.waitForFunction(() => document.querySelector('audio').readyState >= 1);
  await page.locator('audio').evaluate((audio, ms) => { audio.pause(); audio.currentTime = ms / 1000; }, ms);
  await page.waitForFunction(() => !document.querySelector('audio').seeking);
};
const play = async page => {
  await page.locator('.audio-player-toggle').click();
  await page.waitForFunction(() => !document.querySelector('audio').paused);
};

async function songWithWords(backend, { adapted = true } = {}) {
  const client = await prepare(backend);
  const lyrics = 'Sento il mare cambiare colore\nResta con me, ancora un po’\nSento il mare cambiare colore\nLa città si sveglia';
  const lines = savedVerses(lyrics).map(emptyLine);
  const [a, b, c, d] = lines;
  Object.assign(a, { start: 200, end: 5300, words: [
    { from: 0, to: 5, start: 200, end: 700 },
    { from: 6, to: 8, start: 710, end: 930 },
    { from: 9, to: 13, start: 930, end: 1510 },
    { from: 14, to: 22, start: 1550, end: 4150, corrected: true },
  ] });
  Object.assign(b, { start: 5500, end: 8500 });
  Object.assign(c, { start: 10000, end: 13500 });
  Object.assign(d, { start: 13600, end: null });
  const content = { version: 1, origin: { source: 'manual', externalId: null },
    offsetMs: 100, lines, pauses: [{ start: 8500, end: 9900 }] };
  expect((await client.request('/songs/fixture', { method: 'PATCH', body: { lyrics } })).status).toBe(200);
  expect(await upload(backend, client, '/songs/fixture/audio/original', wav(17))).toBe(200);
  expect(await upload(backend, client, '/songs/fixture/audio/instrumental', wav(adapted ? 19 : 16.92))).toBe(200);
  const get = () => readTiming(backend.db, backend.admin.id, 'fixture');
  expect((await client.request(timing, { method: 'POST', body: { expected: get().expected, content } })).status).toBe(200);
  if (!adapted) return get;
  const map = { version: 1, method: 'manual', status: 'verified', segments: [[[0, 500], [16000, 18500]]] };
  expect((await client.request(timing + '/map', { method: 'PUT', body: { expected: get().expected, content: map } })).status).toBe(200);
  return get;
}

test('base immediata nelle tre modalità, cambio in pausa e in ascolto e correzioni condivise', async ({ context, page }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const get = await songWithWords(backend, { adapted: false });
    const before = get();
    const writes = [];
    page.on('request', request => {
      if (request.url().includes(timing) && request.method() !== 'GET') writes.push(request.method());
    });
    await page.goto('/'); await login(page); await open(page);
    const version = page.getByLabel('Versione audio');
    const mode = page.getByLabel('Modalità di canto');
    const audio = page.locator('audio');
    const position = () => audio.evaluate(a => a.currentTime);
    const word = page.locator('[data-cues] mark');
    const gap = page.locator('[data-gap]');
    await expect(page.locator('.karaoke')).not.toContainText(/da verificare|personalizzata/i);
    await setTime(page, 2950);
    for (const role of ['instrumental', 'original', 'instrumental']) {
      await version.selectOption(role);
      await expect.poll(position).toBeCloseTo(2.95, 3);
      await expect(audio).toHaveJSProperty('paused', true);
      await expect(word).toHaveText('cambiare');
      expect(await word.evaluate(node => parseFloat(node.style.getPropertyValue('--sweep')))).toBeCloseTo(50, 1);
      await expect(gap).toBeEmpty();
    }
    await setTime(page, 4700);
    await expect(word).toHaveText('colore');
    await expect(page.locator('[data-guide]')).toContainText('stimata');
    await mode.selectOption('lines');
    await expect(page.locator('.singing')).toContainText('Sento');
    await expect(word).toHaveCount(0);
    await mode.selectOption('precise');
    await expect(word).toHaveCount(0);
    await page.locator('[data-cues] button').nth(1).press('Enter');
    await expect.poll(position).toBeCloseTo(5.6, 3);
    await page.locator('[data-full]').click();
    await page.locator('[data-full-text] [data-verse-start]').first().click();
    await expect.poll(position).toBeCloseTo(.3, 3);
    await page.locator('[data-full]').click();
    await setTime(page, 1900);
    await play(page);
    for (const role of ['original', 'instrumental']) {
      const start = await position();
      await version.selectOption(role);
      await expect(audio).toHaveJSProperty('paused', false);
      await expect.poll(position).toBeGreaterThan(start);
      await expect(word).toHaveText('cambiare');
      await expect(gap).toBeEmpty();
    }
    await setTime(page, 2950);
    await page.screenshot({ path: testInfo.outputPath('base-automatica.png') });
    expect(get()).toEqual(before);
    expect(writes).toEqual([]);
    await page.locator('[data-manual]').click();
    await page.locator('summary').filter({ hasText: 'Ritardo e spostamento' }).click();
    await fill(page, '[data-offset]', 1100);
    await save(page);
    await version.selectOption('instrumental');
    await setTime(page, 1300);
    await expect(word).toHaveText('Sento');
    expect(writes).toEqual(['PATCH']);
    expect(get().map).toBeNull();
    expect(get().expected.mapRevision).toBe(before.expected.mapRevision);
  } finally { await context.close(); await backend.close(); }
});

test('cambio immediato prima della lettura dei tempi e salto a un verso mentre si carica la base', async ({ context, page }) => {
  const backend = await attachBackend(context);
  try {
    const get = await songWithWords(backend, { adapted: false });
    await page.goto('/'); await login(page); await open(page);
    await setTime(page, 2950);
    await page.keyboard.press('Escape');
    const detail = Promise.withResolvers(), media = Promise.withResolvers();
    await context.route('**/api' + timing, async route => { await detail.promise; await route.fallback(); });
    await context.route('**/api/audio/' + get().expected.instrumental.id, async route => { await media.promise; await route.fallback(); });
    await page.locator('[data-action="karaoke"]').press('Enter');
    await page.getByLabel('Versione audio').selectOption('instrumental');
    detail.resolve();
    await expect(page.locator('[data-cues] mark')).toHaveText('cambiare');
    await page.locator('[data-cues] button').nth(1).press('Enter');
    media.resolve();
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeCloseTo(5.6, 3);
    await expect(page.locator('audio')).toHaveJSProperty('paused', true);
    await expect(page.locator('[data-gap]')).toBeEmpty();
    expect(get().map).toBeNull();
  } finally { await context.close(); await backend.close(); }
});

test('ripristino da tastiera elimina solo la mappa e riattiva subito i tempi originali', async ({ context, page }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const get = await songWithWords(backend);
    const before = get();
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/'); await login(page); await open(page);
    const adapt = page.getByRole('button', { name: 'Regola sincronizzazione base', exact: true });
    const reset = page.getByRole('button', { name: 'Ripristina sincronizzazione originale' });
    const version = page.getByLabel('Versione audio');
    const position = () => page.locator('audio').evaluate(a => a.currentTime);
    await expect(adapt).toHaveAccessibleDescription('Personalizzata');
    await setTime(page, 2950);
    await version.selectOption('instrumental');
    await expect.poll(position).toBeCloseTo(3.81875, 3);
    await adapt.press('Enter');
    await expect(page.locator('[data-problem]')).toBeEmpty();
    await page.screenshot({ path: testInfo.outputPath('regola-base.png') });
    page.once('dialog', dialog => dialog.dismiss());
    await reset.press('Enter');
    expect(get()).toEqual(before);
    page.once('dialog', dialog => dialog.accept());
    await reset.press('Enter');
    await expect(adapt).toHaveAccessibleDescription('');
    await expect(version).toHaveValue('instrumental');
    await expect.poll(position).toBeCloseTo(3.81875, 3);
    await page.locator('[data-cues] button').first().press('Enter');
    await expect.poll(position).toBeCloseTo(.3, 3);
    await expect(page.locator('[data-cues] mark')).toHaveText('Sento');
    expect(get()).toEqual({ ...before, map: null, expected: { ...before.expected, mapRevision: before.expected.mapRevision + 1 } });
    await page.reload(); await open(page);
    await setTime(page, 2950);
    await version.selectOption('instrumental');
    await expect.poll(position).toBeCloseTo(2.95, 3);
    await expect(page.locator('[data-cues] mark')).toHaveText('cambiare');
    await adapt.click();
    await expect(reset).toHaveCount(0);
    await expect(page.locator('[data-problem]')).toBeEmpty();
  } finally { await context.close(); await backend.close(); }
});

test('colore sul tempo del player, pausa, latenza, base, ritorno e preferenza privata', async ({ context, page }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const get = await songWithWords(backend);
    const before = get();
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await open(page);
    const select = page.getByLabel('Modalità di canto');
    const audio = page.locator('audio');
    const word = page.locator('[data-cues] mark');
    const guide = page.locator('[data-guide]');
    const sweep = () => word.evaluate(node => parseFloat(node.style.getPropertyValue('--sweep')));
    await expect(select).toHaveValue('auto');
    await setTime(page, 2300);
    await expect(word).toHaveText('cambiare');
    await expect(word.locator('span')).toHaveCSS('background-image', /linear-gradient/);
    await expect(guide).toContainText('corretti');
    expect(await sweep()).toBeCloseTo(25, 1);
    await expect(page.locator('.k-sung')).toHaveCount(3);
    await checkContrast(page);
    await page.locator('.k-listening').click();
    await fill(page, '[data-latency]', 200);
    await page.locator('.k-listening').click();
    await play(page);
    await page.waitForFunction(() => document.querySelector('audio').currentTime >= 2.6);
    const sample = await page.evaluate(async () => {
      const button = document.querySelector('[data-cues] button');
      const current = button.querySelector('mark');
      const audio = document.querySelector('audio');
      const frames = [];
      for (let i = 0; i < 10; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const progress = parseFloat(current.style.getPropertyValue('--sweep')) / 100;
        frames.push({ progress, error: Math.abs(progress * 2600 + 1850 - audio.currentTime * 1000),
          top: current.offsetTop, stable: current.isConnected && button.isConnected });
      }
      return frames;
    });
    expect(sample.at(-1).progress).toBeGreaterThan(sample[0].progress);
    expect(sample.every(f => f.stable && f.top === sample[0].top && f.error < 90)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('progress.png') });
    await audio.evaluate(a => a.pause());
    const paused = await sweep();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await sweep()).toBe(paused);
    await setTime(page, 2950);
    await page.getByLabel('Versione audio').selectOption('instrumental');
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(3.81875, 2);
    await expect.poll(sweep).toBeCloseTo(50, 1);
    await page.getByLabel('Versione audio').selectOption('original');
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(2.95, 2);
    await setTime(page, 4700);
    await expect(word).toHaveText('colore');
    await expect(guide).toContainText('stimata');
    await setTime(page, 9200);
    await expect(word).toHaveCount(0);
    await setTime(page, 10100);
    await expect(word).toHaveText('Sento');
    await expect(guide).toContainText('stimata');
    await setTime(page, 310);
    await expect(guide).toContainText('salvati');
    await expect(page.locator('.k-sung')).toHaveCount(0);
    await setTime(page, 4700);
    await select.press('ArrowUp');
    await expect(select).toHaveValue('precise');
    await expect(word).toHaveCount(0);
    await select.press('ArrowUp');
    await expect(select).toHaveValue('lines');
    await setTime(page, 2300);
    await expect(page.locator('.singing')).toContainText('Sento');
    await expect(word).toHaveCount(0);
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.karaokeMode).toBe('lines');
    await page.reload(); await open(page);
    await expect(select).toHaveValue('lines');
    await setTime(page, 1750);
    await play(page);
    await select.selectOption('auto');
    await expect(word).toHaveText('cambiare');
    await expect(audio).toHaveJSProperty('paused', false);
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.karaokeMode).toBe('auto');
    expect(readWorkspace(backend.db, backend.ordinary.id).settings.karaokeMode).toBeUndefined();
    expect(get().document).toEqual(before.document);
    expect(get().map).toEqual(before.map);
  } finally { await backend.close(); }
});

test('canto su tablet, telefono e schermo intero, con e senza movimento', async ({ context, page }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    await songWithWords(backend);
    await context.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/'); await login(page); await open(page);
    await setTime(page, 2950);
    await checkContrast(page);
    const mark = page.locator('[data-cues] mark');
    await expect(mark).toHaveText('cambiare');
    await page.screenshot({ path: testInfo.outputPath('tablet.png') });
    const full = page.locator('[data-expand]');
    await full.press('Enter');
    await expect(full).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-manual]')).toBeHidden();
    await page.waitForFunction(() => Boolean(document.fullscreenElement) || !document.fullscreenEnabled);
    await page.screenshot({ path: testInfo.outputPath('fullscreen.png') });
    await full.press('Enter');
    await expect(full).toHaveAttribute('aria-pressed', 'false');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 640 });
    await setTime(page, 4990);
    await expect(mark).toHaveText('colore');
    await expect(mark.locator('span')).toHaveCSS('background-image', 'none');
    await play(page);
    await expect(mark).toHaveText('Resta');
    await expect(page.locator('[data-guide]')).toContainText('stimata');
    expect(await page.locator('.karaoke').evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('mobile.png') });
    await setTime(page, 3450);
    for (const [width, height] of [[320, 568], [720, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const stage = page.locator('.k-stage');
      await expect(mark).toBeInViewport();
      await expect(page.locator('[data-manual]')).toBeInViewport({ ratio: 1 });
      expect(await stage.evaluate(el => el.scrollWidth <= el.clientWidth && el.parentElement.scrollWidth <= el.parentElement.clientWidth)).toBe(true);
    }
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'no-preference' });
    await expect(mark).toHaveCSS('text-decoration-style', 'double');
    await expect(mark.locator('span')).toHaveCSS('background-image', 'none');
  } finally { await backend.close(); }
});
const first = '[data-verse][data-edge="start"]';
const last = '[data-verse][data-edge="end"]';
async function checkContrast(page) {
  const ratios = await page.locator('.singing').evaluate(line => {
    const luminance = color => color.match(/\d+/g).slice(0, 3).map(v => Number(v) / 255)
      .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    const ratio = (element, surface = element) => {
      const a = luminance(getComputedStyle(element).color);
      const b = luminance(getComputedStyle(surface).backgroundColor);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    };
    const stage = line.closest('.k-stage');
    const mark = line.querySelector('mark');
    const sung = line.querySelector('.k-sung');
    const ratios = [ratio(line, stage), ratio(mark), ratio(line.nextElementSibling, stage)];
    if (sung) ratios.push(ratio(sung, stage), ratio(sung, mark));
    return ratios;
  });
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
}
const fill = async (page, selector, ms) => page.locator(selector).fill(String(ms));
const save = async page => {
  await page.locator('.karaoke [data-save]').click();
  await expect(page.locator('[data-manual]')).toBeVisible();
};

async function addSong(backend, client) {
  expect((await client.request('/songs', { method: 'POST', body: { id: 'manual', title: 'Ritorno', artist: 'Isole',
    lyrics: text, setlistId: 'prima' } })).status).toBe(200);
  expect(await upload(backend, client, manual + '/audio/original', wav(8))).toBe(200);
  expect(await upload(backend, client, manual + '/audio/instrumental', wav(9))).toBe(200);
  expect((await client.request('/setlists/prima/items/manual', { method: 'PATCH', body: { pitchSemitones: 2 } })).status).toBe(200);
  await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'prima', selectedSongId: 'fixture' } });
}

test('salto dal testo, versi ripetuti senza fine e ritardo salvato, in pausa e durante il canto', async ({ context, page }) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    const { expected } = (await client.request(timing)).data;
    const raw = parseTiming({ source: 'lrclib', externalId: '44', status: 'available' }, source);
    const { content } = timingProposal(lyrics, raw, expected.original.durationMs);
    content.offsetMs = 120;
    expect((await client.request(timing, { method: 'POST', body: { expected, content } })).status).toBe(200);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/'); await login(page); await open(page);
    await page.getByLabel('Modalità di canto').selectOption('precise');
    const audio = page.locator('audio');
    const position = () => audio.evaluate(a => a.currentTime);
    const cues = page.locator('[data-cues]').getByRole('button');
    await expect(cues).toHaveCount(3);
    await cues.nth(1).click();
    await expect.poll(position).toBeCloseTo(1.12, 2);
    await expect(audio).toHaveJSProperty('paused', true);
    await expect(cues.first()).toBeFocused();
    await cues.nth(1).press('Enter');
    await expect.poll(position).toBeCloseTo(2.42, 2);
    await expect(cues).toHaveCount(1);
    await page.locator('[data-full]').click();
    const full = page.locator('[data-full-text]');
    await full.getByRole('button', { name: /L’estate/ }).click();
    await expect.poll(position).toBeCloseTo(.225, 2);
    await expect(audio).toHaveJSProperty('paused', true);
    await full.locator('[data-listen]').first().click();
    await expect(audio).toHaveJSProperty('paused', false);
    await page.locator('[data-full]').click();
    await cues.last().click();
    await expect.poll(position).toBeGreaterThanOrEqual(2.42);
    await expect(audio).toHaveJSProperty('paused', false);
    await expect(page.locator('.singing')).toHaveCount(0);
    expect(readTiming(backend.db, backend.admin.id, 'fixture').document.revision).toBe(1);
  } finally { await backend.close(); }
});

test('Lyricsfile, anteprima da tastiera, salvataggio e ripristino offline con base mappata', async ({ context, page }, testInfo) => {
  const calls = [];
  const lyrics = 'È qui, qui!\nAncora';
  const track = { id: 21, trackName: 'Riva', artistName: 'Isole', duration: 5, instrumental: false,
    plainLyrics: lyrics, syncedLyrics: '[00:00.20]È qui qui\n[00:03.80]Ancora' };
  const lyricsfile = [
    "version: '1.0'",
    'lines:',
    '- text: È qui qui',
    '  start_ms: 100',
    '  end_ms: 2600',
    '  words:',
    "  - {text: 'È ', start_ms: 100}",
    "  - {text: 'qui ', start_ms: 1100, end_ms: 1600}",
    '  - {text: qui, start_ms: 1900}',
    "- {text: '', start_ms: 2600, end_ms: 3700}",
    '- {text: Ancora, start_ms: 3700, end_ms: 4600, words: [{text: Ancora, start_ms: 3700}]}',
  ].join('\n');
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    calls.push(url.search);
    return Response.json([track, { ...track, id: 22, lyricsfile, hasWordSync: true },
      { ...track, id: 23, syncedLyrics: null }]);
  } }) });
  try {
    const client = await prepare(backend);
    expect((await client.request('/songs/fixture', { method: 'PATCH', body: { lyrics } })).status).toBe(200);
    expect(await upload(backend, client, '/songs/fixture/audio/instrumental', wav(6))).toBe(200);
    const get = () => readTiming(backend.db, backend.admin.id, 'fixture');
    const raw = parseTiming({ source: 'lrclib', externalId: '21', status: 'available' }, track.syncedLyrics);
    const { content } = timingProposal(lyrics, raw, 5000);
    const write = async (method, body, suffix = '') => client.request(timing + suffix,
      { method, body: { expected: get().expected, content: body } });
    expect((await write('POST', content)).status).toBe(200);
    content.lines[0].end = 2100;
    expect((await write('PATCH', content)).status).toBe(200);
    expect((await write('PUT', { version: 1, method: 'manual', status: 'verified',
      segments: [[[0, 500], [5000, 5500]]] }, '/map')).status).toBe(200);
    const before = get();
    expect(before.document.lines[0].corrected).toBe(true);
    await context.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/'); await login(page); await open(page);
    await page.locator('[data-search]').press('Enter');
    await page.locator('#lyrics-search input').press('Enter');
    const rows = page.locator('.lyrics-results article');
    await expect(rows.first()).toContainText('Parola per parola');
    await expect(rows.first()).toContainText('Catalogo');
    await expect(rows.nth(1)).toContainText('Sincronizzazione parziale');
    await expect(rows.nth(2)).toContainText('Solo testo');
    await rows.first().getByRole('button').press('Enter');
    const preview = page.locator('.lyrics-preview');
    await preview.getByText('Dettagli dei tempi').press('Enter');
    await expect(preview.getByText('4/4 parole evidenziabili')).toBeVisible();
    await expect(preview).toContainText('Testo salvato');
    await expect(preview).toContainText('4/4 parole con attacco');
    await expect(preview).toContainText('correzioni precedenti');
    await preview.locator('[data-offset]').fill('150');
    await preview.locator('[data-alternate]').press('Enter');
    await expect(preview).toContainText('0/4 parole con attacco');
    await expect(preview.locator('[data-offset]')).toHaveValue('0');
    await preview.locator('[data-alternate]').press('Enter');
    await expect(preview.locator('[data-offset]')).toHaveValue('150');
    await preview.locator('[data-close]').press('Enter');
    expect(get()).toEqual(before);
    await rows.first().getByRole('button').press('Enter');
    await preview.locator('[data-offset]').fill('-2000');
    await preview.locator('[data-save]').press('Enter');
    await expect(preview.locator('[data-save-error]')).toContainText('fuori dalla durata');
    expect(get()).toEqual(before);
    await preview.locator('[data-offset]').fill('100');
    await expect(preview.locator('[data-save-error]')).toBeHidden();
    await preview.getByText('Confronta verso per verso').press('Enter');
    await preview.locator('[data-jump]').first().press('Enter');
    const mark = preview.locator('[data-preview-verse] mark');
    await expect(mark).toHaveText('È');
    await expect(mark).toHaveText('qui');
    await preview.locator('[data-toggle-audio]').press('Enter');
    await setTime(page, 1750);
    await expect(mark).toHaveCount(0);
    await setTime(page, 2200);
    await expect(mark).toHaveText('qui');
    await expect(preview.locator('[data-preview-verse]')).toHaveText('È qui, qui!');
    await preview.locator('[data-preview-verse]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('lyricsfile.png') });
    expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await preview.getByRole('button', { name: 'Sostituisci sincronizzazione' }).press('Enter');
    await expect(preview).toHaveCount(0);
    const saved = get();
    expect(saved.document).toMatchObject({ revision: 3, offsetMs: 100, origin: { source: 'lrclib', externalId: '22' } });
    expect(saved.document.lines[0].words.map(w => w.end)).toEqual([null, 1600, null]);
    expect(saved.map.segments).toEqual(before.map.segments);
    expect(saved.map.timingRevision).toBe(3);
    expect(saved.expected.original).toEqual(before.expected.original);
    expect(saved.expected.instrumental).toEqual(before.expected.instrumental);
    expect(saved.lyrics).toBe(lyrics);
    await context.route('**/api/lyrics/**', route => route.abort());
    const { workspace } = (await client.request('/workspace')).data;
    expect(workspace.songs[0]).toMatchObject({ copyright: 'Miei', lyricsOrigin: { source: 'qq' } });
    const archive = (await client.request('/backup/archive')).data;
    expect(await upload(backend, client, '/restore/archive', archive, true)).toBe(200);
    expect(get().document.lines).toEqual(saved.document.lines);
    await page.reload(); await open(page);
    const singing = page.locator('[data-cues] .singing mark');
    await setTime(page, 450);
    await expect(singing).toHaveText('È');
    await page.getByLabel('Versione audio').selectOption('instrumental');
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeCloseTo(.95, 2);
    await expect(singing).toHaveText('È');
    await setTime(page, 3500);
    await expect(page.locator('[data-cues] .singing')).toHaveCount(0);
    await page.locator('[data-verse-start]').first().press('Enter');
    await expect(singing).toHaveText('Ancora');
    await page.getByLabel('Versione audio').selectOption('original');
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeCloseTo(3.8, 2);
    await play(page);
    await expect(singing).toHaveText('Ancora');
    expect(calls).toEqual(['?q=Riva+-+Isole']);
  } finally { await backend.close(); }
});

test('SimpMusic da tastiera su mobile, annullamento, salvataggio e sostituzione senza ascolto', async ({ context, page }) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    const youtubeMusic = { id: 'YtFixture01', title: 'Riva', artist: 'Isole', album: 'Porto', duration: 5 };
    expect((await client.request('/songs/fixture', { method: 'PATCH', body: { youtubeMusic } })).status).toBe(200);
    const get = () => readTiming(backend.db, backend.admin.id, 'fixture').document;
    const requests = [];
    page.on('request', request => {
      if (request.url().includes('/api/lyrics/')) requests.push(request.postDataJSON());
    });
    await context.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/'); await login(page);
    await open(page);
    await page.locator('[data-search]').press('Enter');
    const select = page.getByLabel('Fonte dei tempi');
    await select.selectOption('simpmusic');
    await expect(page.getByRole('link', { name: /video associato/ })).toHaveAttribute('href', 'https://lyrics.simpmusic.org/#/video/YtFixture01');
    await expect(page.getByRole('link', { name: /Cerca titolo/ })).toHaveAttribute('href', 'https://lyrics.simpmusic.org/#/search?q=Riva+Isole');
    const paste = page.getByLabel('Incolla il testo sincronizzato di SimpMusic');
    const compare = page.getByRole('button', { name: 'Confronta tempi' });
    await paste.fill('Senza tempi');
    await select.selectOption('lrclib');
    await expect(paste).toBeHidden();
    await expect(page.locator('#lyrics-search input')).toHaveValue('Riva - Isole');
    await select.selectOption('simpmusic');
    expect(requests).toEqual([]);
    await compare.press('Enter');
    await expect(page.locator('.lyrics-message')).toContainText('formato LRC');
    await expect(paste).toBeFocused();
    const other = '[00:01.00]Verso di un altro brano';
    await paste.fill(other);
    await compare.press('Enter');
    await expect(page.locator('.lyrics-preview [data-save]')).toBeDisabled();
    await expect(page.locator('[data-save-error]')).toContainText('Nessun tempo utilizzabile');
    await page.keyboard.press('Escape');
    await paste.fill(source);
    expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await compare.press('Enter');
    await expect(page.locator('[data-jump]')).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(compare).toBeFocused();
    await expect(paste).toHaveValue(source);
    expect(get()).toBeNull();
    await compare.press('Enter');
    await expect(page.locator('.lyrics-preview input[type="checkbox"]')).toHaveCount(0);
    await expect(page.locator('.lyrics-preview [data-save]')).toBeEnabled();
    await page.locator('.lyrics-preview [data-save]').press('Enter');
    await expect(page.locator('[data-manual]')).toBeVisible();
    expect(get().origin).toEqual({ source: 'simpmusic', externalId: null });
    expect(get().lines.map(line => line.start)).toEqual([105, 1000, 2300]);
    await page.locator('[data-search]').press('Enter');
    await select.selectOption('simpmusic');
    await paste.fill(source);
    await compare.press('Enter');
    await expect(page.locator('.lyrics-preview')).toContainText('correzioni precedenti');
    const replace = page.getByRole('button', { name: 'Sostituisci sincronizzazione' });
    await page.locator('[data-offset]').fill('-500');
    await replace.press('Enter');
    await expect(page.locator('[data-save-error]')).toContainText('fuori dalla durata');
    expect(get().revision).toBe(1);
    await page.locator('[data-offset]').fill('120');
    await replace.press('Enter');
    await expect(page.locator('[data-manual]')).toBeVisible();
    expect(get()).toMatchObject({ revision: 2, offsetMs: 120 });
    expect(await page.locator('audio').evaluate(audio => audio.played.length)).toBe(0);
    expect(requests).toEqual(['Senza tempi', other, source, source, source].map(lrc => ({ source: 'simpmusic', lrc })));
  } finally { await backend.close(); }
});

test('due brani in scaletta, LRCLIB simulato e marcatura manuale, riapertura offline e base ripristinata', async ({ context, page }, testInfo) => {
  test.setTimeout(90000);
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    calls.push(url.search);
    return Response.json([{ id: 21, trackName: 'Riva', artistName: 'Isole', instrumental: false, syncedLyrics: source }]);
  } }) });
  try {
    const client = await prepare(backend);
    await addSong(backend, client);
    const get = id => readTiming(backend.db, backend.admin.id, id);
    const audio = page.locator('audio');
    const role = page.getByLabel('Versione audio');
    const active = page.locator('.karaoke .singing');
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await page.locator('.preview-canvas').press('+');
    await open(page);
    await expect(audio).toHaveCount(1);
    expect(calls).toEqual([]);
    await page.locator('[data-search]').click();
    await page.locator('#lyrics-search input').press('Enter');
    await page.locator('[data-preview]').click();
    await page.getByText('Confronta verso per verso').click();
    await page.locator('[data-jump]').first().click();
    await page.waitForFunction(() => document.querySelector('audio').currentTime > .2);
    await page.locator('[data-save]').click();
    await expect(page.locator('[data-manual]')).toBeVisible();
    await expect(audio).toHaveJSProperty('paused', true);
    await setTime(page, 400);
    await expect(active.locator('mark')).toHaveText('L’estate');
    await expect(page.locator('[data-guide]')).toHaveText('Parola stimata');
    await page.getByLabel('Modalità di canto').selectOption('precise');
    await expect(active).toHaveCount(0);
    await page.locator('[data-full]').click();
    await expect(page.locator('[data-listen]')).toHaveCount(3);
    await page.locator('[data-manual]').click();
    await expect(page.locator(first)).toHaveValue('105');
    for (const [i, end] of [800, 1700, 3300].entries()) {
      await page.locator('[data-row]').selectOption(String(i));
      await fill(page, last, end);
    }
    await save(page);
    expect(get('fixture').document.origin).toEqual({ source: 'lrclib', externalId: '21' });
    expect(get('fixture').document.lines.every(line => line.corrected)).toBe(true);
    await setTime(page, 700);
    await expect(active).toContainText('L’estate');
    await play(page);
    await page.locator('[data-next]').click();
    await expect(page.locator('[data-manual]')).toBeVisible();
    expect(await audio.evaluate(a => a.paused)).toBe(true);
    await expect(page.locator('.audio-player-pitch-value')).toHaveText('+2');
    await page.locator('[data-manual]').click();
    await setTime(page, 500);
    await page.locator('[data-marking]').press('Enter');
    await page.keyboard.press('Space');
    await expect(page.locator(first)).toHaveValue('500');
    await fill(page, last, 1400);
    await page.locator('[data-words] summary').click();
    const word = edge => page.locator('[data-group="words"][data-edge="' + edge + '"]').first();
    await word('start').fill('520');
    await word('end').fill('900');
    await page.locator('[data-repeat]').click();
    await expect(page.locator('[data-loop]')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 1);
    await page.waitForFunction(() => document.querySelector('audio').currentTime < .9);
    await page.locator('[data-row]').selectOption('1');
    await page.setViewportSize({ width: 360, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    await setTime(page, 6000);
    await page.locator('[data-start]').click();
    await setTime(page, 7400);
    await page.locator('[data-end]').click();
    await expect(page.locator(last)).toHaveValue('7400');
    await page.locator('[data-undo]').click();
    await expect(page.locator(last)).toHaveValue('');
    await page.locator('[data-redo]').click();
    await expect(page.locator(last)).toHaveValue('7400');
    await page.screenshot({ path: testInfo.outputPath('editor.png') });
    expect(await page.locator('.k-editor').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await save(page);
    expect(get('manual').document.origin.source).toBe('manual');
    await setTime(page, 520);
    await expect(active.locator('mark')).toHaveText('È');
    await active.locator('mark').click();
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(.5, 2);
    await setTime(page, 520);
    await checkContrast(page);
    expect(await page.locator('.karaoke').evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    await setTime(page, 900);
    await expect(active.locator('mark')).toHaveCount(0);
    await expect(active).toHaveCount(1);
    await setTime(page, 1400);
    await expect(active).toHaveCount(0);
    await setTime(page, 4200);
    await expect(active).toHaveCount(0);
    await setTime(page, 6000);
    await expect(active).toHaveText('Ancora qui');
    await play(page);
    await page.waitForFunction(() => document.querySelector('audio').ended);
    await expect(active).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="karaoke"]')).toBeFocused();
    await expect(page.locator('.paper-lyrics')).toContainText('L’estate');
    await expect(page.locator('[data-action="reset-paper"]')).toBeVisible();
    await page.locator('[data-action="stage"]').click();
    await expect(page.locator('.stage-controls')).toBeVisible();
    await page.keyboard.press('Escape');
    await context.route('**/api/lyrics/**', route => route.abort());
    await page.reload(); await open(page);
    await setTime(page, 500);
    await expect(active).toContainText('L’estate');
    await page.keyboard.press('ArrowRight');
    await page.locator('[data-manual]').click();
    await fill(page, last, 6001);
    await expect(page.locator('[data-problem]')).toContainText('sovrapposti');
    await page.locator('[data-reset]').click();
    await expect(page.locator(last)).toHaveValue('1400');
    await fill(page, last, 1500);
    page.once('dialog', dialog => dialog.dismiss());
    await page.keyboard.press('Escape');
    await expect(page.locator(last)).toHaveValue('1500');
    await save(page);
    await page.locator('[data-adapt]').click();
    await page.locator('[data-identity]').click();
    const axis = (i, n) => page.locator('[data-axis="' + i + '"]').nth(n);
    await axis(1, 0).fill('200');
    await axis(0, 1).fill('2000');
    await axis(1, 1).fill('200');
    await expect(page.locator('[data-problem]')).toContainText('crescere');
    await axis(1, 1).fill('2200');
    await page.locator('[data-segment]').click();
    for (const [i, pair] of [[5000, 5500], [8000, 8800]].entries()) {
      for (const [j, value] of pair.entries()) await axis(j, i + 2).fill(String(value));
    }
    await page.screenshot({ path: testInfo.outputPath('map.png') });
    expect(await page.locator('.k-editor').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.locator('[data-audition]').click();
    await page.waitForFunction(() => !document.querySelector('[data-status] [value="verified"]').disabled);
    await page.locator('[data-status]').selectOption('verified');
    await expect(page.locator('[data-status]')).toHaveValue('verified');
    await save(page);
    expect(get('manual').map.status).toBe('verified');
    await setTime(page, 800);
    await expect(active.locator('mark')).toHaveText('È');
    await role.selectOption('original');
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(.6, 2);
    expect(await audio.evaluate(a => a.paused)).toBe(true);
    await play(page);
    await role.selectOption('instrumental');
    await expect.poll(() => audio.evaluate(a => a.paused)).toBe(false);
    await setTime(page, 3300);
    await expect(active).toHaveCount(0);
    await role.selectOption('original');
    await expect(page.locator('[data-gap]')).toContainText('Nessuna corrispondenza');
    await page.locator('[data-gap] button').click();
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(5, 2);
    await page.setViewportSize({ width: 1200, height: 680 });
    await page.emulateMedia({ colorScheme: 'light' });
    await setTime(page, 600);
    await expect(active.locator('mark')).toHaveText('È');
    await checkContrast(page);
    await page.screenshot({ path: testInfo.outputPath('sing.png') });
    await client.request('/workspace');
    expect((await client.request(manual + '/audio/original', { method: 'DELETE' })).status).toBe(200);
    const archive = (await client.request('/backup/archive')).data;
    for (const restored of [false, true]) {
      if (restored) expect(await upload(backend, client, '/restore/archive', archive, true)).toBe(200);
      await page.reload(); await open(page);
      await page.locator('[data-next]').click();
      await expect(page.locator('[data-adapt]')).toHaveAccessibleDescription('Personalizzata');
      await expect(role).toHaveValue('instrumental');
      await page.locator('[data-cues]').getByText('Ancora qui').click();
      await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(6.6, 2);
      await expect(active).toHaveText('Ancora qui');
      await play(page);
      await page.waitForFunction(() => document.querySelector('audio').currentTime > 6.8);
      await expect(active).toHaveText('Ancora qui');
    }
    expect(calls).toEqual(['?q=Riva+-+Isole']);
  } finally { await context.close(); await backend.close(); }
});

for (const lost of [false, true]) {
  test(lost ? 'risposta persa dopo il commit manuale, confronto e nessuna nuova scrittura'
    : 'conflitto reale fra editor manuali, confronto senza perdere la bozza', async ({ context, page }) => {
    const backend = await attachBackend(context);
    try {
      await prepare(backend);
      await context.route('https://**/*', route => route.abort());
      await page.goto('/'); await login(page); await open(page);
      await page.locator('[data-manual]').click();
      await fill(page, first, 800);
      if (lost) {
        await page.evaluate(() => {
          const fetchOriginal = window.fetch;
          window.fetch = async (url, options) => {
            const response = await fetchOriginal(url, options);
            if (url.endsWith('/timing') && options.method === 'POST') throw new TypeError('Risposta persa');
            return response;
          };
        });
      } else {
        const other = await context.newPage();
        await other.goto('/'); await open(other);
        await other.locator('[data-manual]').click();
        await fill(other, first, 250);
        await save(other);
      }
      const writes = [];
      page.on('request', request => {
        if (request.url().endsWith(timing) && request.method() !== 'GET') writes.push(request.method());
      });
      await page.locator('.karaoke [data-save]').click();
      await expect(page.locator('[data-comparison]')).toContainText(lost ? '0.800 s' : '0.250 s');
      await page.locator('[data-recheck]').click();
      await expect(page.locator('[data-problem]')).toContainText('modifiche più recenti');
      await expect(page.locator(first)).toHaveValue('800');
      await expect(page.locator('[data-state]')).toContainText('Bozza');
      expect(writes).toEqual(['POST']);
      expect(readTiming(backend.db, backend.admin.id, 'fixture').document.revision).toBe(1);
      page.once('dialog', dialog => dialog.accept());
      await page.keyboard.press('Escape');
      await expect(page.locator('.k-editor')).toHaveCount(0);
    } finally { await context.close(); await backend.close(); }
  });
}

test('Ascolto su mobile, anticipo, ritardo e azzeramento restano nella sessione karaoke', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    await addSong(backend, client);
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto('/'); await login(page); await open(page);
    const toggle = page.getByRole('button', { name: /^Ascolto/ });
    const panel = page.getByRole('region', { name: 'Ascolto' });
    const field = panel.getByRole('spinbutton', { name: 'Allineamento del testo' });
    const slider = panel.getByRole('slider');
    const earlier = panel.getByRole('button', { name: 'Anticipa' });
    const later = panel.getByRole('button', { name: 'Ritarda' });
    const reset = panel.getByRole('button', { name: 'Azzera' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.press('Enter');
    await expect(field).toHaveValue('0');
    await expect(reset).toBeDisabled();
    await expect(panel.locator('[data-latency-label]')).toBeHidden();
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await earlier.press('Enter');
    await expect(field).toHaveValue('-50');
    await expect(slider).toHaveAttribute('aria-valuetext', '50 ms prima');
    await slider.press('ArrowRight');
    await expect(field).toHaveValue('-49');
    await slider.press('Home');
    await expect(earlier).toBeDisabled();
    await field.fill('1980');
    await later.click();
    await expect(later).toBeDisabled();
    await expect(slider).toHaveValue('2000');
    await expect(panel).toContainText('2000 ms dopo');
    await toggle.click();
    await expect(panel).toBeHidden();
    await expect(toggle).toContainText('+2000 ms');
    await page.locator('[data-next]').click();
    await toggle.click();
    await expect(field).toHaveValue('2000');
    await reset.click();
    await expect(slider).toHaveValue('0');
    await later.press('Enter');
    await expect(field).toHaveValue('50');
    await page.keyboard.press('Escape');
    await open(page);
    await toggle.click();
    await expect(field).toHaveValue('0');
  } finally { await backend.close(); }
});

test('piccola altezza, offset, pausa, buffering e ritorno visibile, pitch e base incompatibile', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    await addSong(backend, client);
    await context.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 720, height: 390 });
    await page.goto('/'); await login(page); await open(page);
    await page.locator('[data-next]').click();
    await page.locator('[data-manual]').click();
    await fill(page, first, 1000);
    await fill(page, last, 4000);
    await page.locator('summary').filter({ hasText: 'Ritardo e spostamento' }).click();
    await fill(page, '[data-offset]', 120);
    await fill(page, '[data-delta]', -100);
    await page.locator('[data-shift]').click();
    await expect(page.locator(first)).toHaveValue('900');
    await save(page);
    const audio = page.locator('audio');
    const active = page.locator('.karaoke .singing');
    await setTime(page, 1019);
    await expect(active).toHaveCount(0);
    await setTime(page, 1020);
    await expect(active).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath('compact.png') });
    await page.getByRole('button', { name: 'Ascolto' }).click();
    await fill(page, '[data-latency]', 1000);
    await play(page);
    await expect(active).toHaveCount(0);
    await expect(page.locator('[data-latency-label]')).toHaveText(/Compensazione automatica del pitch · [1-9]\d* ms/);
    await expect(active).toHaveCount(1);
    await audio.evaluate(a => {
      a.pause();
      Object.defineProperty(a, 'readyState', { configurable: true, value: 2 });
      a.dispatchEvent(new Event('waiting'));
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      a.currentTime = 6;
    });
    await page.waitForFunction(() => !document.querySelector('audio').seeking);
    await audio.evaluate(a => {
      delete a.readyState;
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(active).toHaveCount(0);
    await page.locator('[data-adapt]').click();
    await page.locator('[data-status]').selectOption('incompatible');
    await save(page);
    await setTime(page, 1500);
    await page.getByLabel('Versione audio').selectOption('instrumental');
    await expect(page.locator('[data-gap]')).toContainText('pausa');
    await play(page);
    await expect(page.locator('[data-gap]')).toContainText('incompatibile');
    await expect(page.locator('[data-cues] button')).toHaveCount(0);
    await expect(active).toHaveCount(0);
    await page.keyboard.press('Escape');
    expect(readTiming(backend.db, backend.admin.id, 'manual').document.offsetMs).toBe(120);
    await setTime(page, 1500);
    await page.getByLabel('Versione audio').selectOption('original');
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(1.5, 2);
    await expect(page.locator('.audio-player-pitch-value')).toHaveText('+2');
  } finally { await context.close(); await backend.close(); }
});

test('identità della registrazione e correzione della mappa dopo la riapertura', async ({ context, page }) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    const get = () => readTiming(backend.db, backend.admin.id, 'fixture');
    const original = '/songs/fixture/audio/original', base = '/songs/fixture/audio/instrumental';
    expect(await upload(backend, client, base, wav(6))).toBe(200);
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await open(page);
    await page.locator('[data-manual]').click();
    await fill(page, first, 300);
    await fill(page, last, 900);
    await save(page);
    await page.locator('[data-adapt]').click();
    await expect(page.locator('[data-problem]')).toBeEmpty();
    await page.locator('[data-identity]').click();
    await page.locator('[data-sample="0"]').first().click();
    await page.waitForFunction(() => document.querySelector('audio').currentTime > .1);
    await page.locator('[data-audition]').click();
    await page.waitForFunction(() => !document.querySelector('[data-status] [value="verified"]').disabled);
    await page.locator('[data-status]').selectOption('verified');
    await save(page);
    expect(get().map.segments).toEqual([[[0, 0], [5000, 5000]]]);
    await page.reload(); await open(page);
    await page.locator('[data-adapt]').click();
    await page.locator('[data-insert]').first().click();
    await expect(page.locator('[data-status]')).toHaveValue('unverified');
    await page.locator('[data-drop]').nth(1).click();
    await page.locator('[data-axis="1"]').first().fill('100');
    await save(page);
    expect(get().map.status).toBe('unverified');
    expect(get().map.segments).toEqual([[[0, 100], [5000, 5000]]]);
    await page.reload(); await open(page);
    await setTime(page, 300);
    await page.getByLabel('Versione audio').selectOption('instrumental');
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeCloseTo(.3, 3);
    await expect(page.locator('.singing')).toContainText('L’estate');
    await expect(page.locator('[data-gap]')).toBeEmpty();
    await expect(page.locator('[data-adapt]')).toHaveAccessibleDescription('');
    const previous = get().document;
    await client.request('/workspace');
    expect(await upload(backend, client, original, wav(7))).toBe(200);
    await page.reload(); await open(page);
    await setTime(page, 500);
    await expect(page.locator('[data-gap]')).toContainText('Originale diverso');
    await expect(page.locator('[data-cues] button')).toHaveCount(0);
    await expect(page.locator('.singing')).toHaveCount(0);
    await page.locator('[data-manual]').click();
    await expect(page.locator(first)).toHaveValue('');
    await fill(page, first, 750);
    page.once('dialog', dialog => dialog.dismiss());
    await page.locator('.karaoke [data-save]').click();
    await expect(page.locator(first)).toHaveValue('750');
    expect(get().document).toEqual(previous);
    page.once('dialog', dialog => dialog.accept());
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-manual]')).toBeVisible();
    expect(await upload(backend, client, original, wav(5))).toBe(200);
    expect(get().expected.original.id).not.toBe(previous.recording.id);
    await page.reload(); await open(page);
    await setTime(page, 500);
    await expect(page.locator('.singing')).toContainText('L’estate');
    expect(await upload(backend, client, base, wav(7))).toBe(200);
    expect(get().map).toBeNull();
    for (const endpoint of [original, base]) expect((await client.request(endpoint, { method: 'DELETE' })).status).toBe(200);
    await page.reload(); await open(page);
    await expect(page.locator('[data-cues]')).toContainText('L’estate');
    await expect(page.locator('.audio-player')).toBeHidden();
    await page.locator('[data-full]').click();
    await expect(page.locator('[data-full-text]')).toContainText('Citta');
    await expect(page.locator('.k-stage button')).toHaveCount(0);
    expect(get().document).toEqual(previous);
  } finally { await context.close(); await backend.close(); }
});
