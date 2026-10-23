import { expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

export async function startCompanion(mode = 'success', { workRoot } = {}) {
  // Nessun pip/download. Runtime già preparato; copie e lavori sempre temporanei.
  const native = mode === 'bundle' || mode === 'legacy-bundle';
  const args = native
    ? ['-I', 'tests/helpers/companion-bundle.py', mode === 'bundle' ? process.env.VOCALSHEET_AUDIO_BUNDLE : process.env.VOCALSHEET_AUDIO_LEGACY_BUNDLE, process.env.VOCALSHEET_AUDIO_TEST_RUNTIME]
    : ['-I', 'tests/helpers/companion-service.py', mode];
  if (mode === 'legacy-bundle') args.push('--legacy');
  if (mode === 'real') args.push(process.env.VOCALSHEET_AUDIO_TEST_RUNTIME);
  if (workRoot) args.push('--work-root', workRoot);
  const child = spawn(process.env.VOCALSHEET_AUDIO_PYTHON || 'python', args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  let output = ''; child.stderr.on('data', bytes => { output += bytes.toString(); });
  child.on('error', error => { output += error.message; });
  const queued = [], waiters = [];
  lines.on('line', line => { const value = JSON.parse(line); if (waiters.length) waiters.shift()(value); else queued.push(value); });
  const next = () => queued.length ? Promise.resolve(queued.shift()) : new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Avvio/risposta del componente non riuscito: ${output}`)), native ? 25000 : 8000);
    waiters.push(value => { clearTimeout(timer); resolve(value); });
  });
  try {
    expect(await next()).toEqual({ ready: true });
  } catch (error) { child.stdin.end(); throw error; }
  return {
    native,
    command: (operation, extra = {}) => { child.stdin.write(JSON.stringify({ operation, ...extra }) + '\n'); return next(); },
    close: async () => {
      if (native) console.log('BUNDLE NATIVO: chiudere la finestra VocalSheet Audio entro 30 secondi.');
      const exited = once(child, 'exit'); child.stdin.end();
      let timer;
      try {
        const [code] = await Promise.race([exited, new Promise((resolve, reject) => {
          timer = setTimeout(() => {
            const cleanup = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
            cleanup.on('exit', () => reject(new Error(`Chiusura del componente di test bloccata: ${output}`)));
          }, 30000);
        })]);
        expect(code, output).toBe(0);
      } finally { clearTimeout(timer); lines.close(); }
    },
  };
}

export async function openSettings(page) {
  await page.locator('.topbar [data-action="settings"]').click();
  await page.getByRole('button', { name: 'Audio locale', exact: true }).click();
  await expect(page.locator('[data-companion-status]')).toBeVisible();
}

export async function openSongAudio(page, id = 'generated') {
  if (await page.locator('.audio-panel').count()) await page.locator('[data-action="close-audio-panel"]').click();
  await page.locator('[data-action="view-library"]').click();
  await page.locator(`[data-action="song-audio"][data-id="${id}"]`).click();
  await page.getByRole('tab', { name: 'Crea una base', exact: true }).click();
  await expect(page.locator('.audio-panel [data-companion-status]')).toBeVisible();
}

export async function requestPair(page, companion, operation = 'approve') {
  await page.locator('[data-companion-connect]').click();
  await expect(page.locator('[data-companion-status]')).toContainText('Confronta il codice');
  const code = (await page.locator('[data-companion-status]').innerText()).match(/codice (\d{6})/)[1];
  if (companion.native) {
    console.log(`BUNDLE NATIVO: confrontare origine ${new URL(page.url()).origin} e codice ${code}, poi Approva nella finestra.`);
    await expect(page.locator('[data-companion-status]')).toContainText(/Componente collegato|Aggiorna VocalSheet Audio alla versione 0\.4\.0/, { timeout: 60000 });
    return;
  }
  const before = await companion.command('snapshot');
  expect(before.pending.some(pair => pair[2] === code)).toBe(true);
  await companion.command(operation, { code });
}
