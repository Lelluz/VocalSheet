import { test, expect } from '@playwright/test';
import { attachBackend, login, openSetlistAudio } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav, mp3 } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';
import { writeFile } from 'node:fs/promises';
import { testBackend } from '../helpers/database.mjs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

async function seed(backend, pitch = -2) {
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', { method: 'POST', body: { id: 'pitch', title: 'Brano prova', artist: 'Artista', lyrics: 'Una riga\n'.repeat(90), key: 'Re' } });
  for (const role of ['original', 'instrumental']) {
    const response = await fetch(`${backend.origin}/api/songs/pitch/audio/${role}`, { method: 'PUT', body: wav(25),
      headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav', 'X-File-Name': `${role}.wav` } });
    expect(response.status).toBe(200); client.etag = response.headers.get('etag');
  }
  for (const [id, name, value] of [['concert', 'Concerto', pitch], ['rehearsal', 'Prove', 1]]) {
    await client.request('/setlists', { method: 'POST', body: { id, name, songIds: ['pitch'], pitchOffsets: { pitch: value } } });
  }
  await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'concert', selectedSongId: 'pitch' } });
  return client;
}

test('real worklet output transposes stereo/mono tones, keeps time and bounds streaming buffers', async ({ page, context, browser }, testInfo) => {
  test.setTimeout(90000);
  const backend = await attachBackend(context);
  try {
    await page.goto('/');
    const results = await page.evaluate(async () => {
      const { default: url } = await import('/src/audio-pitch-processor.js?worker&url');
      const results = [];
      for (const semitones of [0, -1, 1, -2, 2, -4, 4, -12, 12]) {
        const rate = 48000, seconds = 4;
        const ctx = new OfflineAudioContext(2, rate * seconds, rate);
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'vocalsheet-pitch', { outputChannelCount: [2], parameterData: { pitchSemitones: semitones } });
        const source = ctx.createBufferSource(); source.buffer = ctx.createBuffer(2, rate * seconds, rate);
        for (let channel = 0; channel < 2; channel++) {
          const data = source.buffer.getChannelData(channel), frequency = channel ? 660 : 440;
          for (let i = rate * .2; i < rate * 2.8; i++) data[i] = .3 * Math.sin(2 * Math.PI * frequency * i / rate);
        }
        source.connect(node); node.connect(ctx.destination); source.start();
        const start = performance.now(), rendered = await ctx.startRendering();
        const frequencies = [0, 1].map(channel => {
          const samples = rendered.getChannelData(channel), crossings = [];
          for (let i = rate; i < rate * 2; i++) if (samples[i - 1] <= 0 && samples[i] > 0) crossings.push(i - 1 - samples[i - 1] / (samples[i] - samples[i - 1]));
          return (crossings.length - 1) * rate / (crossings.at(-1) - crossings[0]);
        });
        const data = rendered.getChannelData(0);
        const first = data.findIndex(value => Math.abs(value) > .01), last = data.findLastIndex(value => Math.abs(value) > .01);
        results.push({ semitones, frequencies, first: first / rate, last: last / rate, span: (last - first) / rate, elapsedMs: performance.now() - start });
        node.port.postMessage({ type: 'stop' }); node.port.close(); node.disconnect();
      }
      // Two minutes of actual 128-frame worklet blocks: no unbounded FIFO growth.
      const rate = 44100, seconds = 120, ctx = new OfflineAudioContext(2, rate * seconds, rate);
      await ctx.audioWorklet.addModule(url);
      const node = new AudioWorkletNode(ctx, 'vocalsheet-pitch', { outputChannelCount: [2], parameterData: { pitchSemitones: -2 } });
      const metrics = []; node.port.onmessage = ({ data }) => metrics.push(data);
      const oscillator = ctx.createOscillator(); oscillator.frequency.value = 440; oscillator.connect(node); node.connect(ctx.destination); oscillator.start();
      const started = performance.now(), rendered = await ctx.startRendering();
      await new Promise(resolve => setTimeout(resolve, 50));
      const channel = rendered.getChannelData(0), right = rendered.getChannelData(1);
      let difference = 0, maxSilentRun = 0, run = 0;
      for (let i = rate; i < channel.length; i++) {
        difference = Math.max(difference, Math.abs(channel[i] - right[i]));
        run = Math.abs(channel[i]) < 1e-7 ? run + 1 : 0; maxSilentRun = Math.max(maxSilentRun, run);
      }
      const steady = metrics.filter(item => item.blockCount > rate * 2 / 128);
      const summary = { seconds, elapsedMs: performance.now() - started, stereoDifference: difference, maxSilentRun,
        maxQueued: Math.max(...metrics.map(item => item.queuedFrames)), maxCapacity: Math.max(...metrics.map(item => item.capacityFrames)),
        initialCapacity: steady[0]?.capacityFrames, finalCapacity: steady.at(-1)?.capacityFrames,
        steadyUnderruns: steady.at(-1)?.underrunCount - steady[0]?.underrunCount,
        steadyMissingFrames: steady.at(-1)?.missingFrames - steady[0]?.missingFrames, metricsCount: metrics.length };
      node.port.postMessage({ type: 'stop' }); node.port.close(); node.disconnect();
      return { results, summary, userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency };
    });
    const report = testInfo.outputPath('misure-pitch.json');
    await writeFile(report, JSON.stringify({ browser: browser.version(), ...results }, null, 2));
    await testInfo.attach('misure-pitch', { path: report, contentType: 'application/json' });
    for (const result of results.results) {
      for (const [channel, original] of [440, 660].entries()) expect(Math.abs(result.frequencies[channel] / (original * 2 ** (result.semitones / 12)) - 1), JSON.stringify(result)).toBeLessThan(.01);
      expect(Math.abs(result.span - 2.6), JSON.stringify(result)).toBeLessThan(.15);
      expect(result.first - .2).toBeLessThan(.25);
    }
    expect(results.summary.metricsCount).toBeGreaterThan(100);
    expect(results.summary.stereoDifference).toBeLessThan(1e-6);
    expect(results.summary.maxSilentRun).toBeLessThan(128);
    expect(results.summary.maxQueued).toBeLessThan(24000);
    expect(results.summary.maxCapacity).toBeLessThan(131072);
    expect(results.summary.finalCapacity).toBe(results.summary.initialCapacity);
    expect(results.summary.steadyMissingFrames).toBeLessThanOrEqual(128);
    expect(results.summary.elapsedMs).toBeLessThan(60000);
  } finally { await context.close(); await backend.close(); }
});

