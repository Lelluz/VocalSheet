import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { readWorkspace } from '../../server/db.mjs';
import { wav } from '../helpers/audio.mjs';

test('layout, live notes and pitch stay independent across setlists, A4, print, PDF and reload', async ({ page, context }, testInfo) => {
  test.setTimeout(90000);
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'shared', title: 'Brano condiviso', artist: 'Artista', source: 'musixmatch',
      lyrics: Array.from({ length: 150 }, (_, index) => `Riga ${index + 1} con accenti è così 🌟`).join('\n'), copyright: '© Autore', key: 'Re', bpm: '92', duration: 239 } });
    const uploaded = await fetch(`${backend.origin}/api/songs/shared/audio/original`, { method: 'PUT', body: wav(179.75),
      headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav', 'X-File-Name': 'voce.wav' } });
    expect(uploaded.status).toBe(200); client.etag = uploaded.headers.get('etag'); await uploaded.json();
    for (const [id, name] of [['one', 'Primo live'], ['two', 'Secondo live']]) {
      await client.request('/setlists', { method: 'POST', body: { id, name, songIds: ['shared'] } });
    }
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'one', selectedSongId: 'shared' } });
    await page.addInitScript(() => {
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      window.__pdfText = [];
      CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
        window.__pdfText.push(value); return fillText.call(this, value, ...args);
      };
      window.print = () => { window.__printCount = document.querySelectorAll('#print-root .paper').length; };
    });
    await page.goto('/'); await login(page);
    const itemSettings = page.locator('.song-card [data-action="setlist-item-settings"]');
    await itemSettings.focus(); await page.keyboard.press('Enter');
    await page.getByLabel('Note per il live').fill('Intro <chitarra> è 🌟');
    await page.getByLabel('Variazione in semitoni', { exact: true }).fill('1');
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0); await expect(itemSettings).toBeFocused();
    await expect(page.locator('.song-card .song-pitch')).toHaveText('+1');
    await expect(page.locator('#app .paper-footnote')).toContainText('Intro <chitarra> è 🌟');
    await expect(page.locator('#app .paper-footnote')).toContainText('© Autore');
    await expect(page.locator('#app .paper')).not.toContainText(/TONALITÀ|\+1|Pitch|BPM|3:00|3:59/);
    await expect(page.locator('.paper-footnote chitarra')).toHaveCount(0);
    for (const columns of [1, 2]) {
      await page.locator('[data-action="layout"]').first().click();
      await expect(page.getByRole('dialog')).toContainText('Primo live');
      await page.locator('#layout-form [name="fontSize"]').selectOption('24');
      await page.locator('#layout-form [name="font"]').selectOption('serif');
      await page.locator(`#layout-form [name="columns"][value="${columns}"]`).check();
      await page.locator('#layout-form button[type="submit"]').click();
      await expect(page.locator('#app .lyric-column')).toHaveCount(columns);
      await expect(page.locator('#app .paper')).toHaveClass(/serif-paper/);
      const pageCount = Number((await page.locator('.page-navigation').innerText()).match(/di (\d+)/)[1]);
      expect(pageCount).toBeGreaterThan(2);
      const geometry = await page.locator('#app .paper').evaluate(paper => {
        const footnote = paper.querySelector('.paper-footnote').getBoundingClientRect();
        const footer = paper.querySelector('.paper-footer').getBoundingClientRect();
        return { separated: footnote.bottom <= footer.top, linesFit: [...paper.querySelectorAll('.lyric-line')].every(line => line.getBoundingClientRect().bottom <= footnote.top) };
      });
      expect(geometry).toEqual({ separated: true, linesFit: true });
      await page.screenshot({ path: testInfo.outputPath(`a4-${columns}-colonne.png`), animations: 'disabled' });
      await page.locator('[data-action="print"]').click();
      await page.locator('[name="scope"][value="range"]').check();
      await page.locator('[name="range"]').fill('1-2'); await page.locator('#export-submit').click();
      await expect.poll(() => page.evaluate(() => window.__printCount)).toBe(2);
      await expect(page.locator('#print-root .paper-footnote').first()).toContainText('Intro <chitarra> è 🌟');
      await expect(page.locator('#print-root')).not.toContainText(/TONALITÀ|\+1|BPM|3:00|3:59/);
      await page.emulateMedia({ media: 'print' });
      expect(await page.locator('#print-root .paper').first().evaluate(paper => Math.round(paper.getBoundingClientRect().width))).toBe(794);
      await page.emulateMedia({ media: 'screen' }); await page.keyboard.press('Escape');
      await page.locator('[data-action="export"]').click();
      await page.locator('[name="scope"][value="current"]').check();
      const downloaded = page.waitForEvent('download'); await page.locator('#export-submit').click();
      const stream = await (await downloaded).createReadStream(), chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      const pdf = Buffer.concat(chunks).toString('latin1');
      expect(pdf.startsWith('%PDF-')).toBe(true); expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(1);
      const drawn = await page.evaluate(() => window.__pdfText);
      expect(drawn).toContain('Intro <chitarra> è 🌟'); expect(drawn).toContain('© Autore');
      expect(drawn.some(text => /TONALITÀ|\+1|BPM|3:00|3:59/.test(text))).toBe(false);
      await page.keyboard.press('Escape');
    }
    await page.locator('[data-action="select-setlist"][data-id="two"]').click();
    await expect(page.locator('.song-pitch')).toHaveCount(0);
    await expect(page.locator('#app .lyric-column')).toHaveCount(1);
    await expect(page.locator('#app .paper')).not.toHaveClass(/serif-paper/);
    await expect(page.locator('#app .paper-footnote')).toHaveText('© Autore');
    await page.setViewportSize({ width: 360, height: 780 });
    await itemSettings.click();
    await expect(page.getByLabel('Note per il live')).toHaveValue('');
    const secondNote = 'Solo secondo live ' + 'è 🌟 '.repeat(500);
    await page.getByLabel('Note per il live').fill(secondNote);
    await page.screenshot({ path: testInfo.outputPath('note-live-mobile.png'), animations: 'disabled' });
    const bounds = await page.getByRole('dialog').boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('#app .paper-footnote')).toContainText('…');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('[data-action="layout"]').first().click();
    await page.locator('#layout-form [name="showNotes"]').uncheck();
    await page.locator('#layout-form button[type="submit"]').click();
    await expect(page.locator('#app .paper-footnote')).toHaveText('© Autore');
    await page.reload(); await expect(page.locator('h1')).toHaveText('Secondo live');
    await page.locator('[data-action="select-setlist"][data-id="one"]').click();
    await expect(page.locator('#app .lyric-column')).toHaveCount(2);
    await expect(page.locator('#app .paper-footnote')).toContainText('Intro <chitarra> è 🌟');
    await page.locator('[data-action="song-menu"]').click(); await page.getByRole('dialog').locator('[data-action="edit-song"]').click();
    await expect(page.locator('#song-form [name="key"], #song-form [name="notes"], #song-form [name="bpm"], #song-form [name="duration"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // A stale tab must retain both inputs and leave the committed notes/layout intact.
    await itemSettings.click(); await page.getByLabel('Note per il live').fill('Da conservare dopo conflitto');
    await client.request('/workspace'); await client.request('/settings', { method: 'PATCH', body: { settings: { theme: 'dark' } } });
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.getByLabel('Note per il live')).toHaveValue('Da conservare dopo conflitto');
    await expect(page.locator('#setlist-item-status')).toContainText('altra scheda');
    const saved = readWorkspace(backend.db, backend.admin.id);
    expect(saved.setlists.map(set => set.liveNotes.shared)).toEqual(['Intro <chitarra> è 🌟', secondNote]);
    expect(saved.setlists.map(set => set.layout.columns)).toEqual([2, 1]);
    expect(saved.songs[0].key).toBeUndefined(); expect(saved.songs[0].notes).toBeUndefined();
  } finally { await context.close(); await backend.close(); }
});
