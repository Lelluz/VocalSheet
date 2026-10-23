import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

function contrast(foreground, background) {
  const luminance = color => {
    const channels = color.match(/[\d.]+/g).slice(0, 3).map(value => {
      const channel = Number(value) / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    });
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + .05) / (values[1] + .05);
}

async function expectReadableTheme(page) {
  const colors = await page.locator('.song-card').evaluate(card => {
    const style = element => getComputedStyle(element);
    const button = style(document.querySelector('.heading-actions .primary'));
    return {
      title: style(card.querySelector('.song-info > strong')).color,
      artist: style(card.querySelector('.song-info > span')).color,
      card: style(card).backgroundImage.match(/rgb\([^)]+\)/g) || [style(card).backgroundColor],
      button: button.color,
      gradient: button.backgroundImage.match(/rgb\([^)]+\)/g),
    };
  });
  for (const background of colors.card) {
    expect(contrast(colors.title, background)).toBeGreaterThanOrEqual(7);
    expect(contrast(colors.artist, background)).toBeGreaterThanOrEqual(4.5);
  }
  expect(colors.gradient?.length).toBe(2);
  for (const background of colors.gradient) expect(contrast(colors.button, background)).toBeGreaterThanOrEqual(4.5);
}

test('theme follows the system, supports keyboard switching and keeps per-account preferences after reload', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const client = apiSession(backend.origin);
    await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: {
      id: 'theme-song', title: 'La sera sul palco', artist: 'Voce e pianoforte',
      lyrics: '[STROFA]\nUna luce nella sera\nLa mia voce resterà\n\n[RITORNELLO]\nCanta ancora insieme a me', key: 'Re', notes: 'Intro al pianoforte',
    } });
    await client.request('/setlists', { method: 'POST', body: { id: 'theme-set', name: 'Concerto al tramonto', songIds: ['theme-song'] } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'theme-set', selectedSongId: 'theme-song' } });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: 'test-results/tema-accesso-scuro.png', fullPage: true, animations: 'disabled' });
    await login(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.paper')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expectReadableTheme(page);
    await page.screenshot({ path: 'test-results/tema-studio-scuro.png', fullPage: true, animations: 'disabled' });

    await page.locator('.avatar').click();
    await page.locator('#theme-select').selectOption('light');
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.keyboard.press('Escape');
    await expectReadableTheme(page);
    await page.screenshot({ path: 'test-results/tema-studio-chiaro.png', fullPage: true, animations: 'disabled' });
    const toggle = page.getByRole('button', { name: 'Tema scuro', exact: true });
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('.avatar').click();
    await expect(page.locator('#theme-select')).toHaveValue('dark');
    await page.screenshot({ path: 'test-results/tema-impostazioni-scuro.png', fullPage: true, animations: 'disabled' });
    await page.locator('#theme-select').selectOption('system');
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('system');
    await page.locator('#theme-select').focus();
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('#theme-select')).toBeFocused();
    await page.keyboard.press('Escape');

    const editText = page.getByRole('button', { name: 'Modifica testo', exact: true });
    await editText.focus();
    await page.keyboard.press('Enter');
    await page.locator('#song-form [name="lyrics"]').fill('Bozza durante il cambio del sistema');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('#song-form [name="lyrics"]')).toHaveValue('Bozza durante il cambio del sistema');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.keyboard.press('Escape');
    await expect(editText).toBeFocused();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Apri navigazione' }).click();
    await page.locator('[data-action="view-library"]').click();
    await page.locator('#library-search').fill('La sera');
    await toggle.click();
    await expect(page.locator('#library-search')).toHaveValue('La sera');
    await expect(page.locator('.library-card')).toHaveCount(1);
    await toggle.click();
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('dark');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/tema-mobile-scuro.png', fullPage: true, animations: 'disabled' });
    await page.locator('[data-action="edit-song"]').click();
    await page.locator('#song-form [name="lyrics"]').fill('Bozza da conservare');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('#song-form [name="lyrics"]')).toHaveValue('Bozza da conservare');
    await page.screenshot({ path: 'test-results/tema-editor-scuro.png', fullPage: true, animations: 'disabled' });
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Apri navigazione' }).click();
    await page.locator('[data-action="logout"]').click();
    await expect(page.locator('#access-form')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await login(page, 'user@example.test');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  } finally { await backend.close(); }
});