test('player pitch belongs to the launching setlist, persists explicitly and keeps input on conflict', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = await seed(backend);
    await page.addInitScript(() => {
      const createGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function (...args) {
        const gain = createGain.apply(this, args); window.__pitchOutput = gain; return gain;
      };
    });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    const audio = page.locator('.audio-player audio'), controls = page.locator('.audio-player-pitch');
    await expect(controls.locator('output')).toHaveText('−2');
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    const outputFrequency = () => page.evaluate(() => {
      const output = window.__pitchOutput, ctx = output.context;
      window.__pitchAnalyser ||= ctx.createAnalyser(); const analyser = window.__pitchAnalyser;
      analyser.fftSize = 8192; output.connect(analyser);
      const samples = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(samples);
      const crossings = [];
      for (let i = 1; i < samples.length; i++) if (samples[i - 1] <= 0 && samples[i] > 0) crossings.push(i - 1 - samples[i - 1] / (samples[i] - samples[i - 1]));
      return (crossings.length - 1) * ctx.sampleRate / (crossings.at(-1) - crossings[0]);
    });
    // Capture the actual HTMLMediaElement → worklet → output signal, not just params.
    await expect.poll(outputFrequency).toBeCloseTo(440 * 2 ** (-2 / 12), 0);
    await audio.evaluate(element => { window.__pitchAudio = element; });
    const before = await audio.evaluate(element => element.currentTime);
    await page.getByRole('button', { name: 'Abbassa di un semitono' }).focus(); await page.keyboard.press('Enter');
    await expect(controls.locator('output')).toHaveText('−3');
    await expect.poll(outputFrequency).toBeCloseTo(440 * 2 ** (-3 / 12), 0);
    expect(await audio.evaluate(element => element.currentTime)).toBeGreaterThanOrEqual(before);
    expect(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets.pitch).toBe(-2);
    await page.locator('[data-action="view-library"]').click();
    await expect(controls).toContainText('Concerto');
    await page.getByRole('button', { name: 'Impostazioni brano nella scaletta', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Concerto');
    await expect(page.getByLabel('Variazione in semitoni', { exact: true })).toHaveValue('-3');
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(controls).toContainText('Confermato: -3');
    expect(readWorkspace(backend.db, backend.admin.id).setlists.map(set => set.pitchOffsets.pitch)).toEqual([-3, 1]);
    await page.locator('[aria-label="Versione audio"]').selectOption('instrumental');
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await expect(controls.locator('output')).toHaveText('−3');
    await page.getByRole('button', { name: 'Riproduci', exact: true }).click();
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await expect.poll(outputFrequency).toBeCloseTo(440 * 2 ** (-3 / 12), 0);
    await page.getByRole('slider', { name: 'Posizione audio' }).fill('4');
    await expect.poll(() => audio.evaluate(element => element.currentTime)).toBeGreaterThanOrEqual(4);
    await expect.poll(outputFrequency).toBeCloseTo(440 * 2 ** (-3 / 12), 0);
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect(controls.locator('output')).toHaveText('0');
    await expect(controls).toContainText('Prova temporanea');
    await expect.poll(outputFrequency).toBeCloseTo(440, 0);
    await expect(page.getByRole('button', { name: 'Salva nella scaletta', exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'Alza di un semitono' }).click();
    await page.locator('[data-action="view-setlist"]').click();
    await expect(controls.locator('output')).toHaveText('+1');
    await page.locator('.setlists-entry[data-id="concert"]').click();
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect(controls.locator('output')).toHaveText('−3');
    await page.getByRole('button', { name: 'Alza di un semitono' }).click();
    await page.locator('[data-action="tab-reader"]').click();
    await expect(controls.locator('output')).toHaveText('−2');
    // Concurrent write: UI must retain the trial and keep the committed value visible.
    await client.request('/workspace');
    await client.request('/setlists/concert', { method: 'PATCH', body: { description: 'Altra scheda' } });
    await page.getByRole('button', { name: 'Impostazioni brano nella scaletta', exact: true }).click();
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.locator('#setlist-item-status')).toContainText('ricarica');
    await expect(page.getByLabel('Variazione in semitoni', { exact: true })).toHaveValue('-2');
    await page.keyboard.press('Escape');
    await expect(controls.locator('output')).toHaveText('−2');
    expect(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets.pitch).toBe(-3);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/pitch-mobile.png', fullPage: true });
    await page.emulateMedia({ media: 'print' }); await expect(controls).toBeHidden(); await page.emulateMedia({ media: 'screen' });
    expect(await audio.evaluate(element => element === window.__pitchAudio)).toBe(true);
    await page.getByRole('button', { name: 'Chiudi player' }).click();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await audio.evaluate(element => element.paused)).toBe(true);
  } finally { await context.close(); await backend.close(); }
});

