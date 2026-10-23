import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { testBackend, apiSession, password, png } from './helpers/database.mjs';
import { openDatabase, readWorkspace } from '../server/db.mjs';
import { appApi } from '../server/app-api.mjs';
import { hashPassword, verifyPassword, hashToken } from '../server/auth.mjs';
import { validateImage, validateCoverUrl, downloadCover, isPublicAddress } from '../server/covers.mjs';
import { exportBackup, validateBackup } from '../server/backups.mjs';

const song = { id: 'mxm-42', title: 'Brano è 🌟', artist: 'Artista', lyrics: 'Prima riga\n\nSeconda riga', source: 'musixmatch', trackId: 42,
  lyricsPath: '/lyrics/21/84', shareUrl: 'https://www.musixmatch.com/lyrics/21/84', partial: true, copyright: '© Autore', album: 'Album', duration: 180, key: 'Re', bpm: '92', notes: 'Intro' };
const post = body => ({ method: 'POST', body });

test('manual Musixmatch sync updates one shared song atomically, protects owners and preserves personal fields', async t => {
  let failCover = false;
  const backend = await testBackend({ fetchCover: async value => {
    validateCoverUrl(value);
    if (failCover) throw Object.assign(new Error('Cover non disponibile'), { status: 502, code: 'COVER_UNAVAILABLE' });
    return validateImage(png, 'image/png');
  } });
  t.after(() => backend.close());
  const a = apiSession(backend.origin); const b = apiSession(backend.origin);
  await a.login(); await a.request('/workspace'); await b.login('user@example.test'); await b.request('/workspace');
  await a.request('/imports/musixmatch', post({ song }));
  for (const id of ['set-one', 'set-two']) await a.request('/setlists', post({ id, name: id, songIds: [song.id], liveNotes: { [song.id]: id }, pitchOffsets: { [song.id]: 2 } }));
  const path = `/songs/${song.id}/musixmatch`;
  const result = { lyrics: 'Testo aggiornato\n\nÈ così 🌟', copyright: '© Aggiornato', partial: false,
    track: { trackId: 42, title: 'Titolo aggiornato', artist: 'Artista aggiornato', album: 'Nuovo album', duration: 210, cover: 'https://s.mxmcdn.net/images/album.png', lyricsPath: '/lyrics/Artista/Brano', shareUrl: 'https://www.musixmatch.com/lyrics/Artista/Brano', notes: 'Non importare' } };
  assert.equal((await b.request(path, post(result))).status, 404);
  const before = readWorkspace(backend.db, backend.admin.id);
  const etag = a.etag;
  failCover = true;
  assert.equal((await a.request(path, post(result))).status, 502);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id), before);
  assert.equal(a.etag, etag);
  failCover = false;
  assert.equal((await a.request(path, post({ ...result, lyrics: '' }))).status, 400);
  assert.equal((await a.request(path, post({ ...result, track: { ...result.track, trackId: 99 } }))).status, 400);
  const response = await a.request(path, post(result));
  assert.equal(response.status, 200); assert.equal(response.data.changed, true);
  const updated = response.data.workspace.songs[0];
  for (const key of ['id', 'source']) assert.equal(updated[key], song[key]);
  assert.equal(updated.bpm, undefined); assert.equal(updated.duration, undefined);
  assert.equal(updated.key, undefined); assert.equal(updated.notes, undefined);
  assert.equal(updated.title, result.track.title); assert.equal(updated.lyrics, result.lyrics);
  assert.match(updated.cover, /^\/api\/covers\//);
  assert.deepEqual(response.data.workspace.setlists, before.setlists);
  const freshEtag = a.etag;
  const unchanged = await a.request(path, post(result));
  assert.equal(unchanged.data.changed, false); assert.equal(a.etag, freshEtag);
  assert.equal((await a.request(path, { ...post(result), headers: { 'If-Match': etag } })).status, 412);
  assert.equal((await a.request(path, { ...post(result), headers: { 'X-CSRF-Token': '' } })).status, 403);
  assert.equal((await a.request(path, post({ ...result, track: { ...result.track, cover: 'https://evil.example/cover.png' } }))).status, 400);
  const backup = (await a.request('/backup')).data;
  assert.equal(backup.workspace.songs[0].lyricsPath, '/lyrics/Artista/Brano');
  assert.equal(backup.attachments.length, 1);
});

