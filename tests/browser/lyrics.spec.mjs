import { test, expect } from '@playwright/test';
import { attachBackend, login } from './backend.mjs';
import { apiSession } from '../helpers/database.mjs';
import { wav } from '../helpers/audio.mjs';
import { readWorkspace } from '../../server/db.mjs';
import { fail } from '../../server/auth.mjs';

const text = '\n  Città  海 🌙\n\n' + 'Una voce\n'.repeat(160) + 'Fine  ';
const fields = { title: 'Riva', artist: 'Isole', album: 'Porto' };
const keywords = 'riva isole porto';
const signature = 'Riva - Isole - Porto';
const result = (source, overrides = {}) => ({ source, externalId: null, status: 'available', metadata: {},
  lyrics: text, credits: '© Voci <img src=x>', ...overrides });
const post = body => ({ method: 'POST', body });

async function open(page) {
  await page.locator('[data-action="add-song"]').first().click();
  await page.getByRole('tab', { name: 'Cerca online' }).press('Enter');
  const form = page.locator('#lyrics-search');
  const search = form.getByRole('searchbox', { name: 'Titolo, artista o album' });
  await expect(form.locator('input')).toHaveCount(1);
  await expect(search).toBeFocused();
  await search.fill(keywords);
  return form;
}

test('quattro fonti, omonimi e anteprima da tastiera, salvataggio atomico e riapertura senza provider', async ({ page, context }) => {
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) => {
    calls.push({ source, ...requested });
    const results = source === 'lrclib' ? [
      result(source, { metadata: fields, externalId: '44', lyrics: 'Altra versione' }),
      result(source, { metadata: { ...fields, album: 'Live <script>', duration: 183 }, externalId: '45' }),
      result(source, { status: 'missing', lyrics: '' }), result(source, { status: 'instrumental', lyrics: '' }),
    ] : [result(source)];
    return { source, requested, results };
  } });
  try {
    const client = apiSession(backend.origin);
    await client.login(); await client.request('/workspace');
    await client.request('/setlists', post({ id: 'show', name: 'Sala', songIds: [] }));
    const saved = () => readWorkspace(backend.db, backend.admin.id);
    await page.goto('/'); await login(page);
    const form = await open(page);
    await expect(form.locator('select')).toHaveValue('lrclib');
    await form.getByRole('searchbox').press('Enter');
    const list = page.locator('.lyrics-results');
    await expect(list).toContainText('Testo mancante');
    await expect(list).toContainText('Brano strumentale');
    await expect(list).toContainText('3:03');
    await expect(list.locator('img,script')).toHaveCount(0);
    await expect(list.locator('button')).toHaveCount(2);
    for (const source of ['better-lyrics', 'qq', 'kugou']) {
      await form.locator('select').selectOption(source);
      await expect(list.locator('button')).toHaveCount(0);
      await expect(form).toContainText('Titolo - Artista - Album');
      await form.getByRole('searchbox').fill(signature);
      await form.locator('[type=submit]').click();
      await expect(list).toContainText('Titolo non confermato');
      await expect(list).not.toContainText(fields.title);
    }
    expect(calls).toEqual([{ source: 'lrclib', q: keywords },
      ...['better-lyrics', 'qq', 'kugou'].map(source => ({ source, ...fields }))]);
    await page.locator('[data-history="lrclib"]').click();
    await expect(form.getByRole('searchbox')).toHaveValue(keywords);
    await expect(list).toContainText('Live <script>');
    await list.locator('button').first().press('Enter');
    await expect(page.locator('.lyrics-text')).toHaveText('Altra versione');
    await page.keyboard.press('Escape');
    await expect(list.locator('button').first()).toBeFocused();
    await list.locator('button').last().press('Enter');
    expect(await page.locator('.lyrics-text').textContent()).toBe(text);
    expect(await page.locator('.lyrics-text').evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await page.locator('[data-choose]').press('Enter');
    const edit = page.locator('#song-form');
    await expect(edit.locator('[name=lyrics]')).toHaveValue(text);
    await expect(edit.locator('[name=title]')).toHaveValue(fields.title);
    await expect(edit.locator('[name=artist]')).toHaveValue(fields.artist);
    await expect(edit.locator('[name=album]')).toHaveValue('Live <script>');
    await edit.locator('[data-include]').check();
    expect(saved().songs).toEqual([]);
    const revision = () => backend.db.prepare('SELECT revision FROM users WHERE id=?').get(backend.admin.id).revision;
    const before = revision();
    await edit.locator('[type=submit]').press('Enter');
    await expect(edit).toHaveCount(0);
    expect(revision()).toBe(before + 1);
    const song = saved().songs[0];
    expect(song.id).toMatch(/^song-[a-f0-9-]{36}$/);
    expect(song).toMatchObject({ lyricsOrigin: { source: 'lrclib', externalId: '45' }, copyright: '© Voci <img src=x>',
      lyrics: text, cover: '/covers/fallback.svg' });
    expect(song.duration).toBeUndefined();
    expect(saved().setlists[0].songIds).toEqual([song.id]);
    await page.route('**/api/lyrics/search', route => route.abort());
    await page.reload();
    await expect(page.locator('.paper-lyrics')).toContainText('Città');
    await expect(page.locator('.paper-footnote')).toContainText('© Voci <img src=x>');
    expect(calls).toHaveLength(4);
  } finally { await backend.close(); }
});

