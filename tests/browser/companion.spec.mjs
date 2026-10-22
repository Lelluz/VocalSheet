import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { attachBackend, login } from './backend.mjs';
import { wav } from '../helpers/audio.mjs';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

async function startCompanion(mode = 'success') {
  // Nessun pip/download. Runtime già preparato; copie e lavori sempre temporanei.
  const args = ['-I', 'tests/helpers/companion-service.py', mode];
  if (mode === 'real') args.push(process.env.VOCALSHEET_AUDIO_TEST_RUNTIME);
  const child = spawn(process.env.VOCALSHEET_AUDIO_PYTHON || 'python', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  let output = ''; child.stderr.on('data', bytes => { output += bytes.toString(); });
  child.on('error', error => { output += error.message; });
  const queued = [], waiters = [];
  lines.on('line', line => { const value = JSON.parse(line); if (waiters.length) waiters.shift()(value); else queued.push(value); });
  const next = () => queued.length ? Promise.resolve(queued.shift()) : new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Avvio/risposta del componente non riuscito: ${output}`)), 8000);
    waiters.push(value => { clearTimeout(timer); resolve(value); });
  });
  try {
    expect(await next()).toEqual({ ready: true });
  } catch (error) { child.stdin.end(); throw error; }
  return {
    command: (operation, extra = {}) => { child.stdin.write(JSON.stringify({ operation, ...extra }) + '\n'); return next(); },
    close: async () => {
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

async function requestPair(page, companion, operation = 'approve') {
  await page.locator('[data-companion-connect]').click();
  await expect(page.locator('[data-companion-status]')).toContainText('Confronta il codice');
  const code = (await page.locator('[data-companion-status]').innerText()).match(/codice (\d{6})/)[1];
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
    const playable = await page.evaluate(async bytes => {
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' }));
      const audio = new Audio(url);
      try { await new Promise((resolve, reject) => { audio.onloadedmetadata = resolve; audio.onerror = reject; }); return audio.duration; }
      finally { audio.src = ''; URL.revokeObjectURL(url); }
    }, [...output]);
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