test('scrypt uses individual salts, validates long passwords without truncation and limits length', async () => {
  const started = performance.now();
  const hash = await hashPassword(password);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword(password + 'x', hash), false);
  assert.equal(await verifyPassword(password, null), false);
  assert.notEqual(hash, await hashPassword(password));
  await assert.rejects(hashPassword('x'.repeat(1025)));
  console.log(`scrypt N=131072: hash + 3 verifiche + hash in ${Math.round(performance.now() - started)} ms (macchina di test Windows)`);
});

test('workspace API isolates owners, revisions, ordered references, cover bytes and portable backups', async t => {
  const backend = await testBackend({ fetchCover: async value => { validateCoverUrl(value); return validateImage(png, 'image/png'); } });
  t.after(() => backend.close());
  const a = apiSession(backend.origin); const b = apiSession(backend.origin);
  assert.equal((await a.request('/workspace')).status, 401);
  const login = await a.login(); assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /HttpOnly; Path=\/; SameSite=Lax/);
  assert.ok(!login.headers.get('set-cookie').includes('Domain='));
  assert.equal(backend.db.prepare('SELECT token_hash FROM sessions WHERE user_id=?').get(backend.admin.id).token_hash, hashToken(a.cookie.split('=')[1]));
  await b.login('user@example.test');
  await a.request('/workspace'); await b.request('/workspace');
  assert.equal((await a.request('/songs', { ...post(song), headers: { 'X-CSRF-Token': '' } })).status, 403);
  assert.equal((await a.request('/songs', { ...post(song), headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await a.request('/status')).status, 404);
  const stale = a.etag;
  assert.equal((await a.request('/setlists', post({ id: 'set-a', name: 'Concerto', songIds: [] }))).status, 200);
  const imported = await a.request('/imports/musixmatch', post({ song: { ...song, cover: 'https://s.mxmcdn.net/images/album.png' }, setlistId: 'set-a' }));
  assert.equal(imported.status, 200);
  const saved = imported.data.workspace.songs[0]; assert.match(saved.cover, /^\/api\/covers\//);
  assert.deepEqual(imported.data.workspace.setlists[0].songIds, [song.id]);
  assert.equal((await a.request(saved.cover.slice(4))).headers.get('cache-control'), 'no-store');
  assert.deepEqual((await a.request(saved.cover.slice(4))).data, png);
  assert.equal((await b.request(saved.cover.slice(4))).status, 404);
  assert.equal((await b.request('/songs/' + song.id, { method: 'PATCH', body: { lyrics: 'rubato' } })).status, 404);
  assert.equal((await b.request('/songs/' + song.id, { method: 'DELETE' })).status, 404);
  assert.equal((await b.request('/setlists/set-a', { method: 'DELETE' })).status, 404);
  assert.equal((await b.request('/setlists', post({ id: 'cross', name: 'Vietato', songIds: [song.id] }))).status, 404);
  assert.equal((await b.request('/imports/musixmatch', post({ song }))).status, 200);
  assert.equal((await b.request('/songs/' + song.id, { method: 'PATCH', body: { lyrics: 'Solo mio' } })).status, 200);
  assert.equal(readWorkspace(backend.db, backend.admin.id).songs[0].lyrics, song.lyrics);
  assert.equal((await a.request('/songs/' + song.id, { method: 'PATCH', body: { lyrics: 'Da scheda vecchia' }, headers: { 'If-Match': stale } })).status, 412);
  assert.equal((await a.request('/songs', post({ id: 'other', title: 'Altro', artist: 'Io', lyrics: '' }))).status, 200);
  await a.request('/setlists/set-a/items', { method: 'PUT', body: { songIds: ['other', song.id] } });
  assert.equal((await a.request('/setlists/set-a/items', { method: 'PUT', body: { songIds: [song.id, song.id] } })).status, 400);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).setlists[0].songIds, ['other', song.id]);
  await a.request('/settings', { method: 'PATCH', body: { activeSetId: 'set-a', selectedSongId: song.id } });
  assert.equal((await a.request('/setlists/set-a', { method: 'PATCH', body: { layout: { fontSize: 22, font: 'serif', columns: 2, showNotes: false } } })).status, 200);
  const backup = (await a.request('/backup')).data;
  assert.equal(backup.format, 'vocalsheet-database-backup'); assert.equal(backup.attachments.length, 1);
  assert.ok(!JSON.stringify(backup).includes('password_hash')); assert.ok(!JSON.stringify(backup).includes(backend.admin.email));
  const before = JSON.stringify(readWorkspace(backend.db, backend.admin.id));
  const corrupt = structuredClone(backup); corrupt.attachments[0].hash = '0'.repeat(64);
  assert.equal((await a.request('/restore', post(corrupt))).status, 400);
  assert.equal((await a.request('/restore', post(backup.workspace))).status, 400);
  assert.equal(JSON.stringify(readWorkspace(backend.db, backend.admin.id)), before);
  const result = await b.request('/restore', post(backup)); assert.equal(result.status, 200);
  assert.deepEqual(result.data.workspace, backup.workspace);
  assert.deepEqual(exportBackup(backend.db, backend.ordinary.id).attachments, backup.attachments);
  assert.equal((await a.request('/songs/' + song.id, { method: 'DELETE' })).status, 200);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).setlists[0].songIds, ['other']);
  assert.equal(backend.db.prepare('SELECT count(*) AS n FROM covers WHERE user_id=?').get(backend.admin.id).n, 0);
  assert.equal(backend.db.prepare('SELECT count(*) AS n FROM covers WHERE user_id=?').get(backend.ordinary.id).n, 1);
  // An injected database error after a song write must roll back song, references and revision.
  backend.db.exec("CREATE TRIGGER fail_settings BEFORE UPDATE ON user_settings BEGIN SELECT RAISE(ABORT, 'disk full simulation'); END;");
  const revision = a.etag;
  assert.equal((await a.request('/songs', post({ id: 'rollback', title: 'Non salvare', artist: 'Io', lyrics: '' }))).status, 500);
  assert.equal(backend.db.prepare('SELECT 1 FROM songs WHERE id=?').get('rollback'), undefined);
  assert.equal(`"${backend.db.prepare('SELECT revision FROM users WHERE id=?').get(backend.admin.id).revision}"`, revision);
});

