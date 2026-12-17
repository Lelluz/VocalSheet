import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession, png } from '../helpers/database.mjs';
import { validateImage } from '../../server/covers.mjs';
import { readWorkspace } from '../../server/db.mjs';

const song = { title: 'Riva', artist: 'Isole', album: 'Porto' };
const track = { ...song, id: 44, duration: 180, artworkUrl: 'https://e-cdns-images.dzcdn.net/images/cover/44.jpg' };
const youtube = { ...track, id: 'YtFixture01', artworkUrl: 'https://i.ytimg.com/vi/YtFixture01/hqdefault.jpg' };
const post = body => ({ method: 'POST', body });
const findLyrics = async ({ source, ...requested }) => ({ source, requested, results: [
  { source, externalId: '51', status: 'available', metadata: { ...song, duration: 181 }, lyrics: 'Una strofa', credits: '© Voci' },
] });

async function setup(context, options) {
  const downloaded = [];
  for (const host of ['e-cdns-images.dzcdn.net', 'i.ytimg.com']) {
    await context.route(`https://${host}/**`, route => route.fulfill({ contentType: 'image/png', body: png }));
  }
  const backend = await attachBackend(context, {
    findLyrics, findDeezer: async () => [track],
    youtube: { status: async () => ({ searchAvailable: true }), search: async () => [youtube] },
    fetchCover: async url => { downloaded.push(url); return validateImage(png, 'image/png'); },
    ...options,
  });
  const client = apiSession(backend.origin);
  await client.login(); await client.request('/workspace');
  return { client, downloaded, saved: () => readWorkspace(backend.db, backend.admin.id).songs, close: () => backend.close() };
}

async function library(page) {
  await page.goto('/'); await login(page);
  if (await page.locator('.mobile-menu').isVisible()) await page.locator('.mobile-menu').click();
  await page.locator('[data-action="view-library"]').click();
}

async function importLyrics(page) {
  await page.locator('[data-action="add-song"]').first().click();
  await page.getByRole('tab', { name: 'Cerca online' }).press('Enter');
  const search = page.locator('#lyrics-search').getByRole('searchbox');
  await search.fill('riva isole');
  await search.press('Enter');
  await page.locator('.lyrics-results button').first().press('Enter');
  await page.locator('[data-choose]').press('Enter');
}

