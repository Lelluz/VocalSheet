import { test, expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('generation guides setup, preserves disclosures and saves recovered drafts with the keyboard', async ({ page, context }) => {
  const backend = await attachBackend(context);
  let model = 'missing';
  // Component transport is simulated; draft delivery, recovery and commit use the real temporary backend.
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
    const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'generation', title: 'Una canzone <Live> & una lunga serata', artist: 'Artista di prova', lyrics: 'Parole' } });
    const uploaded = await fetch(backend.origin + '/api/songs/generation/audio/original', { method: 'PUT', body: wav(),
      headers: { Cookie: api.cookie, Origin: backend.origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav', 'X-File-Name': 'traccia-con-voce.wav' } });
    expect(uploaded.status).toBe(200); await uploaded.body.cancel();
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"]').click();
    await page.getByRole('tab', { name: 'Crea una base', exact: true }).click();
    const setup = page.locator('[data-companion-setup]');
    await expect(setup).toHaveJSProperty('open', true);
    await expect(page.locator('[aria-current="step"]')).toHaveText('1 Collega');
    await expect(page.locator('[data-companion-secondary]')).toBeHidden();
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-model-status]')).toContainText('Installa modello nel passo 1');
    await expect(page.locator('[data-companion-model-refresh]')).toBeVisible();
    await expect(page.locator('[data-companion-generate]')).toBeDisabled();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-companion-model-refresh]').focus();
    model = 'ready'; await page.keyboard.press('Enter');
    await expect(setup).toHaveJSProperty('open', false);
    await expect(page.locator('[data-companion-title]')).toBeFocused();
    await expect(page.locator('[data-companion-generate]')).toBeEnabled();
    // A manual expansion is retained across tab changes and refreshes.
    await setup.locator(':scope > summary').focus(); await page.keyboard.press('Enter');
    await page.getByRole('tab', { name: 'File salvati', exact: true }).click();
    await page.getByRole('tab', { name: 'Crea una base', exact: true }).click();
    await expect(setup).toHaveJSProperty('open', true);
    await page.locator('[data-companion-model-refresh]').click();
    await expect(setup).toHaveJSProperty('open', true);
    await page.locator('[data-companion-generate]').focus();

    const created = (await api.request('/audio-jobs', { method: 'POST', body: { songId: 'generation', id: randomUUID() } })).data;
    const native = async (suffix, body) => {
      const bytes = Buffer.isBuffer(body);
      const response = await fetch(`${backend.origin}/api/audio-jobs/native/${created.job.id}${suffix}`, { method: bytes ? 'PUT' : 'POST',
        headers: { Authorization: `Bearer ${created.delegate}`, 'Content-Type': bytes ? 'application/octet-stream' : 'application/json' },
        body: bytes ? body : JSON.stringify(body) });
      expect(response.status).toBe(200); await response.body.cancel();
    };
    await native('/accept', { claim: 'x'.repeat(32), sourceHash: created.job.source.hash, componentVersion: '0.4.1' });
    await expect(page.locator('[data-companion-status]')).toContainText('Generazione avviata', { timeout: 10000 });
    await expect(page.locator('[data-companion-generate]')).toBeHidden();
    await expect(page.locator('[data-companion-title]')).toBeFocused();
    await expect(setup).toHaveJSProperty('open', false);
    const frame = Buffer.alloc(835); frame.set([255, 251, 208, 0]);
    const result = Buffer.concat(Array.from({ length: 100 }, () => frame));
    await native('/result', { size: result.length, sha256: createHash('sha256').update(result).digest('hex') });
    for (let offset = 0; offset < result.length; offset += 65536) await native(`/chunks/${offset / 65536}`, result.subarray(offset, offset + 65536));
    await native('/complete', {});
    await expect(page.locator('[data-companion-title]')).toHaveText('La base è pronta', { timeout: 10000 });
    await expect(page.locator('[aria-current="step"]')).toHaveText('3 Ascolta e salva');
    await expect(page.locator('[data-companion-identity]')).toContainText('<Live> &');
    await expect(page.locator('[data-companion-identity]')).toContainText('traccia-con-voce.wav');
    await expect(page.locator('[data-companion-identity] live')).toHaveCount(0);
    await expect(page.locator('[data-companion-preview]')).toBeEnabled();
    await expect(page.locator('[data-companion-save]')).toBeVisible();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental).toBeUndefined();
    await page.emulateMedia({ colorScheme: 'dark' });
    for (const [width, height, label] of [[1280, 1000, 'desktop'], [390, 844, 'mobile']]) {
      await page.setViewportSize({ width, height });
      await page.locator('.audio-panel').evaluate(panel => { panel.scrollTop = 0; });
      expect(await page.locator('.audio-panel').evaluate(panel => panel.scrollWidth <= panel.clientWidth)).toBe(true);
      await page.screenshot({ path: `test-results/audio-generation-ready-${label}.png`, animations: 'disabled' });
    }
    await page.locator('.audio-generation-work').screenshot({ path: 'test-results/audio-generation-result-mobile.png', animations: 'disabled' });
    await page.locator('[data-companion-preview]').focus(); await page.keyboard.press('Tab');
    await expect(page.locator('[data-companion-persist]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-title]')).toHaveText('La base è stata salvata');
    await expect(page.locator('[data-companion-persist]')).toBeDisabled();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental.source).toBe('generated');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="song-audio"]')).toBeFocused();
  } finally { await context.close(); await backend.close(); }
});
