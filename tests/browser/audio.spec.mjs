import { test, expect } from '@playwright/test';
import { attachBackend, login, openSetlistAudio } from './backend.mjs';
import { apiSession, png } from '../helpers/database.mjs';
import { wav, mp3 } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';
import { acquireDeezer } from '../../server/deezer-download.mjs';
import { deezerFixture, deezerTrack } from '../helpers/deezer.mjs';
import { youtubeFixture, youtubeTrack, youtubeArtwork } from '../helpers/youtube.mjs';

test('ricerca audio lenta, annullamento da tastiera e cambio servizio con movimento ridotto', async ({ page, context }) => {
  const backend = await attachBackend(context, { youtube: youtubeFixture() });
  const gate = Promise.withResolvers();
  await page.route('**/api/*/search?*', async route => {
    await gate.promise;
    await route.fulfill({ json: { tracks: [], acquisitionAvailable: true } }).catch(() => {});
  });
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'attesa', title: 'Un titolo lungo per la prova su schermo stretto', artist: 'Isole', lyrics: '' } });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"]').click();
    await page.getByRole('tab', { name: 'Cerca e scarica' }).press('Enter');
    const query = page.getByLabel('Titolo o artista', { exact: true });
    const results = page.locator('[data-deezer-results]');
    const status = page.locator('[data-deezer-status]');
    const wave = status.locator('.loading-wave');
    const cancel = page.getByRole('button', { name: 'Annulla ricerca' });
    await query.press('Enter');
    await expect(status).toContainText('Ricerca su YouTube Music');
    await expect(results).toHaveAttribute('aria-busy', 'true');
    await expect(wave).toBeVisible();
    expect(await wave.evaluate(el => el.getAnimations({ subtree: true }).some(a => a.playState === 'running'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(query).toBeFocused();
    await expect(status).toHaveText('Ricerca annullata.');
    await expect(wave).toHaveCount(0);
    await expect(results).toHaveAttribute('aria-busy', 'false');

    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 640 });
    await query.press('Enter');
    await expect(wave).toBeInViewport();
    await expect(cancel).toBeInViewport();
    expect(await wave.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
    await page.getByLabel('Servizio audio').selectOption('deezer');
    await expect(wave).toHaveCount(0);
    await expect(cancel).toBeHidden();
    await query.press('Enter');
    await expect(status).toContainText('Ricerca su Deezer');
    gate.resolve();
    await expect(status).toContainText('Nessun risultato');
    await expect(wave).toHaveCount(0);
    await expect(results).toHaveAttribute('aria-busy', 'false');
  } finally { gate.resolve(); await context.close(); await backend.close(); }
});

