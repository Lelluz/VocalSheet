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
  return acceptJob(backend, created.data);
}

async function acceptJob(backend, { job, delegate }) {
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

test('the UI generates consecutive songs while keeping ready drafts, and blocks a parallel generation', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  let delegation, pending, received = 0, handoffs = 0;
  // Only the companion transport/inference is simulated; browser handoff, backend jobs and commits are real.
  await context.route('http://127.0.0.1:47831/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let value = { status: 'linked', model: { status: 'ready' } };
    if (path.endsWith('/info')) value = { component: 'vocalsheet-audio', version: '0.4.1', protocol: 1,
      maxFileBytes: 1048576, chunkBytes: 65536, windowReady: true, capabilities: ['file-echo', 'mdx-jobs', 'durable-mdx-v1', 'model-status-v1'],
      maxSourceBytes: 104857600, maxAudioSeconds: 300, maxResultBytes: 33554432, model: { status: 'ready' } };
    else if (path.endsWith('/pairings')) value = { id: 'p'.repeat(32), secret: 's'.repeat(43), code: '123456' };
    else if (path.endsWith('/claim')) value = { status: 'linked', token: 't'.repeat(43) };
    else if (path.endsWith('/durable-jobs')) {
      delegation = request.postDataJSON().delegation; received = 0; handoffs++;
      value = { id: 'j'.repeat(32), chunkBytes: 65536 };
    } else if (path.includes('/chunks/')) {
      const bytes = request.postDataBuffer(); received += bytes.length;
      value = { received, sha256: createHash('sha256').update(bytes).digest('hex') };
    } else if (path.endsWith('/start')) {
      const row = backend.db.prepare('SELECT source FROM audio_jobs WHERE id=?').get(delegation.id);
      pending = await acceptJob(backend, { job: { id: delegation.id, source: JSON.parse(row.source) }, delegate: delegation.token });
      value = {};
    }
    await route.fulfill({ json: value });
  });
  try {
    const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
    for (const id of ['first', 'second', 'third']) {
      await api.request('/songs', { method: 'POST', body: { id, title: `Brano ${id}`, artist: 'Fixture', lyrics: 'Parole' } });
      const upload = await fetch(`${backend.origin}/api/songs/${id}/audio/original`, { method: 'PUT', body: wav(),
        headers: { Cookie: api.cookie, Origin: backend.origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
      expect(upload.status).toBe(200); api.etag = upload.headers.get('etag'); await upload.body.cancel();
    }
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    const open = async id => {
      await page.locator(`[data-action="song-audio"][data-id="${id}"]`).click();
      await page.getByRole('tab', { name: 'Crea una base', exact: true }).click();
    };
    await open('first'); await page.locator('[data-companion-connect]').click();
    const generate = page.locator('[data-companion-generate]');
    const badge = page.locator('.audio-notifications-badge');
    await expect(generate).toBeEnabled(); await generate.click();
    await expect(page.locator('[data-companion-status]')).toContainText('Generazione avviata');
    await pending.complete();
    await expect(badge).toHaveText('1', { timeout: 10000 });
    const firstId = pending.id;
    await page.keyboard.press('Escape'); await open('second');
    await expect(page.locator('[data-companion-identity]')).toContainText('Brano second');
    await expect(page.locator('[data-companion-identity]')).not.toContainText('Brano first');
    await expect(generate).toBeEnabled(); await generate.focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-status]')).toContainText('Generazione avviata');
    const secondJob = pending;
    await page.keyboard.press('Escape'); await open('third');
    await expect(generate).toBeDisabled();
    await expect(page.locator('[data-companion-generation-status]')).toContainText('Brano second');
    expect(handoffs).toBe(2);
    await secondJob.complete();
    await expect(badge).toHaveText('2', { timeout: 10000 });
    await expect(generate).toBeEnabled();
    await expect(page.locator('[data-companion-identity]')).toContainText('Brano third');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: testInfo.outputPath('nuova-base-con-bozze-mobile.png'), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.locator('[data-action="toggle-audio-notifications"]').click();
    await page.locator(`[data-action="open-audio-job"][data-id="${firstId}"]`).click();
    await expect(page.locator('#audio-panel-title')).toHaveText('Brano first');
    await page.locator('[data-companion-persist]').click();
    await expect(badge).toHaveText('1');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="toggle-audio-notifications"]').click();
    await page.locator(`[data-action="open-audio-job"][data-id="${secondJob.id}"]`).click();
    await expect(page.locator('#audio-panel-title')).toHaveText('Brano second');
    await page.locator('[data-companion-persist]').click();
    await expect(badge).toBeHidden();
    const saved = readWorkspace(backend.db, backend.admin.id).songs;
    expect(saved.find(song => song.id === 'first').audio.instrumental.provenance.sourceAssetId).toBe(saved.find(song => song.id === 'first').audio.original.id);
    expect(saved.find(song => song.id === 'second').audio.instrumental.provenance.sourceAssetId).toBe(saved.find(song => song.id === 'second').audio.original.id);
    expect(saved.find(song => song.id === 'third').audio.instrumental).toBeUndefined();
  } finally { await context.close(); await backend.close(); }
});