test('unsupported pitch blocks saved transposition until original is explicitly selected', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend, 12);
    await page.addInitScript(() => { window.AudioWorkletNode = undefined; });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    const audio = page.locator('.audio-player audio');
    await expect(page.locator('.audio-player [role="alert"]')).toContainText('tonalità richiesta');
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await expect(page.getByRole('button', { name: 'Alza di un semitono' })).toBeDisabled();
    await page.getByRole('button', { name: 'Ripristina originale', exact: true }).click();
    await page.getByRole('button', { name: 'Riproduci', exact: true }).click();
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    expect(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets.pitch).toBe(12);
    await page.getByRole('button', { name: 'Chiudi player' }).click();
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect(page.locator('.audio-player-pitch output')).toHaveText('+12');
  } finally { await context.close(); await backend.close(); }
});

test('compact pitch stays beside the version picker and item settings stay scoped to the setlist', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend);
    await page.goto('/'); await login(page);
    const settings = page.locator('.song-card [data-action="setlist-item-settings"][data-id="pitch"]');
    await expect(page.locator('.song-card [data-action="song-audio"]')).toHaveCount(0);
    await settings.focus(); await page.keyboard.press('Enter');
    const input = page.getByLabel('Variazione in semitoni', { exact: true });
    await expect(input).toBeFocused(); await expect(input).toHaveValue('-2');
    await input.fill('-4');
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0); await expect(settings).toBeFocused();
    expect(readWorkspace(backend.db, backend.admin.id).setlists.map(set => set.pitchOffsets.pitch)).toEqual([-4, 1]);
    await expect(page.locator('.audio-player')).toBeHidden();
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    const controls = page.locator('.audio-player-pitch'); await expect(controls.locator('output')).toHaveText('−4');
    for (const width of [1280, 760, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await page.evaluate(() => {
        const player = document.querySelector('.audio-player').getBoundingClientRect();
        const version = document.querySelector('.audio-player-version').getBoundingClientRect();
        const pitch = document.querySelector('.audio-player-pitch').getBoundingClientRect();
        return { height: player.height, pitchWidth: pitch.width, versionWidth: version.width,
          aligned: Math.abs(version.top + version.height / 2 - pitch.top - pitch.height / 2),
          viewport: innerWidth, width: document.documentElement.scrollWidth, gap: pitch.left - version.right };
      });
      expect(layout.height).toBeLessThanOrEqual(width > 760 ? 80 : 114);
      expect(layout.pitchWidth).toBeLessThanOrEqual(76); expect(layout.versionWidth).toBeLessThanOrEqual(40);
      expect(layout.aligned).toBeLessThan(2); expect(layout.gap).toBeGreaterThanOrEqual(0);
      expect(layout.width).toBeLessThanOrEqual(layout.viewport);
      if ([1280, 390].includes(width)) await page.screenshot({ path: `test-results/pitch-compact-${width}.png`, animations: 'disabled' });
    }
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.getByRole('button', { name: 'Alza di un semitono' }).click();
    await expect(controls).toHaveClass(/is-modified/);
    await settings.click(); await expect(input).toHaveValue('-3');
    await input.fill('1.5'); await expect(page.getByRole('button', { name: 'Salva nella scaletta', exact: true })).toBeDisabled();
    await input.fill('-1'); await page.keyboard.press('Escape');
    expect(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets.pitch).toBe(-4);
    await page.locator('[data-action="select-setlist"][data-id="rehearsal"]').click();
    await settings.click(); await expect(input).toHaveValue('1');
    await page.screenshot({ path: 'test-results/setlist-item-settings.png', animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    const panel = await page.getByRole('dialog').boundingBox();
    expect(panel.x).toBeGreaterThanOrEqual(0); expect(panel.x + panel.width).toBeLessThanOrEqual(390);
    await page.screenshot({ path: 'test-results/setlist-item-settings-mobile.png', animations: 'disabled' });
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.keyboard.press('Escape');
    await page.locator('[data-action="song-menu"][data-id="pitch"]').click();
    const menu = page.getByRole('dialog').locator('.action-list > button');
    await expect(menu.nth(0)).toContainText('Modifica brano'); await expect(menu.nth(1)).toContainText('Audio del brano');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="view-library"]').click();
    await expect(page.locator('.library-card [data-action="setlist-item-settings"]')).toHaveCount(0);
    await expect(page.locator('.library-card [data-action="song-audio"]')).toHaveCount(1);
  } finally { await context.close(); await backend.close(); }
});

