import { test, expect } from '@playwright/test';
import { attachBackend, login, openSetlistAudio } from './backend.mjs';
import { prepare, upload } from '../helpers/karaoke.mjs';
import { vbrWithCues, wav } from '../helpers/audio.mjs';
import { readTiming } from '../../server/karaoke.mjs';
import { savedVerses } from '../../src/karaoke-alignment.js';
import { emptyLine, timingDraft } from '../../src/karaoke-session.js';

const lyrics = [
  'Oltre le dune e il mare', 'Dove comincia il vento', 'Resta qui ancora', 'Sotto un cielo di vetro',
  'Oltre le dune e il mare', 'Ascolta il rumore dei passi', 'Il sole scende lento', 'Resta qui ancora',
].join('\n');

async function setup(backend, page) {
  const client = await prepare(backend);
  const buffer = wav(36);
  for (let i = 44; i < buffer.length; i += 2) {
    const t = (i - 44) / 16000;
    buffer.writeInt16LE(Math.round(buffer.readInt16LE(i) * Math.sin(t * 7) * Math.sin(t * 2.4) * Math.cos(t * 34)), i);
  }
  await client.request('/songs', { method: 'POST', body: { id: 'wave', title: 'Oltre le dune', artist: 'Isole', lyrics, setlistId: 'prima' } });
  expect(await upload(backend, client, '/songs/wave/audio/original', buffer)).toBe(200);
  await client.request('/settings', { method: 'PATCH', body: { selectedSongId: 'wave' } });
  const { expected } = (await client.request('/songs/wave/timing')).data;
  const content = timingDraft();
  content.offsetMs = 100;
  const verses = savedVerses(lyrics);
  content.lines = [500, 4100, 8000].map((start, i) => ({ ...emptyLine(verses[i]), start, end: [3250, 7150, null][i] }));
  content.lines[0].words.push({ from: 0, to: 5, start: 600, end: 1000 });
  expect((await client.request('/songs/wave/timing', { method: 'POST', body: { expected, content } })).status).toBe(200);
  await page.goto('/');
  await login(page);
  await page.locator('[data-action="karaoke"]').press('Enter');
  await page.locator('[data-manual]').click();
  await page.locator('audio').evaluate(audio => { audio.muted = true; });
  await expect(page.locator('.k-wave svg').first()).toBeVisible();
}

async function drag(page, target, delta, fraction = .5) {
  const box = await target.boundingBox();
  const x = box.x + box.width * fraction, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta, y, { steps: 5 });
  await page.mouse.up();
}

test('la forma d’onda segue il segnale MP3 VBR anche lontano dall’inizio', async ({ context, page }) => {
  const backend = await attachBackend(context);
  try {
    const client = await prepare(backend);
    await client.request('/songs', { method: 'POST', body: { id: 'vbr', title: 'Vento', artist: 'Isole', lyrics, setlistId: 'prima' } });
    await client.request('/settings', { method: 'PATCH', body: { selectedSongId: 'vbr' } });
    await page.goto('/');
    await login(page);
    await openSetlistAudio(page, 'vbr');
    await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'voce.mp3', mimeType: 'audio/mpeg', buffer: vbrWithCues() });
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.keyboard.press('Escape');
    await page.locator('[data-action="karaoke"]').press('Enter');
    await page.locator('[data-manual]').click();
    const bars = page.locator('.k-wave path').first();
    await expect.poll(() => bars.evaluate(path => path.getBBox().height)).toBeLessThan(3);
    await page.getByRole('slider', { name: 'Posizione audio', exact: true }).fill('185');
    await expect(page.locator('[data-clock]')).toHaveText('03:05.000');
    await expect.poll(() => bars.evaluate(path => path.getBBox().height)).toBeGreaterThan(70);
    await expect(page.locator('.karaoke [data-save]')).toBeDisabled();
    await page.locator('[data-start]').click();
    await expect(page.locator('[data-verse][data-edge="start"]')).toHaveValue('185000');
    await expect(page.locator('.k-clip.partial')).toContainText('Oltre le dune e il mare');
  } finally {
    // Il player MP3 può avere ancora richieste Range aperte al termine della prova.
    await context.close();
    await backend.close();
  }
});

