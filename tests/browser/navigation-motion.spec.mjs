import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`navigation keeps input, focus and reading stable with motion ${reducedMotion}`, async ({ page, context }, testInfo) => {
    const backend = await attachBackend(context);
    try {
      const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
      for (const id of ['one', 'two']) await client.request('/songs', { method: 'POST', body: { id, title: `Brano ${id}`, artist: 'Artista', lyrics: `Testo ${id}` } });
      await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Live di prova', songIds: ['one', 'two'] } });
      await context.route('https://**/*', route => route.abort());
      await page.emulateMedia({ reducedMotion });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('/'); await login(page);
      await page.evaluate(() => {
        window.viewEntries = 0;
        document.addEventListener('animationstart', event => { if (event.target.matches('.page-content')) window.viewEntries++; });
      });
      await page.locator('[data-action="view-library"]').click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Libreria brani');
      if (reducedMotion === 'no-preference') await expect.poll(() => page.evaluate(() => window.viewEntries)).toBeGreaterThan(0);
      await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))));
      const entries = await page.evaluate(() => window.viewEntries);
      const search = page.locator('#library-search');
      await search.pressSequentially('Brano one');
      await expect(search).toBeFocused();
      await expect(search).toHaveValue('Brano one');
      await expect(page.locator('.library-card')).toHaveCount(1);
      expect(await page.evaluate(() => window.viewEntries)).toBe(entries);

      await page.locator('.avatar').focus(); await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Impostazioni', exact: true });
      await expect(dialog.getByRole('button', { name: 'Aspetto', exact: true })).toBeFocused();
      await dialog.getByRole('button', { name: 'Account', exact: true }).click();
      await expect(dialog.locator('.settings-profile')).toBeVisible();
      await page.keyboard.press('Escape'); await expect(page.locator('.avatar')).toBeFocused();
      await page.locator('[data-action="song-audio"][data-id="one"]').click();
      await expect(page.locator('#audio-panel-title')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-action="song-audio"][data-id="one"]')).toBeFocused();

      await page.setViewportSize({ width: 360, height: 780 });
      const menu = page.locator('.mobile-menu');
      await menu.focus(); await page.keyboard.press('Enter');
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('.sidebar .nav-item.active')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect(search).toHaveValue('Brano one');
      await menu.click(); await page.locator('[data-action="select-setlist"][data-id="live"]').click();
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      await page.locator('[data-action="tab-reader"]').click();
      await page.locator('[data-action="next-page"]').click();
      await expect(page.locator('.paper-header h2')).toHaveText('Brano two');
      await page.locator('[data-action="stage"]').click();
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.paper-header h2')).toHaveText('Brano one');
      expect(await page.locator('#paper-holder').evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0);
      await page.keyboard.press('Escape');
      if (reducedMotion === 'reduce') expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator('#save-status')).toBeHidden();
      await page.screenshot({ path: testInfo.outputPath('navigazione-mobile.png'), animations: 'disabled', fullPage: true });
    } finally { await context.unrouteAll({ behavior: 'wait' }); await context.close(); await backend.close(); }
  });
}