test('audio categories preserve search, support keyboard navigation and adapt to narrow screens', async ({ page, context }) => {
  const deezerArtwork = 'https://e-cdns-images.dzcdn.net/images/cover/fixture/250x250.jpg';
  const tracks = [
    { ...deezerTrack, title: 'Una canzone per te', artist: 'Artista', album: 'Le canzoni di una vita', duration: 230, artworkUrl: deezerArtwork, preview: 'https://cdnt-preview.dzcdn.net/api/1/1/abc.mp3' },
    { ...deezerTrack, id: 43, title: 'Una canzone per te (Live)', duration: 245, version: 'Live', artworkUrl: deezerArtwork + '?broken' },
    { ...deezerTrack, id: 44, title: '<Titolo> & versione con un nome molto lungo da visualizzare su schermi piccoli', artworkUrl: 'https://evil.example/cover.jpg' },
  ];
  await context.route('https://e-cdns-images.dzcdn.net/**', route => route.request().url().includes('broken')
    ? route.abort() : route.fulfill({ contentType: 'image/png', body: png }));
  let query, searchedAt;
  const backend = await attachBackend(context, { hasDeezer: () => true, findDeezer: async value => {
    query = value; searchedAt = Date.now(); return value === 'inesistente' ? [] : tracks;
  } });
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'artwork', title: 'Una canzone per te', artist: 'Artista', lyrics: '', deezer: deezerTrack } });
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"]').click();
    await expect(page.getByRole('tab', { name: 'File salvati', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: 'File salvati' })).toBeVisible();
    await expect(page.locator('[data-companion-connect]')).toBeHidden();
    await page.screenshot({ path: 'test-results/audio-files-desktop.png', animations: 'disabled' });
    await page.getByRole('tab', { name: 'File salvati', exact: true }).focus();
    await page.keyboard.press('End');
    await expect(page.getByRole('tab', { name: 'Crea una base', exact: true })).toBeFocused();
    await expect(page.locator('[data-companion-connect]')).toBeVisible();
    await page.screenshot({ path: 'test-results/audio-generation-desktop.png', animations: 'disabled' });
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Cerca e scarica', exact: true })).toBeFocused();
    await expect(page.getByLabel('Servizio audio')).toHaveValue('youtube-music');
    await expect(page.getByLabel('Titolo o artista', { exact: true })).toBeVisible();
    await expect(page.locator('.audio-panel')).toHaveJSProperty('scrollLeft', 0);
    expect((await page.locator('.audio-panel').boundingBox()).width).toBeGreaterThan(900);
    await page.screenshot({ path: 'test-results/audio-search-iniziale.png', animations: 'disabled' });
    await page.getByLabel('Servizio audio').selectOption('deezer');
    await page.getByLabel('Titolo o artista', { exact: true }).focus(); await page.keyboard.press('Enter');
    await expect(page.locator('.deezer-result')).toHaveCount(3);
    expect(query).toBe('Una canzone per te Artista');
    await expect(page.locator('.audio-result-cover img')).toHaveCount(1);
    await expect(page.locator('.audio-result-cover img')).toHaveAttribute('src', deezerArtwork);
    await expect.poll(() => page.locator('.audio-result-cover img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('.deezer-result').last()).toContainText('<Titolo> & versione');
    await expect(page.locator('.deezer-result script, .deezer-result titolo')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('.audio-catalog')).toBeHidden();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.deezer-result')).toHaveCount(3);
    await expect(page.getByLabel('Servizio audio')).toHaveValue('deezer');
    await expect(page.getByLabel('Titolo o artista', { exact: true })).toHaveValue('Una canzone per te Artista');
    await page.screenshot({ path: 'test-results/audio-search-desktop.png', animations: 'disabled' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: 'test-results/audio-search-scuro.png', animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.audio-panel').evaluate(panel => { panel.scrollTop = 0; });
    expect(await page.locator('.audio-panel').evaluate(panel => panel.scrollWidth <= panel.clientWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/audio-search-mobile.png', animations: 'disabled' });
    for (const [name, file] of [['File salvati', 'files'], ['Crea una base', 'generation']]) {
      await page.getByRole('tab', { name, exact: true }).click();
      expect(await page.locator('.audio-panel').evaluate(panel => panel.scrollWidth <= panel.clientWidth)).toBe(true);
      await page.screenshot({ path: `test-results/audio-${file}-mobile.png`, animations: 'disabled' });
    }
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    const first = page.locator('.deezer-result').first();
    const associate = first.getByRole('button', { name: /Associa senza scaricare · Una canzone per te/ });
    const external = first.getByRole('link', { name: /Apri su Deezer · Una canzone per te/ });
    await expect(external).toHaveAttribute('href', 'https://www.deezer.com/track/42');
    await page.setViewportSize({ width: 320, height: 640 });
    await first.getByRole('button', { name: /Scarica MP3/ }).focus();
    await page.keyboard.press('Tab'); await expect(associate).toBeFocused();
    await page.keyboard.press('Tab'); await expect(external).toBeFocused();
    const actions = first.locator('.audio-result-actions').locator('button, a');
    await expect(actions).toHaveCount(4);
    expect(await actions.evaluateAll(items => new Set(items.map(item => item.offsetTop)).size)).toBe(1);
    expect(await first.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.getByLabel('Titolo o artista', { exact: true }).fill(''); await page.keyboard.press('Enter');
    await expect(page.locator('[data-deezer-status]')).toHaveText('Inserisci un titolo o un artista.');
    await expect(page.getByLabel('Titolo o artista', { exact: true })).toBeFocused();
    await page.getByLabel('Titolo o artista', { exact: true }).fill('inesistente');
    // Respect the real API's per-user catalog throttle.
    await expect.poll(() => Date.now() - searchedAt).toBeGreaterThan(1000);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-deezer-status]')).toContainText('Nessun risultato.');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="song-audio"]')).toBeFocused();
  } finally { await context.close(); await backend.close(); }
});

test('audio provider selection keeps independent associations, downloads YouTube Music for ordinary users and works on mobile', async ({ page, context }) => {
  await context.route('https://i.ytimg.com/**', route => route.fulfill({ contentType: 'image/png', body: png }));
  const backend = await attachBackend(context, { youtube: youtubeFixture(), hasDeezer: () => false, findDeezer: async () => [deezerTrack] });
  try {
    const client = apiSession(backend.origin); await client.login('user@example.test'); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'providers', title: 'Titolo mio', artist: 'Artista mio', lyrics: 'Testo conservato', deezer: deezerTrack } });
    await page.goto('/'); await login(page, 'user@example.test'); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"][data-id="providers"]').click();
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    await expect(page.getByLabel('Servizio audio')).toHaveValue('youtube-music');
    await expect(page.getByLabel('Titolo o artista', { exact: true })).toHaveValue('Titolo mio Artista mio');
    await page.getByLabel('Servizio audio').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await expect(page.getByLabel('Servizio audio')).toHaveValue('deezer');
    await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter');
    await expect(page.getByLabel('Servizio audio')).toHaveValue('youtube-music');
    await page.getByRole('button', { name: 'Cerca su YouTube Music', exact: true }).click();
    await expect(page.locator('.deezer-result').first()).toContainText('Artista È');
    await expect(page.locator('.audio-result-cover img')).toHaveAttribute('src', youtubeArtwork);
    await expect.poll(() => page.locator('.audio-result-cover img').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('[data-deezer-download="0"]')).toBeEnabled();
    const external = page.getByRole('link', { name: /Apri su YouTube Music · Versione scelta/ });
    await expect(external).toHaveAttribute('href', `https://music.youtube.com/watch?v=${youtubeTrack.id}`);
    await expect(external).toHaveAttribute('target', '_blank');
    await page.getByRole('button', { name: /Associa senza scaricare · Versione scelta/ }).press('Enter');
    await expect(page.locator('[data-deezer-status]')).toHaveText('Associazione salvata.');
    expect(readWorkspace(backend.db, backend.ordinary.id).songs[0].audio).toBeUndefined();
    expect(readWorkspace(backend.db, backend.ordinary.id).songs[0].youtubeMusic.artworkUrl).toBeUndefined();
    await page.getByLabel('Servizio audio').selectOption('deezer');
    await page.locator('[data-deezer-search]').click();
    await expect(page.locator('[data-deezer-selected]')).toContainText(deezerTrack.title);
    await expect(page.locator('[data-deezer-download="0"]')).toBeDisabled();
    await page.getByLabel('Servizio audio').selectOption('youtube-music');
    await expect(page.locator('[data-deezer-selected]')).toContainText(youtubeTrack.artist);
    await page.locator('[data-deezer-association] summary').click();
    await page.locator('[data-deezer-current]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-deezer-status]')).toHaveText('Audio YouTube Music salvato nella traccia con voce.');
    const saved = readWorkspace(backend.db, backend.ordinary.id).songs[0];
    expect(saved.audio.original.source).toBe('youtube-music'); expect(saved.deezer.id).toBe(42); expect(saved.youtubeMusic.id).toBe(youtubeTrack.id); expect(saved.title).toBe('Titolo mio');
    await expect(page.locator('[data-audio-role="original"]')).toContainText('Origine: YouTube Music');
    await page.getByRole('tab', { name: 'File salvati', exact: true }).click();
    await page.locator('[data-audio-preview="original"]').click();
    await expect.poll(() => page.locator('.audio-player audio').evaluate(element => element.paused)).toBe(false);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/youtube-provider-mobile.png', fullPage: true, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="song-audio"][data-id="providers"]')).toBeFocused();
    await page.locator('[data-action="song-audio"][data-id="providers"]').click();
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    await expect(page.getByLabel('Servizio audio')).toHaveValue('youtube-music');
    await page.getByRole('button', { name: 'Cerca su YouTube Music', exact: true }).click();
    await expect(page.locator('.deezer-result').first()).toContainText(youtubeTrack.artist);
    await page.locator('[data-deezer-association] summary').click();
    await page.locator('[data-deezer-remove]').click(); await expect(page.locator('[data-deezer-status]')).toHaveText('Associazione rimossa.');
    const removed = readWorkspace(backend.db, backend.ordinary.id).songs[0];
    expect(removed.youtubeMusic).toBeNull(); expect(removed.audio.original.id).toBe(saved.audio.original.id); expect(removed.deezer.id).toBe(42);
  } finally { await context.close(); await backend.close(); }
});

