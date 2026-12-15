import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession, password, png } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('login, admin create, forced password change, keyboard focus and narrow screens', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.goto('/');
    await page.screenshot({ path: 'test-results/accesso.png', fullPage: true, animations: 'disabled' });
    await login(page);
    await page.locator('[data-action="admin-users"]').click();
    await expect(page.locator('#admin-title')).toHaveText('Gestione utenti');
    await expect(page.locator('#admin-title')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.admin-table tbody tr')).toHaveCount(2);
    await page.screenshot({ path: 'test-results/gestione-utenti.png', fullPage: true, animations: 'disabled' });
    await page.locator('[data-action="admin-create"]').click();
    await page.locator('#create-user-form [name="name"]').fill('Cantante prova');
    await page.locator('#create-user-form [name="email"]').fill('cantante@example.test');
    await page.locator('#create-user-form button[type="submit"]').click();
    await expect(page.locator('.modal-header h2')).toHaveText('Password temporanea');
    const temporary = await page.locator('.modal-content input[readonly]').inputValue();
    expect(temporary.length).toBeGreaterThanOrEqual(24);
    await page.keyboard.press('Escape');
    await expect(page.locator('#modal-root')).toBeEmpty();
    await expect(page.locator('[data-action="admin-create"]')).toBeFocused();
    await expect(page.locator('.admin-table tbody tr')).toHaveCount(3);
    await page.locator('[data-action="logout"]').click();
    await expect(page.locator('#access-form [name="email"]')).toBeVisible();
    await page.locator('#access-form [name="email"]').fill('cantante@example.test');
    await page.locator('#access-form [name="password"]').fill(temporary);
    await page.locator('#access-form button[type="submit"]').click();
    await expect(page.locator('h1')).toHaveText('Scegli la tua password');
    await page.locator('#access-form [name="password"]').fill(temporary);
    await page.locator('#access-form [name="newPassword"]').fill(password);
    await page.locator('#access-form [name="confirmation"]').fill(password);
    await page.locator('#access-form button[type="submit"]').click();
    await expect(page.locator('.nav-count')).toHaveText(['0', '0']);
    await expect(page.locator('[data-action="admin-users"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Apri navigazione' }).click();
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="new-song"]').click();
    await page.locator('#song-form [name="title"]').fill('Titolo <script>');
    await page.locator('#song-form [name="artist"]').fill('Cantante');
    await page.locator('#song-form [name="lyrics"]').fill('Testo personale è 🌟');
    await page.locator('#song-form button[type="submit"]').click();
    await expect(page.locator('.library-card h2')).toHaveText('Titolo <script>');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/libreria-mobile.png', fullPage: true, animations: 'disabled' });
    await page.reload();
    await page.getByRole('button', { name: 'Apri navigazione' }).click();
    await page.locator('[data-action="view-library"]').click();
    await expect(page.locator('.library-card')).toHaveCount(1);
  } finally { await backend.close(); }
});

