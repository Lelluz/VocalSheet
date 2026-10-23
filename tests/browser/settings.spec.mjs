import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('settings categories preserve controls, support keyboard navigation and fit narrow screens', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/setlists', { method: 'POST', body: { id: 'settings', name: 'Prova impostazioni', songIds: [] } });
    await context.route('https://**/*', route => route.abort());
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await login(page);
    const trigger = page.locator('.avatar');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Impostazioni', exact: true });
    const category = name => dialog.getByRole('button', { name, exact: true });
    await expect(category('Aspetto')).toBeFocused();
    await expect(dialog.locator('.settings-category')).toHaveCount(5);
    await expect(category('Fogli A4')).toHaveCount(0);
    await expect(dialog.locator('[data-action="layout"]')).toHaveCount(0);
    expect((await dialog.boundingBox()).width).toBeGreaterThan(900);
    await expect(dialog.locator('.settings-panel:visible')).toHaveCount(1);
    await page.locator('#theme-select').selectOption('dark');
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('dark');
    const themeControl = await page.locator('#theme-select').elementHandle();
    await page.locator('#theme-select').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(category('Account')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
    await expect(dialog.locator('.settings-profile')).toContainText('admin@example.test');
    await expect(page.locator('#theme-select')).toBeHidden();
    await page.keyboard.press('Tab');
    await expect(category('Cambia password')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Chiudi finestra' })).toBeFocused();

    await category('Musixmatch').click();
    await expect(dialog.locator('[data-musixmatch-status]')).toBeVisible();
    await category('Audio locale').click();
    await expect(dialog.locator('[data-companion-connect]')).toBeVisible();
    await page.screenshot({ path: 'test-results/impostazioni-audio-desktop.png', animations: 'disabled' });
    await category('Aspetto').click();
    expect(await themeControl.evaluate(element => element === document.querySelector('#theme-select'))).toBe(true);
    await expect(page.locator('#theme-select')).toHaveValue('dark');
    await expect(category('Aspetto')).toHaveAttribute('aria-current', 'page');
    await page.screenshot({ path: 'test-results/impostazioni-desktop.png', animations: 'disabled' });

    await category('Dati e backup').click();
    const chooser = page.waitForEvent('filechooser');
    await category('Importa backup').click();
    expect((await chooser).isMultiple()).toBe(false);
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();

    await page.setViewportSize({ width: 360, height: 740 });
    await trigger.click();
    for (const name of ['Aspetto', 'Musixmatch', 'Audio locale', 'Dati e backup', 'Account']) {
      await category(name).click();
      await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await category('Audio locale').click();
    await dialog.locator('[data-companion-connect]').scrollIntoViewIfNeeded();
    await expect(category('Aspetto')).toBeInViewport();
    await page.screenshot({ path: 'test-results/impostazioni-mobile.png', animations: 'disabled' });
    await category('Aspetto').click();
    await page.locator('#theme-select').selectOption('light');
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('light');
    await page.screenshot({ path: 'test-results/impostazioni-mobile-chiaro.png', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    const layoutTrigger = page.getByRole('button', { name: 'Impostazioni di impaginazione', exact: true });
    await layoutTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#layout-form')).toBeVisible();
    await expect(page.locator('#layout-form [name="fontSize"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(layoutTrigger).toBeFocused();
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); }
});

test('voluntary password change returns to account settings without logging out', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.goto('/');
    await login(page);
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 740 });
      await page.locator('.avatar').click();
      const dialog = page.getByRole('dialog', { name: 'Impostazioni', exact: true });
      await dialog.getByRole('button', { name: 'Account', exact: true }).click();
      await dialog.getByRole('button', { name: 'Cambia password', exact: true }).click();
      await expect(page.locator('#access-form [name="password"]')).toBeFocused();
      await page.locator('#access-form [name="newPassword"]').fill('Ripensamento123');
      const back = page.getByRole('button', { name: 'Torna alle impostazioni', exact: true });
      await expect(back).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await back.focus();
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Cambia password', exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.locator('.avatar')).toBeFocused();
      await expect(page.locator('#access-form')).toHaveCount(0);
    }
    await page.reload();
    await expect(page.locator('.avatar')).toBeVisible();
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); }
});
