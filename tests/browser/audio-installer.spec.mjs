import { test, expect } from '@playwright/test';
import { mkdtemp, writeFile, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { attachBackend, login } from './backend.mjs';

test('audio installer availability, keyboard download and narrow settings use a temporary package', async ({ page, context }) => {
  const directory = await mkdtemp(join(tmpdir(), 'vocalsheet-installer-browser-'));
  const filename = join(directory, 'fixture.exe');
  const backend = await attachBackend(context, { audioInstaller: filename });
  const openSettings = async () => {
    await page.locator('.topbar [data-action="settings"]').click();
    await page.getByRole('button', { name: 'Audio locale', exact: true }).click();
  };
  try {
    await page.goto('/'); await login(page); await openSettings();
    const link = page.locator('[data-companion-installer]');
    await expect(link).toBeHidden();
    await expect(page.locator('[data-companion-installer-status]')).toContainText('Installer non disponibile');
    await page.keyboard.press('Escape');
    // Transport fixture only: never execute these synthetic bytes.
    await writeFile(filename, Buffer.from('MZ synthetic installer fixture'));
    await openSettings();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/api/downloads/audio-installer');
    await expect(page.locator('[data-companion-installer-status]')).toContainText('Windows x64');
    // Download navigations bypass the API forwarding fixture in Chromium.
    await link.evaluate((el, origin) => { el.href = origin + '/api/downloads/audio-installer'; }, backend.origin);
    await link.focus();
    const pending = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const download = await pending;
    expect(download.suggestedFilename()).toBe('VocalSheetAudio-setup.exe');
    expect(await download.failure()).toBeNull();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(link).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
  } finally {
    await context.unrouteAll({ behavior: 'wait' });
    await backend.close();
    await rm(filename, { force: true }); await rmdir(directory);
  }
});

test('model setup explains the missing step and refreshes readiness on narrow screens', async ({ page, context }) => {
  const backend = await attachBackend(context);
  let model = 'missing';
  await context.route('http://127.0.0.1:47831/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const value = path.endsWith('/info') ? { component: 'vocalsheet-audio', version: '0.4.1', protocol: 1,
      maxFileBytes: 1048576, chunkBytes: 65536, windowReady: true, capabilities: ['file-echo', 'mdx-jobs', 'durable-mdx-v1', 'model-status-v1'],
      maxSourceBytes: 104857600, maxAudioSeconds: 300, maxResultBytes: 33554432, model: { status: model } }
      : path.endsWith('/pairings') ? { id: 'p'.repeat(32), secret: 's'.repeat(43), code: '123456' }
        : path.endsWith('/claim') ? { status: 'linked', token: 't'.repeat(43) }
          : { status: 'linked', model: { status: model } };
    await route.fulfill({ json: value });
  });
  try {
    await page.goto('/'); await login(page);
    await page.locator('.topbar [data-action="settings"]').click();
    await page.getByRole('button', { name: 'Audio locale', exact: true }).click();
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-disconnect]')).toHaveText('Scollega questa scheda');
    await expect(page.locator('[data-companion-model-status]')).toContainText('Installa modello nel passo 1');
    await expect(page.locator('[data-companion-source]')).toBeDisabled();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-companion-model-refresh]').focus();
    model = 'downloading'; await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-model-status]')).toContainText('Download del modello MDX in corso');
    model = 'ready'; await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-model-status]')).toHaveText('Modello MDX pronto.');
    await expect(page.locator('[data-companion-source]')).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
  } finally {
    await context.unrouteAll({ behavior: 'wait' });
    await backend.close();
  }
});
