import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { attachBackend, login } from './backend.mjs';

async function startCompanion() {
  // Nessun pip/download. Richiede solo la libreria standard di Python 3.13.
  const child = spawn(process.env.VOCALSHEET_AUDIO_PYTHON || 'python', ['-I', 'tests/helpers/companion-service.py'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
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