test('la versione LRCLIB della bozza viene prima e l’anteprima segue il nuovo ordine', async ({ page, context }) => {
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) => {
    calls.push(requested);
    return { source, requested, results: [
      result(source, { metadata: fields, externalId: '44', lyrics: 'Nuova versione' }),
      result(source, { metadata: { ...fields, album: 'Altro' }, externalId: '45', lyrics: 'Versione iniziale' }),
    ] };
  } });
  try {
    const client = apiSession(backend.origin);
    await client.login(); await client.request('/workspace');
    await client.request('/songs', post({ id: 'local', ...fields, lyrics: 'Testo personale',
      lyricsOrigin: { source: 'lrclib', externalId: '45' } }));
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="edit-song"]').click();
    const rows = page.locator('.lyrics-results article');
    for (const id of ['45', '44']) {
      await page.locator('[data-action="search-lyrics"]').press('Enter');
      await page.locator('#lyrics-search input').press('Enter');
      await expect(rows.first()).toContainText(id + ' · Versione importata');
      await expect(page.locator('[data-origin-search]')).toBeHidden();
      await rows.nth(1).locator('button').press('Enter');
      await expect(page.locator('.lyrics-text')).toHaveText(id === '45' ? 'Nuova versione' : 'Versione iniziale');
      await page.locator('[data-choose]').press('Enter');
    }
    expect(calls).toEqual([{ q: 'Riva - Isole' }, { q: 'Riva - Isole' }]);
    expect(readWorkspace(backend.db, backend.admin.id).songs[0].lyrics).toBe('Testo personale');
  } finally { await backend.close(); }
});

