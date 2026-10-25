// Opt-in: vero eseguibile, approvazione/chiusura nella finestra nativa, nessun hook nel pacchetto.
import { test, expect } from '@playwright/test';
import { randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { testBackend, apiSession } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';
import { startCompanion, openSongAudio, requestPair } from './companion-harness.mjs';
import { attachBackend, login } from './backend.mjs';
import { readWorkspace } from '../../server/db.mjs';

const origin = 'http://127.0.0.1:3000';
const enabled = process.env.VOCALSHEET_AUDIO_BUNDLE && process.env.VOCALSHEET_AUDIO_TEST_RUNTIME;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function local(path, data, token, method = 'POST', scheme = 'Bearer') {
  return fetch('http://127.0.0.1:47831' + path, { method,
    body: Buffer.isBuffer(data) ? data : JSON.stringify(data),
    headers: { Origin: origin, 'Content-Type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json',
      ...(token ? { Authorization: `${scheme} ${token}` } : {}) } });
}

async function pairNative() {
  const response = await local('/v1/pairings', {}); expect(response.ok).toBe(true);
  const pair = await response.json();
  console.log(`BUNDLE NATIVO: confrontare origine ${origin} e codice ${pair.code}, poi Approva nella finestra.`);
  let linked;
  await expect.poll(async () => {
    const claim = await local(`/v1/pairings/${pair.id}/claim`, {}, pair.secret, 'POST', 'Pair');
    const value = await claim.json();
    if (claim.ok && value.token) linked = value;
    return Boolean(linked);
  }, { timeout: 60000, intervals: [500] }).toBe(true);
  return linked;
}

async function source(api, seconds = 12) {
  await api.request('/workspace');
  await api.request('/songs', { method: 'POST', body: { id: 'generated', title: 'Sintetico bundle', artist: 'Fixture', lyrics: 'Parole' } });
  const input = wav(seconds);
  const uploaded = await fetch(origin + '/api/songs/generated/audio/original', { method: 'PUT', body: input,
    headers: { Cookie: api.cookie, Origin: origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
  expect(uploaded.status).toBe(200); await uploaded.body.cancel();
  return input;
}

async function start(api, linked, input) {
  const response = await api.request('/audio-jobs', { method: 'POST', body: { songId: 'generated', id: randomUUID() } });
  expect(response.status).toBe(201);
  const created = response.data;
  const job = await local('/v1/durable-jobs', { size: input.length, format: 'wav', sha256: hash(input),
    delegation: { id: created.job.id, token: created.delegate, expires: created.job.expires, acceptUntil: created.job.acceptUntil } }, linked.token);
  expect(job.ok).toBe(true); const value = await job.json();
  for (let offset = 0; offset < input.length; offset += 65536) {
    const chunk = await local(`/v1/jobs/${value.id}/chunks/${offset / 65536}`, input.subarray(offset, offset + 65536), linked.token, 'PUT');
    expect(chunk.ok).toBe(true); await chunk.body.cancel();
  }
  const started = await local(`/v1/jobs/${value.id}/start`, {}, linked.token);
  expect(started.ok).toBe(true); await started.body.cancel();
  await expect.poll(async () => (await api.request(`/audio-jobs/${created.job.id}`)).data.state,
    { timeout: 15000 }).toMatch(/accepted|processing/);
  return { ...created, nativeId: value.id };
}

async function evidence(name, report, testInfo) {
  report = { componentVersion: '0.4.1', capability: 'durable-mdx-v1', releaseReady: false,
    packagedRuntimeTest: true, cleanWindowsTest: false, syntheticRealMDX: true,
    packageManifestSha256: hash(await readFile(join(process.env.VOCALSHEET_AUDIO_BUNDLE, 'package-manifest.json'))), ...report };
  await writeFile(`test-results/${name}.json`, JSON.stringify(report, null, 2) + '\n');
  await testInfo.attach(name, { body: JSON.stringify(report), contentType: 'application/json' });
}

test('bundle: backend realmente assente, risultato completo DPAPI, riavvio e sola consegna', async ({}, testInfo) => {
  test.skip(!enabled, 'Bundle e cache MDX da indicare esplicitamente.'); test.setTimeout(300000);
  const backend = await testBackend(), workRoot = join(backend.directory, 'supervisor');
  const server = createServer(backend.handler);
  const listen = () => new Promise((resolve, reject) => { server.once('error', reject); server.listen(3000, '127.0.0.1', resolve); });
  const stop = () => new Promise(resolve => server.close(resolve));
  let companion;
  try {
    await listen();
    const api = apiSession(origin); await api.login(); const input = await source(api);
    companion = await startCompanion('bundle', { workRoot });
    const linked = await pairNative(), created = await start(api, linked, input);
    await stop();
    await expect.poll(async () => (await companion.command('snapshot')).pendingResults,
      { timeout: 90000, intervals: [500] }).toBe(1);
    const directory = join(workRoot, 'runtime/deliveries', created.job.id);
    const manifestBytes = await readFile(join(directory, 'manifest.json'));
    const delegateBytes = await readFile(join(directory, 'delegate.bin'));
    const manifest = JSON.parse(manifestBytes);
    expect(manifest.state).toBe('complete');
    expect(manifestBytes.includes(Buffer.from(created.delegate))).toBe(false);
    expect(delegateBytes.includes(Buffer.from(created.delegate))).toBe(false);
    const resultHash = hash(await readFile(join(directory, 'result.mp3')));
    expect(resultHash).toBe(manifest.result.sha256);
    expect((await companion.command('snapshot')).inferenceWorkersObserved).toBe(1);
    await companion.close(); companion = null;
    // Stesso filesystem, nuovo processo del vero EXE, ancora senza backend.
    companion = await startCompanion('bundle', { workRoot });
    expect((await companion.command('snapshot')).workerProcesses).toBe(0);
    expect((await companion.command('snapshot')).inferenceWorkersObserved).toBe(0);
    expect(hash(await readFile(join(directory, 'result.mp3')))).toBe(resultHash);
    await listen();
    await expect.poll(() => backend.db.prepare('SELECT state FROM audio_jobs WHERE id=?').get(created.job.id).state,
      { timeout: 45000 }).toBe('ready');
    await expect.poll(async () => (await companion.command('snapshot')).pendingResults).toBe(0);
    expect((await companion.command('snapshot')).workerProcesses).toBe(0);
    expect((await companion.command('snapshot')).inferenceWorkersObserved).toBe(0);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental).toBeUndefined();
    const draft = (await api.request(`/audio-jobs/${created.job.id}`)).data;
    expect(draft.result.sha256).toBe(resultHash);
    await evidence('bundle-durable-recovery', { actualBackendListenerStopped: true, nativeApproval: true,
      supervisorProcessRestarted: true, resultHash, encryptedDelegateBytes: delegateBytes.length,
      plaintextDelegateAbsent: true, dpapiDecryptionRequiredForSuccessfulRecovery: true,
      resumedInference: false, recoveredWorkerProcesses: 0, backendDraftState: draft.state,
      recoveredInferenceWorkersObserved: 0, processSamplingIntervalSeconds: 0.1,
      nativeTransportMocked: false, result: draft.result }, testInfo);
  } finally { await companion?.close(); await stop(); await backend.close(); }
});

test('bundle: revoche native, account e logout durante MDX arrestano i figli senza consegna', async ({}, testInfo) => {
  test.skip(!enabled, 'Bundle e cache MDX da indicare esplicitamente.'); test.setTimeout(360000);
  const backend = await testBackend(), server = createServer(backend.handler);
  let companion;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(3000, '127.0.0.1', resolve); });
    const admin = apiSession(origin); await admin.login();
    const api = apiSession(origin); await api.login('user@example.test'); const input = await source(api, 60);
    companion = await startCompanion('bundle'); const linked = await pairNative();
    const results = [];
    for (const action of ['native', 'cancel', 'revoke-sessions', 'disable', 'logout']) {
      // Ogni caso avvia un nuovo trasferimento: il lease non viene rinnovato durante il worker.
      const heartbeat = await local('/v1/link/heartbeat', {}, linked.token);
      expect(heartbeat.ok).toBe(true); await heartbeat.body.cancel();
      const created = await start(api, linked, input);
      await expect.poll(async () => {
        const response = await local(`/v1/jobs/${created.nativeId}`, undefined, linked.token, 'GET');
        expect(response.ok).toBe(true); return (await response.json()).phase;
      }, { timeout: 30000 }).toBe('separate');
      expect((await companion.command('snapshot')).workerProcesses).toBeGreaterThan(0);
      if (action === 'native') {
        console.log(`BUNDLE NATIVO: premere Revoca lavoro ${created.nativeId.slice(0, 6)} durante MDX nella finestra.`);
      } else {
        const response = action === 'cancel'
          ? await api.request(`/audio-jobs/${created.job.id}`, { method: 'DELETE' })
          : action === 'revoke-sessions'
            ? await admin.request(`/admin/users/${backend.ordinary.id}/revoke-sessions`, { method: 'POST', body: {} })
            : action === 'disable'
              ? await admin.request(`/admin/users/${backend.ordinary.id}`, { method: 'PATCH', body: { active: false } })
              : await api.request('/auth/logout', { method: 'POST', body: {} });
        expect(response.status).toBe(200);
      }
      await expect.poll(async () => (await companion.command('snapshot')).workerProcesses, { timeout: 20000 }).toBe(0);
      await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
      await expect.poll(async () => (await companion.command('snapshot')).pendingResults).toBe(0);
      await expect.poll(() => backend.db.prepare('SELECT state FROM audio_jobs WHERE id=?').get(created.job.id).state).toBe('cancelled');
      const job = backend.db.prepare('SELECT state, storage_key FROM audio_jobs WHERE id=?').get(created.job.id);
      expect(job.state).toBe('cancelled');
      expect(job.storage_key).toBeNull();
      expect(readWorkspace(backend.db, backend.ordinary.id).songs[0].audio.instrumental).toBeUndefined();
      results.push({ action, workerPhaseObserved: 'separate', workerProcessesBefore: true,
        workerProcesses: 0, pendingResults: 0, temporaryFiles: 0, backendState: job.state, generatedAsset: false });
      if (action === 'disable') expect((await admin.request(`/admin/users/${backend.ordinary.id}`, { method: 'PATCH', body: { active: true } })).status).toBe(200);
      if (['revoke-sessions', 'disable'].includes(action)) expect((await api.login('user@example.test')).status).toBe(200);
    }
    await evidence('bundle-durable-revocations', { nativeApproval: true, nativeTransportMocked: false, cases: results }, testInfo);
  } finally { await companion?.close(); await new Promise(resolve => server.close(resolve)); await backend.close(); }
});