test('timeline con ritardo, bordi, spostamento delle parole, annullamento e disegno di una riga', async ({ context, page }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    await page.emulateMedia({ colorScheme: 'dark' });
    await setup(backend, page);
    const start = page.locator('[data-verse][data-edge="start"]');
    const end = page.locator('[data-verse][data-edge="end"]');
    const lane = page.locator('.k-lane');
    const second = (await lane.boundingBox()).width / 12;
    const clip = page.locator('[data-clip="0"]');
    await page.locator('[data-choose="0"]').press('ArrowDown');
    await expect(page.locator('[data-choose="1"]')).toBeFocused();
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeCloseTo(4.2, 2);
    await page.screenshot({ path: testInfo.outputPath('timeline.png') });
    await drag(page, clip, second * .3);
    const moved = Number(await start.inputValue());
    expect(Math.abs(moved - 800)).toBeLessThan(15);
    await expect(end).toHaveValue(String(moved + 2750));
    await drag(page, clip, second * 2);
    await expect(page.locator('[data-problem]')).toContainText('sovrapposti');
    await expect(start).toHaveValue(String(moved));
    await page.locator('[data-undo]').click();
    await expect(start).toHaveValue('500');
    await clip.press('ArrowRight');
    await expect(start).toHaveValue('550');
    await drag(page, clip.locator('[data-handle="end"]'), -second * .4);
    expect(Math.abs(Number(await end.inputValue()) - 2900)).toBeLessThan(15);
    await drag(page, page.locator('.partial [data-handle="end"]'), second * .4);
    await expect(page.locator('.k-clip.partial')).toHaveCount(0);
    await page.locator('[data-choose="3"]').click();
    await page.locator('[data-later]').click();
    await drag(page, lane, second * 2, .4);
    expect(Math.abs(Number(await start.inputValue()) - 14300)).toBeLessThan(20);
    await page.locator('.karaoke [data-save]').click();
    await expect(page.locator('[data-manual]')).toBeVisible();
    const doc = readTiming(backend.db, backend.admin.id, 'wave').document;
    expect(doc.lines[0].words[0]).toMatchObject({ start: 650, end: 1050 });
    expect(doc.lines[3].index).toBe(3);
  } finally { await backend.close(); }
});

test.describe('schermo touch', () => {
  test.use({ hasTouch: true });

  test('un tocco seleziona il verso senza modificare la bozza', async ({ page, context }) => {
    const backend = await attachBackend(context);
    try {
      await page.setViewportSize({ width: 360, height: 740 });
      await setup(backend, page);
      await page.locator('[data-clip="1"]').tap();
      await expect(page.locator('[data-row]')).toHaveValue('1');
      await expect(page.locator('[data-clock]')).toHaveText('00:04.200');
      await expect(page.locator('.karaoke [data-save]')).toBeDisabled();
    } finally { await backend.close(); }
  });
});

test('timeline stretta, selezione, zoom, cursore da tastiera e movimento ridotto', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await setup(backend, page);
    await page.locator('[data-row]').selectOption('1');
    await page.locator('[data-zoom-in]').click();
    await page.locator('[data-scrub]').press('ArrowRight');
    await expect(page.locator('[data-clock]')).toHaveText('00:04.250');
    await expect(page.locator('[data-span]')).toHaveText('4 s');
    expect(await page.locator('.k-editor').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.locator('.k-track').evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('narrow.png') });
    await page.locator('[data-play-track]').click();
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeGreaterThan(4.5);
    await page.locator('[data-play-track]').click();
    await expect(page.locator('audio')).toHaveJSProperty('paused', true);
    await expect(page.locator('.karaoke [data-save]')).toBeDisabled();
  } finally { await backend.close(); }
});