test('mobile scuro, metadati assenti, annullamento e sostituzione con scelta crediti e player continuo', async ({ page, context }) => {
  let input;
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) => {
    input = { source, ...requested };
    return { source, requested, results: [result(source)] };
  } });
  try {
    const client = apiSession(backend.origin);
    await client.login(); await client.request('/workspace');
    await client.request('/settings', { method: 'PATCH', body: { settings: { theme: 'dark' } } });
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.setViewportSize({ width: 360, height: 740 });
    const form = await open(page);
    const fits = async () => expect(await page.locator('.modal-content').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await form.locator('select').selectOption('qq');
    await form.getByRole('searchbox').fill(signature);
    await form.locator('[type=submit]').click();
    await expect(page.locator('.lyrics-results')).toContainText('Album non confermato');
    await fits();
    await page.locator('[data-preview]').click();
    await fits();
    await page.locator('[data-choose]').click();
    const edit = page.locator('#song-form');
    await expect(edit.locator('[name=title]')).toHaveValue(fields.title);
    const ownTitle = 'Titolo mio - Live';
    await edit.locator('[name=title]').fill(ownTitle);
    await edit.locator('[name=lyrics]').fill('Prima');
    await edit.locator('[name=copyright]').fill('Miei');
    await edit.locator('[type=submit]').click();
    await expect(edit).toHaveCount(0);
    const saved = () => readWorkspace(backend.db, backend.admin.id).songs[0];
    expect(saved().lyricsOrigin).toEqual({ source: 'qq', externalId: null });
    await client.request('/workspace');
    const response = await fetch(backend.origin + '/api/songs/' + saved().id + '/audio/original', { method: 'PUT', body: wav(90),
      headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav' } });
    expect(response.status).toBe(200);
    await response.body.cancel();
    await page.reload();
    await page.getByRole('button', { name: 'Apri navigazione' }).click();
    await page.locator('[data-action="view-library"]').click();
    await page.locator('[data-action="play-song"]').click();
    await expect.poll(() => page.locator('audio').evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await page.locator('[data-action="edit-song"]').click();
    await edit.locator('[name=lyrics]').fill('Bozza');
    const search = async (title = 'Solo ricerca') => {
      await page.locator('[data-action="search-lyrics"]').click();
      await expect(form.getByRole('searchbox')).toHaveValue(ownTitle + ' - Isole');
      if (title !== ownTitle) await form.getByRole('searchbox').fill(title + ' - Isole - Porto');
      await form.locator('select').selectOption('kugou');
      await expect(form.getByRole('searchbox')).toHaveValue(title + ' - Isole - Porto');
      await form.locator('[type=submit]').click();
      await page.locator('[data-preview]').click();
      expect(input).toEqual({ ...fields, title, duration: 90, source: 'kugou' });
    };
    await search(ownTitle);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await expect(edit.locator('[name=lyrics]')).toHaveValue('Bozza');
    await search();
    await page.locator('[data-choose]').click();
    await expect(edit.locator('[name=copyright]')).toHaveValue('Miei');
    expect(saved().lyrics).toBe('Prima');
    await search();
    await page.locator('.lyrics-preview select').selectOption('both');
    await page.locator('[data-choose]').click();
    await edit.locator('[type=submit]').click();
    await expect(edit).toHaveCount(0);
    expect(saved()).toMatchObject({ ...fields, title: ownTitle, lyrics: text, copyright: 'Miei · © Voci <img src=x>',
      lyricsOrigin: { source: 'kugou', externalId: null } });
    expect(await page.locator('audio').evaluate(audio => audio.paused)).toBe(false);
  } finally { await backend.close(); }
});

test('errori distinti, limite comune con Retry-After, risultati precedenti e accesso manuale', async ({ page, context }) => {
  const errors = [
    ['LYRICS_AUTH', 'chiave'], ['LYRICS_FORBIDDEN', 'Accesso negato'], ['LYRICS_INVALID', 'non valida'],
    ['LYRICS_TIMEOUT', 'Tempo scaduto'], ['LYRICS_UNAVAILABLE', 'non raggiungibile'], ['LYRICS_RATE', 'Limite temporaneo'],
  ];
  let count = 0;
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) => {
    if (source !== 'lrclib') {
      const code = errors[count++][0];
      throw Object.assign(fail(code === 'LYRICS_RATE' ? 429 : 502, code, 'Fixture'), { retryAfter: 3 });
    }
    return { source, requested, results: requested.q === keywords ? [result(source)] : [] };
  } });
  try {
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    const form = await open(page), submit = form.locator('[type=submit]'), status = page.locator('.lyrics-message');
    await submit.click();
    await expect(page.locator('[data-preview]')).toBeVisible();
    await form.getByRole('searchbox').fill('Altra');
    await expect(page.locator('[data-preview]')).toHaveCount(0);
    await submit.click(); await expect(status).toContainText('Nessun risultato');
    await form.locator('select').selectOption('better-lyrics');
    for (const [, reason] of errors) {
      await submit.click();
      await expect(status).toContainText(reason);
    }
    await form.locator('select').selectOption('qq');
    await expect(submit).toBeDisabled();
    await expect(page.locator('.lyrics-limit')).toContainText('Riprova tra');
    await form.locator('select').selectOption('lrclib');
    await expect(submit).toBeEnabled();
    await page.locator('[data-action="new-song-for-set"]').click();
    await expect(page.locator('#song-form')).toBeVisible();
    expect(count).toBe(errors.length);
  } finally { await backend.close(); }
});

test('annullamento, cambio fonte, chiusura e logout ignorano anche risposte già in viaggio', async ({ page, context }) => {
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) =>
    ({ source, requested, results: [result(source)] }) });
  try {
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    await page.evaluate(() => {
      const send = window.fetch;
      window.fetch = async (path, options) => {
        if (path !== '/api/lyrics/search') return send(path, options);
        const response = await send(path, { ...options, signal: undefined });
        await new Promise(resolve => { window.release = () => { window.cancelled = options.signal.aborted; resolve(); }; });
        return response;
      };
    });
    const pending = async form => {
      await form.locator('[type=submit]').click();
      await expect(form.locator('[data-stop]')).toBeVisible();
      await expect(page.locator('.lyrics-results')).toHaveAttribute('aria-busy', 'true');
      await expect(page.locator('.lyrics-message .loading-wave')).toBeVisible();
      await page.waitForFunction(() => window.release);
    };
    const release = async () => {
      expect(await page.evaluate(() => { window.release(); delete window.release; return window.cancelled; })).toBe(true);
      await expect(page.locator('[data-preview]')).toHaveCount(0);
      await expect(page.locator('.lyrics-message .loading-wave')).toHaveCount(0);
      await expect(page.locator('.lyrics-results[aria-busy="true"]')).toHaveCount(0);
    };
    const form = await open(page);
    await pending(form);
    await form.locator('[data-stop]').click(); await release();
    await pending(form);
    await form.locator('select').selectOption('qq'); await release();
    await pending(form);
    await page.locator('.close-modal').click();
    await expect(page.locator('[data-action="add-song"]')).toBeFocused();
    await open(page); await release();
    await expect(form.locator('select')).toHaveValue('lrclib');
    await pending(form);
    await page.locator('[data-action="logout"]').first().evaluate(button => button.click());
    await expect(page.locator('#access-form')).toBeVisible();
    await release();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(readWorkspace(backend.db, backend.admin.id).songs).toEqual([]);
  } finally { await backend.close(); }
});

