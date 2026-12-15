import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession, png } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('cover editing propagates across setlists; themed fallback, mobile, keyboard and conflicts', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'shared', title: 'Brano cover', artist: 'Artista', lyrics: 'Testo è 🌟' } });
    for (const id of ['one', 'two']) await client.request('/setlists', { method: 'POST', body: { id, name: id, songIds: ['shared'] } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'one', selectedSongId: 'shared' } });
    await page.goto('/'); await login(page);
    await expect(page.locator('.song-card .cover svg')).toHaveCount(1);
    const before = await page.locator('.song-card .cover').evaluate(el => getComputedStyle(el).backgroundColor);
    await page.locator('[data-action="toggle-theme"]').click();
    const after = await page.locator('.song-card .cover').evaluate(el => getComputedStyle(el).backgroundColor);
    expect(before).not.toBe(after);
    await page.locator('[data-action="view-library"]').click();
    const centered = await page.locator('.library-card .cover').evaluate(el => {
      const box = el.getBoundingClientRect(), svg = el.querySelector('svg').getBoundingClientRect();
      return Math.abs(box.x + box.width / 2 - svg.x - svg.width / 2) < 1 && Math.abs(box.y + box.height / 2 - svg.y - svg.height / 2) < 1;
    });
    expect(centered).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('fallback-library.png'), animations: 'disabled' });
    await page.locator('[data-action="edit-cover"]').focus(); await page.keyboard.press('Enter');
    await page.getByLabel('Nuova cover').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
    await page.locator('#save-cover').focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.library-card .cover img')).toHaveAttribute('src', /api\/covers/);
    const cover = readWorkspace(backend.db, backend.admin.id).songs[0].cover;
    for (const id of ['one', 'two']) {
      await page.locator(`[data-action="select-setlist"][data-id="${id}"]`).click();
      await expect(page.locator('.song-card .cover img')).toHaveAttribute('src', cover);
      await expect(page.locator('#app .paper-cover img')).toHaveAttribute('src', cover);
    }
    await context.route('**/api/covers/**', route => route.abort());
    await page.reload();
    await page.locator('[data-action="select-setlist"][data-id="two"]').click();
    await expect(page.locator('.song-card .cover img')).toHaveCount(0);
    await expect(page.locator('.song-card .cover svg')).toHaveCount(1);
    await context.unroute('**/api/covers/**');
    await page.setViewportSize({ width: 360, height: 780 });
    await page.locator('[data-action="song-menu"]').click(); await page.getByRole('dialog').locator('[data-action="edit-cover"]').click();
    expect(await page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('cover-mobile.png'), animations: 'disabled' });
    await page.locator('#remove-cover').focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.song-card .cover img')).toHaveCount(0);
    await page.locator('[data-action="song-menu"]').click(); await page.getByRole('dialog').locator('[data-action="edit-cover"]').click();
    await page.getByLabel('Nuova cover').setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
    await page.locator('#save-cover').click(); await expect(page.locator('#cover-feedback')).toContainText('non valido');
    await page.getByLabel('Nuova cover').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
    await client.request('/workspace'); await client.request('/settings', { method: 'PATCH', body: { settings: { theme: 'light' } } });
    await page.locator('#save-cover').click(); await expect(page.locator('#cover-feedback')).toContainText('altra scheda');
    await expect(page.getByLabel('Nuova cover')).toHaveValue(/cover.png/);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].cover).toBe('/covers/fallback.svg');
  } finally { await context.close(); await backend.close(); }
});


test('library fits five compact cards on Full HD with centered fallbacks and visible actions', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    for (let i = 0; i < 10; i++) {
      await client.request('/songs', { method: 'POST', body: { id: `card-${i}`, title: `Brano ${i} con un titolo molto lungo`, artist: 'Artista', lyrics: 'Testo',
        source: 'custom', lyricsOrigin: { source: 'lrclib', externalId: '42' } } });
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    for (const width of [1920, 1908, 1280, 360]) {
      await page.setViewportSize({ width, height: 1080 });
      const geometry = await page.locator('.library-grid').evaluate(grid => {
        const cards = [...grid.querySelectorAll('.library-card')];
        const boxes = cards.map(card => card.getBoundingClientRect());
        return {
          firstRow: boxes.filter(box => Math.abs(box.top - boxes[0].top) < 1).length,
          fits: cards.every(card => {
            const box = card.getBoundingClientRect();
            return [...card.querySelectorAll('.library-card-actions button')].every(button => {
              const b = button.getBoundingClientRect(); return b.left >= box.left && b.right <= box.right && b.bottom <= box.bottom;
            });
          }),
          centered: cards.every(card => {
            const cover = card.querySelector('.cover').getBoundingClientRect(), svg = card.querySelector('.cover svg').getBoundingClientRect();
            return Math.abs(cover.x + cover.width / 2 - svg.x - svg.width / 2) < 1 && Math.abs(cover.y + cover.height / 2 - svg.y - svg.height / 2) < 1;
          }),
          pageFits: document.documentElement.scrollWidth <= innerWidth,
        };
      });
      expect(geometry.fits).toBe(true); expect(geometry.centered).toBe(true); expect(geometry.pageFits).toBe(true);
      if (width >= 1908) expect(geometry.firstRow).toBe(5);
      await page.screenshot({ path: testInfo.outputPath(`library-${width}.png`), animations: 'disabled' });
    }
    await page.locator('.library-card').first().locator('[data-action="edit-cover"]').focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally { await context.close(); await backend.close(); }
});
