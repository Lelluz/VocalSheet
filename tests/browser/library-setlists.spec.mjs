import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

async function seed(backend, withSetlists = true) {
  const client = apiSession(backend.origin);
  await client.login(); await client.request('/workspace');
  for (const [id, title] of [['shared', 'Brano <condiviso> è 🌟'], ['other', 'Altro brano']]) {
    await client.request('/songs', { method: 'POST', body: { id, title, artist: 'Artista', lyrics: 'Testo' } });
  }
  if (withSetlists) {
    for (const [id, name, songIds] of [
      ['active', 'Live attivo', ['other']],
      ['present', 'Live <speciale> ' + 'Lunghissimo'.repeat(6), ['shared']],
      ['single', 'Live acustico', []],
      ['empty', 'Prossimo live', []],
    ]) await client.request('/setlists', { method: 'POST', body: { id, name, songIds } });
    await client.request('/setlists/present/items/shared', { method: 'PATCH', body: { notes: 'Intro da conservare', pitchSemitones: 2 } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'active', selectedSongId: 'other' } });
  }
  return client;
}

test('deleting library songs updates the list and selection without blocking later saves', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = await seed(backend);
    await client.request('/setlists/active/items', { method: 'PUT', body: { songIds: ['other', 'shared'] } });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    const saved = () => readWorkspace(backend.db, backend.admin.id);
    const remove = id => page.locator(`[data-action="delete-library-song"][data-id="${id}"]`);
    await remove('other').focus(); await page.keyboard.press('Enter');
    await page.locator('#confirm-action').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('#toast')).toContainText('Brano eliminato dalla libreria');
    await expect(remove('other')).toHaveCount(0);
    await expect(remove('shared')).toBeVisible();
    await expect(page.locator('#save-banner')).toBeEmpty();
    expect(saved().selectedSongId).toBe('shared');
    expect(saved().setlists.find(set => set.id === 'active').songIds).toEqual(['shared']);
    await page.locator('[data-action="select-setlist"][data-id="active"]').click();
    await expect(page.locator('.song-card[data-song-id="shared"]')).toBeVisible();
    await page.locator('[data-action="view-library"]').click();
    await page.setViewportSize({ width: 360, height: 780 });
    await remove('shared').click(); await page.locator('#confirm-action').click();
    await expect(page.locator('#toast')).toContainText('Brano eliminato dalla libreria');
    await expect(remove('shared')).toHaveCount(0);
    await expect(page.locator('#save-banner')).toBeEmpty();
    expect(saved().selectedSongId).toBeNull();
    expect(saved().songs).toEqual([]);
    expect(saved().setlists.every(set => set.songIds.length === 0 && !Object.keys(set.pitchOffsets || {}).length && !Object.keys(set.liveNotes || {}).length)).toBe(true);
    await page.reload(); await page.getByRole('button', { name: 'Apri navigazione' }).click();
    await page.locator('[data-action="view-library"]').click();
    await expect(page.locator('[data-action="delete-library-song"]')).toHaveCount(0);
  } finally { await context.close(); await backend.close(); }
});