test('risposta persa dopo il commit, copia di emergenza e nessuna ripetizione su revisione diversa', async ({ page, context }) => {
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) =>
    ({ source, requested, results: [result(source, { externalId: '51', metadata: fields })] }) });
  try {
    await page.goto('/'); await login(page); await page.locator('[data-action="view-library"]').click();
    const form = await open(page);
    await form.locator('[type=submit]').click();
    await page.locator('[data-preview]').click();
    await page.locator('[data-choose]').click();
    await page.evaluate(() => {
      const send = window.fetch;
      window.writes = 0;
      window.fetch = async (path, options) => {
        const response = await send(path, options);
        if (path === '/api/songs' && options.method === 'POST') {
          window.writes++;
          throw new TypeError('Connessione persa');
        }
        return response;
      };
    });
    await page.locator('#song-form [type=submit]').click();
    const banner = page.locator('#modal-save-feedback');
    await expect(banner).toContainText('Server non raggiungibile');
    await banner.locator('[data-action="retry-save"]').click();
    await expect(banner).toContainText('modifiche più recenti');
    await expect(page.locator('#song-form [name=lyrics]')).toHaveValue(text);
    const download = page.waitForEvent('download');
    await banner.locator('[data-action="emergency"]').click();
    const chunks = [];
    for await (const chunk of await (await download).createReadStream()) chunks.push(chunk);
    const backup = JSON.parse(Buffer.concat(chunks));
    const songs = readWorkspace(backend.db, backend.admin.id).songs;
    expect(songs).toHaveLength(1);
    expect(backup.workspace.songs).toEqual(songs);
    expect(await page.evaluate(() => window.writes)).toBe(1);
  } finally { await backend.close(); }
});

test('libreria senza scaletta e ricerca da tastiera usano solo la pagina locale', async ({ page, context }) => {
  const calls = [];
  const backend = await attachBackend(context, { findLyrics: async ({ source, ...requested }) => {
    calls.push(source);
    return { source, requested, results: [result(source)] };
  } });
  try {
    const client = apiSession(backend.origin);
    await client.login(); await client.request('/workspace');
    await client.request('/songs', post({ id: 'local', ...fields, lyrics: 'Una strofa' }));
    await context.route('https://**/*', route => route.abort());
    await page.goto('/'); await login(page);
    await page.locator('[data-action="view-library"]').click();
    const pages = [], requests = [];
    context.on('page', opened => pages.push(opened.url()));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin !== new URL(page.url()).origin || url.pathname.startsWith('/api/')) requests.push(url.pathname);
    });
    const add = page.locator('[data-action="add-song"]').first();
    await add.press('Enter');
    await page.locator('#add-results').getByRole('button', { name: 'Modifica' }).press('Enter');
    await expect(page.locator('#song-form [name=lyrics]')).toHaveValue('Una strofa');
    await page.keyboard.press('Escape');
    await add.press('Enter');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveText(['La tua libreria', 'Cerca online']);
    await tabs.first().press('ArrowRight');
    await expect(tabs.last()).toBeFocused();
    await page.keyboard.press('Enter');
    const form = page.locator('#lyrics-search');
    await form.getByRole('searchbox').fill(fields.artist);
    expect(calls).toEqual([]);
    await form.locator('[type=submit]').press('Enter');
    await page.locator('[data-preview]').press('Enter');
    await expect(page.locator('.lyrics-text')).toHaveText(text);
    expect(calls).toEqual(['lrclib']);
    expect(requests).toEqual(['/api/lyrics/search']);
    expect(pages).toEqual([]);
    expect(readWorkspace(backend.db, backend.admin.id).songs).toHaveLength(1);
  } finally { await backend.close(); }
});
