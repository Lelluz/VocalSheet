import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { attachBackend, login } from './backend.mjs';
import { wav } from '../helpers/audio.mjs';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';
import { youtubeFixture } from '../helpers/youtube.mjs';

async function startCompanion(mode = 'success') {
  // Nessun pip/download. Runtime già preparato; copie e lavori sempre temporanei.
  const args = mode === 'bundle'
    ? ['-I', 'tests/helpers/companion-bundle.py', process.env.VOCALSHEET_AUDIO_BUNDLE, process.env.VOCALSHEET_AUDIO_TEST_RUNTIME]
    : ['-I', 'tests/helpers/companion-service.py', mode];
  if (mode === 'real') args.push(process.env.VOCALSHEET_AUDIO_TEST_RUNTIME);
  const child = spawn(process.env.VOCALSHEET_AUDIO_PYTHON || 'python', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  let output = ''; child.stderr.on('data', bytes => { output += bytes.toString(); });
  child.on('error', error => { output += error.message; });
  const queued = [], waiters = [];
  lines.on('line', line => { const value = JSON.parse(line); if (waiters.length) waiters.shift()(value); else queued.push(value); });
  const next = () => queued.length ? Promise.resolve(queued.shift()) : new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Avvio/risposta del componente non riuscito: ${output}`)), mode === 'bundle' ? 25000 : 8000);
    waiters.push(value => { clearTimeout(timer); resolve(value); });
  });
  try {
    expect(await next()).toEqual({ ready: true });
  } catch (error) { child.stdin.end(); throw error; }
  return {
    native: mode === 'bundle',
    command: (operation, extra = {}) => { child.stdin.write(JSON.stringify({ operation, ...extra }) + '\n'); return next(); },
    close: async () => {
      if (mode === 'bundle') console.log('BUNDLE NATIVO: chiudere la finestra VocalSheet Audio entro 30 secondi.');
      const exited = once(child, 'exit'); child.stdin.end();
      const [code] = await exited; lines.close();
      expect(code, output).toBe(0);
    },
  };
}

async function openSettings(page) {
  await page.locator('.topbar [data-action="settings"]').click();
  await expect(page.locator('[data-companion-status]')).toBeVisible();
}

async function openSongAudio(page, id = 'generated') {
  if (await page.locator('.audio-panel').count()) await page.locator('[data-action="close-audio-panel"]').click();
  await page.locator('[data-action="view-library"]').click();
  await page.locator(`[data-action="song-audio"][data-id="${id}"]`).click();
  await expect(page.locator('.audio-panel [data-companion-status]')).toBeVisible();
}

async function requestPair(page, companion, operation = 'approve') {
  await page.locator('[data-companion-connect]').click();
  await expect(page.locator('[data-companion-status]')).toContainText('Confronta il codice');
  const code = (await page.locator('[data-companion-status]').innerText()).match(/codice (\d{6})/)[1];
  if (companion.native) {
    console.log(`BUNDLE NATIVO: confrontare origine http://127.0.0.1:5173 e codice ${code}, poi Approva nella finestra.`);
    await expect(page.locator('[data-companion-status]')).toContainText('Componente collegato', { timeout: 60000 });
    return;
  }
  const before = await companion.command('snapshot');
  expect(before.pending.some(pair => pair[2] === code)).toBe(true);
  await companion.command(operation, { code });
}

