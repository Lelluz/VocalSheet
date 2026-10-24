import { test, expect, chromium } from '@playwright/test';
import { resolve } from 'node:path';
import { attachBackend, login } from './backend.mjs';
import { readWorkspace } from '../../server/db.mjs';

const origin = 'https://www.musixmatch.com';
const song = {track_id:42,artist_id:21,commontrack_id:84,track_name:'Brano di prova',artist_name:'Artista di prova',album_name:'Album di prova',track_length:180};
const html = data => '<!doctype html><html><head><meta charset="utf-8"></head><body><p>Musixmatch di prova</p><script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({props:{pageProps:{auth:{userToken:'secret-must-stay-in-browser'},data}}}) + '</script></body></html>';

test('real unpacked extension connects, handles login/expiry and imports data without the Node proxy', async ({}, testInfo) => {
  test.setTimeout(90000);
  const extensionPath = resolve('extension/musixmatch');
  const context = await chromium.launchPersistentContext('', {
    channel:'chromium',headless:true,
    args:[`--disable-extensions-except=${extensionPath}`,`--load-extension=${extensionPath}`],
  });
  const backend = await attachBackend(context);
  try {
    const errors = [];
    context.on('weberror', error => errors.push(error.error().message));
    let proxyRequests = 0;
    let lyricsAvailable = false;
    let currentLyrics = 'Prima riga\n\nSeconda riga è così';
    let currentTrack = { id:42, artistId:21, commonTrackId:84, name:song.track_name, artistName:song.artist_name, albumName:song.album_name };
    let lyricsRequests = 0;
    await context.route('**/api/search?**', route => { proxyRequests++; return route.abort(); });
    await context.route('**/api/lyrics?**', route => { proxyRequests++; return route.abort(); });
    await context.route('https://auth.musixmatch.com/**', route => route.fulfill({contentType:'text/html',body:`<a href="${origin}/test-login">Accedi nella prova</a>`}));
    await context.route(origin+'/**', async route => {
      const url = new URL(route.request().url());
      // Separate document navigations keep every request inside Playwright's
      // routing fixture, including the authentication page on another host.
      if (url.pathname === '/test-login') return route.fulfill({contentType:'text/html',headers:{'Set-Cookie':'test-session=active; Path=/; Secure; HttpOnly; SameSite=Lax'},body:'<script>location.replace("/search")</script>'});
      if (!(route.request().headers().cookie || '').includes('test-session=active')) return route.fulfill({contentType:'text/html',body:'<script>location.replace("https://auth.musixmatch.com/login")</script>'});
      if (url.pathname === '/lyrics/21/84') return route.fulfill({contentType:'text/html',body:'<script>location.replace("/lyrics/Artista/Brano")</script>'});
      if (url.pathname.startsWith('/lyrics/')) lyricsRequests++;
      const data = url.pathname.startsWith('/lyrics/')
        ? {trackInfo:{data:{lyrics:{body:lyricsAvailable ? currentLyrics : '',copyright:'© Autore di prova'},track:currentTrack}}}
        : {openSearch:{data:{opensearchTrackSearch:{header:{status_code:200},body:{tracks:[song],bestMatch:song}}}}};
      await route.fulfill({contentType:'text/html',body:html(data)});
    });
    const app = await context.newPage();
    await app.goto('http://127.0.0.1:5173');
    await login(app);
    await app.locator('[data-action="view-library"]').click();
    await app.locator('[data-action="add-song"]').first().click();
    await app.locator('[data-source="musixmatch"]').click();
    await expect(app.locator('[data-musixmatch-alert]')).toContainText('Estensione pronta · collega Musixmatch');
    await expect(app.locator('.musixmatch-connection')).toHaveCount(0);
    await app.locator('#musixmatch-search [name="title"]').fill('Brano di prova');
    await app.locator('[data-action="show-musixmatch-connection"]').click();
    const tabPromise = context.waitForEvent('page');
    await app.locator('[data-action="connect-musixmatch"]').click();
    const site = await tabPromise;
    await expect(site).toHaveURL('https://auth.musixmatch.com/login');
    await app.locator('[data-action="return-to-search"]').click();
    await expect(app.locator('#musixmatch-search [name="title"]')).toHaveValue('Brano di prova');
    await app.locator('#musixmatch-search button[type="submit"]').click();
    await expect(app.locator('#add-results')).toContainText('Completa il login');
    await site.getByRole('link',{name:'Accedi nella prova'}).click();
    await expect(site).toHaveURL(origin+'/search');
    await app.locator('#musixmatch-search button[type="submit"]').click();
    await expect(app.locator('.search-result')).toHaveCount(1);
    await expect(app.locator('[data-musixmatch-alert]')).toBeHidden();
    await expect(app.locator('.musixmatch-connection')).toHaveCount(0);
    await app.screenshot({path:testInfo.outputPath('aggiungi-brano-collegato.png')});
    await expect(site).toHaveURL(origin+'/search?query=Brano+di+prova');
    await app.locator('[data-action="add-result"][data-id="mxm-42"]').click();
    await expect(site).toHaveURL(origin+'/lyrics/Artista/Brano');
    await expect(app.locator('.lyrics-import-error')).toContainText('Testo non disponibile');
    expect(readWorkspace(backend.db, backend.admin.id).songs).toHaveLength(0);
    lyricsAvailable = true;
    await app.locator('[data-action="add-result"][data-id="mxm-42"]').click();
    await expect.poll(() => readWorkspace(backend.db, backend.admin.id).songs.length).toBe(1);
    const saved = JSON.stringify(readWorkspace(backend.db, backend.admin.id));
    expect(saved).toContain('Prima riga');
    expect(saved).toContain('© Autore di prova');
    expect(saved).not.toContain('secret-must-stay-in-browser');
    expect(saved).not.toContain('test-session');
    expect(await app.evaluate(() => JSON.stringify({...localStorage}))).toBe('{}');
    expect(proxyRequests).toBe(0);
    await app.locator('[data-action="close-modal"]').first().click();
    await app.locator('[data-action="edit-song"][data-id="mxm-42"]').click();
    await expect(app.locator('#song-form [name="key"]')).toHaveCount(0);
    await expect(app.locator('#song-form [name="bpm"], #song-form [name="duration"]')).toHaveCount(0);
    await expect(app.locator('#song-form [name="notes"]')).toHaveCount(0);
    await app.locator('#song-form button[type="submit"]').click();
    await expect(app.locator('#song-form')).toHaveCount(0);
    const beforeCheck = lyricsRequests;
    const syncButton = app.locator('[data-action="sync-musixmatch"][data-id="mxm-42"]');
    await syncButton.focus(); await app.keyboard.press('Enter');
    await expect(app.locator('#confirm-sync')).toBeVisible();
    expect(lyricsRequests).toBe(beforeCheck);
    await app.keyboard.press('Escape');
    await expect(syncButton).toBeFocused();
    currentLyrics = 'Testo aggiornato\n\nÈ così 🌟';
    currentTrack = { ...currentTrack, name: 'Titolo aggiornato', albumName: 'Nuovo album', coverImageHD: 'https://s.mxmcdn.net/images/album.png' };
    await app.setViewportSize({width:390,height:844});
    await syncButton.click();
    await app.locator('#confirm-sync').scrollIntoViewIfNeeded();
    await app.screenshot({path:testInfo.outputPath('sincronizzazione-mobile.png')});
    await app.locator('#confirm-sync').click();
    await expect(app.locator('#confirm-sync')).toHaveCount(0);
    const updated = readWorkspace(backend.db, backend.admin.id).songs[0];
    expect(updated.title).toBe('Titolo aggiornato'); expect(updated.lyrics).toBe(currentLyrics);
    expect(updated.key).toBeUndefined(); expect(updated.bpm).toBeUndefined(); expect(updated.duration).toBeUndefined(); expect(updated.notes).toBeUndefined();
    expect(updated.cover).toMatch(/^\/api\/covers\//);
    expect(updated.lyricsPath).toBe('/lyrics/Artista/Brano');
    await app.screenshot({path:testInfo.outputPath('libreria-mobile.png')});
    await syncButton.click(); await app.locator('#confirm-sync').click();
    await expect(app.locator('#toast')).toContainText('già aggiornato');
    lyricsAvailable = false;
    await syncButton.click(); await app.locator('#confirm-sync').click();
    await expect(app.locator('#sync-feedback')).toContainText('Testo non disponibile');
    expect(readWorkspace(backend.db, backend.admin.id).songs[0]).toEqual(updated);
    await app.locator('[data-action="close-modal"]').first().click();
    await app.setViewportSize({width:1280,height:900});
    await app.locator('[data-action="add-song"]').first().click();
    await app.locator('[data-source="musixmatch"]').click();
    await app.locator('#musixmatch-search [name="title"]').fill('Brano di prova');
    // Session expiry uses normal site navigation and asks for login again.
    const siteCookies = await context.cookies(origin);
    for (const cookie of siteCookies) await context.clearCookies({name:cookie.name,domain:cookie.domain});
    await app.locator('#musixmatch-search button[type="submit"]').click();
    await expect(app.locator('#add-results')).toContainText('Completa il login');
    await site.getByRole('link',{name:'Accedi nella prova'}).click();
    await app.locator('#musixmatch-search button[type="submit"]').click();
    await expect(app.locator('.search-result')).toHaveCount(1);
    await app.reload();
    await app.locator('[data-action="settings"]').first().click();
    await app.getByRole('button', { name: 'Musixmatch', exact: true }).click();
    await expect(app.locator('[data-musixmatch-status]')).toHaveText('Scheda Musixmatch collegata');
    await site.close();
    await app.locator('[data-action="check-musixmatch"]').click();
    await expect(app.locator('[data-musixmatch-status]')).toHaveText('Estensione pronta · collega Musixmatch');
    const newTabPromise = context.waitForEvent('page');
    await app.locator('[data-action="connect-musixmatch"]').click();
    const newSite = await newTabPromise;
    await expect(newSite).toHaveURL(origin+'/search');
    await app.locator('[data-action="disconnect-musixmatch"]').click();
    await expect(app.locator('[data-musixmatch-status]')).toHaveText('Estensione pronta · collega Musixmatch');
    expect((await context.cookies(origin)).some(cookie => cookie.name === 'test-session')).toBe(true);
    expect(newSite.isClosed()).toBe(false);
    expect(errors).toEqual([]);
  } finally { await context.close(); await backend.close(); }
});

test('without an extension the app explains installation and keeps local work available', async ({ page, context }, testInfo) => {
  const backend = await attachBackend(context);
  try {
  await page.goto('/');
  await login(page);
  await page.locator('[data-action="view-library"]').click();
  await page.locator('[data-action="add-song"]').first().click();
  await page.locator('[data-source="musixmatch"]').click();
  await expect(page.locator('[data-musixmatch-alert]')).toContainText('Estensione da installare o abilitare');
  await expect(page.locator('.musixmatch-connection')).toHaveCount(0);
  await page.locator('#musixmatch-search [name="title"]').fill('Prova');
  await page.locator('#musixmatch-search button[type="submit"]').click();
  await expect(page.locator('#add-results')).toContainText('Installa o abilita');
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:'dark'});
  const warning = page.locator('[data-musixmatch-alert] button');
  await warning.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('[data-action="connect-musixmatch"]')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.close-modal')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('[data-action="return-to-search"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.close-modal')).toBeFocused();
  await page.locator('[data-action="install-musixmatch"]').click();
  await expect(page.locator('.extension-install')).toContainText('vocalsheet-musixmatch');
  await page.screenshot({path:testInfo.outputPath('collegamento-mobile.png')});
  await page.keyboard.press('Escape');
  await expect(warning).toBeFocused();
  await expect(page.locator('#musixmatch-search [name="title"]')).toHaveValue('Prova');
  await expect(page.locator('#add-results')).toContainText('Installa o abilita');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('aggiungi-brano-avviso-mobile.png')});
  await page.locator('[data-source="library"]').click();
  await expect(page.locator('#add-local-search')).toBeVisible();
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
