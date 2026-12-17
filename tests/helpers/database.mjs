import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep, basename } from 'node:path';
import { openDatabase } from '../../server/db.mjs';
import { appApi } from '../../server/app-api.mjs';
import { createUser, hashPassword } from '../../server/auth.mjs';
import { createAudioStorage } from '../../server/audio-storage.mjs';
import { AUDIO_JOB_ORIGINS } from '../../server/audio-jobs.mjs';

export const password = 'Password di prova 2026!';
const httpFetch = globalThis.fetch;
export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
export async function testBackend(options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'vocalsheet-test-'));
  const filename = join(directory, 'test.sqlite');
  const db = openDatabase(filename);
  const hash = await hashPassword(password);
  const admin = createUser(db, { email: 'admin@example.test', name: 'Amministratore prova', passwordHash: hash, role: 'admin', mustChange: false });
  const ordinary = createUser(db, { email: 'user@example.test', name: 'Utente prova', passwordHash: hash, mustChange: false });
  const storage = options.storage || createAudioStorage(join(directory, 'media'), options.limits);
  const audioJobOrigins = new Set(AUDIO_JOB_ORIGINS);
  // Importing a lyrics fixture can now trigger artwork lookups. Keep all catalogs offline.
  const handler = appApi({ db, storage, audioJobOrigins, findDeezer: async () => [],
    youtube: { search: async () => [], status: async () => ({ searchAvailable: false, acquisitionAvailable: false }) },
    fetchCover: async () => null, ...options });
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  audioJobOrigins.add(origin);
  return { db, admin, ordinary, origin, filename, directory, handler, storage,
    close: async () => {
      await new Promise(resolve => server.close(resolve)); if (db.open) handler.close();
      if (!resolve(directory).startsWith(resolve(tmpdir()) + sep) || !basename(directory).startsWith('vocalsheet-test-')) throw new Error('Directory temporanea non valida.');
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

export function apiSession(origin) {
  const client = { cookie: '', csrf: '', etag: '',
    async request(path, { method = 'GET', body, headers = {} } = {}) {
      const response = await httpFetch(origin + '/api' + path, { method,
        headers: { Cookie: client.cookie, Origin: origin, 'Content-Type': 'application/json', 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, ...headers },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (response.headers.get('set-cookie')) client.cookie = response.headers.get('set-cookie').split(';')[0];
      if (response.headers.get('etag')) client.etag = response.headers.get('etag');
      const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer());
      if (data.csrf) client.csrf = data.csrf;
      return { status: response.status, data, headers: response.headers };
    },
    async login(email = 'admin@example.test', value = password) { return client.request('/auth/login', { method: 'POST', body: { email, password: value } }); },
  };
  return client;
}
