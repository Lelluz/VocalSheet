import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';

async function setup(page, context) {
  const backend = await attachBackend(context);
  const client = apiSession(backend.origin);
  await client.login(); await client.request('/workspace');
  await client.request('/songs', { method: 'POST', body: { id: 'sheet', title: 'Un foglio da cantare', artist: 'Artista',
    lyrics: Array.from({ length: 150 }, (_, i) => `Riga ${i + 1}: parole, accenti è e musica`).join('\n') } });
  await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Live', songIds: ['sheet'] } });
  await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: 'sheet' } });
  await page.goto('/'); await login(page);
  await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished)));
  return backend;
}

const geometry = holder => holder.evaluate(element => {
  const rect = element.getBoundingClientRect();
  const transform = new DOMMatrixReadOnly(getComputedStyle(element).transform);
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, zoom: transform.a, panX: transform.e, panY: transform.f };
});

test('wheel zoom anchors the sheet, dragging and animated reset preserve A4 and workspace', async ({ page, context }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  const backend = await setup(page, context);
  try {
    const writes = [];
    page.on('request', request => { if (request.url().includes('/api/') && request.method() !== 'GET') writes.push(request.url()); });
    const holder = page.locator('#paper-holder');
    const canvas = page.locator('.preview-canvas');
    const reset = page.getByRole('button', { name: 'Ricentra foglio' });
    const initial = await geometry(holder);
    await expect(reset).toBeHidden();
    // The background retains ordinary scrolling; wheel zoom starts on the sheet.
    await canvas.dispatchEvent('wheel', { deltaY: -200 });
    expect((await geometry(holder)).zoom).toBe(1);
    const point = { x: initial.x + initial.width * .4, y: initial.y + initial.height * .3 };
    await page.mouse.move(point.x, point.y); await page.mouse.wheel(0, -200);
    await expect.poll(async () => (await geometry(holder)).zoom).toBeGreaterThan(1);
    const zoomed = await geometry(holder);
    expect((point.x - zoomed.x) / zoomed.width).toBeCloseTo(.4, 3);
    expect((point.y - zoomed.y) / zoomed.height).toBeCloseTo(.3, 3);
    const buttonPosition = await reset.boundingBox();
    await page.mouse.down(); await page.mouse.move(point.x + 100, point.y + 60, { steps: 6 }); await page.mouse.up();
    const moved = await geometry(holder);
    expect(moved.x - zoomed.x).toBeCloseTo(100, 0);
    expect(moved.y - zoomed.y).toBeCloseTo(60, 0);
    expect(await reset.boundingBox()).toEqual(buttonPosition);
    await page.screenshot({ path: testInfo.outputPath('foglio-spostato.png') });
    await reset.click();
    await expect.poll(() => holder.evaluate(element => element.getAnimations().length)).toBeGreaterThan(0);
    await expect(reset).toBeHidden();
    await expect(canvas).toBeFocused();
    await expect.poll(async () => (await geometry(holder)).zoom).toBe(1);
    expect((await geometry(holder)).x).toBeCloseTo(initial.x, 1);
    expect((await geometry(holder)).y).toBeCloseTo(initial.y, 1);

    // Actual mouse wheels reach both bounds without scrolling the canvas.
    await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2);
    for (let i = 0; i < 9; i++) await page.mouse.wheel(0, -600);
    await expect.poll(async () => (await geometry(holder)).zoom).toBe(3);
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 600);
    await expect.poll(async () => (await geometry(holder)).zoom).toBe(.5);
    expect(await canvas.evaluate(element => [element.scrollLeft, element.scrollTop])).toEqual([0, 0]);
    await canvas.focus(); await page.keyboard.press('Home');
    await expect.poll(async () => (await geometry(holder)).zoom).toBe(1);
    await page.locator('.preview-edit').click();
    await expect(page.locator('#song-form')).toBeVisible();
    await page.keyboard.press('Escape');
    await canvas.focus(); await page.keyboard.press('+'); await page.keyboard.press('ArrowRight');
    const view = await geometry(holder);
    await page.locator('[data-action="next-page"]').click();
    expect((await geometry(holder)).zoom).toBe(view.zoom);
    expect((await geometry(holder)).panX).toBe(view.panX);
    expect(writes).toEqual([]);

    // Print builds separate, untransformed pages even while the preview is moved.
    await page.evaluate(() => { window.print = () => {}; });
    await page.locator('[data-action="print"]').click();
    await page.locator('[name="scope"][value="current"]').check();
    await page.locator('#export-submit').click();
    await expect(page.locator('#print-root .paper')).toHaveCount(1);
    await page.emulateMedia({ media: 'print' });
    expect(await page.locator('#print-root .paper').evaluate(element => ({ width: Math.round(element.getBoundingClientRect().width), transform: getComputedStyle(element).transform }))).toEqual({ width: 794, transform: 'none' });
    await page.emulateMedia({ media: 'screen' });
    await page.keyboard.press('Escape');
    await expect(page.locator('.workspace-tabs').getByRole('button', { name: /palco|schermo intero/i })).toHaveCount(0);
    const fullscreen = page.locator('.preview-toolbar').getByRole('button', { name: 'Schermo intero' });
    await fullscreen.press('Enter');
    await expect(page.locator('.stage-controls strong')).toHaveText(/^2 \/ /);
    expect(await holder.evaluate(element => element.style.transform)).toBe('');
    await expect(reset).toBeHidden();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await expect(fullscreen).toBeVisible();
    await expect(page.locator('.page-navigation')).toContainText('Pagina 1');
    await expect(page.getByRole('tab', { name: 'Scaletta e anteprima' })).toHaveAttribute('aria-selected', 'true');
  } finally { await context.close(); await backend.close(); }
});

test('narrow reader supports keyboard pan, reset and reduced motion without overflow', async ({ page, context }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const backend = await setup(page, context);
  try {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.locator('[data-action="tab-reader"]').click();
    const canvas = page.locator('.preview-canvas');
    const holder = page.locator('#paper-holder');
    await canvas.focus(); await page.keyboard.press('+'); await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.page-navigation')).toContainText('Pagina 1');
    await expect(page.getByRole('button', { name: 'Ricentra foglio' })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('foglio-mobile.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Home');
    expect((await geometry(holder)).zoom).toBe(1);
    expect((await geometry(holder)).panX).toBe(0);
    expect(await holder.evaluate(element => element.getAnimations().length)).toBe(0);
    await expect(page.getByRole('button', { name: 'Ricentra foglio' })).toBeHidden();
    await expect(canvas).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.preview-edit')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#song-form')).toBeVisible();
  } finally { await context.close(); await backend.close(); }
});
