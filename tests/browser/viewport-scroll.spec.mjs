import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';
import { createUser } from '../../server/auth.mjs';

async function contained(page) {
  expect(await page.evaluate(() => ({
    width: document.documentElement.scrollWidth <= innerWidth,
    height: document.documentElement.scrollHeight <= innerHeight,
    scroll: window.scrollY,
  }))).toEqual({ width: true, height: true, scroll: 0 });
}

async function scrollWithKeyboard(page, selector, allowFitting = false) {
  const area = page.locator(selector);
  expect(await area.evaluate(element => element.clientHeight)).toBeGreaterThan(30);
  const overflows = await area.evaluate(element => element.scrollHeight > element.clientHeight);
  if (!overflows && allowFitting) { await contained(page); return; }
  expect(overflows).toBe(true);
  await area.focus();
  await page.keyboard.press('End');
  await expect.poll(() => area.evaluate(element => Math.abs(element.scrollHeight - element.clientHeight - element.scrollTop))).toBeLessThanOrEqual(1);
  await contained(page);
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 650 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`all views scroll inside their containers at ${viewport.width}×${viewport.height}`, async ({ page, context }, testInfo) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const backend = await attachBackend(context);
    try {
      const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
      const ids = Array.from({ length: 25 }, (_, index) => `song-${index}`);
      for (const [index, id] of ids.entries()) {
        await client.request('/songs', { method: 'POST', body: { id, title: `Brano ${String(index).padStart(2, '0')}`, artist: 'Artista',
          lyrics: Array.from({ length: 160 }, (_, line) => `Riga ${line + 1} con accenti è e musica`).join('\n') } });
      }
      for (let index = 0; index < 25; index++) {
        await client.request('/setlists', { method: 'POST', body: { id: `live-${index}`, name: `Scaletta ${String(index).padStart(2, '0')}`, description: 'Concerto di Natale con amici e famiglia, prima della cena della vigilia.', songIds: ids } });
      }
      await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live-0', selectedSongId: ids[0] } });
      const passwordHash = backend.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(backend.ordinary.id).password_hash;
      for (let index = 0; index < 24; index++) createUser(backend.db, { name: `Utente ${index}`, email: `scroll-${index}@example.test`, passwordHash });
      await page.goto('/'); await login(page); await page.setViewportSize(viewport);
      await contained(page);
      await expect(page.locator('.setlist-description')).toBeVisible();
      const addSong = page.getByRole('button', { name: 'Aggiungi un brano', exact: true });
      await expect(addSong).toHaveCount(1);
      await expect(addSong).toBeInViewport();
      await addSong.focus(); await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(addSong).toBeFocused();
      const heading = await page.locator('.page-heading').boundingBox();
      expect((await page.locator('.preview-panel').boundingBox()).y).toBeGreaterThanOrEqual(heading.y + heading.height);
      await scrollWithKeyboard(page, '.song-list');
      const before = await page.locator('.song-list').evaluate(element => element.scrollTop);
      const listBox = await page.locator('.song-list').boundingBox();
      const buttonBox = await page.locator('.song-card-main').last().boundingBox();
      await page.mouse.click(buttonBox.x + 20, (Math.max(listBox.y, buttonBox.y) + Math.min(listBox.y + listBox.height, buttonBox.y + buttonBox.height)) / 2);
      await expect(page.locator('.song-card.selected')).toHaveAttribute('data-song-id', ids.at(-1));
      expect(await page.locator('.song-list').evaluate(element => element.scrollTop)).toBeCloseTo(before, 0);
      await scrollWithKeyboard(page, '.preview-scroll');
      await expect(page.locator('.preview-footer')).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath('scaletta.png') });

      await page.locator('[data-action="tab-reader"]').click();
      await scrollWithKeyboard(page, '.preview-scroll', true);
      await page.locator('[data-action="stage"]').last().click();
      await scrollWithKeyboard(page, '.preview-scroll', true);
      await expect(page.locator('.stage-controls')).toBeInViewport();
      await page.keyboard.press('Escape');

      // Open navigation through its mobile trigger when the sidebar is collapsed.
      const navigate = async action => {
        if (viewport.width <= 800) await page.locator('.mobile-menu').click();
        await page.locator(`[data-action="${action}"]`).first().click();
      };
      await navigate('view-library');
      await scrollWithKeyboard(page, '.library-grid');
      await expect(page.locator('#library-search')).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath('libreria.png') });
      await page.locator('[data-action="edit-song"]').last().click();
      const modal = page.getByRole('dialog');
      await modal.locator('button[type="submit"]').focus();
      const content = modal.locator('.modal-content');
      if (await content.evaluate(element => element.scrollHeight > element.clientHeight)) {
        const box = await content.boundingBox();
        await page.mouse.move(box.x + box.width - 12, box.y + box.height / 2);
        await page.mouse.wheel(0, 600);
        await expect.poll(() => content.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      }
      await expect(modal.locator('button[type="submit"]')).toBeInViewport();
      expect(await modal.evaluate(element => element.scrollTop)).toBe(0);
      await expect(modal.locator('.close-modal')).toBeInViewport();
      await contained(page); await page.keyboard.press('Escape');

      await openSetlistAudioFromLibrary(page);
      await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'voce.wav', mimeType: 'audio/wav', buffer: wav(2) });
      await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toHaveText('Audio salvato.');
      await page.keyboard.press('Escape');
      await page.locator('[data-action="play-song"][data-id="song-0"]').first().click();
      await expect(page.locator('.audio-player')).toBeVisible();
      const playerTop = (await page.locator('.audio-player').boundingBox()).y;
      expect((await page.locator('.page-content').boundingBox()).y + (await page.locator('.page-content').boundingBox()).height).toBeLessThanOrEqual(playerTop);
      await contained(page);
      await page.locator('.audio-player-close').click();

      await navigate('view-setlist');
      await scrollWithKeyboard(page, '.setlists-list');
      await expect(page.locator('.setlists-pagination')).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath('scalette.png') });
      await navigate('admin-users');
      await scrollWithKeyboard(page, '.admin-table-scroll');
      await expect(page.locator('.admin-pagination')).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath('amministrazione.png') });

      await page.locator('.avatar').click();
      await page.locator('[data-category="audio"]').click();
      const panels = page.locator('.settings-panels');
      await panels.evaluate(element => { element.scrollTop = element.scrollHeight; });
      expect(await panels.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      await expect(page.locator('.close-modal')).toBeInViewport();
      await contained(page);
    } finally { await context.close(); await backend.close(); }
  });
}

async function openSetlistAudioFromLibrary(page) {
  await page.locator('[data-action="song-audio"][data-id="song-0"]').click();
  await page.getByRole('tab', { name: 'File salvati' }).click();
}

test('access form stays inside the window on short screens', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.setViewportSize({ width: 390, height: 320 });
    await page.goto('/');
    await page.locator('#access-form button[type="submit"]').focus();
    await expect.poll(() => page.locator('.access-card').evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await expect(page.locator('#access-form button[type="submit"]')).toBeInViewport();
    await contained(page);
  } finally { await context.close(); await backend.close(); }
});
