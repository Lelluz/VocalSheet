import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { prepare, timing, upload } from '../helpers/karaoke.mjs';
import { wav } from '../helpers/audio.mjs';
import { createLyricsSearch } from '../../server/lyrics/index.mjs';
import { readTiming } from '../../server/karaoke.mjs';

const lyrics = 'Cambiare colore\nResta';
const xml = `<tt><body dur="5s"><p begin="0.1" end="3.5"><span begin="0.1" end="2.9">Cambiare</span> <span begin="2.9" end="3.5">colore</span></p>
  <p begin="4.0" end="4.8"><span begin="4.0" end="4.8">Resta</span></p></body></tt>`;
const entry = { id: 8, song: 'Riva', artist: 'Isole', album: 'Mare', videoId: 'abcdefg_-12', format: 'ttml', lyrics: xml,
  submitter: { keyId: 'a'.repeat(64), displayName: 'Ada <b>Nord</b>' } };
const seek = async (page, ms) => {
  await page.waitForFunction(() => document.querySelector('audio').readyState >= 1);
  await page.locator('audio').evaluate((audio, ms) => { audio.pause(); audio.currentTime = ms / 1000; }, ms);
  await page.waitForFunction(() => !document.querySelector('audio').seeking);
};

test('confronto in ascolto, crediti offline e correzione dopo il ripristino', async ({ context, page }, testInfo) => {
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    calls.push(url.href);
    if (url.hostname === 'unison.betterlyrics.org') return Response.json({ success: true, data: [entry, { ...entry, id: 9 }] });
    if (url.hostname === 'lyrics.paxsenix.org') return Response.json({ ttmlContent: xml.replace('0.1"', '0.05"') });
    if (url.hostname === 'api.betterlyrics.org') return new Response('', { status: 403 });
    return Response.json([{ id: 7, trackName: 'Riva', artistName: 'Isole', duration: 5, instrumental: false,
      syncedLyrics: '[00:00.1]Cambiare colore\n[00:04]Resta' }]);
  } }) });
  try {
    const client = await prepare(backend);
    await client.request('/songs/fixture', { method: 'PATCH', body: { lyrics } });
    await upload(backend, client, '/songs/fixture/audio/instrumental', wav(6));
    const get = () => readTiming(backend.db, backend.admin.id, 'fixture');
    const open = async () => {
      await page.locator('[data-action="karaoke"]').press('Enter');
      await expect(page.locator('[data-search]')).toBeVisible();
      await page.locator('audio').evaluate(audio => { audio.muted = true; });
    };
    await context.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/'); await login(page); await open();
    await page.locator('[data-search]').press('Enter');
    await page.getByLabel('Fonte dei tempi').selectOption('combined');
    await page.locator('[data-extra] summary').press('Enter');
    await page.locator('[name=pax]').fill('https://music.apple.com/it/album/riva/42?i=252&at=test');
    await page.locator('[name=additional]').selectOption('qq');
    expect(calls).toEqual([]);
    await page.locator('#lyrics-search [name=q]').press('Enter');
    const results = page.locator('.lyrics-results article');
    await expect(results).toHaveCount(3);
    await expect(results.first()).toContainText('Consigliata');
    await expect(results.first()).toContainText('3 intervalli completi');
    await expect(page.locator('.lyrics-message')).toContainText('Accesso negato');
    await expect(page.locator('.lyrics-message')).toContainText('Duplicati esclusi');
    await expect(results.first().locator('.timing-credits b')).toHaveCount(0);
    expect(calls.sort()).toEqual(['https://api.betterlyrics.org/qq/getLyrics?s=Riva&a=Isole&d=5',
      'https://lrclib.net/api/search?track_name=Riva&artist_name=Isole',
      'https://lyrics.paxsenix.org/apple-music/lyrics?id=252',
      'https://unison.betterlyrics.org/lyrics/search?song=Riva&artist=Isole&limit=5']);
    expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('confronto.png') });
    await page.locator('[data-words-only]').press('Enter');
    await expect(results.last()).toBeHidden();
    await expect(results.nth(1)).toContainText('Paxsenix');
    await results.first().locator('button').press('Enter');
    const preview = page.locator('.lyrics-preview');
    const audio = page.locator('audio');
    await preview.getByText('Confronta verso per verso').press('Enter');
    await preview.locator('[data-jump]').first().press('Enter');
    const mark = preview.locator('[data-preview-verse] mark');
    await expect(mark).toHaveText('Cambiare');
    const progress = () => mark.evaluate(el => parseFloat(el.style.getPropertyValue('--sweep')));
    const start = await progress();
    await expect.poll(progress).toBeGreaterThan(start + 8);
    await preview.locator('[data-offset]').fill('50');
    const version = page.getByLabel('Versione in ascolto');
    await version.selectOption('1');
    await page.screenshot({ path: testInfo.outputPath('anteprima.png') });
    await expect(preview).toContainText('Paxsenix');
    await expect(preview.locator('[data-offset]')).toHaveValue('0');
    await expect(audio).toHaveJSProperty('paused', false);
    await version.selectOption('0');
    await expect(preview.locator('[data-offset]')).toHaveValue('50');
    expect(get().document).toBeNull();
    await preview.locator('[data-save]').press('Enter');
    await expect(preview).toHaveCount(0);
    const saved = get().document;
    expect(saved.origin).toMatchObject({ source: 'unison', externalId: '8', curator: entry.submitter.displayName });
    const map = { version: 1, method: 'manual', status: 'verified', segments: [[[0, 500], [5000, 5500]]] };
    expect((await client.request('/workspace')).status).toBe(200);
    expect((await client.request(timing + '/map', { method: 'PUT', body: { expected: get().expected, content: map } })).status).toBe(200);
    const archive = (await client.request('/backup/archive')).data;
    expect(await upload(backend, client, '/restore/archive', archive, true)).toBe(200);
    expect(get().document.origin).toEqual(saved.origin);
    await context.route('**/api/lyrics/**', route => route.abort());
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.reload(); await open();
    await expect(page.locator('.timing-credits a').first()).toHaveAttribute('href', 'https://unison.betterlyrics.org/song/abcdefg_-12');
    await expect(page.locator('.timing-credits a').last()).toHaveText(entry.submitter.displayName);
    const mode = page.getByLabel('Modalità di canto');
    await expect(mode).toHaveValue('auto');
    await seek(page, 400);
    await mode.selectOption('lines');
    await expect(page.locator('.singing mark')).toHaveCount(0);
    await mode.selectOption('precise');
    await expect(page.locator('.singing mark')).toHaveText('Cambiare');
    const role = page.getByLabel('Versione audio');
    await role.selectOption('instrumental');
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(.9, 2);
    await mode.selectOption('auto');
    await role.selectOption('original');
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(.4, 2);
    await page.locator('[data-expand]').press('Enter');
    await page.locator('.audio-player-toggle').click();
    for (const ms of [600, 1500, 2300]) {
      await page.waitForFunction(ms => document.querySelector('audio').currentTime * 1000 > ms, ms);
      await expect(page.locator('[data-cues] mark')).toHaveText('Cambiare');
      await page.screenshot({ path: testInfo.outputPath('canto-' + ms + '.png') });
    }
    await seek(page, 500);
    await page.locator('[data-expand]').press('Enter');
    await page.locator('[data-manual]').press('Enter');
    await page.locator('[data-words] summary').click();
    await page.locator('[data-group="words"][data-edge="end"]').first().fill('2800');
    await page.locator('[data-save]').press('Enter');
    await expect(page.locator('[data-manual]')).toBeVisible();
    expect(get().document.lines[0].words[0]).toMatchObject({ end: 2800, corrected: true });
    expect(get().document.origin).toEqual(saved.origin);
    expect(get().map.status).toBe('verified');
    expect(calls.length).toBe(4);
  } finally { await backend.close(); }
});

