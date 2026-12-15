import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';

async function seed(backend) {
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', { method: 'POST', body: { id: 'player', title: 'Prova player', artist: 'Artista', lyrics: 'Testo della prova' } });
  for (const [role, seconds] of [['original', 40], ['instrumental', 30]]) {
    const response = await fetch(`${backend.origin}/api/songs/player/audio/${role}`, { method: 'PUT', body: wav(seconds),
      headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav', 'X-File-Name': `${role}.wav` } });
    expect(response.status).toBe(200); client.etag = response.headers.get('etag');
  }
}

const finishMotion = page => page.locator('.audio-player').evaluate(root => Promise.all(root.getAnimations().map(animation => animation.finished.catch(() => {}))));

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`player slides in and out, reopens safely and keeps keyboard focus with motion ${reducedMotion}`, async ({ page, context }) => {
    const backend = await attachBackend(context);
    try {
      await seed(backend); await page.emulateMedia({ reducedMotion });
      await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
      const root = page.locator('.audio-player'), trigger = page.locator('[data-action="play-song"][data-id="player"]');
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const opening = await trigger.evaluate(button => {
          button.click();
          const root = document.querySelector('.audio-player'), animation = root.getAnimations()[0];
          if (animation) { animation.pause(); animation.currentTime = 160; }
          const result = { animations: root.getAnimations().length, offset: new DOMMatrix(getComputedStyle(root).transform).m42, height: root.offsetHeight };
          animation?.play(); return result;
        });
        expect(opening.animations).toBe(reducedMotion === 'reduce' ? 0 : 1);
        if (reducedMotion !== 'reduce') { expect(opening.offset).toBeGreaterThan(0); expect(opening.offset).toBeLessThan(opening.height); }
        await finishMotion(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await expect(root).not.toHaveJSProperty('inert', true);
        await page.screenshot({ path: `test-results/player-${width}-${reducedMotion}.png` });
        // Interrupt an exit with a new explicit Play before its completion.
        const closing = await root.evaluate(root => {
          root.querySelector('.audio-player-close').click();
          const animation = root.getAnimations()[0];
          if (animation) { animation.pause(); animation.currentTime = 120; }
          const result = { inert: root.inert, paused: root.querySelector('audio').paused, offset: new DOMMatrix(getComputedStyle(root).transform).m42 };
          document.querySelector('[data-action="play-song"][data-id="player"]').click();
          return result;
        });
        expect(closing.inert).toBe(true); expect(closing.paused).toBe(true);
        if (reducedMotion !== 'reduce') expect(closing.offset).toBeGreaterThan(0);
        await finishMotion(page); await expect(root).toBeVisible();
        await expect.poll(() => root.locator('audio').evaluate(audio => audio.paused)).toBe(false);
        await page.getByRole('button', { name: 'Chiudi player', exact: true }).focus(); await page.keyboard.press('Enter');
        await expect(root).toBeHidden(); await expect(trigger).toBeFocused();
        await expect(page.locator('body')).not.toHaveClass(/has-audio-player/);
        expect(await root.locator('audio').getAttribute('src')).toBeNull();
      }
    } finally { await context.close(); await backend.close(); }
  });
}

test('version switching transfers playback and paused position in both directions and clamps shorter tracks', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend); await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="play-song"][data-id="player"]').click();
    const audio = page.locator('.audio-player audio'), select = page.getByLabel('Versione audio');
    await expect.poll(() => audio.evaluate(audio => audio.paused)).toBe(false);
    await page.getByRole('slider', { name: 'Posizione audio' }).fill('12');
    await expect.poll(() => audio.evaluate(audio => audio.currentTime)).toBeGreaterThanOrEqual(12);
    for (const role of ['instrumental', 'original']) {
      const before = await audio.evaluate(audio => audio.currentTime);
      await select.selectOption(role);
      await expect.poll(() => audio.evaluate(audio => audio.paused)).toBe(false);
      const after = await audio.evaluate(audio => audio.currentTime);
      expect(after).toBeGreaterThanOrEqual(before - .1); expect(after).toBeLessThan(before + 2);
    }
    await page.getByRole('button', { name: 'Pausa', exact: true }).click();
    await page.getByRole('slider', { name: 'Posizione audio' }).fill('18');
    for (const role of ['instrumental', 'original']) {
      await select.selectOption(role);
      await expect.poll(() => audio.evaluate(audio => audio.readyState)).toBeGreaterThanOrEqual(1);
      await expect.poll(() => audio.evaluate(audio => audio.currentTime)).toBeCloseTo(18, 1);
      expect(await audio.evaluate(audio => audio.paused)).toBe(true);
    }
    await page.getByRole('slider', { name: 'Posizione audio' }).fill('35');
    await page.getByRole('button', { name: 'Riproduci', exact: true }).click();
    await expect.poll(() => audio.evaluate(audio => audio.paused)).toBe(false);
    await select.selectOption('instrumental');
    await expect.poll(() => audio.evaluate(audio => audio.currentTime)).toBeCloseTo(30, 1);
    expect(await audio.evaluate(audio => audio.paused)).toBe(true);
    await expect(page.locator('.audio-player [role="alert"]')).toBeEmpty();
  } finally { await context.close(); await backend.close(); }
});

test('delayed version switches preserve the latest intent and cannot resume after close', async ({ page, context }) => {
  const backend = await attachBackend(context);
  let release;
  try {
    await seed(backend); await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    const trigger = page.locator('[data-action="play-song"][data-id="player"]'); await trigger.click();
    const audio = page.locator('.audio-player audio'), select = page.getByLabel('Versione audio');
    await expect.poll(() => audio.evaluate(audio => audio.paused)).toBe(false);
    await page.getByRole('slider', { name: 'Posizione audio' }).fill('10');
    const gate = new Promise(resolve => { release = resolve; });
    let blocked = 0;
    await context.route('**/api/audio/*', async route => { blocked++; await gate; await route.fallback().catch(() => {}); });
    await select.selectOption('instrumental'); await expect.poll(() => blocked).toBeGreaterThan(0);
    await select.selectOption('original'); await select.selectOption('instrumental');
    await expect(page.locator('.audio-player-toggle .loading-wave')).toBeVisible();
    await page.getByRole('button', { name: 'Annulla avvio', exact: true }).click();
    await expect(page.locator('.audio-player-toggle .loading-wave')).toHaveCount(0);
    release();
    await expect.poll(() => audio.evaluate(audio => audio.currentTime)).toBeCloseTo(10, 0);
    expect(await audio.evaluate(audio => audio.paused)).toBe(true);
    await page.getByRole('button', { name: 'Riproduci', exact: true }).click();
    await expect.poll(() => audio.evaluate(audio => audio.paused)).toBe(false);
    const nextGate = new Promise(resolve => { release = resolve; });
    await context.unroute('**/api/audio/*');
    blocked = 0;
    await context.route('**/api/audio/*', async route => { blocked++; await nextGate; await route.fallback().catch(() => {}); });
    await select.selectOption('original'); await expect.poll(() => blocked).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Chiudi player', exact: true }).click(); release();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await audio.evaluate(audio => audio.paused)).toBe(true);
    expect(await audio.getAttribute('src')).toBeNull();
  } finally { release?.(); await context.close(); await backend.close(); }
});