test('LRCLIB offers Deezer artwork and a keyboard choice before saving a private cover on mobile', async ({ page, context }) => {
  const second = { ...track, id: 45, album: 'Altra edizione <script>', artworkUrl: track.artworkUrl + '?alt' };
  const b = await setup(context, { findDeezer: async () => [second, track] });
  try {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await library(page);
    await importLyrics(page);
    await expect(page.locator('[data-cover-preview] img')).toHaveAttribute('src', track.artworkUrl);
    await expect(page.locator('[data-cover-status]')).toContainText('Deezer');
    expect(b.saved()).toEqual([]);
    await page.getByRole('button', { name: 'Altre cover' }).press('Enter');
    await expect(page.locator('.cover-options script')).toHaveCount(0);
    expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/cover-choice-mobile.png', animations: 'disabled' });
    await page.getByRole('button', { name: /Altra edizione/ }).press('Enter');
    await expect(page.locator('[data-cover-more]')).toBeFocused();
    await page.getByRole('button', { name: 'Salva in libreria' }).press('Enter');
    await expect(page.locator('.library-card .cover img')).toHaveAttribute('src', /^\/api\/covers\//);
    expect(b.downloaded).toEqual([second.artworkUrl]);
    expect(b.saved()[0]).toMatchObject({ ...song, lyrics: 'Una strofa', copyright: '© Voci', lyricsOrigin: { source: 'lrclib', externalId: '51' } });
    expect(b.saved()[0].deezer).toBeUndefined();
    await page.reload();
    await page.locator('.mobile-menu').click();
    await page.locator('[data-action="view-library"]').click();
    await expect.poll(() => page.locator('.library-card .cover img').evaluate(img => img.naturalWidth)).toBe(1);
  } finally { await context.close(); await b.close(); }
});

test('YouTube Music fallback saves the suggested cover and changing metadata clears stale results', async ({ page, context }) => {
  const b = await setup(context, { findDeezer: async () => [{ ...track, artist: 'Omonimo' }] });
  try {
    await library(page);
    await importLyrics(page);
    await expect(page.locator('[data-cover-preview] img')).toHaveAttribute('src', youtube.artworkUrl);
    await page.getByRole('button', { name: 'Salva in libreria' }).click();
    await expect(page.locator('.library-card .cover img')).toHaveCount(1);
    expect(b.downloaded).toEqual([youtube.artworkUrl]);
    await importLyrics(page);
    await page.locator('#song-form [name=title]').fill('Altro titolo');
    await expect(page.locator('[data-cover-preview] img')).toHaveCount(0);
    await page.getByRole('button', { name: 'Salva in libreria' }).click();
    await expect(page.locator('.library-card')).toHaveCount(2);
    expect(b.saved().find(item => item.title === 'Altro titolo').cover).toBe('/covers/fallback.svg');
    expect(b.downloaded).toHaveLength(1);
  } finally { await context.close(); await b.close(); }
});

test('a broken Deezer preview falls back to YouTube Music and Senza cover skips the download', async ({ page, context }) => {
  const b = await setup(context);
  try {
    await page.route('https://e-cdns-images.dzcdn.net/**', route => route.abort());
    await library(page);
    await importLyrics(page);
    await expect(page.locator('[data-cover-preview] img')).toHaveAttribute('src', youtube.artworkUrl);
    await page.getByRole('button', { name: 'Senza cover' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Cerca cover online' })).toBeFocused();
    await page.getByRole('button', { name: 'Salva in libreria' }).press('Enter');
    await expect(page.locator('.library-card')).toHaveCount(1);
    expect(b.saved()[0].cover).toBe('/covers/fallback.svg');
    expect(b.downloaded).toEqual([]);
  } finally { await context.close(); await b.close(); }
});

test('cover editor keeps the preview beside upload and save visible with many results', async ({ page, context }) => {
  const editions = Array.from({ length: 12 }, (_, i) => ({
    ...track, id: 100 + i, album: 'Edizione ' + i, artworkUrl: track.artworkUrl + '?edition=' + i,
  }));
  const b = await setup(context, { findDeezer: async () => editions });
  try {
    await b.client.request('/songs', post({ ...song, title: 'Riva live', id: 'song', lyrics: '' }));
    await b.client.request('/songs/song/cover', { method: 'PUT', body: { mime: 'image/png', base64: png.toString('base64') } });
    await page.setViewportSize({ width: 830, height: 900 });
    await library(page);
    await page.locator('[data-action="edit-cover"]').first().press('Enter');
    await page.getByRole('button', { name: 'Cerca cover online' }).press('Enter');
    await expect(page.locator('[data-cover-status]')).toContainText('Nessuna corrispondenza sicura');
    const preview = await page.locator('.cover-editor-preview').boundingBox();
    const file = await page.locator('#cover-file').boundingBox();
    expect(preview.x + preview.width).toBeLessThan(file.x);
    expect(file.y).toBeLessThan(preview.y + preview.height);
    const choices = page.locator('.cover-options button');
    expect(await choices.evaluateAll(items => items[0].offsetTop === items[2].offsetTop)).toBe(true);
    for (const [width, height] of [[830, 900], [844, 390], [360, 640]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: 'test-results/cover-editor-' + width + '.png', animations: 'disabled' });
      await expect(page.locator('#save-cover')).toBeInViewport({ ratio: 1 });
      expect(await page.locator('.cover-editor').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    await choices.last().focus();
    await expect(page.locator('#save-cover')).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-cover-preview] img')).toBeVisible();
    await expect(page.locator('#save-cover')).toBeEnabled();
    await expect(page.locator('#save-cover')).toBeInViewport({ ratio: 1 });
  } finally { await context.close(); await b.close(); }
});

test('stopping a batch during lookup prevents late writes', async ({ page, context }) => {
  const gate = Promise.withResolvers(), started = Promise.withResolvers();
  const b = await setup(context, { findDeezer: async () => { started.resolve(); await gate.promise; return [track]; } });
  try {
    await b.client.request('/songs', post({ ...song, id: 'song', lyrics: '' }));
    await library(page);
    await page.getByRole('button', { name: 'Recupera copertine mancanti' }).click();
    await page.getByRole('button', { name: 'Avvia recupero' }).click();
    await started.promise;
    await page.getByRole('button', { name: 'Interrompi' }).press('Enter');
    gate.resolve();
    await expect(page.locator('.cover-batch')).toContainText('Recupero interrotto');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Recupera copertine mancanti' })).toBeFocused();
    expect(b.downloaded).toEqual([]);
    expect(b.saved()[0].cover).toBe('/covers/fallback.svg');
  } finally { gate.resolve(); await context.close(); await b.close(); }
});

test('batch skips existing and ambiguous covers, manual lookup and audio thumbnails require explicit confirmation', async ({ page, context }) => {
  const searched = [];
  const b = await setup(context, { findDeezer: async query => {
    searched.push(query);
    return query.startsWith('Riva') ? [track] : [{ ...track, title: 'Altro', id: 99 }];
  } });
  try {
    for (const [id, title] of [['existing', 'Manuale'], ['new', 'Riva'], ['doubt', 'Dubbio']]) {
      await b.client.request('/songs', post({ ...song, title, id, lyrics: '' }));
    }
    await b.client.request('/songs/existing/cover', { method: 'PUT', body: { mime: 'image/png', base64: png.toString('base64') } });
    await library(page);
    await page.getByRole('button', { name: 'Recupera copertine mancanti' }).click();
    await page.getByRole('button', { name: 'Avvia recupero' }).press('Enter');
    await expect(page.locator('.cover-batch')).toContainText('Cover salvate: 1');
    expect(searched.sort()).toEqual(['Dubbio Isole', 'Riva Isole']);
    expect(b.downloaded).toEqual([track.artworkUrl]);
    const get = id => b.saved().find(item => item.id === id);
    expect(get('new').cover).toMatch(/^\/api\/covers\//);
    expect(get('doubt').cover).toBe('/covers/fallback.svg');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="edit-cover"][data-id="doubt"]').click();
    await page.getByRole('button', { name: 'Cerca cover online' }).press('Enter');
    await expect(page.locator('.cover-options button').first()).toBeVisible();
    await expect(page.locator('#save-cover')).toBeDisabled();
    await page.locator('.cover-options button').first().press('Enter');
    await page.locator('#save-cover').press('Enter');
    await expect(page.locator('#save-cover')).toHaveCount(0);
    expect(get('doubt').cover).toMatch(/^\/api\/covers\//);
    await page.locator('[data-action="song-audio"][data-id="existing"]').press('Enter');
    await page.getByRole('tab', { name: 'Cerca e scarica' }).press('Enter');
    await page.locator('[data-deezer-query]').press('Enter');
    await page.getByRole('button', { name: /Usa questa copertina/ }).press('Enter');
    await expect(page.locator('#save-cover')).toBeFocused();
    expect(b.downloaded).toHaveLength(2);
    await page.locator('#save-cover').press('Enter');
    await expect(page.locator('#save-cover')).toHaveCount(0);
    expect(b.downloaded[2]).toBe(youtube.artworkUrl);
    expect(get('existing').youtubeMusic).toBeUndefined();
    expect(get('existing').audio).toBeUndefined();
  } finally { await context.close(); await b.close(); }
});