test('browser → Python: approvazione esplicita, file a blocchi, riapertura, revoca e layout stretto', async ({ page, context }) => {
  const companion = await startCompanion();
  const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    const sizes = [], credentials = [];
    context.on('request', request => {
      if (!request.url().startsWith('http://127.0.0.1:47831/')) return;
      credentials.push([request.headers().cookie, request.headers()['x-csrf-token'], request.headers().referer]);
      if (request.method() === 'PUT') sizes.push(request.postDataBuffer().length);
    });
    await page.goto('/'); await login(page); await openSettings(page);
    await requestPair(page, companion);
    await expect(page.locator('[data-companion-status]')).toContainText('Componente collegato');
    await page.keyboard.press('Escape');
    await openSettings(page);
    await expect(page.locator('[data-companion-status]')).toContainText('Componente collegato');
    // Tre blocchi, incluso uno finale non allineato. File di fixture sintetico.
    await page.locator('[data-companion-file]').setInputFiles({ name: 'prova.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(131079, 183) });
    await expect(page.locator('[data-companion-status]')).toContainText('Scambio verificato: 131079 byte restituiti identici');
    expect(sizes).toEqual([65536, 65536, 7]);
    expect(credentials.every(values => values.every(value => !value))).toBe(true);
    expect((await companion.command('snapshot')).transfers).toBe(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-companion-disconnect]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-connect]')).toBeVisible();
    await expect.poll(async () => (await companion.command('snapshot')).linked.length).toBe(0);
    await page.locator('[data-companion-connect]').scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/companion-mobile.png', fullPage: true });
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

test('rifiuto e annullamento, collegamenti isolati e revoca locale', async ({ page, context }) => {
  const companion = await startCompanion();
  const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await openSettings(page);
    await requestPair(page, companion, 'reject');
    await expect(page.locator('[data-companion-status]')).toContainText('revocato o scaduto');
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-status]')).toContainText('Confronta il codice');
    await page.locator('[data-companion-disconnect]').click();
    await expect.poll(async () => (await companion.command('snapshot')).pending.length).toBe(0);
    await requestPair(page, companion);
    await expect(page.locator('[data-companion-status]')).toContainText('Componente collegato');
    const other = await context.newPage(); await other.goto('/'); await openSettings(other);
    await expect(other.locator('[data-companion-connect]')).toBeVisible();
    await requestPair(other, companion);
    await expect(other.locator('[data-companion-status]')).toContainText('Componente collegato');
    expect((await companion.command('snapshot')).linked.length).toBe(2);
    await other.locator('[data-companion-disconnect]').click();
    await expect.poll(async () => (await companion.command('snapshot')).linked.length).toBe(1);
    await expect(page.locator('[data-companion-file]')).toBeEnabled();
    await companion.command('revoke');
    await expect(page.locator('[data-companion-status]')).toContainText('revocato o scaduto', { timeout: 15000 });
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

test('reload dimentica il token; logout revoca il nuovo collegamento', async ({ page, context }) => {
  const companion = await startCompanion();
  const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await openSettings(page);
    await requestPair(page, companion);
    await expect(page.locator('[data-companion-status]')).toContainText('Componente collegato');
    await page.reload(); await openSettings(page);
    await expect(page.locator('[data-companion-connect]')).toBeVisible();
    // Il reload dimentica il token; la vecchia autorizzazione si revoca via pagehide o lease.
    await companion.command('revoke');
    await requestPair(page, companion);
    await expect(page.locator('[data-companion-status]')).toContainText('Componente collegato');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="logout"]').click();
    await expect.poll(async () => (await companion.command('snapshot')).linked.length).toBe(0);
    await expect(page.locator('#access-form')).toBeVisible();
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

test('sito ostile bloccato da Origin/CORS; errore di permesso/rete e versione incompatibile', async ({ page, context }) => {
  const companion = await startCompanion();
  const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await context.route('http://evil.test/**', route => route.fulfill({ contentType: 'text/html', body: '<p>Sito di fixture ostile</p>' }));
    await page.goto('http://evil.test/');
    const denied = await page.evaluate(async () => {
      try { await fetch('http://127.0.0.1:47831/v1/pairings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); return false; }
      catch { return true; }
    });
    expect(denied).toBe(true);
    expect((await companion.command('snapshot')).pending.length).toBe(0);
    await page.goto('http://127.0.0.1:5173/'); await login(page); await openSettings(page);
    await context.route('http://127.0.0.1:47831/**', route => route.abort('accessdenied'));
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-status]')).toContainText('accesso locale negato');
    await context.unroute('http://127.0.0.1:47831/**');
    await context.route('http://127.0.0.1:47831/v1/info', async route => {
      const body = JSON.stringify({ component: 'vocalsheet-audio', protocol: 99 });
      await route.fulfill({ body, headers: { 'access-control-allow-origin': 'http://127.0.0.1:5173',
        'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) } });
    });
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-status]')).toContainText('incompatibile');
    expect((await companion.command('snapshot')).pending.length).toBe(0);
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

async function installSaveSink(page) {
  await page.evaluate(() => {
    window.savedAudio = { blocks: [], closed: false, aborted: false };
    window.showSaveFilePicker = async () => ({ createWritable: async () => ({
      write: async bytes => { window.savedAudio.blocks.push([...bytes]); },
      close: async () => { window.savedAudio.closed = true; },
      abort: async () => { window.savedAudio.aborted = true; },
    }) });
  });
}

async function storedSong(backend, seconds = 1, id = 'generated', title = 'Tono sintetico') {
  const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
  await api.request('/songs', { method: 'POST', body: { id, title, artist: 'Fixture', lyrics: 'Parole' } });
  const response = await fetch(`${backend.origin}/api/songs/${id}/audio/original`, { method: 'PUT', body: wav(seconds),
    headers: { Cookie: api.cookie, Origin: backend.origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
  expect(response.status).toBe(200); await response.body.cancel();
}

test('pannello senza componente: accesso negato/incompatibilità simulati lasciano disponibile l’upload manuale', async ({ page, context }) => {
  const backend = await attachBackend(context, { youtube: youtubeFixture() });
  try {
    await storedSong(backend);
    await context.route('http://127.0.0.1:47831/**', route => route.abort('accessdenied'));
    await page.goto('/'); await login(page); await openSongAudio(page);
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-status]')).toContainText('accesso locale negato');
    await expect(page.locator('[data-audio-file="instrumental"]')).toBeEnabled();
    await context.unroute('http://127.0.0.1:47831/**');
    await context.route('http://127.0.0.1:47831/v1/info', route => {
      const body = JSON.stringify({ component: 'vocalsheet-audio', protocol: 99 });
      return route.fulfill({ body, headers: { 'access-control-allow-origin': 'http://127.0.0.1:5173',
        'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) } });
    });
    await page.locator('[data-companion-connect]').click();
    await expect(page.locator('[data-companion-status]')).toContainText('incompatibile');
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ name: 'base-manuale.wav', mimeType: 'audio/wav', buffer: wav(0.5) });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toContainText('Audio salvato');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental.source).toBe('upload');
  } finally { await page.close(); await context.unrouteAll({ behavior: 'wait' }); await backend.close(); }
});

test('anteprima lunga di fixture: finestra limitata, unico player, cambio brano, riapertura e scarto', async ({ page, context }) => {
  const companion = await startCompanion('preview'), backend = await attachBackend(context);
  try {
    await storedSong(backend, 75);
    await storedSong(backend, 1, 'other', 'Altro <brano>');
    const ranges = [];
    context.on('request', request => { if (request.url().endsWith('/result')) ranges.push(request.headers().range); });
    await page.addInitScript(() => {
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      window.previewUrls = [];
      URL.createObjectURL = object => { const url = create(object); if (object instanceof MediaSource) window.previewUrls.push({ url, revoked: false }); return url; };
      URL.revokeObjectURL = url => { const entry = window.previewUrls.find(entry => entry.url === url); if (entry) entry.revoked = true; revoke(url); };
    });
    await page.goto('/'); await login(page); await openSongAudio(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-generate]')).toBeEnabled(); await page.locator('[data-companion-generate]').click();
    await page.keyboard.press('Escape'); await openSongAudio(page);
    await expect(page.locator('[data-companion-preview]')).toBeVisible();
    await page.locator('[data-companion-preview]').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.buffered.length ? audio.buffered.end(0) : 0)).toBeGreaterThan(20);
    const initialReads = ranges.length;
    expect(initialReads).toBeLessThan(16);
    expect(await page.locator('audio').evaluate(audio => audio.paused)).toBe(true);
    await openSongAudio(page, 'other');
    await expect(page.locator('[data-companion-identity]')).toContainText('Tono sintetico');
    await expect(page.locator('[data-companion-identity]')).toContainText('altro brano');
    await expect(page.locator('[data-companion-persist]')).toBeHidden();
    await expect(page.locator('[data-companion-preview]')).toBeHidden();
    expect(await page.locator('audio').count()).toBe(1);
    expect(ranges.length).toBe(initialReads, 'Paused preview retains backpressure across panel changes');
    await openSongAudio(page);
    for (let i = 0; i < 3; i++) {
      const before = await page.locator('audio').evaluate(audio => audio.buffered.end(audio.buffered.length - 1));
      await page.locator('audio').evaluate(audio => { audio.currentTime = audio.buffered.end(audio.buffered.length - 1) - 1; });
      await expect.poll(() => page.locator('audio').evaluate(audio => audio.buffered.end(audio.buffered.length - 1))).toBeGreaterThan(before + 5);
      const windowSeconds = await page.locator('audio').evaluate(audio => audio.buffered.end(audio.buffered.length - 1) - audio.buffered.start(0));
      expect(windowSeconds).toBeLessThan(33);
    }
    expect(ranges.every(range => { const [, start, end] = /bytes=(\d+)-(\d+)/.exec(range).map(Number); return end - start + 1 <= 65536; })).toBe(true);
    await page.locator('[data-audio-preview="original"]').click();
    expect(await page.evaluate(() => window.previewUrls.every(entry => entry.revoked))).toBe(true);
    await expect(page.locator('audio')).toHaveAttribute('src', /^\/api\/audio\//);
    await page.locator('[data-companion-preview]').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.buffered.length)).toBeGreaterThan(0);
    expect(await page.locator('audio').evaluate(audio => audio.paused)).toBe(true);
    await page.getByLabel('Chiudi player', { exact: true }).click();
    await expect(page.locator('[data-companion-persist]')).toBeEnabled();
    await page.locator('[data-companion-preview]').click();
    await page.emulateMedia({ colorScheme: 'dark' }); await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-companion-preview]').scrollIntoViewIfNeeded();
    expect(await page.locator('.audio-panel').evaluate(panel => panel.scrollWidth <= panel.clientWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/companion-preview-mobile.png' });
    await page.locator('[data-companion-cancel]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await page.evaluate(() => window.previewUrls.every(entry => entry.revoked))).toBe(true);
    await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

for (const reason of ['source', 'revoke', 'logout']) test(`anteprima invalidata da ${reason}: stop, risorse liberate e nessuna associazione automatica`, async ({ page, context }) => {
  const companion = await startCompanion('persist'), backend = await attachBackend(context);
  try {
    await storedSong(backend);
    await page.goto('/'); await login(page); await openSongAudio(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-generate]')).toBeEnabled(); await page.locator('[data-companion-generate]').click();
    await expect(page.locator('[data-companion-preview]')).toBeVisible(); await page.locator('[data-companion-preview]').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.buffered.length)).toBeGreaterThan(0);
    await page.locator('.audio-player-toggle').click();
    if (reason === 'source') {
      await page.locator('[data-audio-remove="original"]').click();
      await expect(page.locator('[data-companion-source-status]')).toContainText('sorgente precedente');
      await expect(page.locator('[data-companion-preview]')).toBeDisabled();
      await expect(page.locator('[data-companion-persist]')).toBeDisabled();
      await expect(page.locator('[data-companion-save]')).toBeEnabled();
      await page.keyboard.press('Escape'); await openSongAudio(page);
      await expect(page.locator('[data-companion-persist]')).toBeDisabled();
    } else if (reason === 'revoke') {
      await companion.command('revoke');
      await expect(page.locator('[data-companion-connect]')).toBeVisible({ timeout: 15000 });
    } else { await page.keyboard.press('Escape'); await page.locator('[data-action="logout"]').click(); await expect(page.locator('#access-form')).toBeVisible(); }
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await page.locator('audio').getAttribute('src')).toBeNull();
    expect(await page.locator('audio').evaluate(audio => audio.paused)).toBe(true);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio?.instrumental).toBeUndefined();
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

for (const mode of ['persist', 'real', 'bundle']) test(`base persistente (${mode}): originale salvato → MDX → commit → backup senza originale → ascolto`, async ({ page, context, browser }, testInfo) => {
  test.skip(mode === 'real' && !process.env.VOCALSHEET_AUDIO_TEST_RUNTIME, 'Inferenza reale esplicita, cache verificata già presente.');
  test.skip(mode === 'bundle' && !(process.env.VOCALSHEET_AUDIO_BUNDLE && process.env.VOCALSHEET_AUDIO_TEST_RUNTIME), 'Bundle nativo e cache da indicare esplicitamente; approvazione e chiusura nella finestra reale.');
  test.setTimeout(mode === 'bundle' ? 180000 : 120000);
  const companion = await startCompanion(mode), backend = await attachBackend(context);
  try {
    let nativeResult;
    page.on('response', async response => {
      if (mode === 'bundle' && /\/v1\/jobs\/[^/]+$/.test(response.url()) && response.request().method() === 'GET') {
        const status = await response.json().catch(() => ({}));
        if (status.phase === 'ready') nativeResult = status.result;
      }
    });
    await context.route('https://**/*', route => route.abort());
    const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'generated', title: 'Tono sintetico', artist: 'Fixture', lyrics: 'Parole conservate' } });
    const raw = async (path, body, mime, client = api) => {
      const response = await fetch(backend.origin + '/api' + path, { method: path.includes('restore') ? 'POST' : 'PUT', body,
        headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': mime } });
      if (response.headers.get('etag')) client.etag = response.headers.get('etag');
      return response;
    };
    const input = wav(mode === 'persist' ? 1 : 3);
    expect((await raw('/songs/generated/audio/original', input, 'audio/wav')).status).toBe(200);
    expect((await raw('/songs/generated/audio/instrumental', wav(0.5), 'audio/wav')).status).toBe(200);
    const before = readWorkspace(backend.db, backend.admin.id).songs[0];
    const rangeLengths = [], chunkLengths = [];
    context.on('request', request => {
      if (request.url().includes('/api/audio/') && request.headers().range) rangeLengths.push(request.headers().range);
      if (/\/api\/audio\/generated\/.*\/chunks\//.test(request.url())) chunkLengths.push(request.postDataBuffer().length);
    });
    await page.goto('/'); await login(page); await openSongAudio(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-generate]')).toBeEnabled();
    await page.locator('[data-companion-generate]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-persist]')).toBeVisible({ timeout: 60000 });
    expect(readWorkspace(backend.db, backend.admin.id).songs[0]).toEqual(before);
    if (mode === 'bundle') await expect.poll(() => nativeResult).toBeTruthy();
    const result = mode === 'bundle' ? nativeResult : (await companion.command('snapshot')).jobs[0].result;
    await page.locator('[data-companion-preview]').focus(); await page.keyboard.press('Enter');
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.buffered.length)).toBeGreaterThan(0);
    expect(await page.locator('audio').evaluate(audio => audio.paused)).toBe(true);
    await expect(page.locator('audio')).toHaveCount(1);
    expect(await page.locator('audio').getAttribute('src')).toMatch(/^blob:/);
    await page.locator('.audio-player-toggle').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.audio-panel')).toHaveCount(0);
    await openSongAudio(page);
    await expect(page.locator('[data-companion-identity]')).toContainText('Tono sintetico');
    await expect(page.locator('[data-companion-persist]')).toBeEnabled();
    page.once('dialog', dialog => dialog.accept());
    await page.locator('[data-companion-persist]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText('Base salvata nel brano');
    await expect(page.locator('[data-companion-persist]')).toBeDisabled();
    const saved = readWorkspace(backend.db, backend.admin.id).songs[0];
    expect(saved.audio.original).toEqual(before.audio.original);
    expect(saved.audio.instrumental).toMatchObject({ source: 'generated', hash: result.sha256, size: result.size,
      provenance: { sourceAssetId: before.audio.original.id, sourceHash: before.audio.original.hash, componentVersion: '0.3.0' } });
    expect(chunkLengths.length).toBeGreaterThan(0); expect(chunkLengths.every(length => length <= 65536)).toBe(true);
    expect(rangeLengths.length).toBeGreaterThan(0);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/companion-persistence-${mode}.png`, fullPage: true });
    await page.locator('[data-companion-cancel]').click();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await page.locator('audio').getAttribute('src')).toBeNull();
    await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
    await api.request('/workspace'); await api.request('/songs/generated/audio/original', { method: 'DELETE' });
    const archive = (await api.request('/backup/archive')).data;
    const other = apiSession(backend.origin); await other.login('user@example.test'); await other.request('/workspace');
    expect((await raw('/restore/archive', archive, 'application/vnd.vocalsheet.backup', other)).status).toBe(200);
    const restored = readWorkspace(backend.db, backend.ordinary.id).songs[0];
    expect(restored.audio.original).toBeUndefined(); expect(restored.audio.instrumental).toEqual(saved.audio.instrumental);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.keyboard.press('Escape'); await page.locator('[data-action="logout"]').click(); await login(page, 'user@example.test');
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="play-song"][data-id="generated"]').click();
    await expect.poll(() => page.locator('.audio-player audio').evaluate(audio => audio.duration)).toBeGreaterThan(0.9);
    await expect.poll(() => page.locator('.audio-player audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    const report = { browser: browser.version(), mode, sourceHash: before.audio.original.hash,
      result, generatedAsset: restored.audio.instrumental, restoredWithoutOriginal: true, chunkLengths, rangeLengths,
      temporaryPreview: { singleAudioElement: true, mediaSource: true, noAutoplay: true, played: true, releasedOnDiscard: true },
      packagedRuntimeTest: mode === 'bundle', cleanWindowsTest: false,
      ...(mode === 'bundle' ? { nativeApproval: true, packageManifestSha256: createHash('sha256').update(await readFile(join(process.env.VOCALSHEET_AUDIO_BUNDLE, 'package-manifest.json'))).digest('hex') } : {}) };
    await writeFile(`test-results/companion-persistence-${mode}-${process.env.VOCALSHEET_TEST_BROWSER || 'chromium'}.json`, JSON.stringify(report, null, 2) + '\n');
    await testInfo.attach('persistenza', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

for (const failure of ['conflict', 'uncertain']) test(`base temporanea conservata dopo ${failure}, nessun salvataggio ripetuto automaticamente`, async ({ page, context }) => {
  const companion = await startCompanion('persist'), backend = await attachBackend(context);
  try {
    const api = apiSession(backend.origin); await api.login(); await api.request('/workspace');
    await api.request('/songs', { method: 'POST', body: { id: 'generated', title: 'Tono', artist: 'Fixture', lyrics: 'Parole' } });
    const source = await fetch(backend.origin + '/api/songs/generated/audio/original', { method: 'PUT', body: wav(),
      headers: { Cookie: api.cookie, Origin: backend.origin, 'X-CSRF-Token': api.csrf, 'If-Match': api.etag, 'Content-Type': 'audio/wav' } });
    expect(source.status).toBe(200); api.etag = source.headers.get('etag'); await source.json();
    await page.goto('/'); await login(page); await openSongAudio(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-generate]')).toBeEnabled(); await page.locator('[data-companion-generate]').click();
    await expect(page.locator('[data-companion-persist]')).toBeVisible();
    let commits = 0;
    if (failure === 'conflict') await api.request('/songs/generated', { method: 'PATCH', body: { title: 'Titolo nuovo' } });
    else await context.route('**/api/audio/generated/*/commit', async route => {
      commits++;
      const request = route.request(), headers = { ...request.headers(), origin: backend.origin }; delete headers.host;
      const response = await route.fetch({ url: backend.origin + new URL(request.url()).pathname, headers });
      expect(response.status()).toBe(200); await route.abort('failed');
    });
    await page.locator('[data-companion-persist]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText(failure === 'conflict' ? 'altra scheda' : 'Esito del salvataggio incerto');
    expect((await companion.command('snapshot')).jobs[0].phase).toBe('ready');
    if (failure === 'uncertain') {
      await expect(page.locator('[data-companion-persist]')).toBeDisabled(); expect(commits).toBe(1);
      await page.keyboard.press('Escape'); await openSongAudio(page);
      await expect(page.locator('[data-companion-download-status]')).toContainText('Esito del salvataggio incerto');
      await expect(page.locator('[data-companion-persist]')).toBeDisabled();
    }
    else expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.instrumental).toBeUndefined();
    await installSaveSink(page); await page.locator('[data-companion-save]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText('verificata e salvata');
    expect(commits).toBe(failure === 'uncertain' ? 1 : 0);
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

test('lavoro MDX di fixture: stato riapribile, download a flusso verificato e scarto a 390 px', async ({ page, context }) => {
  const companion = await startCompanion(); const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await openSettings(page); await requestPair(page, companion);
    await expect(page.locator('[data-companion-source]')).toBeEnabled();
    await page.locator('[data-companion-source]').setInputFiles({ name: 'synthetic.wav', mimeType: 'audio/wav', buffer: wav(1) });
    await expect(page.locator('[data-companion-status]')).toContainText('Base temporanea pronta');
    await page.keyboard.press('Escape'); await openSettings(page);
    await expect(page.locator('[data-companion-save]')).toBeVisible();
    await installSaveSink(page);
    await page.locator('[data-companion-save]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText('verificata e salvata');
    const saved = await page.evaluate(() => window.savedAudio);
    expect(Buffer.from(saved.blocks.flat()).toString()).toBe('fixture-result');
    expect(saved.closed).toBe(true); expect(saved.aborted).toBe(false);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('[data-companion-cancel]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-companion-source]')).toBeEnabled();
    await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/companion-mdx-mobile.png', fullPage: true });
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

test('worker di fixture: annullamento, revoca nativa e logout arrestano il lavoro e puliscono i file', async ({ page, context }) => {
  const companion = await startCompanion('cancel'); const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await openSettings(page); await requestPair(page, companion);
    for (const action of ['cancel', 'revoke', 'logout']) {
      if (action === 'logout') await requestPair(page, companion);
      await expect(page.locator('[data-companion-source]')).toBeEnabled();
      await page.locator('[data-companion-source]').setInputFiles({ name: 'synthetic.wav', mimeType: 'audio/wav', buffer: wav(1) });
      await expect(page.locator('[data-companion-status]')).toContainText('Separazione MDX su CPU');
      if (action === 'cancel') await page.locator('[data-companion-cancel]').click();
      else if (action === 'revoke') {
        await companion.command('revoke');
        await expect(page.locator('[data-companion-connect]')).toBeVisible({ timeout: 15000 });
      } else {
        await page.keyboard.press('Escape'); await page.locator('[data-action="logout"]').click();
        await expect(page.locator('#access-form')).toBeVisible();
      }
      await expect.poll(async () => (await companion.command('snapshot')).active).toBe(false);
      await expect.poll(async () => (await companion.command('snapshot')).workerProcesses).toBe(0);
      await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
    }
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});

test('MDX reale: browser → servizio → worker, rifiuto input invalidi, MP3 integro e pulizia', async ({ page, context, browser }, testInfo) => {
  test.skip(!process.env.VOCALSHEET_AUDIO_TEST_RUNTIME, 'Inferenza esplicita: richiede cache MDX già verificata; nessun download.');
  test.setTimeout(150000);
  const companion = await startCompanion('real'); const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page); await openSettings(page); await requestPair(page, companion);
    const bad = [
      { buffer: Buffer.from('not-a-wav'), code: 'FORMAT' },
      { buffer: wav(1).subarray(0, 100), code: 'FORMAT' },
      { buffer: wav(301), code: 'DURATION' },
    ];
    for (const item of bad) {
      await expect(page.locator('[data-companion-source]')).toBeEnabled();
      await page.locator('[data-companion-source]').setInputFiles({ name: 'synthetic.wav', mimeType: 'audio/wav', buffer: item.buffer });
      await expect(page.locator('[data-companion-status]')).toContainText(`(${item.code})`, { timeout: 30000 });
      await page.locator('[data-companion-cancel]').click();
      await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
    }
    const input = wav(3); const started = Date.now();
    await page.locator('[data-companion-source]').setInputFiles({ name: 'synthetic.wav', mimeType: 'audio/wav', buffer: input });
    await expect(page.locator('[data-companion-status]')).toContainText('Base temporanea pronta', { timeout: 60000 });
    const wallSeconds = (Date.now() - started) / 1000;
    const snapshot = await companion.command('snapshot');
    await installSaveSink(page); await page.locator('[data-companion-save]').click();
    await expect(page.locator('[data-companion-download-status]')).toContainText('verificata e salvata');
    const saved = await page.evaluate(() => window.savedAudio);
    const output = Buffer.from(saved.blocks.flat());
    expect(saved.closed).toBe(true); expect(saved.aborted).toBe(false);
    expect(saved.blocks.every(block => block.length <= 65536)).toBe(true);
    const result = snapshot.jobs[0].result;
    expect(createHash('sha256').update(output).digest('hex')).toBe(result.sha256);
    expect(output.length).toBe(result.size);
    expect(result).toMatchObject({ channels: 2, sampleRate: 44100, duration: 3, mime: 'audio/mpeg' });
    expect(saved.blocks.length).toBeGreaterThan(1);
    await page.locator('[data-companion-preview]').click();
    await expect(page.locator('audio')).toHaveCount(1);
    await expect.poll(() => page.locator('audio').evaluate(audio => Number.isFinite(audio.duration) ? audio.duration : 0)).toBeGreaterThan(2.9);
    const playable = await page.locator('audio').evaluate(audio => audio.duration);
    expect(playable).toBeGreaterThan(2.9); expect(playable).toBeLessThan(3.2);
    await page.locator('[data-companion-cancel]').click();
    await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
    // Secondo input sintetico, in serie: revoca durante l'inferenza vera.
    await page.locator('[data-companion-source]').setInputFiles({ name: 'synthetic.wav', mimeType: 'audio/wav', buffer: wav(12) });
    await expect(page.locator('[data-companion-status]')).toContainText('Separazione MDX su CPU', { timeout: 60000 });
    const running = await companion.command('snapshot');
    expect(running.active).toBe(true); expect(running.workerProcesses).toBeGreaterThan(0);
    expect(running.jobs[0].phase).toBe('separate');
    await companion.command('revoke');
    await expect.poll(async () => (await companion.command('snapshot')).active).toBe(false);
    await expect.poll(async () => (await companion.command('snapshot')).workerProcesses).toBe(0);
    await expect.poll(async () => (await companion.command('snapshot')).temporaryFiles).toBe(0);
    const report = { componentVersion: '0.3.0', protocol: 1, browser: browser.version(), fixture: 'PCM mono 8 kHz, tono 440 Hz, tre secondi',
      inputBytes: input.length, inputSha256: createHash('sha256').update(input).digest('hex'), wallSeconds,
      result, decodedByBrowserSeconds: playable, rejected: bad.map(item => item.code), cleanupVerified: true,
      syntheticRealInference: true, realRevocationDuringInference: true, workerProcessesAfterRevocation: 0,
      packagedRuntimeTest: false, cleanWindowsTest: false };
    await writeFile(`test-results/companion-real-mdx-${process.env.VOCALSHEET_TEST_BROWSER || 'chromium'}.json`, JSON.stringify(report, null, 2) + '\n');
    await testInfo.attach('inferenza-sintetica-mdx', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  } finally { await context.unrouteAll({ behavior: 'wait' }); await backend.close(); await companion.close(); }
});