test('offline cover, long A4, columns, print selection and real PDF download share the saved workspace', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    const lyrics = Array.from({ length: 150 }, (_, index) => `Riga ${index + 1}: testo lungo con accenti è così 🌟`).join('\n');
    await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Serata lunga', songIds: [] } });
    await client.request('/songs', { method: 'POST', body: { setlistId: 'live',
      id: 'long', title: 'Brano con cover', artist: 'Artista', lyrics, source: 'custom', copyright: '© Fixture',
    } });
    await client.request('/songs/long/cover', { method: 'PUT', body: { mime: 'image/png', base64: png.toString('base64') } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: readWorkspace(backend.db, backend.admin.id).songs[0].id, settings: { theme: 'dark' } } });
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.paper')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const cover = page.locator('.paper-cover img');
    await expect(cover).toHaveAttribute('src', /^\/api\/covers\/[a-zA-Z0-9_-]+$/);
    await expect.poll(() => cover.evaluate(image => image.complete && image.naturalWidth)).toBe(1);
    await expect(page.locator('.lyric-column')).toHaveCount(1);
    await page.locator('[data-action="layout"]').first().click();
    await page.locator('input[name="columns"][value="2"]').check();
    await page.locator('#layout-form button[type="submit"]').click();
    await expect(page.locator('.lyric-column')).toHaveCount(2);
    expect(readWorkspace(backend.db, backend.admin.id).settings.theme).toBe('dark');
    const pageCount = Number((await page.locator('.page-navigation').innerText()).match(/di (\d+)/)[1]);
    expect(pageCount).toBeGreaterThan(1);
    await page.screenshot({ path: 'test-results/anteprima-a4.png', fullPage: true, animations: 'disabled' });
    await page.locator('[data-action="print"]').click();
    await page.locator('input[name="scope"][value="range"]').check();
    await page.locator('input[name="range"]').fill('1-2');
    await page.evaluate(() => { window.print = () => { window.__printed = document.querySelectorAll('#print-root .paper').length; }; });
    await page.locator('#export-submit').click();
    await expect.poll(() => page.evaluate(() => window.__printed)).toBe(2);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#print-root .paper').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(page.locator('#print-root .paper-lyrics').first()).toHaveCSS('color', 'rgb(62, 52, 45)');
    expect(await page.locator('#print-root .paper').first().evaluate(element => Math.round(element.getBoundingClientRect().width))).toBe(794);
    await page.emulateMedia({ media: 'screen' });
    await page.locator('[data-action="export"]').click();
    await page.locator('input[name="scope"][value="range"]').check();
    await page.locator('input[name="range"]').fill('1-2');
    const download = page.waitForEvent('download');
    await page.locator('#export-submit').click();
    const pdf = await download; expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
    const stream = await pdf.createReadStream(); const chunks = []; for await (const chunk of stream) chunks.push(chunk);
    const bytes = Buffer.concat(chunks).toString('latin1'); expect(bytes.startsWith('%PDF')).toBe(true); expect(bytes).toContain('/Count 2');
    await page.locator('[data-action="stage"]').first().click();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#paper-holder .continuation')).toContainText('continua');
    await page.keyboard.press('Escape');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].lyrics).toBe(lyrics);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe('{}');
  } finally { await backend.close(); }
});

test('prevalida il JSON storico, rifiuta riferimenti errati e riapre il brano convertito', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const workspace = { version: 1, activeSetId: 'live', selectedSongId: 'old', settings: { theme: 'dark' },
      songs: [{ id: 'old', title: 'Ritrovo', artist: 'Noi', lyrics: 'Una strofa', trackId: 7, copyright: '© Voci' }],
      setlists: [{ id: 'live', name: 'Sera', songIds: ['old'], liveNotes: { old: 'Lenta' }, pitchOffsets: { old: -3 } }] };
    const upload = () => page.locator('#import-file').setInputFiles({ name: 'studio.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'vocalsheet-database-backup', version: 1, workspace, attachments: [] })) });
    await page.goto('/'); await login(page);
    await page.getByRole('button', { name: 'Impostazioni', exact: true }).click();
    await page.getByRole('button', { name: 'Dati e backup', exact: true }).click();
    workspace.selectedSongId = 'missing';
    await upload();
    await expect(page.locator('#toast')).toContainText('non è un backup');
    await expect(page.locator('#confirm-import')).toHaveCount(0);
    workspace.selectedSongId = 'old';
    await upload();
    await page.locator('#confirm-import').click();
    await expect(page.locator('#toast')).toContainText('ripristinato');
    const saved = readWorkspace(backend.db, backend.admin.id);
    const id = saved.selectedSongId;
    expect(id).toMatch(/^song-[a-f0-9-]{36}$/);
    expect(saved.songs[0].trackId).toBeUndefined();
    expect(saved.setlists[0]).toMatchObject({ songIds: [id], liveNotes: { [id]: 'Lenta' }, pitchOffsets: { [id]: -3 } });
    await page.reload();
    await expect(page.locator('.paper-lyrics')).toContainText('Una strofa');
    await expect(page.locator('.paper-footnote')).toContainText('© Voci');
  } finally { await context.close(); await backend.close(); }
});

