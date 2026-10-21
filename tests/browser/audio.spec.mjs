import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav, mp3 } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';

test('audio editor, Deezer choice, persistent reader playback, native keyboard controls, mobile stage and complete archive restore', async ({ page, context }) => {
  const tracks = [
    { id: 10, title: 'Canzone (Live)', artist: 'Artista', album: 'Live', duration: 200, version: 'Live' },
    { id: 11, title: 'Canzone', artist: 'Artista', album: 'Album', duration: 180, version: '' },
  ];
  const backend = await attachBackend(context, { findDeezer: async () => tracks });
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    for (const id of ['first', 'second']) await client.request('/songs', { method: 'POST', body: { id,
      title: id === 'first' ? 'Canzone' : 'Altro brano', artist: 'Artista', album: 'Album', duration: 180,
      lyrics: Array.from({ length: 140 }, (_, i) => `Riga ${i + 1}: questo testo rimane visibile mentre ascolto.`).join('\n') } });
    await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Prova audio', songIds: ['first', 'second'] } });
    await client.request('/settings', { method: 'PATCH', body: { selectedSongId: 'first', activeSetId: 'live' } });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="song-menu"][data-id="first"]').click();
    await page.locator('[data-action="edit-song"]').click();
    const audioFile = { name: 'voce è.wav', mimeType: 'audio/wav', buffer: wav(30) };
    await page.locator('[data-audio-file="original"]').setInputFiles(audioFile);
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ ...audioFile, name: 'base.wav' });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.locator('[data-audio-preview="original"]').click();
    await page.locator('[data-audition-play]').click();
    await expect(page.locator('[data-audition-play]')).toHaveText('Pausa');
    await page.locator('[data-audition-play]').click();
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ name: 'silenzio.mp3', mimeType: 'audio/mpeg', buffer: mp3() });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.locator('[data-audio-preview="instrumental"]').click();
    await page.locator('[data-audition-play]').click();
    await expect(page.locator('[data-audition-play]')).toHaveText('Pausa');
    await expect.poll(() => page.locator('.audio-player audio').evaluate(element => element.currentTime)).toBeGreaterThan(0);
    await page.locator('[data-audition-play]').click();
    const firstAsset = readWorkspace(backend.db, backend.admin.id).songs[0].audio.original.id;
    await page.locator('#song-form [name="notes"]').fill('Input da conservare');
    await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'falso.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio') });
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toContainText('non valido');
    await expect(page.locator('#song-form [name="notes"]')).toHaveValue('Input da conservare');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.original.id).toBe(firstAsset);
    // Explicitly discard the failed temporary selection, retaining the stored original.
    await page.locator('[data-audio-file="original"]').setInputFiles([]);
    await page.locator('[data-deezer-open]').click();
    await expect(page.locator('.deezer-result').first()).toContainText('Versione originale');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].deezer).toBeUndefined();
    await page.locator('[data-deezer-choose="0"]').click();
    await expect(page.locator('[data-deezer-selected]')).toContainText('Associato: Canzone');
    await page.screenshot({ path: 'test-results/audio-editor.png', fullPage: true, animations: 'disabled' });
    await page.locator('#song-form button[type="submit"]').click();
    await expect(page.locator('#modal-root')).toBeEmpty();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].deezer.id).toBe(11);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].notes).toBe('Input da conservare');
    const audio = page.locator('.audio-player audio'); await expect(audio).toHaveCount(1);
    await audio.evaluate(element => { window.__originalAudio = element; return element.play(); });
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await expect.poll(() => audio.evaluate(element => element.currentTime)).toBeGreaterThan(0);
    await page.locator('[data-action="tab-reader"]').click();
    await page.locator('[data-action="next-page"]').click();
    expect(await audio.evaluate(element => element === window.__originalAudio)).toBe(true);
    expect(await audio.evaluate(element => element.paused)).toBe(false);
    await expect(page.locator('.continuation')).toBeVisible();
    const pageBefore = await page.locator('.page-navigation').innerText();
    await audio.focus(); await page.keyboard.press('Space');
    expect(await page.locator('.page-navigation').innerText()).toBe(pageBefore);
    await page.locator('[aria-label="Versione audio"]').selectOption('instrumental');
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await page.locator('[data-action="stage"]').first().click();
    await expect(page.locator('.audio-player')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('.paper')).toBeVisible();
    const layout = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth,
      player: document.querySelector('.audio-player').getBoundingClientRect().top,
      controls: document.querySelector('.stage-controls').getBoundingClientRect().bottom }));
    expect(layout.width).toBeLessThanOrEqual(layout.viewport); expect(layout.controls).toBeLessThanOrEqual(layout.player + 1);
    await page.screenshot({ path: 'test-results/audio-palco-mobile.png', fullPage: true, animations: 'disabled' });
    await page.emulateMedia({ media: 'print' }); await expect(page.locator('.audio-player')).toBeHidden(); await page.emulateMedia({ media: 'screen' });
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('[data-action="select-song"][data-id="second"]').click();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await page.getByRole('button', { name: 'Impostazioni', exact: true }).click();
    const downloadPromise = page.waitForEvent('download'); await page.locator('[data-action="backup"]').click();
    const download = await downloadPromise; expect(download.suggestedFilename()).toMatch(/\.vsb$/);
    const stream = await download.createReadStream(); const chunks = []; for await (const chunk of stream) chunks.push(chunk); const archive = Buffer.concat(chunks);
    await page.keyboard.press('Escape'); await page.locator('[data-action="logout"]').click();
    await expect(page.locator('.audio-player')).toBeHidden();
    await login(page, 'user@example.test');
    await page.getByRole('button', { name: 'Impostazioni', exact: true }).click();
    await page.locator('#import-file').setInputFiles({ name: 'backup.vsb', mimeType: 'application/vnd.vocalsheet.backup', buffer: archive });
    await page.locator('#confirm-import').click(); await expect(page.locator('#toast')).toContainText('ripristinato');
    expect(readWorkspace(backend.db, backend.ordinary.id).songs[0].audio.original.id).toBe(firstAsset);
    await page.reload(); await expect(page.locator('[data-action="select-song"][data-id="first"]')).toBeVisible();
    await page.locator('[data-action="select-song"][data-id="first"]').click();
    await audio.evaluate(element => element.play()); await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await page.locator('[data-action="logout"]').click(); await expect(page.locator('.audio-player')).toBeHidden();
  } finally { await backend.close(); }
});

test('new-song audio is staged until explicit save and quota errors retain the draft file and text', async ({ page, context }) => {
  const backend = await attachBackend(context, { limits: { file: 100000, duration: 10, quota: 8000, concurrent: 2 } });
  try {
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="new-song"]').click();
    await page.locator('#song-form [name="title"]').fill('Nuovo con audio'); await page.locator('#song-form [name="artist"]').fill('Artista');
    await page.locator('#song-form [name="lyrics"]').fill('Non perdere questo testo');
    await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'draft.wav', mimeType: 'audio/wav', buffer: wav() });
    expect(readWorkspace(backend.db, backend.admin.id).songs).toHaveLength(0);
    await page.locator('#song-form button[type="submit"]').click();
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toContainText('Quota audio esaurita');
    await expect(page.locator('#song-form [name="lyrics"]')).toHaveValue('Non perdere questo testo');
    expect(await page.locator('[data-audio-file="original"]').evaluate(element => element.files.length)).toBe(1);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio).toBeUndefined();
    await page.screenshot({ path: 'test-results/audio-quota.png', fullPage: true, animations: 'disabled' });
  } finally { await backend.close(); }
});
