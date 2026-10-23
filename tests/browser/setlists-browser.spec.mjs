import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('setlists support paged search and sorting without writes, with breadcrumb return and keyboard navigation', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    for (const id of ['one', 'two']) await client.request('/songs', { method: 'POST', body: { id, title: id, artist: 'Artista', lyrics: 'Testo' } });
    for (let i = 25; i >= 1; i--) await client.request('/setlists', { method: 'POST', body: {
      id: `set-${i}`, name: `Live ${i}`, description: i === 23 ? 'Caffè <speciale> è 🌟' : 'Serata acustica',
      songIds: i === 23 ? ['one', 'two'] : i === 1 ? ['one'] : [],
    } });
    await page.goto('/'); await login(page);
    await page.locator('.sidebar .nav-item[data-action="view-setlist"]').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Le mie scalette');
    const before = readWorkspace(backend.db, backend.admin.id);
    const mutations = [];
    page.on('request', request => { if (request.url().includes('/api/') && !['GET', 'HEAD'].includes(request.method())) mutations.push(request.url()); });
    const rows = page.locator('.setlists-entry');
    const names = page.locator('.setlists-entry-copy strong');
    await expect(rows).toHaveCount(20);
    await expect(names.first()).toHaveText('Live 1');
    await expect(page.locator('.setlist-nav')).toHaveCount(5);
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('searchbox', { name: 'Cerca scalette' })).toBeFocused();
    await page.getByRole('searchbox').fill('  CAFFE  ');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Caffè <speciale> è 🌟');
    await expect(rows.locator('speciale')).toHaveCount(0);
    await page.getByRole('searchbox').fill('assente');
    await expect(page.getByText('Nessuna scaletta trovata')).toBeVisible();
    await page.getByRole('button', { name: 'Cancella ricerca' }).click();
    await expect(page.getByRole('searchbox')).toBeFocused();
    await page.getByLabel('Ordina per').selectOption('songs-desc');
    await expect(names.first()).toHaveText('Live 23');
    await page.getByLabel('Ordina per').selectOption('songs-asc');
    await expect(names.first()).toHaveText('Live 2');
    await page.getByLabel('Ordina per').selectOption('name-desc');
    await expect(names.first()).toHaveText('Live 25');
    await page.getByRole('button', { name: 'Successiva' }).focus(); await page.keyboard.press('Enter');
    await expect(rows).toHaveCount(5);
    await expect(names.first()).toHaveText('Live 5');
    await expect(page.locator('.setlists-count')).toBeFocused();
    expect(mutations).toEqual([]);
    expect(readWorkspace(backend.db, backend.admin.id)).toEqual(before);
    await page.screenshot({ path: testInfo.outputPath('scalette-desktop.png'), fullPage: true, animations: 'disabled' });
    await rows.first().focus(); await page.keyboard.press('Enter');
    const breadcrumb = page.getByRole('navigation', { name: 'Percorso di navigazione' });
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('Live 5');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await page.locator('[data-action="tab-reader"]').click();
    await breadcrumb.getByRole('button', { name: 'Le mie scalette' }).focus(); await page.keyboard.press('Enter');
    await expect(rows).toHaveCount(5);
    await expect(page.getByLabel('Ordina per')).toHaveValue('name-desc');
    await expect(page.getByText('Pagina 2 di 2')).toBeVisible();
    await page.getByRole('searchbox').fill('caffe');
    await rows.first().focus(); await page.keyboard.press('Space');
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText('Live 23');
    await breadcrumb.getByRole('button').click();
    await expect(page.getByRole('searchbox')).toHaveValue('caffe');
    await expect(rows).toHaveCount(1);
    await page.getByRole('button', { name: 'Tema scuro' }).click();
    await page.screenshot({ path: testInfo.outputPath('scalette-scuro.png'), fullPage: true, animations: 'disabled' });
    await page.setViewportSize({ width: 360, height: 780 });
    await expect(page.getByRole('searchbox')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('scalette-mobile.png'), fullPage: true, animations: 'disabled' });
  } finally { await context.close(); await backend.close(); }
});

test('breadcrumb follows long escaped names, edits and duplication; deleting returns to the list', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    await page.goto('/'); await login(page);
    await expect(page.getByText('Il tuo prossimo live parte da qui')).toBeVisible();
    await page.locator('.page-heading [data-action="new-setlist"]').click();
    const name = 'Live <speciale> è 🌟 ' + 'Lunghissimo'.repeat(5);
    await page.locator('#setlist-form [name="name"]').fill(name);
    await page.locator('#setlist-form button[type="submit"]').click();
    const currentCrumb = page.locator('.breadcrumbs [aria-current="page"]');
    await expect(currentCrumb).toHaveText(name);
    await expect(currentCrumb.locator('speciale')).toHaveCount(0);
    await page.setViewportSize({ width: 360, height: 780 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('.breadcrumbs button')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('breadcrumb-mobile.png'), fullPage: true, animations: 'disabled' });
    await page.locator('[data-action="setlist-menu"]').click();
    await page.locator('[data-action="edit-setlist"]').click();
    await page.locator('#setlist-form [name="name"]').fill('Live rinominato');
    await page.locator('#setlist-form button[type="submit"]').click();
    await expect(currentCrumb).toHaveText('Live rinominato');
    await page.locator('[data-action="setlist-menu"]').click();
    await page.locator('[data-action="duplicate-setlist"]').click();
    await expect(currentCrumb).toHaveText('Live rinominato (copia)');
    await page.locator('[data-action="setlist-menu"]').click();
    await page.locator('[data-action="delete-setlist"]').click();
    await page.locator('#confirm-action').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Le mie scalette');
    await expect(currentCrumb).toHaveText('Le mie scalette');
    await expect(page.locator('.setlists-entry')).toHaveCount(1);
    await page.locator('.setlists-entry').click();
    await page.locator('[data-action="setlist-menu"]').click();
    await page.locator('[data-action="delete-setlist"]').click();
    await page.locator('#confirm-action').click();
    await expect(page.getByText('Il tuo prossimo live parte da qui')).toBeVisible();
    expect(readWorkspace(backend.db, backend.admin.id).setlists).toEqual([]);
  } finally { await context.close(); await backend.close(); }
});