test('two tabs keep conflicting input and a failed save offers an emergency copy and explicit retry', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.goto('/'); await login(page);
    const second = await context.newPage(); await second.goto('/');
    await expect(second.locator('[data-action="view-library"]')).toBeVisible();
    await page.locator('[data-action="new-setlist"]').first().click();
    await page.locator('#setlist-form [name="name"]').fill('Prima scheda');
    await page.locator('#setlist-form button[type="submit"]').click();
    await expect(page.locator('h1')).toHaveText('Prima scheda');
    await second.locator('[data-action="new-setlist"]').first().click();
    await second.locator('#setlist-form [name="name"]').fill('Input da non perdere');
    await second.locator('#setlist-form button[type="submit"]').click();
    await expect(second.locator('#toast')).toContainText('altra scheda');
    await expect(second.locator('#setlist-form [name="name"]')).toHaveValue('Input da non perdere');
    expect(readWorkspace(backend.db, backend.admin.id).setlists.map(set => set.name)).toEqual(['Prima scheda']);
    // Fail a real request without stopping or mutating the running development server.
    await page.route('**/api/songs', route => route.abort());
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="new-song"]').click();
    await page.locator('#song-form [name="title"]').fill('Resta in memoria');
    await page.locator('#song-form [name="artist"]').fill('Io');
    await page.locator('#song-form [name="lyrics"]').fill('Testo di emergenza');
    await page.locator('#song-form button[type="submit"]').click();
    await expect(page.locator('#song-form [name="lyrics"]')).toHaveValue('Testo di emergenza');
    await expect(page.locator('#toast')).toContainText('Server non raggiungibile');
    await page.keyboard.press('Escape');
    const download = page.waitForEvent('download'); await page.locator('[data-action="emergency"]').click();
    expect((await download).suggestedFilename()).toContain('emergenza');
    await page.unroute('**/api/songs');
    await page.locator('[data-action="retry-save"]').click();
    await expect(page.locator('.library-card h2')).toHaveText('Resta in memoria');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].lyrics).toBe('Testo di emergenza');
  } finally { await backend.close(); }
});

test('manual song with placeholder, rejected image and portable backup restore through the UI', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="add-song"]').first().click();
    await expect(page.getByRole('tab')).toHaveCount(2);
    await page.locator('[data-action="new-song-for-set"]').press('Enter');
    const form = page.locator('#song-form');
    await expect(form.locator('[name=key], [name=notes], [name=bpm], [name=duration]')).toHaveCount(0);
    await form.locator('[name=title]').fill('Cover mancante');
    await form.locator('[name=artist]').fill('Artista');
    await form.locator('[type=submit]').press('Enter');
    await page.locator('[data-action="edit-cover"]').click();
    await page.getByLabel('Nuova cover').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
    await page.locator('#save-cover').click();
    await expect(page.locator('#cover-feedback')).toContainText('Firma o tipo');
    await expect(page.locator('#save-cover')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('.library-card h2')).toHaveText('Cover mancante');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].cover).toBe('/covers/fallback.svg');
    await page.getByRole('button', { name: 'Impostazioni', exact: true }).click();
    await page.getByRole('button', { name: 'Dati e backup', exact: true }).click();
    const downloadPromise = page.waitForEvent('download'); await page.locator('[data-action="backup"]').click();
    const stream = await (await downloadPromise).createReadStream(); const chunks = []; for await (const chunk of stream) chunks.push(chunk);
    const backup = Buffer.concat(chunks);
    const original = readWorkspace(backend.db, backend.admin.id);
    await page.locator('#import-file').setInputFiles({ name: 'backup.vsb', mimeType: 'application/vnd.vocalsheet.backup', buffer: backup });
    await expect(page.locator('.modal-header h2')).toHaveText('Ripristina il tuo studio');
    await page.locator('#confirm-import').click();
    await expect(page.locator('#toast')).toContainText('ripristinato');
    expect(readWorkspace(backend.db, backend.admin.id)).toEqual(original);
  } finally { await backend.close(); }
});

test('new accounts ignore old and corrupted browser storage without modifying it', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('vocalsheet.workspace.v1', '{corrotto: dati personali da conservare}'));
    await login(page);
    await expect(page.locator('.nav-count')).toHaveText(['0', '0']);
    await expect(page.locator('.song-card')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.nav-count')).toHaveText(['0', '0']);
    expect(await page.evaluate(() => localStorage.getItem('vocalsheet.workspace.v1'))).toBe('{corrotto: dati personali da conservare}');
    expect(readWorkspace(backend.db, backend.admin.id).songs).toEqual([]);
  } finally { await backend.close(); }
});
