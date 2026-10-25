import { test, expect, chromium } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { testBackend, apiSession } from '../helpers/database.mjs';
import { login } from './backend.mjs';
import { startCompanion, openSongAudio, requestPair } from './companion-harness.mjs';
import { wav } from '../helpers/audio.mjs';
import { readWorkspace, openDatabase } from '../../server/db.mjs';
import { appApi } from '../../server/app-api.mjs';
import { createAudioStorage } from '../../server/audio-storage.mjs';

for (const mode of ['durable-slow', 'real', 'bundle']) test(`lavoro autonomo (${mode}): reload, browser completamente chiuso, recupero e salvataggio`, async ({}, testInfo) => {
  test.skip(mode !== 'durable-slow' && !process.env.VOCALSHEET_AUDIO_TEST_RUNTIME, 'Cache MDX verificata richiesta esplicitamente, nessun download.');
  test.skip(mode === 'bundle' && !process.env.VOCALSHEET_AUDIO_BUNDLE, 'Bundle esplicito con approvazione nativa.');
  test.setTimeout(240000);
  // Real same-origin server on the allowed, fixed port. No browser API forwarding or native transport mocks.
  const backend = await testBackend(), profile = await mkdtemp(join(tmpdir(), 'vocalsheet-durable-browser-'));
  const companion = await startCompanion(mode);
  const application = createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) return backend.handler(req, res);
    try {
      const path = new URL(req.url, 'http://127.0.0.1:3000').pathname;
      if (!/^\/(?:assets\/[A-Za-z0-9_.-]+|covers\/[A-Za-z0-9_.-]+)?$/.test(path)) { res.writeHead(404); return res.end(); }
      const file = resolve('dist', path === '/' ? 'index.html' : '.' + path);
      const bytes = await readFile(file);
      const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
      res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream'); res.end(bytes);
    } catch { res.writeHead(404); res.end(); }
  });
  let context, browserRequests = 0;
  const launch = async () => {
    context = await chromium.launchPersistentContext(profile, { channel: process.env.VOCALSHEET_TEST_BROWSER || undefined,
      headless: false, baseURL: 'http://127.0.0.1:3000',
      ignoreDefaultArgs: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
    context.on('request', request => { if (request.url().includes('/api/') || request.url().includes(':47831/')) browserRequests++; });
    return context.pages()[0];
  };
  try {
    await new Promise((resolve, reject) => { application.once('error', reject); application.listen(3000, '127.0.0.1', resolve); });
    const api = apiSession('http://127.0.0.1:3000'); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'generated', title: 'Tono sintetico autonomo', artist: 'Fixture', lyrics: 'Parole' } });
    const upload = await fetch('http://127.0.0.1:3000/api/songs/generated/audio/original', { method: 'PUT', body: wav(mode === 'durable-slow' ? 1 : 12),
      headers: { Cookie: api.cookie, Origin: 'http://127.0.0.1:3000', 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
    expect(upload.status).toBe(200); await upload.body.cancel();
    let page = await launch(); await page.goto('/'); await login(page); await openSongAudio(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-generate]')).toBeEnabled(); await page.locator('[data-companion-generate]').click();
    await expect(page.locator('[data-companion-status]')).toContainText('Generazione avviata: puoi chiudere la pagina', { timeout: 15000 });
    const job = backend.db.prepare('SELECT * FROM audio_jobs').get(); expect(job.claim).toBeTruthy();
    let background = null;
    if (mode === 'durable-slow') {
      const title = 'VocalSheet-continuity-' + randomUUID();
      await page.evaluate(value => { document.title = value; }, title);
      // Network loss is simulated; minimization and switching to the native Tk app are real Windows actions.
      await context.setOffline(true);
      background = await companion.command('background-browser', { title });
      expect(background).toEqual({ minimized: true, foregroundNative: true });
      const hiddenAt = Date.now();
      await expect.poll(() => Date.now() - hiddenAt, { timeout: 60000, intervals: [1000] }).toBeGreaterThan(50000);
      expect((await companion.command('snapshot')).linked).toHaveLength(0);
      expect(backend.db.prepare('SELECT state FROM audio_jobs WHERE id=?').get(job.id).state).toBe('processing');
      await context.setOffline(false);
    }
    await page.reload();
    await openSongAudio(page);
    await expect(page.locator('[data-companion-status]')).toContainText('Generazione', { timeout: 10000 });
    await context.close(); context = null;
    const closedAt = Date.now(), countWhenClosed = browserRequests;
    // Poll the backend DB only: absolutely no page or companion-link traffic during this interval.
    await expect.poll(() => Date.now() - closedAt, { timeout: 60000, intervals: [1000] }).toBeGreaterThan(mode === 'durable-slow' ? 20000 : 50000);
    expect(browserRequests).toBe(countWhenClosed);
    await expect.poll(() => backend.db.prepare('SELECT state FROM audio_jobs WHERE id=?').get(job.id).state,
      { timeout: 60000, intervals: [500] }).toBe('ready');
    if (!companion.native) expect((await companion.command('snapshot')).linked).toHaveLength(0);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental).toBeUndefined();
    const closedBrowserSeconds = (Date.now() - closedAt) / 1000;
    page = await launch(); await page.goto('/');
    await expect(page.locator('.audio-notifications-badge')).toHaveText('1');
    await page.locator('[data-action="toggle-audio-notifications"]').click();
    await page.locator('[data-action="open-audio-job"]').click();
    await expect(page.locator('[data-companion-preview]')).toBeEnabled(); await page.locator('[data-companion-preview]').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.buffered.length)).toBeGreaterThan(0);
    expect(await page.locator('audio').evaluate(audio => audio.paused)).toBe(true);
    await page.locator('.audio-player-toggle').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await page.locator('[data-companion-persist]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText('Base salvata nel brano');
    const saved = readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental;
    await api.request('/workspace'); const archive = (await api.request('/backup/archive')).data;
    const other = apiSession('http://127.0.0.1:3000'); await other.login('user@example.test'); await other.request('/workspace');
    const restored = await fetch('http://127.0.0.1:3000/api/restore/archive', { method: 'POST', body: archive,
      headers: { Cookie: other.cookie, Origin: 'http://127.0.0.1:3000', 'X-CSRF-Token': other.csrf, 'If-Match': other.etag, 'Content-Type': 'application/vnd.vocalsheet.backup' } });
    expect(restored.status).toBe(200); await restored.body.cancel();
    expect(readWorkspace(backend.db, backend.ordinary.id).songs[0].audio.instrumental).toEqual(saved);
    const report = { componentVersion: '0.4.1', capability: 'durable-mdx-v1', browser: context.browser().version(), channel: process.env.VOCALSHEET_TEST_BROWSER || 'chromium', mode,
      sourceHash: JSON.parse(job.source).hash, result: saved, closedBrowserSeconds, closedBrowserMinimumSeconds: mode === 'durable-slow' ? 20 : 50, requestsWhileBrowserClosed: 0,
      backendNativeTransportMocked: false, pairingApprovedByTkHarness: !companion.native, nativeApproval: companion.native, recoveredWithoutPairing: true, previewPlayed: true,
      backupRestore: true, temporaryProfile: true, nativeWindowsAppSwitchObserved: Boolean(background), background,
      backgroundPageNetworkLossSimulated: Boolean(background), backgroundSeconds: background ? 50 : 0,
      packagedRuntimeTest: companion.native, cleanWindowsTest: false, releaseReady: false,
      ...(companion.native ? { packageManifestSha256: createHash('sha256').update(await readFile(join(process.env.VOCALSHEET_AUDIO_BUNDLE, 'package-manifest.json'))).digest('hex') } : {}) };
    await writeFile(`test-results/durable-${mode}-${process.env.VOCALSHEET_TEST_BROWSER || 'chromium'}.json`, JSON.stringify(report, null, 2) + '\n');
    await testInfo.attach('continuità', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  } finally {
    await context?.close(); await new Promise(resolve => application.close(resolve)); await backend.close(); await companion.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('risultato completo: backend indisponibile, riavvio effettivo di supervisore e backend, sola consegna senza nuova inferenza', async ({}, testInfo) => {
  test.setTimeout(60000);
  const backend = await testBackend(), workRoot = join(backend.directory, 'supervisor');
  let handler = backend.handler, unavailable = true, companion;
  const server = createServer((req, res) => {
    if (unavailable && /\/native\/[^/]+\/(result|chunks\/\d+|complete)$/.test(req.url)) { req.resume(); res.writeHead(503); return res.end('{}'); }
    return handler(req, res);
  });
  const listen = () => new Promise((resolve, reject) => { server.once('error', reject); server.listen(3000, '127.0.0.1', resolve); });
  const stop = () => new Promise(resolve => server.close(resolve));
  try {
    await listen();
    const api = apiSession('http://127.0.0.1:3000'); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'generated', title: 'Tono per ripresa', artist: 'Fixture', lyrics: 'Parole' } });
    const input = wav();
    const uploaded = await fetch('http://127.0.0.1:3000/api/songs/generated/audio/original', { method: 'PUT', body: input,
      headers: { Cookie: api.cookie, Origin: 'http://127.0.0.1:3000', 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
    expect(uploaded.status).toBe(200); await uploaded.body.cancel();
    const created = (await api.request('/audio-jobs', { method: 'POST', body: { songId: 'generated', id: randomUUID() } })).data;
    companion = await startCompanion('persist', { workRoot });
    const local = async (path, data, token, method = 'POST', scheme = 'Bearer') => {
      const response = await fetch('http://127.0.0.1:47831' + path, { method, body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
        headers: { Origin: 'http://127.0.0.1:3000', 'Content-Type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json', ...(token ? { Authorization: `${scheme} ${token}` } : {}) } });
      expect(response.ok).toBe(true); return response.json();
    };
    const pair = await local('/v1/pairings', {});
    await companion.command('approve', { code: pair.code });
    const linked = await local(`/v1/pairings/${pair.id}/claim`, {}, pair.secret, 'POST', 'Pair');
    const started = await local('/v1/durable-jobs', { size: input.length, format: 'wav', sha256: createHash('sha256').update(input).digest('hex'),
      delegation: { id: created.job.id, token: created.delegate, expires: created.job.expires, acceptUntil: created.job.acceptUntil } }, linked.token);
    await local(`/v1/jobs/${started.id}/chunks/0`, input, linked.token, 'PUT');
    await local(`/v1/jobs/${started.id}/start`, {}, linked.token);
    await expect.poll(async () => (await companion.command('snapshot')).pendingResults).toBe(1);
    await expect.poll(async () => (await api.request(`/audio-jobs/${created.job.id}`)).data.state).toBe('delivery');
    await companion.close(); companion = null;
    await stop(); handler.close();
    companion = await startCompanion('persist', { workRoot });
    expect((await companion.command('snapshot')).workerProcesses).toBe(0);
    const restoredDb = openDatabase(backend.filename);
    handler = appApi({ db: restoredDb, storage: createAudioStorage(backend.storage.root) });
    unavailable = false; await listen();
    await expect.poll(() => restoredDb.prepare('SELECT state FROM audio_jobs WHERE id=?').get(created.job.id).state, { timeout: 15000 }).toBe('ready');
    await expect.poll(async () => (await companion.command('snapshot')).pendingResults).toBe(0);
    expect((await companion.command('snapshot')).workerProcesses).toBe(0);
    expect(readWorkspace(restoredDb, backend.admin.id).songs[0].audio.instrumental).toBeUndefined();
    const report = { componentVersion: '0.4.1', fixtureWorker: true, backendNativeTransportMocked: false, initialDeliveryHttp503: true,
      supervisorProcessRestarted: true, backendProcessStateReopened: true, recoveredWorkerProcesses: 0, resultDeliveredOnce: true,
      draftState: 'ready', inferenceResumed: false, privateTemporaryRoot: true, releaseReady: false };
    await writeFile('test-results/durable-recovery.json', JSON.stringify(report, null, 2) + '\n');
    await testInfo.attach('ripresa consegna', { body: JSON.stringify(report), contentType: 'application/json' });
  } finally { await companion?.close(); await stop(); if (handler.db.open) handler.close(); await backend.close(); }
});