test('library plus asks for destinations, preserves existing references and saves only explicit choices', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend);
    const saved = () => readWorkspace(backend.db, backend.admin.id);
    const original = saved();
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.getByLabel('Cerca nella libreria').fill('condiviso');
    const plus = page.locator('[data-action="add-library-song"][data-id="shared"]');
    const dialog = page.getByRole('dialog');
    const choice = id => dialog.locator(`input[value="${id}"]`);
    const submit = dialog.locator('button[type="submit"]');
    await plus.focus(); await page.keyboard.press('Enter');
    await expect(dialog).toHaveAccessibleName('Aggiungi alle scalette');
    await expect(choice('active')).toBeFocused();
    await expect(choice('active')).not.toBeChecked();
    await expect(choice('present')).toBeChecked(); await expect(choice('present')).toBeDisabled();
    await expect(dialog.locator('speciale, condiviso')).toHaveCount(0);
    await expect(submit).toBeDisabled();
    expect(saved()).toEqual(original);
    await page.keyboard.press('Space'); await expect(submit).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(plus).toBeFocused(); expect(saved()).toEqual(original);
    await plus.click(); await choice('single').check();
    await dialog.getByRole('button', { name: 'Annulla' }).click();
    expect(saved()).toEqual(original);
    await plus.click(); await choice('single').check(); await submit.click();
    await expect(dialog).toHaveCount(0); await expect(plus).toBeFocused();
    expect(saved().setlists.find(set => set.id === 'single').songIds).toEqual(['shared']);
    expect(saved().setlists.find(set => set.id === 'active').songIds).toEqual(['other']);

    await page.setViewportSize({ width: 360, height: 780 });
    await plus.click();
    await expect(choice('single')).toBeDisabled();
    await choice('active').focus(); await page.keyboard.press('Space');
    await choice('empty').focus(); await page.keyboard.press('Space');
    await expect(submit).toHaveText('Aggiungi a 2 scalette');
    await submit.focus(); await page.keyboard.press('Tab');
    await expect(dialog.locator('.close-modal')).toBeFocused();
    await page.keyboard.press('Shift+Tab'); await expect(submit).toBeFocused();
    const bounds = await dialog.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('destinazioni-mobile.png'), animations: 'disabled' });
    let release;
    const commit = new Promise(resolve => { release = resolve; });
    await page.route('**/api/setlists/*/items', async route => { await commit; await route.fallback(); });
    await page.keyboard.press('Enter');
    await expect(submit).toHaveText('Aggiunta in corso…'); await expect(submit).toBeDisabled();
    await expect(page.locator('#toast')).not.toContainText('aggiunto a 2 scalette');
    release();
    await expect(dialog).toHaveCount(0); await expect(plus).toBeFocused();
    const final = saved();
    expect(final.setlists.find(set => set.id === 'active').songIds).toEqual(['other', 'shared']);
    expect(final.setlists.find(set => set.id === 'empty').songIds).toEqual(['shared']);
    expect(final.setlists.find(set => set.id === 'present')).toEqual(original.setlists.find(set => set.id === 'present'));
    expect(final.activeSetId).toBe('active'); expect(final.selectedSongId).toBe('other');
    await expect(page.getByLabel('Cerca nella libreria')).toHaveValue('condiviso');
    await plus.click(); await expect(submit).toBeDisabled();
    await expect(dialog).toContainText('già presente in tutte le scalette');
    await expect(dialog.locator('input:not([disabled])')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload(); await page.locator('[data-action="view-library"]').click(); await plus.click();
    await expect(dialog.locator('input:checked:disabled')).toHaveCount(4);
    await page.screenshot({ path: testInfo.outputPath('destinazioni-desktop.png'), animations: 'disabled' });
  } finally { await context.close(); await backend.close(); }
});

test('library plus explains that a setlist must be created when none exist', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend, false);
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="add-library-song"][data-id="shared"]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Non hai ancora creato una scaletta');
    expect(readWorkspace(backend.db, backend.admin.id).setlists).toEqual([]);
    await dialog.getByRole('button', { name: 'Crea una scaletta', exact: true }).click();
    await expect(page.getByLabel('Nome della scaletta')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(readWorkspace(backend.db, backend.admin.id).setlists).toEqual([]);
  } finally { await context.close(); await backend.close(); }
});

test('a stale library tab keeps destination choices and does not announce a successful addition', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = await seed(backend);
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="add-library-song"][data-id="shared"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[value="single"]').check(); await dialog.locator('input[value="empty"]').check();
    await client.request('/workspace'); await client.request('/settings', { method: 'PATCH', body: { settings: { theme: 'dark' } } });
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog.locator('[role="alert"]')).toContainText('altra scheda');
    await expect(dialog.locator('input[value="single"]')).toBeChecked();
    await expect(dialog.locator('input[value="empty"]')).toBeChecked();
    await expect(dialog.locator('button[type="submit"]')).toBeDisabled();
    await expect(page.locator('#toast')).not.toContainText('aggiunto a 2 scalette');
    const saved = readWorkspace(backend.db, backend.admin.id);
    expect(saved.setlists.find(set => set.id === 'single').songIds).toEqual([]);
    expect(saved.setlists.find(set => set.id === 'empty').songIds).toEqual([]);
  } finally { await context.close(); await backend.close(); }
});

test('retry after a partial addition preserves committed destinations without duplicates', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await seed(backend);
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="add-library-song"][data-id="shared"]').click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[value="single"]').check(); await dialog.locator('input[value="empty"]').check();
    await page.route('**/api/setlists/empty/items', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Errore temporaneo simulato.' } } }), { times: 1 });
    await dialog.locator('button[type="submit"]').click();
    await expect(dialog.locator('[role="alert"]')).toContainText('Errore temporaneo simulato');
    const partial = readWorkspace(backend.db, backend.admin.id);
    expect(partial.setlists.find(set => set.id === 'single').songIds).toEqual(['shared']);
    expect(partial.setlists.find(set => set.id === 'empty').songIds).toEqual([]);
    await expect(dialog.locator('input[value="single"]')).toBeChecked();
    await expect(dialog.locator('input[value="empty"]')).toBeChecked();
    await expect(dialog.locator('button[type="submit"]')).toBeDisabled();
    await dialog.getByRole('button', { name: 'Riprova', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const saved = readWorkspace(backend.db, backend.admin.id);
    expect(saved.setlists.find(set => set.id === 'single').songIds).toEqual(['shared']);
    expect(saved.setlists.find(set => set.id === 'empty').songIds).toEqual(['shared']);
  } finally { await context.close(); await backend.close(); }
});
