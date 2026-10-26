import { test, expect } from '@playwright/test';
import { attachBackend, login, openSetlistAudio } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('cards and setlist totals follow only committed complete audio, including replacement and removal', async ({ page, context }, testInfo) => {
  test.setTimeout(90000);
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    for (const id of ['full', 'base', 'catalog']) {
      await client.request('/songs', { method: 'POST', body: { id, title: `Brano ${id}`, artist: 'Artista', lyrics: 'Testo è 🌟', bpm: '92', duration: 239,
        deezer: { id: 42, title: 'Catalogo', artist: 'Artista', album: '', duration: 239 } } });
    }
    for (const [id, songIds] of [['live', ['full', 'base', 'catalog']], ['other', ['full']]]) {
      await client.request('/setlists', { method: 'POST', body: { id, name: id, songIds } });
    }
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: 'full' } });
    await page.goto('/'); await login(page);
    const card = id => page.locator(`.song-card[data-song-id="${id}"] .song-info small`);
    const total = page.locator('.setlist-meta > span').nth(1);
    const file = (seconds, name = 'voce.wav') => ({ name, mimeType: 'audio/wav', buffer: wav(seconds) });
    const upload = async (role, seconds, name) => {
      await page.locator(`[data-audio-file="${role}"]`).setInputFiles(file(seconds, name));
      await expect(page.locator(`[data-audio-role="${role}"] [data-audio-status]`)).toHaveText('Audio salvato.');
    };
    for (const id of ['full', 'base', 'catalog']) await expect(card(id)).toContainText('—');
    await expect(page.locator('.song-audio-indicator.available')).toHaveCount(0);
    await expect(page.locator('.song-audio-indicator')).toHaveCount(6);
    await expect(total).toHaveText('0 min');
    await openSetlistAudio(page, 'base'); await upload('instrumental', 200, 'base.wav');
    await page.keyboard.press('Escape');
    await expect(card('base')).toContainText('—'); await expect(total).toHaveText('0 min');
    await openSetlistAudio(page, 'full'); await upload('original', 59.75);
    await expect(card('full')).toContainText('1:00'); await expect(total).toHaveText('1 min');
    await upload('instrumental', 240, 'base-lunga.wav');
    await expect(card('full')).toContainText('1:00'); await expect(total).toHaveText('1 min');
    await page.keyboard.press('Escape');
    await expect(page.locator('.song-card[data-song-id="full"] .song-audio-indicator.available')).toHaveCount(2);
    await openSetlistAudio(page, 'catalog'); await upload('original', 60.5);
    await page.keyboard.press('Escape');
    await expect(card('catalog')).toContainText('1:01');
    // Sum the precise durations (120.25), then round, rather than sum rounded card labels.
    await expect(total).toHaveText('2 min');
    await expect(page.locator('.setlist-summary')).toContainText('2 min di musica');
    await expect(page.locator('#app .paper')).not.toContainText(/BPM|1:00|1:01|3:59/);
    await page.screenshot({ path: testInfo.outputPath('durate-scaletta-desktop.png'), animations: 'disabled' });
    await openSetlistAudio(page, 'full'); await upload('original', 61.75);
    await expect(card('full')).toContainText('1:02'); await expect(total).toHaveText('2 min 2 sec');
    await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'rotto.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio') });
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toContainText('non valido');
    await expect(total).toHaveText('2 min 2 sec');
    await page.locator('[data-audio-role="original"] [data-file-discard]').click();
    await page.locator('[data-audio-remove="original"]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-audio-role="original"]')).toContainText('Nessun audio salvato.');
    await expect(card('full')).toContainText('—'); await expect(total).toHaveText('1 min 1 sec');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="view-library"]').click();
    const libraryCard = id => page.locator('.library-card').filter({ has: page.locator(`[data-action="edit-song"][data-id="${id}"]`) });
    await expect(libraryCard('full').locator('.library-card-meta')).toHaveText('—');
    await expect(libraryCard('base').locator('.library-card-meta')).toHaveText('—');
    await expect(libraryCard('catalog').locator('.library-card-meta')).toHaveText('1:01');
    await expect(libraryCard('full').getByRole('img', { name: 'Traccia audio assente', exact: true })).toBeVisible();
    await expect(libraryCard('full').getByRole('img', { name: 'Base presente', exact: true })).toBeVisible();
    await expect(libraryCard('catalog').getByRole('img', { name: 'Traccia audio presente', exact: true })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(libraryCard('full').locator('.song-audio-indicators')).toBeVisible();
    await page.locator('[data-action="edit-song"][data-id="full"]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('#song-form [name="bpm"], #song-form [name="duration"]')).toHaveCount(0);
    await page.getByLabel('Titolo', { exact: true }).fill('Brano aggiornato');
    await page.screenshot({ path: testInfo.outputPath('editor-mobile.png'), animations: 'disabled' });
    expect(await page.getByRole('dialog').evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
    await page.locator('#song-form button[type="submit"]').focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(libraryCard('full').locator('.library-card-meta')).toHaveText('—');
    await page.screenshot({ path: testInfo.outputPath('durate-libreria-mobile.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('[data-action="select-setlist"][data-id="other"]').click();
    await expect(total).toHaveText('0 min'); await expect(card('full')).toContainText('—');
    await page.reload(); await expect(total).toHaveText('0 min');
    const saved = readWorkspace(backend.db, backend.admin.id).songs;
    expect(saved.every(song => !Object.hasOwn(song, 'bpm') && !Object.hasOwn(song, 'duration'))).toBe(true);
    expect(saved.find(song => song.id === 'full').audio.instrumental.duration).toBe(240);
  } finally { await context.close(); await backend.close(); }
});
