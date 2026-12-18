import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession, png } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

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

test('stage navigation reuses A4 pages and emergency artwork, saving only a changed song', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin);
    await client.login(); await client.request('/workspace');
    const lyrics = Array.from({ length: 40 }, (_, i) => 'Verso ' + (i + 1)).join('\n');
    for (const id of ['Prima', 'Seconda']) {
      await client.request('/songs', { method: 'POST', body: { id, title: id, artist: 'Coro', lyrics } });
    }
    await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Live', songIds: ['Prima', 'Seconda'] } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: 'Prima' } });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="song-menu"]').first().click();
    await page.getByRole('dialog').locator('[data-action="edit-cover"]').click();
    await page.getByLabel('Nuova cover').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
    const cached = page.waitForResponse('**/api/backup?metadata=1');
    await page.locator('#save-cover').click();
    await (await cached).finished();
    await page.locator('[data-action="stage"]').first().click();
    await expect(page.locator('.stage-controls strong')).toHaveText('1 / 4');
    const requests = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path === '/api/backup' || path === '/api/settings') requests.push(path);
    });
    await page.evaluate(() => {
      const measure = CanvasRenderingContext2D.prototype.measureText;
      window.measuredVerses = 0;
      CanvasRenderingContext2D.prototype.measureText = function (text) {
        if (text.startsWith('Verso ')) window.measuredVerses++;
        return measure.call(this, text);
      };
    });
    await page.keyboard.press('PageDown');
    await expect(page.locator('.paper-lyrics')).toContainText('Verso 40');
    await page.keyboard.press('PageUp');
    await expect(page.locator('.paper-lyrics')).toContainText('Verso 1');
    expect(requests).toEqual([]);
    await page.keyboard.press('PageDown');
    const saved = page.waitForResponse('**/api/settings');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.paper-header h2')).toHaveText('Seconda');
    expect((await saved).status()).toBe(200);
    expect(readWorkspace(backend.db, backend.admin.id).selectedSongId).toBe('Seconda');
    expect(requests).toEqual(['/api/settings']);
    expect(await page.evaluate(() => window.measuredVerses)).toBe(0);

    await page.keyboard.press('Escape');
    await page.route('**/api/settings', route => route.abort());
    await page.locator('[data-action="toggle-theme"]').click();
    const download = page.waitForEvent('download');
    await page.locator('[data-action="emergency"]').click();
    const chunks = [];
    for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
    const backup = JSON.parse(Buffer.concat(chunks));
    expect(backup.incomplete).toBe(false);
    expect(backup.attachments.map(image => image.base64)).toEqual([png.toString('base64')]);
  } finally { await context.close(); await backend.close(); }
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