test('administration enforces privileges, password change, revocation, expiry and last admin protection', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const admin = apiSession(backend.origin); const ordinary = apiSession(backend.origin); const temporary = apiSession(backend.origin);
  await admin.login(); await ordinary.login('user@example.test');
  for (const [path, options] of [['/admin/users', {}], ['/admin/users', post({ name: 'No', email: 'no@example.test' })], [`/admin/users/${backend.admin.id}`, { method: 'PATCH', body: { active: false } }]]) assert.equal((await ordinary.request(path, options)).status, 403);
  assert.equal((await admin.request(`/admin/users/${backend.admin.id}`, { method: 'PATCH', body: { active: false } })).status, 409);
  const created = await admin.request('/admin/users', post({ name: 'Nuovo', email: '  NEW@EXAMPLE.TEST  ', role: 'admin' }));
  assert.equal(created.status, 201); assert.equal(created.data.user.role, 'user');
  const id = created.data.user.id;
  await temporary.login('new@example.test', created.data.temporaryPassword);
  assert.equal((await temporary.request('/workspace')).status, 403);
  const oldCookie = temporary.cookie;
  const changed = await temporary.request('/auth/change-password', post({ currentPassword: created.data.temporaryPassword, password }));
  assert.equal(changed.status, 200); assert.notEqual(temporary.cookie, oldCookie);
  assert.equal((await temporary.request('/workspace')).data.workspace.songs.length, 0);
  assert.equal((await temporary.request('/auth/me', { headers: { Cookie: oldCookie } })).status, 401);
  await admin.request(`/admin/users/${id}/reset-password`, post({}));
  assert.equal((await temporary.request('/workspace')).status, 401);
  await admin.request(`/admin/users/${backend.ordinary.id}`, { method: 'PATCH', body: { active: false } });
  assert.equal((await ordinary.request('/workspace')).status, 401);
  assert.equal((await ordinary.login('user@example.test')).status, 401);
  await admin.request(`/admin/users/${backend.ordinary.id}`, { method: 'PATCH', body: { active: true, name: 'Nuovo nome' } });
  await ordinary.login('user@example.test');
  await admin.request(`/admin/users/${backend.ordinary.id}/revoke-sessions`, post({}));
  assert.equal((await ordinary.request('/workspace')).status, 401);
  await ordinary.login('user@example.test');
  backend.db.prepare('UPDATE sessions SET last_seen=? WHERE user_id=?').run(Date.now() - 86400001, backend.ordinary.id);
  assert.equal((await ordinary.request('/workspace')).status, 401);
  await ordinary.login('user@example.test');
  await ordinary.request('/auth/logout', post({})); assert.equal((await ordinary.request('/workspace')).status, 401);
  assert.ok(backend.db.prepare('SELECT count(*) AS n FROM admin_events').get().n >= 5);
});

