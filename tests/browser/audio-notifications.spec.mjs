import { test, expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { attachBackend, login } from './backend.mjs';
import { apiSession, png } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';

// Simulated MDX delivery through real APIs; DB, media and browser context are temporary.
async function createJob(backend, client, songId) {
  const created = await client.request('/audio-jobs', { method: 'POST', body: { songId, id: randomUUID() } });
  expect(created.status).toBe(201);
  const { job, delegate } = created.data;
  const native = async (suffix, body) => {
    const bytes = Buffer.isBuffer(body);
    const response = await fetch(`${backend.origin}/api/audio-jobs/native/${job.id}${suffix}`, {
      method: bytes ? 'PUT' : 'POST',
      headers: { Authorization: `Bearer ${delegate}`, 'Content-Type': bytes ? 'application/octet-stream' : 'application/json' },
      body: bytes ? body : JSON.stringify(body),
    });
    expect(response.status).toBe(200); await response.body.cancel();
  };
  await native('/accept', { claim: 'x'.repeat(32), sourceHash: job.source.hash, componentVersion: '0.4.1' });
  return { id: job.id, complete: async () => {
    const frame = Buffer.alloc(835); frame.set([255, 251, 208, 0]);
    const bytes = Buffer.concat(Array.from({ length: 100 }, () => frame));
    await native('/result', { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
    for (let offset = 0; offset < bytes.length; offset += 65536) await native(`/chunks/${offset / 65536}`, bytes.subarray(offset, offset + 65536));
    await native('/complete', {});
  } };
}

test('header notifications recover every unsaved base and open the exact song and job for explicit saving', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    const title = 'Una base <pronta> & una voce';
    for (const [id, name] of [['first', title], ['second', 'Un altro brano']]) {
      expect((await client.request('/songs', { method: 'POST', body: { id, title: name, artist: 'Artista di prova', lyrics: 'Parole' } })).status).toBe(200);
      const response = await fetch(`${backend.origin}/api/songs/${id}/audio/original`, { method: 'PUT', body: wav(),
        headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav' } });
      expect(response.status).toBe(200); client.etag = response.headers.get('etag'); await response.body.cancel();
    }
    const coverResponse = await client.request('/songs/first/cover', { method: 'PUT', body: { base64: png.toString('base64'), mime: 'image/png' } });
    expect(coverResponse.status).toBe(200);
    const savedCover = readWorkspace(backend.db, backend.admin.id).songs.find(song => song.id === 'first').cover;
    await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Concerto di prova', songIds: ['first', 'second'] } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: 'first' } });
    const first = await createJob(backend, client, 'first');
    let polls = 0;
    const commits = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname === '/api/audio-jobs') polls++;
      if (request.url().endsWith('/commit')) commits.push(request.url());
    });
    await page.goto('/'); await login(page);
    const bell = page.locator('[data-action="toggle-audio-notifications"]');
    const panel = page.locator('#audio-notifications-panel');
    const notifications = page.locator('#audio-notifications-list button');
    const badge = bell.locator('.audio-notifications-badge');
    await expect(page.locator('#audio-jobs-status')).toHaveCount(0);
    await expect(badge).toBeHidden();
    await bell.focus(); await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Nessuna base da salvare');
    await page.keyboard.press('Escape'); await expect(bell).toBeFocused();
    await first.complete();
    await expect(badge).toHaveText('1', { timeout: 10000 });
    const another = await createJob(backend, client, 'first'); await another.complete();
    const second = await createJob(backend, client, 'second'); await second.complete();
    await expect(badge).toHaveText('3', { timeout: 10000 });
    await bell.click();
    await expect(notifications).toHaveCount(3);
    await expect(panel.locator('strong').filter({ hasText: title })).toHaveCount(2);
    const exactJob = panel.locator(`[data-id="${another.id}"]`);
    await expect(exactJob.locator('.cover img')).toHaveAttribute('src', savedCover);
    await expect.poll(() => exactJob.locator('.cover img').evaluate(image => image.naturalWidth)).toBe(1);
    await expect(panel.locator(`[data-id="${second.id}"] .cover svg`)).toHaveCount(1);
    await expect(panel.locator(`[data-id="${second.id}"] .cover img`)).toHaveCount(0);
    await exactJob.focus();
    const beforePoll = polls;
    await expect.poll(() => polls, { timeout: 10000 }).toBeGreaterThan(beforePoll);
    await expect(exactJob).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath('notifiche-desktop-chiaro.png'), animations: 'disabled' });
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
    await expect(page.locator('#audio-panel-title')).toHaveText(title);
    await expect(page.getByRole('tab', { name: 'Crea una base', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-companion-persist]')).toBeEnabled();
    expect(commits).toHaveLength(0);
    // The notification list remains usable above an already open audio panel.
    await bell.click(); await exactJob.click();
    await expect(page.locator('#audio-panel-title')).toHaveText(title);
    await page.keyboard.press('Escape'); await expect(bell).toBeFocused();
    await expect(badge).toHaveText('3');
    await page.locator('[data-action="view-library"]').click();
    await bell.click(); await panel.locator(`[data-id="${second.id}"]`).click();
    await expect(page.locator('#audio-panel-title')).toHaveText('Un altro brano');
    await page.locator('[data-companion-persist]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText('Base salvata nel brano');
    await expect(badge).toHaveText('2');
    expect(commits).toEqual([`http://127.0.0.1:5173/api/audio-jobs/${second.id}/commit`]);
    expect(readWorkspace(backend.db, backend.admin.id).songs.find(song => song.id === 'second').audio.instrumental.source).toBe('generated');
    await page.keyboard.press('Escape'); await expect(bell).toBeFocused();
    await page.reload();
    await expect(badge).toHaveText('2', { timeout: 10000 });
    await page.locator('[data-action="toggle-theme"]').click();
    await page.setViewportSize({ width: 360, height: 740 });
    await bell.focus(); await page.keyboard.press('Enter');
    await expect(notifications).toHaveCount(2);
    const bounds = await panel.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(740);
    expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(await page.locator('.topbar').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('notifiche-mobile-scuro.png'), animations: 'disabled' });
    await page.getByRole('button', { name: 'Chiudi notifiche', exact: true }).focus(); await page.keyboard.press('Enter');
    await expect(panel).toBeHidden(); await expect(bell).toBeFocused();
    await bell.click(); await page.locator('.breadcrumbs').click(); await expect(panel).toBeHidden();
    // Expiry removes unsaved drafts as well, without relying on opening the panel.
    backend.db.prepare("UPDATE audio_jobs SET draft_until=? WHERE state='ready'").run(Date.now() - 1);
    await expect(badge).toBeHidden({ timeout: 10000 });
    await bell.click(); await expect(panel).toContainText('Nessuna base da salvare');
    await page.screenshot({ path: testInfo.outputPath('notifiche-vuote-mobile.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Apri navigazione', exact: true }).click(); await page.locator('[data-action="logout"]').click();
    await expect(bell).toHaveCount(0);
    await login(page, 'user@example.test');
    await bell.click(); await expect(notifications).toHaveCount(0);
  } finally { await context.close(); await backend.close(); }
});