test('twenty unsaved bases fill the limit; saving from notifications enables another generation without discarding receipts', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  const serverErrors = [];
  page.on('response', response => { if (response.url().includes('/api/') && response.status() >= 500) serverErrors.push([response.url(), response.status()]); });
  await context.route('http://127.0.0.1:47831/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const value = path.endsWith('/info') ? { component: 'vocalsheet-audio', version: '0.4.1', protocol: 1,
      maxFileBytes: 1048576, chunkBytes: 65536, windowReady: true, capabilities: ['file-echo', 'mdx-jobs', 'durable-mdx-v1'],
      maxSourceBytes: 104857600, maxAudioSeconds: 300, maxResultBytes: 33554432 }
      : path.endsWith('/pairings') ? { id: 'p'.repeat(32), secret: 's'.repeat(43), code: '123456' }
        : path.endsWith('/claim') ? { status: 'linked', token: 't'.repeat(43) } : { status: 'linked' };
    await route.fulfill({ json: value });
  });
  try {
    const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'limit', title: 'Brano con venti basi', artist: 'Fixture', lyrics: 'Parole' } });
    const uploaded = await fetch(`${backend.origin}/api/songs/limit/audio/original`, { method: 'PUT', body: wav(),
      headers: { Cookie: api.cookie, Origin: backend.origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
    expect(uploaded.status).toBe(200); api.etag = uploaded.headers.get('etag'); await uploaded.body.cancel();
    const previous = await createJob(backend, api, 'limit'); await previous.complete();
    expect((await api.request(`/audio-jobs/${previous.id}/commit`, { method: 'POST', body: { replace: false } })).status).toBe(200);
    let target;
    for (let index = 0; index < 20; index++) { target = await createJob(backend, api, 'limit'); await target.complete(); }
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"][data-id="limit"]').click();
    await page.getByRole('tab', { name: 'Crea una base', exact: true }).click();
    await page.locator('[data-companion-setup] > summary').click();
    await page.locator('[data-companion-connect]').click();
    const generate = page.locator('[data-companion-generate]');
    await expect(page.locator('[data-companion-status]')).toContainText('Pronta da ascoltare');
    await expect(page.locator('[data-companion-generation-status]')).toContainText('20 basi pronte non ancora salvate');
    await expect(generate).toBeDisabled();
    await expect(page.locator('.audio-notifications-badge')).toHaveText('20');
    await page.keyboard.press('Escape'); await page.setViewportSize({ width: 390, height: 740 });
    await page.locator('[data-action="toggle-audio-notifications"]').click();
    await expect(page.locator('#audio-notifications-list button')).toHaveCount(20);
    expect(await page.locator('#audio-notifications-list').evaluate(list => list.scrollHeight > list.clientHeight)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('venti-basi-mobile.png'), animations: 'disabled' });
    await page.locator(`[data-action="open-audio-job"][data-id="${target.id}"]`).click();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-companion-persist]').click();
    await expect(page.locator('.audio-notifications-badge')).toHaveText('19');
    await expect(generate).toBeEnabled();
    await expect(page.locator('[data-companion-generation-status]')).toBeEmpty();
    await api.request('/workspace');
    const next = await api.request('/audio-jobs', { method: 'POST', body: { songId: 'limit', id: randomUUID() } });
    expect(next.status).toBe(201);
    expect(backend.db.prepare("SELECT count(*) AS n FROM audio_jobs WHERE state='saved'").get().n).toBe(2);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental.source).toBe('generated');
    expect((await api.request(`/audio-jobs/${next.data.job.id}`, { method: 'DELETE' })).status).toBe(200);
    expect(serverErrors).toEqual([]);
  } finally { await context.close(); await backend.close(); }
});