test('login throttle returns generic errors and delays repeated attempts', async t => {
  const backend = await testBackend(); t.after(() => backend.close()); const client = apiSession(backend.origin);
  const missing = await client.login('missing@example.test', 'wrong'); const existing = await client.login('user@example.test', 'wrong');
  assert.deepEqual(missing.data, existing.data);
  for (let i = 1; i < 10; i++) assert.equal((await client.login('missing@example.test', 'wrong')).status, 401);
  assert.equal((await client.login('missing@example.test', 'wrong')).status, 429);
});

test('failed or revoked cover import makes no partial writes; cover URLs, DNS and signatures are constrained', async t => {
  let finish;
  const backend = await testBackend({ fetchCover: () => new Promise(resolve => { finish = resolve; }) }); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  const pending = client.request('/imports/musixmatch', post({ song: { ...song, cover: 'https://s.mxmcdn.net/cover.png' } }));
  while (!finish) await new Promise(resolve => setImmediate(resolve));
  await client.request('/auth/logout', post({})); finish(validateImage(png, 'image/png'));
  assert.equal((await pending).status, 401); assert.equal(backend.db.prepare('SELECT count(*) AS n FROM songs').get().n, 0);
  for (const value of ['http://s.mxmcdn.net/a','https://example.test/a','https://s.mxmcdn.net:444/a','https://u:p@s.mxmcdn.net/a','https://127.0.0.1/a']) assert.throws(() => validateCoverUrl(value));
  assert.equal(isPublicAddress('8.8.8.8'), true);
  for (const address of ['127.0.0.1','10.0.0.1','169.254.169.254','192.168.1.1','172.16.1.1','100.64.0.1','::1','::ffff:127.0.0.1']) assert.equal(isPublicAddress(address), false);
  await assert.rejects(downloadCover('https://s.mxmcdn.net/a', { resolveHost: async () => [{ address: '127.0.0.1', family: 4 }] }));
  assert.throws(() => validateImage(png, 'image/jpeg')); assert.throws(() => validateImage(Buffer.from('<svg/>'), 'image/png'));
  assert.throws(() => validateBackup({ format: 'vocalsheet-database-backup', version: 1, workspace: { songs: [] }, attachments: [] }));
});