test('Deezer downloads a complete simulated track by keyboard, preserves the previous audio on failure and plays on mobile', async ({ page, context }) => {
  let failProvider = false;
  const fixture = deezerFixture();
  const backend = await attachBackend(context, { hasDeezer: () => true, findDeezer: async () => [deezerTrack],
    downloadDeezer: async (id, options) => {
      if (failProvider) { await options.onProgress({ phase: 'prepare' }); throw Object.assign(new Error('Traccia Deezer non disponibile. L’audio precedente è conservato.'), { status: 502, code: 'DEEZER_DOWNLOAD' }); }
      return acquireDeezer(id, { ...options, arl: 'a'.repeat(192), requestImpl: fixture.requestImpl });
    } });
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'deezer', title: 'Titolo personale', artist: 'Artista personale', lyrics: 'Testo conservato' } });
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"][data-id="deezer"]').click();
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    await page.getByLabel('Servizio audio').selectOption('deezer');
    await page.locator('[data-deezer-search]').click();
    await expect(page.locator('[data-deezer-download="0"]')).toBeEnabled();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio).toBeUndefined();
    await page.locator('[data-deezer-download="0"]').focus(); await page.keyboard.press('Enter');
    await expect(page.locator('[data-deezer-status]')).toHaveText('Audio Deezer salvato nella traccia con voce.');
    const saved = readWorkspace(backend.db, backend.admin.id).songs[0];
    expect(saved.title).toBe('Titolo personale'); expect(saved.lyrics).toBe('Testo conservato');
    expect(saved.audio.original.source).toBe('deezer'); expect(saved.deezer.id).toBe(42);
    await expect(page.locator('[data-audio-role="original"] [data-audio-details]')).toContainText('Artista - Versione scelta.mp3');
    failProvider = true;
    await page.locator('[data-deezer-association] summary').click();
    await page.locator('[data-deezer-current]').click();
    await expect(page.locator('[data-deezer-status]')).toContainText('precedente è conservato');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.original.id).toBe(saved.audio.original.id);
    // A definitive provider rejection does not block subsequent local uploads.
    await page.getByRole('tab', { name: 'File salvati', exact: true }).click();
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ name: 'base.wav', mimeType: 'audio/wav', buffer: wav(5) });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/deezer-download-mobile.png', fullPage: true, animations: 'disabled' });
    await page.locator('[data-audio-preview="original"]').click();
    await expect.poll(() => page.locator('.audio-player audio').evaluate(element => element.paused)).toBe(false);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="song-audio"][data-id="deezer"]')).toBeFocused();
    await expect(page.locator('.audio-player')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('[data-action="logout"]').click(); await login(page, 'user@example.test');
    // Ordinary users keep catalog search but cannot use the installation's ARL.
    const other = apiSession(backend.origin); await other.login('user@example.test'); await other.request('/workspace');
    await other.request('/songs', { method: 'POST', body: { id: 'ordinary', title: 'Brano', artist: 'Artista', lyrics: '' } });
    await page.reload(); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="song-audio"][data-id="ordinary"]').click();
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    await page.getByLabel('Servizio audio').selectOption('deezer'); await page.locator('[data-deezer-search]').click();
    await expect(page.locator('[data-deezer-capability]')).toHaveText('Download riservato agli amministratori locali.');
    await expect(page.locator('[data-deezer-download="0"]')).toBeDisabled();
    await expect(page.locator('[data-deezer-choose="0"]')).toBeEnabled();
  } finally { await context.close(); await backend.close(); }
});