test('bundle storico 0.3.0: aggiornamento richiesto, nessun lavoro persistente, upload manuale disponibile', async ({ page, context }, testInfo) => {
  test.skip(!process.env.VOCALSHEET_AUDIO_LEGACY_BUNDLE || !process.env.VOCALSHEET_AUDIO_TEST_RUNTIME,
    'Bundle storico da indicare esplicitamente; non viene ricostruito.'); test.setTimeout(150000);
  const backend = await attachBackend(context);
  let companion;
  try {
    const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'generated', title: 'Compatibilità precedente', artist: 'Fixture', lyrics: '' } });
    const response = await fetch(backend.origin + '/api/songs/generated/audio/original', { method: 'PUT', body: wav(),
      headers: { Cookie: api.cookie, Origin: backend.origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
    expect(response.status).toBe(200); await response.body.cancel();
    companion = await startCompanion('legacy-bundle');
    await page.goto('/'); await login(page); await openSongAudio(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-status]')).toContainText('Aggiorna VocalSheet Audio alla versione 0.4.0');
    await expect(page.locator('[data-companion-generate]')).toBeHidden();
    expect(backend.db.prepare('SELECT COUNT(*) AS count FROM audio_jobs').get().count).toBe(0);
    await page.getByRole('tab', { name: 'File salvati', exact: true }).click();
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ name: 'base-manuale.wav', mimeType: 'audio/wav', buffer: wav(0.5) });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toContainText('Audio salvato');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental.source).toBe('upload');
    const report = { actualLegacyExecutable: true, componentVersion: '0.3.0', protocol: 1, nativeApproval: true,
      durableAvailable: false, persistentJobsCreated: 0, manualUpload: true, cleanWindowsTest: false,
      packageManifestSha256: hash(await readFile(join(process.env.VOCALSHEET_AUDIO_LEGACY_BUNDLE, 'package-manifest.json'))) };
    await writeFile('test-results/bundle-legacy.json', JSON.stringify(report, null, 2));
    await testInfo.attach('compatibilità reale', { body: JSON.stringify(report), contentType: 'application/json' });
  } finally { await page.close(); await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion?.close(); }
});