test('cover transport pins the validated DNS address and rejects redirects, false MIME and oversized bytes', async () => {
  let requests = 0;
  const transport = (status, mime) => (url, options, callback) => {
    requests++;
    assert.equal(url.hostname, 's.mxmcdn.net');
    options.lookup(url.hostname, {}, (_error, address, family) => { assert.equal(address, '8.8.8.8'); assert.equal(family, 4); });
    const req = new EventEmitter(); req.setTimeout = () => req;
    req.destroy = error => { if (error) queueMicrotask(() => req.emit('error', error)); };
    req.end = () => queueMicrotask(() => {
      const res = new PassThrough(); res.statusCode = status; res.headers = { 'content-type': mime, location: 'https://127.0.0.1/private' };
      callback(res); res.end(png);
    });
    return req;
  };
  const resolveHost = async () => [{ address: '8.8.8.8', family: 4 }];
  const value = await downloadCover('https://s.mxmcdn.net/images-storage/fixture.png', { resolveHost, transport: transport(200, 'image/png') });
  assert.deepEqual(value.bytes, png);
  await assert.rejects(downloadCover('https://s.mxmcdn.net/a', { resolveHost, transport: transport(302, 'image/png') }), error => error.code === 'COVER_DOWNLOAD');
  assert.equal(requests, 2); // A redirect never causes another request.
  await assert.rejects(downloadCover('https://s.mxmcdn.net/a', { resolveHost, transport: transport(200, 'image/jpeg') }), error => error.code === 'COVER_FORMAT');
  assert.throws(() => validateImage(Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png'), error => error.status === 413);
});

test('database restart, repeated migrations and installation backup/restore preserve BLOBs', async t => {
  const backend = await testBackend({ fetchCover: async () => validateImage(png, 'image/png') });
  let restored; let server;
  t.after(async () => { if (server) await new Promise(resolve => server.close(resolve)); restored?.close(); await backend.close(); });
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/imports/musixmatch', post({ song: { ...song, cover: 'https://s.mxmcdn.net/cover.png' } }));
  const expected = exportBackup(backend.db, backend.admin.id);
  const snapshot = join(backend.directory, 'snapshot.sqlite');
  const run = (command, filename, target) => spawnSync(process.execPath, ['server/cli.mjs', command, filename], { encoding: 'utf8', env: { ...process.env, VOCALSHEET_DB: target, VOCALSHEET_MEDIA_DIR: join(backend.directory, 'cli-media') } });
  assert.equal(run('db:backup', snapshot, backend.filename).status, 0);
  assert.ok(existsSync(snapshot));
  const restoredPath = join(backend.directory, 'restored.sqlite');
  const restore = run('db:restore', snapshot, restoredPath); assert.equal(restore.status, 0, restore.stderr);
  assert.notEqual(run('db:restore', snapshot, restoredPath).status, 0);
  restored = openDatabase(restoredPath);
  assert.deepEqual(restored.prepare('SELECT name FROM schema_migrations ORDER BY name').all(), backend.db.prepare('SELECT name FROM schema_migrations ORDER BY name').all());
  assert.deepEqual(exportBackup(restored, backend.admin.id), expected);
  const api = appApi({ db: restored, storage: backend.storage }); server = createServer(api); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const second = apiSession(`http://127.0.0.1:${server.address().port}`); await second.login();
  assert.deepEqual((await second.request('/workspace')).data.workspace, expected.workspace);
  assert.notEqual(run('admin:init', '', restoredPath).status, 0); // No credentials accepted through a pipe.
  assert.ok(!readFileSync('src/main.js', 'utf8').includes('localStorage'));
});