test('annullamento del confronto, ricerca singola per ID e conferma esplicita di Paxsenix', async ({ context, page }) => {
  const calls = [];
  const delayed = Promise.withResolvers();
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    calls.push(url.href);
    if (url.hostname === 'lyrics.paxsenix.org') return Response.json({ ttmlContent: xml });
    await delayed.promise;
    return Response.json(url.hostname === 'unison.betterlyrics.org' ? { success: true, data: [entry] } : []);
  } }) });
  try {
    const client = await prepare(backend);
    await client.request('/songs/fixture', { method: 'PATCH', body: { lyrics } });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="karaoke"]').click();
    await page.locator('[data-search]').click();
    const source = page.getByLabel('Fonte dei tempi');
    const field = page.locator('#lyrics-search [name=q]');
    await source.selectOption('combined');
    await field.press('Enter');
    await expect.poll(() => calls.length).toBe(2);
    await page.keyboard.press('Escape');
    await expect(page.locator('.lyrics-message')).toContainText('annullata');
    await source.selectOption('paxsenix');
    await field.fill('https://music.apple.com/it/album/album/999');
    await field.press('Enter');
    await expect(page.locator('.lyrics-message')).toContainText('Controlla');
    expect(calls.length).toBe(2);
    await field.fill('252');
    await field.press('Enter');
    delayed.resolve();
    const preview = page.locator('[data-preview]');
    await preview.press('Enter');
    await expect(page.locator('.lyrics-preview')).toContainText('Verifica che il link');
    await page.keyboard.press('Escape');
    await expect(preview).toBeFocused();
    await expect(page.locator('[data-history="combined"]')).toHaveCount(0);
    const get = () => readTiming(backend.db, backend.admin.id, 'fixture');
    expect(get().document).toBeNull();
    await preview.press('Enter');
    await page.locator('[data-save]').press('Enter');
    await expect(page.locator('[data-manual]')).toBeVisible();
    expect(get().document.origin).toEqual({ source: 'paxsenix', externalId: '252' });
    expect(get().lyrics).toBe(lyrics);
    expect(calls.length).toBe(3);
  } finally { delayed.resolve(); await backend.close(); }
});

test('Unison cerca il video associato solo su richiesta, senza inviare i metadati del brano', async ({ context, page }) => {
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: createLyricsSearch({ fetchImpl: async url => {
    calls.push(url.href);
    return Response.json({ success: true, data: entry });
  } }) });
  try {
    const client = await prepare(backend);
    const youtubeMusic = { id: entry.videoId, title: 'Riva', artist: 'Isole', album: 'Mare', duration: 5 };
    expect((await client.request('/songs/fixture', { method: 'PATCH', body: { lyrics, youtubeMusic } })).status).toBe(200);
    await page.goto('/'); await login(page);
    await page.locator('[data-action="karaoke"]').click();
    await page.locator('[data-search]').click();
    await page.getByLabel('Fonte dei tempi').selectOption('unison');
    await page.locator('#lyrics-search [name=q]').fill('');
    expect(calls).toEqual([]);
    await page.getByRole('button', { name: /Cerca su Unison/ }).press('Enter');
    await expect(page.locator('.lyrics-results')).toContainText('Video YouTube Music associato');
    expect(calls).toEqual(['https://unison.betterlyrics.org/lyrics?v=' + entry.videoId]);
    expect(readTiming(backend.db, backend.admin.id, 'fixture').document).toBeNull();
  } finally { await backend.close(); }
});
