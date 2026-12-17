import { test, expect } from '@playwright/test';
import { createTimingSearch } from '../../tools/karaoke/timing.mjs';
import { wav } from '../helpers/audio.mjs';

test('prova isolata sul player, riga, parola, pausa, salto, offset e riga senza fine', async ({ page }) => {
  const ttml = '<tt><body><p begin="0.1s" end="2s"><span begin="0.1s" end="1s">Qui</span> '
    + '<span begin="1s" end="1.5s">ora</span></p><p begin="4s">Torna</p><p begin="5s" end="6s">Fine</p></body></tt>';
  const search = createTimingSearch({ fetchImpl: async () => Response.json({ ttml }) });
  const { results: [result] } = await search({ source: 'better-lyrics', title: 'Prova' });
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto('/tools/karaoke/preview.html');
  await page.evaluate(async doc => {
    const { preview } = await import('/tools/karaoke/preview.js');
    preview('[STROFA]\nQUI, ora!\n<img src=x>\nTorna\nFine', doc);
  }, result.timing);
  await page.getByLabel('Registrazione locale').setInputFiles({ name: 'prova.wav', mimeType: 'audio/wav', buffer: wav(7) });
  const audio = page.locator('audio');
  const current = page.locator('#lines .current'), word = current.locator('.singing');
  const jump = name => page.getByRole('button', { name, exact: true }).press('Enter');
  await expect(page.locator('#lines img')).toHaveCount(0);
  await expect(page.locator('#lines')).toContainText('<img src=x>');
  await expect(page.getByRole('button', { name: '0.100 s' })).toBeEnabled();
  await jump('0.100 s');
  await expect(word).toHaveText('QUI');
  await jump('Riproduci');
  await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeGreaterThan(0.25);
  await jump('Pausa');
  await expect.poll(() => audio.evaluate(a => a.paused)).toBe(true);
  await audio.evaluate(a => { a.currentTime = 1.25; });
  await expect(word).toHaveText('ora');
  await page.getByLabel('Ritardo del testo (ms)').fill('500');
  await expect(word).toHaveText('QUI');
  await audio.evaluate(a => { a.currentTime = 2.25; });
  await expect(current).toContainText('QUI, ora!');
  await expect(word).toHaveCount(0);
  await audio.evaluate(a => { a.currentTime = 3; });
  await expect(current).toHaveCount(0);
  await jump('4.000 s');
  await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(4.5);
  await expect(current).toHaveCount(0);
  await jump('5.000 s');
  await expect(current).toContainText('Fine');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await jump('Chiudi player');
  await expect(current).toHaveCount(0);
});
