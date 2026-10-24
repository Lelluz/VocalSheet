import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';

test('installation guide offers a ZIP download with keyboard and on mobile', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.goto('/');
    await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="add-song"]').first().click();
    await page.locator('[data-source="musixmatch"]').click();
    await page.locator('[data-action="show-musixmatch-connection"]').click();
    await page.locator('[data-action="install-musixmatch"]').click();
    const link = page.getByRole('link', { name: 'Scarica estensione ZIP' });
    await expect(link).toBeVisible();
    await expect(page.locator('.extension-install')).toContainText('manifest.json');
    await expect(link).toHaveAttribute('href', '/api/extensions/musixmatch/download');
    // Downloads bypass Playwright's API forwarding in Chromium: use the same
    // temporary backend directly (cookies are shared across loopback ports).
    await link.evaluate((el, origin) => { el.href = origin + '/api/extensions/musixmatch/download'; }, backend.origin);
    await link.focus();
    const pending = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(/^vocalsheet-musixmatch-[\d.]+\.zip$/);
    expect(await download.failure()).toBeNull();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(link).toBeVisible();
    expect(await page.locator('.extension-install').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally {
    await context.unrouteAll({ behavior: 'wait' });
    await backend.close();
  }
});