test('setlist selection and audio panel preserve the origin; removal stops the associated playback', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend);
    await page.goto('/'); await login(page);
    const controls = page.locator('.audio-player-pitch');
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await page.getByRole('button', { name: 'Abbassa di un semitono' }).click();
    await page.locator('[data-action="select-setlist"][data-id="rehearsal"]').click();
    await expect(controls).toContainText('Concerto'); await expect(controls.locator('output')).toHaveText('−3');
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect(controls).toContainText('Prove'); await expect(controls.locator('output')).toHaveText('+1');
    await openSetlistAudio(page, 'pitch');
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-audio-preview="original"]').click();
    await expect(controls).toContainText('Prove');
    await page.locator('[data-action="close-audio-panel"]').click();
    await page.locator('[data-action="song-audio"][data-id="pitch"]').click();
    await page.locator('[data-audio-preview="original"]').click();
    await expect(controls).toContainText('Prova temporanea'); await expect(controls.locator('output')).toHaveText('0');
    await page.locator('[data-action="close-audio-panel"]').click();
    await page.locator('[data-action="view-setlist"]').click();
    await page.locator('.setlists-entry[data-id="rehearsal"]').click();
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await page.locator('[data-action="song-menu"][data-id="pitch"]').click();
    await page.locator('[data-action="remove-song"][data-id="pitch"]').click();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(readWorkspace(backend.db, backend.admin.id).setlists.find(set => set.id === 'rehearsal').pitchOffsets).toBeUndefined();
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="add-library-song"][data-id="pitch"]').click();
    await page.getByRole('checkbox', { name: 'Prove 0 brani' }).check();
    await page.locator('#add-to-setlists-form button[type="submit"]').click();
    await page.locator('[data-action="view-setlist"]').click();
    await page.locator('.setlists-entry[data-id="rehearsal"]').click();
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect(controls).toContainText('Prove'); await expect(controls.locator('output')).toHaveText('0');
    expect(readWorkspace(backend.db, backend.admin.id).setlists.find(set => set.id === 'concert').pitchOffsets.pitch).toBe(-2);
  } finally { await context.close(); await backend.close(); }
});