test('dedicated audio panel, explicit Deezer choice, card playback, mobile stage and complete archive restore', async ({ page, context }) => {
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
    await expect(page.locator('.audio-player')).toBeHidden();
    await openSetlistAudio(page, 'first');
    await expect(page.locator('#audio-panel-title')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const audioFile = { name: 'voce è.wav', mimeType: 'audio/wav', buffer: wav(30) };
    await page.locator('[data-audio-file="original"]').setInputFiles(audioFile);
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toHaveText('Audio salvato.');
    await expect(page.locator('.audio-player')).toBeHidden();
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ ...audioFile, name: 'base.wav' });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.locator('[data-audio-preview="original"]').click();
    await expect.poll(() => page.locator('.audio-player audio').evaluate(element => element.paused)).toBe(false);
    await page.locator('.audio-player audio').evaluate(element => element.pause());
    await page.locator('[data-audio-file="instrumental"]').setInputFiles({ name: 'silenzio.mp3', mimeType: 'audio/mpeg', buffer: mp3() });
    await expect(page.locator('[data-audio-role="instrumental"] [data-audio-status]')).toHaveText('Audio salvato.');
    await page.locator('[data-audio-preview="instrumental"]').click();
    await expect.poll(() => page.locator('.audio-player audio').evaluate(element => element.paused)).toBe(false);
    await expect.poll(() => page.locator('.audio-player audio').evaluate(element => element.currentTime)).toBeGreaterThan(0);
    await page.locator('.audio-player audio').evaluate(element => element.pause());
    const firstAsset = readWorkspace(backend.db, backend.admin.id).songs[0].audio.original.id;
    const lyrics = readWorkspace(backend.db, backend.admin.id).songs[0].lyrics;
    await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'falso.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio') });
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toContainText('non valido');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].lyrics).toBe(lyrics);
    expect(await page.locator('[data-audio-file="original"]').evaluate(element => element.files.length)).toBe(1);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.original.id).toBe(firstAsset);
    // Explicitly discard the failed temporary selection, retaining the stored original.
    await page.locator('[data-audio-role="original"] [data-file-discard]').click();
    await expect(page.locator('[data-audio-file="original"]')).toBeFocused();
    await expect(page.locator('[data-audio-remove="original"]')).toBeVisible();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio.original.id).toBe(firstAsset);
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    await page.getByLabel('Servizio audio').selectOption('deezer');
    await page.locator('[data-deezer-search]').click();
    await expect(page.locator('.deezer-result').first()).toContainText('Versione originale');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].deezer).toBeUndefined();
    await page.locator('[data-deezer-choose="0"]').click();
    await expect(page.locator('[data-deezer-status]')).toHaveText('Associazione salvata.');
    await expect(page.locator('[data-deezer-selected]')).toContainText('Associato: Canzone');
    await page.screenshot({ path: 'test-results/audio-editor.png', fullPage: true, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(page.locator('#audio-panel-root')).toBeEmpty();
    await expect(page.locator('[data-action="song-audio"][data-id="first"]')).toBeFocused();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].deezer.id).toBe(11);
    await page.locator('[data-action="song-menu"][data-id="first"]').click();
    await page.getByRole('dialog').locator('[data-action="edit-song"]').click();
    await expect(page.locator('#song-form .audio-editor, #song-form input[type="file"]')).toHaveCount(0);
    await expect(page.locator('#song-form [name="notes"]')).toHaveCount(0);
    await page.locator('#song-form button[type="submit"]').click();
    await expect(page.locator('#modal-root')).toBeEmpty();
    await page.locator('[data-action="setlist-item-settings"][data-id="first"]').click();
    await page.getByLabel('Note per il live').fill('Note separate dagli audio');
    await page.getByRole('button', { name: 'Salva nella scaletta', exact: true }).click();
    await expect(page.locator('#modal-root')).toBeEmpty();
    const audio = page.locator('.audio-player audio'); await expect(audio).toHaveCount(1);
    await page.locator('[aria-label="Versione audio"]').selectOption('original');
    await page.locator('[data-action="play-song"][data-id="first"]').focus(); await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.audio-player')).toHaveCSS('position', 'fixed');
    await audio.evaluate(element => { window.__originalAudio = element; });
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await expect.poll(() => audio.evaluate(element => element.currentTime)).toBeGreaterThan(0);
    await page.locator('[data-action="tab-reader"]').click();
    await page.locator('[data-action="next-page"]').click();
    expect(await audio.evaluate(element => element === window.__originalAudio)).toBe(true);
    expect(await audio.evaluate(element => element.paused)).toBe(false);
    await expect(page.locator('.continuation')).toBeVisible();
    const pageBefore = await page.locator('.page-navigation').innerText();
    await page.getByRole('button', { name: 'Pausa', exact: true }).focus(); await page.keyboard.press('Space');
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(true);
    expect(await page.locator('.page-navigation').innerText()).toBe(pageBefore);
    await expect(page.getByRole('button', { name: 'Riproduci', exact: true })).toBeFocused();
    await page.getByRole('slider', { name: 'Posizione audio' }).focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
    await expect.poll(() => audio.evaluate(element => element.currentTime)).toBeCloseTo(0.1, 1);
    await page.getByRole('slider', { name: 'Volume', exact: true }).focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
    await expect.poll(() => audio.evaluate(element => element.volume)).toBeCloseTo(0.01, 2);
    await page.getByRole('button', { name: 'Disattiva audio', exact: true }).click();
    await expect.poll(() => audio.evaluate(element => element.muted)).toBe(true);
    await page.getByRole('button', { name: 'Attiva audio', exact: true }).click();
    await expect.poll(() => audio.evaluate(element => element.muted)).toBe(false);
    await expect(page.locator('.audio-player-copy')).toContainText('Canzone');
    await expect(page.locator('.audio-player-copy')).toContainText('Artista');
    await page.screenshot({ path: 'test-results/audio-player-desktop.png', animations: 'disabled' });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.screenshot({ path: 'test-results/audio-player-scuro.png', animations: 'disabled' });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.locator('[aria-label="Versione audio"]').selectOption('instrumental');
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('.library-card [data-action="play-song"][data-id="first"]').click();
    await page.locator('#library-search').fill('Canzone');
    expect(await audio.evaluate(element => element === window.__originalAudio)).toBe(true);
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await page.locator('.library-card [data-action="song-audio"][data-id="first"]').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.locator('.audio-panel').evaluate(element => element.getBoundingClientRect().bottom)
      .then(async bottom => bottom <= await page.locator('.audio-player').evaluate(element => element.getBoundingClientRect().top))).toBe(true);
    await page.screenshot({ path: 'test-results/audio-pannello-mobile.png', fullPage: true, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(page.locator('.audio-player')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('[data-action="view-setlist"]').click();
    await page.locator('.setlists-entry[data-id="live"]').click();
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
    await page.locator('[data-action="tab-preview"]').click();
    await page.locator('[data-action="select-song"][data-id="second"]').click();
    await expect(page.locator('.audio-player')).toBeHidden();
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await page.getByRole('button', { name: 'Impostazioni', exact: true }).click();
    await page.getByRole('button', { name: 'Dati e backup', exact: true }).click();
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
    expect(readWorkspace(backend.db, backend.ordinary.id).setlists[0].liveNotes.first).toBe('Note separate dagli audio');
    await page.reload(); await page.locator('.setlist-nav[data-id="live"]').click();
    await expect(page.locator('[data-action="select-song"][data-id="first"]')).toBeVisible();
    await expect(page.locator('.audio-player')).toBeHidden();
    await page.locator('[data-action="play-song"][data-id="first"]').click(); await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await page.locator('[data-action="logout"]').click(); await expect(page.locator('.audio-player')).toBeHidden();
  } finally { await context.close(); await backend.close(); }
});

