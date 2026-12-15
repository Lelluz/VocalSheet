import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('credits can be edited safely from song metadata and persist on the A4 sheet', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'credits', title: 'Brano', artist: 'Artista',
      source: 'musixmatch', copyright: 'Writer: Autore originale', lyrics: 'Un testo di prova' } });
    await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Live', songIds: ['credits'] } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: 'credits' } });
    await page.goto('/'); await login(page);
    const footnote = page.locator('#app .paper-footnote');
    const edit = async () => {
      await page.locator('[data-action="song-menu"][data-id="credits"]').click();
      await page.getByRole('dialog').locator('[data-action="edit-song"]').click();
    };
    const save = async () => {
      await page.locator('#song-form button[type="submit"]').focus(); await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    };
    await expect(footnote).toHaveText('Writer: Autore originale');
    await edit();
    const credits = page.getByRole('textbox', { name: /Crediti \/ copyright/ });
    await expect(credits).toHaveValue('Writer: Autore originale');
    const updated = '© Èlia & Sofia "Autori" <img src=x onerror=alert(1)>';
    await credits.fill(updated); await save();
    await expect(footnote).toHaveText(updated);
    await expect(footnote.locator('img')).toHaveCount(0);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].copyright).toBe(updated);
    await page.reload(); await expect(footnote).toHaveText(updated);
    await page.setViewportSize({ width: 360, height: 780 });
    await edit(); await expect(credits).toHaveValue(updated);
    expect(await page.getByRole('dialog').evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
    await credits.focus(); await page.keyboard.press('Tab');
    await expect(page.locator('#song-form [name="lyrics"]')).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath('crediti-mobile.png'), animations: 'disabled' });
    await credits.fill(''); await save();
    await expect(footnote).toHaveText('Lyrics powered by Musixmatch');
    // A replacement without credits must never display the historical fallback.
    await page.route('**/api/lyrics/search', route => route.fulfill({ json: {
      source: 'qq', requested: { title: 'Brano', artist: 'Artista' },
      results: [{ source: 'qq', externalId: null, metadata: {}, status: 'available', lyrics: 'Nuova versione', credits: null }],
    } }));
    await edit();
    await page.locator('[data-action="search-lyrics"]').click();
    await page.locator('#lyrics-search select').selectOption('qq');
    await page.locator('#lyrics-search [type=submit]').click();
    await page.locator('[data-preview]').click();
    await page.locator('[data-choose]').click();
    await save();
    await expect(page.locator('.paper-lyrics')).toContainText('Nuova versione');
    await expect(footnote).toBeEmpty();
    await edit();
    await expect(page.locator('[data-origin]')).toContainText('QQ Music');
    await page.keyboard.press('Escape');
    // Manual songs use the same saved metadata and A4 rendering path.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="new-song"]').click();
    await page.getByLabel('Titolo', { exact: true }).fill('Brano manuale');
    await page.getByLabel('Artista', { exact: true }).fill('Artista');
    await credits.fill('© Autrice manuale'); await save();
    const manual = readWorkspace(backend.db, backend.admin.id).songs.find(song => song.title === 'Brano manuale');
    expect(manual.copyright).toBe('© Autrice manuale');
    await page.locator(`[data-action="add-library-song"][data-id="${manual.id}"]`).click();
    await page.getByRole('dialog').locator('input[value="live"]').check();
    await page.getByRole('dialog').locator('button[type="submit"]').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.locator('[data-action="select-setlist"][data-id="live"]').click();
    await page.locator(`[data-action="select-song"][data-id="${manual.id}"]`).click();
    await expect(footnote).toHaveText('© Autrice manuale');
  } finally { await context.close(); await backend.close(); }
});