test('cancelling asynchronous worklet initialization cannot start playback later', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend);
    await page.addInitScript(() => {
      const Native = window.AudioContext;
      window.AudioContext = class extends Native {
        constructor(...args) {
          super(...args);
          const load = this.audioWorklet.addModule.bind(this.audioWorklet);
          this.audioWorklet.addModule = async url => {
            window.__workletRequested = true;
            await new Promise(resolve => { window.__releaseWorklet = resolve; });
            return load(url);
          };
        }
      };
    });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect.poll(() => page.evaluate(() => window.__workletRequested)).toBe(true);
    await page.getByRole('button', { name: 'Annulla avvio', exact: true }).click();
    await page.evaluate(() => window.__releaseWorklet());
    const audio = page.locator('.audio-player audio');
    await expect(page.getByRole('button', { name: 'Riproduci', exact: true })).toBeVisible();
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await page.getByRole('button', { name: 'Riproduci', exact: true }).click();
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await page.locator('[data-action="logout"]').click();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await audio.evaluate(element => element.paused && !element.getAttribute('src'))).toBe(true);
  } finally { await context.close(); await backend.close(); }
});

test('temporary WAV and MP3 MediaSource previews release old samples and keep bounded resources', async ({ page, context }) => {
  await page.route('**/pitch-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="it"><body></body></html>' }));
  await page.goto('/pitch-fixture');
  const result = await page.evaluate(async ({ tone, silence }) => {
    const { AudioPlayer } = await import('/src/audio-player.js');
    const player = new AudioPlayer(document), song = { id: 'fixture', title: 'Sintetico', artist: 'Prova' };
    const pcm = new File([new Uint8Array(tone)], 'sintetico.wav', { type: 'audio/wav' });
    player.previewFile(pcm, song); await player.changePitch(2); await player.play();
    const ctx = player.pitch.context, analyser = ctx.createAnalyser(); analyser.fftSize = 4096; player.pitch.output.connect(analyser);
    const rms = () => { const data = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(data); return Math.sqrt(data.reduce((total, value) => total + value * value, 0) / data.length); };
    const waitFor = async callback => { for (let i = 0; i < 100; i++) { if (callback()) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error('Segnale atteso assente.'); };
    await waitFor(() => rms() > .005);
    await new Promise(resolve => setTimeout(resolve, 350));
    const peakRms = rms(), temporaryUrl = player.temporaryUrl;
    player.audio.volume = .5;
    await new Promise(resolve => setTimeout(resolve, 350)); const halfRms = rms();
    player.audio.muted = true;
    await new Promise(resolve => setTimeout(resolve, 350)); const mutedRms = rms();
    player.audio.muted = false; player.audio.volume = 1;
    // A new preview of the same song is a new source, with no inherited trial/autoplay.
    player.previewFile(pcm, song);
    const freshPreview = player.pitchValue === 0 && player.audio.paused;
    await player.changePitch(2); await player.play();
    const bytes = new Uint8Array(silence), hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const controller = new AbortController(); let disposed = 0, maxRead = 0;
    player.previewGenerated({ id: 'generated', size: bytes.length, hash, signal: controller.signal,
      read: async (start, end) => { maxRead = Math.max(maxRead, end - start); return bytes.slice(start, end); },
      dispose: () => { disposed++; controller.abort(); } }, song);
    await player.changePitch(-2); await player.play();
    await waitFor(() => player.audio.currentTime > .4);
    const silentRms = rms(), sameContext = player.pitch.context === ctx, generatedUrl = player.audio.src;
    player.reset();
    await new Promise(resolve => setTimeout(resolve, 50));
    const state = ctx.state;
    await player.pitch.dispose();
    return { peakRms, halfRms, mutedRms, freshPreview, silentRms, sameContext, disposed, maxRead, temporaryUrl, generatedUrl,
      paused: player.audio.paused, source: player.audio.getAttribute('src'), processors: player.pitch.processor, state };
  }, { tone: [...wav(3)], silence: [...mp3(400)] });
  expect(result.peakRms).toBeGreaterThan(.005); expect(result.silentRms).toBeLessThan(1e-6);
  expect(result.halfRms / result.peakRms).toBeGreaterThan(.45); expect(result.halfRms / result.peakRms).toBeLessThan(.55);
  expect(result.mutedRms).toBeLessThan(1e-6);
  expect(result.freshPreview).toBe(true);
  expect(result.sameContext).toBe(true); expect(result.disposed).toBe(1); expect(result.maxRead).toBeLessThanOrEqual(65536);
  expect(result.paused).toBe(true); expect(result.source).toBeNull(); expect(result.processors).toBeNull(); expect(result.state).toBe('suspended');
});