test('play e pausa restano sincronizzati fra file, scheda e player anche su schermo stretto', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    await client.request('/songs', { method: 'POST', body: { id: 'studio', title: 'Prova', artist: 'Duo', lyrics: '' } });
    await client.request('/songs', { method: 'POST', body: { id: 'intro', title: 'Apertura', artist: 'Duo', lyrics: 'Intro' } });
    await client.request('/setlists', { method: 'POST', body: { id: 'live', name: 'Concerto', songIds: ['intro', 'studio'] } });
    await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'live', selectedSongId: 'intro' } });
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    const panel = page.getByRole('tabpanel', { name: 'File salvati' });
    const open = page.getByRole('button', { name: 'Audio di Prova', exact: true });
    await open.press('Enter');
    for (const [role, label] of [['original', 'traccia con voce'], ['instrumental', 'base senza voce']]) {
      await panel.getByLabel(`Carica ${label} dal computer`).setInputFiles({
        name: `${role}.wav`, mimeType: 'audio/wav', buffer: wav(30),
      });
      await expect(panel.getByLabel(`Sostituisci ${label} dal computer`)).toBeEnabled();
    }
    await page.keyboard.press('Escape');
    await open.press('Enter');
    const voice = panel.getByRole('button', { name: 'Riproduci traccia con voce' });
    const backing = panel.getByRole('button', { name: 'Riproduci base senza voce' });
    const audio = page.locator('.audio-player audio');
    await page.setViewportSize({ width: 1305, height: 688 });
    await voice.press('Enter');
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
    await expect(panel.getByRole('button', { name: 'Pausa traccia con voce' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Pausa Prova' })).toBeVisible();
    await expect(backing).toBeVisible();
    await expect(page.locator('.audio-storage summary')).toBeInViewport();
    await page.keyboard.press('Space');
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(true);
    await expect(voice).toBeFocused();
    await page.setViewportSize({ width: 360, height: 800 });
    await backing.press('Enter');
    await expect(page.getByLabel('Versione audio')).toHaveValue('instrumental');
    await expect(panel.getByRole('button', { name: 'Pausa base senza voce' })).toBeFocused();
    await expect(voice).toBeVisible();
    await page.getByRole('button', { name: 'Pausa', exact: true }).press('Enter');
    await expect(backing).toBeVisible();
    await expect(page.getByRole('button', { name: 'Riproduci Prova' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Rimuovi audio · Base senza voce' })).toBeVisible();
    expect(await page.locator('.audio-panel-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await page.locator('.audio-player-close').click();
    await page.locator('.mobile-menu').click();
    await page.locator('.setlist-nav[data-id="live"]').click();
    await page.getByRole('button', { name: 'Riproduci Prova' }).press('Enter');
    const pause = page.getByRole('button', { name: 'Pausa Prova' });
    await expect(pause).toBeFocused();
    await expect(pause).toBeInViewport();
    await page.keyboard.press('Space');
    await expect.poll(() => audio.evaluate(element => element.paused)).toBe(true);
  } finally { await context.close(); await backend.close(); }
});

test('library cards play instrumental-only tracks, switch sources and close the fixed player when the active audio is removed', async ({ page, context }) => {
  const backend = await attachBackend(context);
  try {
    const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
    for (const [id, title] of [['base', 'Solo base'], ['voce', 'Con voce']]) await client.request('/songs', { method: 'POST', body: { id, title, artist: 'Artista', lyrics: 'Testo conservato' } });
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    const audio = page.locator('.audio-player audio');
    for (const [id, role] of [['base', 'instrumental'], ['voce', 'original']]) {
      await page.locator(`[data-action="song-audio"][data-id="${id}"]`).click();
      await page.locator(`[data-audio-file="${role}"]`).setInputFiles({ name: `${id}.wav`, mimeType: 'audio/wav', buffer: wav(30) });
      await expect(page.locator(`[data-audio-role="${role}"] [data-audio-status]`)).toHaveText('Audio salvato.');
      await page.locator('[data-action="close-audio-panel"]').click();
      if (id === 'voce') expect(await audio.evaluate(element => element.paused)).toBe(false);
      await page.locator(`[data-action="play-song"][data-id="${id}"]`).click();
      await expect.poll(() => audio.evaluate(element => element.paused)).toBe(false);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.audio-player select')).toHaveValue(role);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: 'test-results/audio-cards-mobile.png', fullPage: true, animations: 'disabled' });
    await page.getByRole('button', { name: 'Chiudi player', exact: true }).click();
    await expect(page.locator('.audio-player')).toBeHidden();
    await expect(page.locator('[data-action="play-song"][data-id="voce"]')).toBeFocused();
    expect(await audio.evaluate(element => element.paused)).toBe(true);
    await page.locator('[data-action="play-song"][data-id="voce"]').click();
    await page.locator('[data-action="song-audio"][data-id="voce"]').click();
    await page.locator('[data-audio-remove="original"]').click();
    await expect(page.locator('[data-audio-role="original"] [data-audio-details]')).toContainText('Nessun audio');
    await expect(page.locator('.audio-player')).toBeHidden();
    await expect(page.locator('[data-action="play-song"][data-id="voce"]')).toBeDisabled();
    expect(readWorkspace(backend.db, backend.admin.id).songs.find(song => song.id === 'voce').lyrics).toBe('Testo conservato');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-action="song-audio"][data-id="voce"]')).toBeFocused();
  } finally { await context.close(); await backend.close(); }
});

test('new songs keep text editing separate and upload failures retain the selected file in the dedicated panel', async ({ page, context }) => {
  const backend = await attachBackend(context, { limits: { file: 100000, duration: 10, quota: 8000, concurrent: 2 } });
  const { promise: uploadGate, resolve: resumeUpload } = Promise.withResolvers();
  try {
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="new-song"]').click();
    await expect(page.locator('#song-form .audio-editor, #song-form input[type="file"]')).toHaveCount(0);
    await page.locator('#song-form [name="title"]').fill('Nuovo con audio'); await page.locator('#song-form [name="artist"]').fill('Artista');
    await page.locator('#song-form [name="lyrics"]').fill('Non perdere questo testo');
    await page.locator('#song-form button[type="submit"]').click();
    await expect(page.locator('.library-card [data-action="play-song"]')).toBeDisabled();
    await page.locator('.library-card [data-action="song-audio"]').focus(); await page.keyboard.press('Enter');
    await context.route('http://127.0.0.1:5173/api/songs/*/audio/original', async route => { await uploadGate; await route.fallback(); });
    await page.locator('[data-audio-file="original"]').setInputFiles({ name: 'draft.wav', mimeType: 'audio/wav', buffer: wav() });
    await expect(page.locator('[data-audio-file-cancel]')).toBeVisible();
    const loading = page.locator('[data-audio-role="original"] [data-audio-status] .loading-wave');
    await expect(loading).toBeVisible();
    await page.getByRole('tab', { name: 'Cerca e scarica', exact: true }).click();
    await expect(page.locator('[data-audio-operation-status]')).toContainText('Operazione in corso in File salvati');
    await page.getByRole('button', { name: 'Mostra operazione', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'File salvati', exact: true })).toBeFocused();
    await expect(page.locator('[data-audio-operation-status]')).toBeHidden();
    resumeUpload();
    await expect(page.locator('[data-audio-role="original"] [data-audio-status]')).toContainText('Quota audio esaurita');
    await expect(loading).toHaveCount(0);
    await page.locator('[data-audio-go="generation"]').click();
    await expect(page.locator('[data-companion-connect]')).toBeVisible();
    await page.getByRole('tab', { name: 'File salvati', exact: true }).click();
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].lyrics).toBe('Non perdere questo testo');
    expect(await page.locator('[data-audio-file="original"]').evaluate(element => element.files.length)).toBe(1);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].audio).toBeUndefined();
    await expect(page.locator('.audio-player')).toBeHidden();
    await page.screenshot({ path: 'test-results/audio-quota.png', fullPage: true, animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(page.locator('.library-card [data-action="song-audio"]')).toBeFocused();
  } finally { resumeUpload(); await context.close(); await backend.close(); }
});