test('production server serves the local worklet and authenticated audio with saved pitch', async ({ page, context }) => {
  const backend = await testBackend(); let server;
  try {
    await seed(backend);
    server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: '3000', VOCALSHEET_DB: backend.filename, VOCALSHEET_MEDIA_DIR: join(backend.directory, 'media') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server di produzione non avviato sulla porta 3000.')), 10000);
      server.once('exit', code => { clearTimeout(timer); reject(new Error(`Server terminato: ${code}. Verifica la porta 3000.`)); });
      server.stdout.on('data', bytes => { if (bytes.toString().includes('http://127.0.0.1:3000')) { clearTimeout(timer); resolve(); } });
      server.once('error', error => { clearTimeout(timer); reject(error); });
    });
    const modules = [];
    page.on('response', response => { if (/audio-pitch-processor-[^/]+\.js$/.test(response.url())) modules.push(response); });
    await page.goto('http://127.0.0.1:3000'); await login(page);
    await page.locator('[data-action="play-song"][data-id="pitch"]').click();
    await expect.poll(() => page.locator('.audio-player audio').evaluate(audio => audio.paused)).toBe(false);
    await expect(page.locator('.audio-player-pitch output')).toHaveText('−2');
    expect(modules.length).toBeGreaterThanOrEqual(1);
    for (const module of modules) { expect(module.status()).toBe(200); expect(module.headers()['content-type']).toBe('text/javascript'); expect(new URL(module.url()).origin).toBe('http://127.0.0.1:3000'); }
    // Worklet fetches are not reported/intercepted by every Playwright browser.
    const worklet = /["'](\/assets\/audio-pitch-processor-[^"']+\.js)["']/.exec(await modules[0].text());
    expect(worklet).toBeTruthy();
    const processor = await page.request.get('http://127.0.0.1:3000' + worklet[1]);
    expect(processor.status()).toBe(200); expect(processor.headers()['content-type']).toBe('text/javascript');
    expect(await processor.text()).toContain('vocalsheet-pitch');
    await page.getByRole('button', { name: 'Alza di un semitono' }).click();
    await page.getByRole('button', { name: 'Impostazioni brano nella scaletta', exact: true }).click();
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.audio-player-pitch')).toContainText('Confermato: -1');
    expect(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets.pitch).toBe(-1);
  } finally {
    await context.close();
    if (server && server.exitCode === null) await new Promise(resolve => { server.once('exit', resolve); server.kill(); });
    await backend.close();
  }
});

test('real Deezer preview remains audible after a local transposition', async ({ page }, testInfo) => {
  test.skip(process.env.VOCALSHEET_PITCH_REAL_DEEZER !== '1', 'Verifica di rete esplicita, separata dalle fixture.');
  const response = await fetch('https://api.deezer.com/search/track?q=Adele%20Hello&limit=1', { signal: AbortSignal.timeout(12000) });
  const track = (await response.json()).data?.[0]; expect(track?.preview).toBeTruthy();
  await page.route('**/pitch-fixture', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="it"><body></body></html>' }));
  await page.goto('/pitch-fixture');
  const result = await page.evaluate(async ({ preview, tone }) => {
    const { AudioPlayer } = await import('/src/audio-player.js');
    const player = new AudioPlayer(document), song = { id: 'preview', title: 'Anteprima', artist: '' };
    player.previewFile(new File([new Uint8Array(tone)], 'tono.wav', { type: 'audio/wav' }), song); await player.changePitch(1); await player.play();
    player.preview({ id: 1, preview, title: 'Anteprima pubblica', artist: '' }, song); await player.play();
    const ctx = player.pitch.context, analyser = ctx.createAnalyser(); analyser.fftSize = 2048; player.pitch.output.connect(analyser);
    let rms = 0;
    for (let i = 0; i < 100; i++) {
      const samples = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(samples);
      rms = Math.sqrt(samples.reduce((total, value) => total + value * value, 0) / samples.length);
      if (player.audio.currentTime > .5 && rms > .001) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const position = player.audio.currentTime, error = player.error.textContent;
    player.reset(); await player.pitch.dispose(); return { rms, position, error };
  }, { preview: track.preview, tone: [...wav()] });
  await testInfo.attach('deezer-cors-audio.json', { body: JSON.stringify(result), contentType: 'application/json' });
  expect(result.error).toBe(''); expect(result.position).toBeGreaterThan(.5); expect(result.rms).toBeGreaterThan(.001);
});
