import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readdirSync, writeFileSync, existsSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { testBackend, apiSession } from './helpers/database.mjs';
import { mp3, wav } from './helpers/audio.mjs';
import { readWorkspace, openDatabase } from '../server/db.mjs';
import { createAudioStorage, inspectAudio } from '../server/audio-storage.mjs';
import { archiveManifest, ARCHIVE_MAGIC } from '../server/audio-backups.mjs';
import { exportBackup } from '../server/backups.mjs';
import { searchDeezer, safeDeezerPreview } from '../server/deezer.mjs';

const song = { id: 'audio-song', title: 'Brano audio', artist: 'È così', lyrics: 'Testo\n'.repeat(100), duration: 180 };
const post = body => ({ method: 'POST', body });
async function setup(t, options) {
  const backend = await testBackend(options); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace'); await client.request('/songs', post(song));
  const raw = async (path, body, { method = 'PUT', headers = {} } = {}) => {
    const response = await fetch(backend.origin + '/api' + path, { method, body,
      headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav', 'X-File-Name': encodeURIComponent('È prova.wav'), ...headers } });
    if (response.headers.get('etag')) client.etag = response.headers.get('etag');
    return response;
  };
  return { ...backend, client, raw, upload: (role = 'original', bytes = wav(), options) => raw(`/songs/${song.id}/audio/${role}`, bytes, options) };
}

test('MP3 index follows frames, excludes tags and is private to the current attachment', async t => {
  const { upload, client, db, admin, origin } = await setup(t);
  const id3 = Buffer.from([73, 68, 51, 4, 0, 0, 0, 0, 0, 0]);
  const tag = Buffer.alloc(128); tag.write('TAG');
  const high = Buffer.alloc(522); high.set([255, 251, 160, 0]);
  const bytes = Buffer.concat([id3, mp3(32), ...Array(32).fill(high), mp3(3), tag]);
  const options = { headers: { 'Content-Type': 'audio/mpeg' } };
  assert.equal((await upload('original', bytes, options)).status, 200);
  const path = '/audio/' + readWorkspace(db, admin.id).songs[0].audio.original.id;
  const index = path + '/index';
  assert.equal((await fetch(origin + '/api' + index)).status, 401);
  const other = apiSession(origin); await other.login('user@example.test');
  assert.equal((await other.request(index)).status, 404);
  const response = await client.request(index);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.data.offsets, [10, 10 + 32 * 417, 10 + 32 * (417 + 522), bytes.length - 128]);
  assert.equal(response.data.step, 32 * 1152 / 44100);
  assert.deepEqual((await client.request(path)).data, bytes);
  assert.equal((await upload()).status, 200);
  assert.equal((await client.request(index)).status, 404);
  const replacement = readWorkspace(db, admin.id).songs[0].audio.original;
  assert.equal((await client.request('/audio/' + replacement.id + '/index')).status, 404);
});

test('audio upload, shared song roles, private byte ranges, revisions, quota and failed replacement', async t => {
  const backend = await setup(t, { limits: { file: 40000, duration: 2, quota: 33000, concurrent: 2 } });
  const { client, upload, db, admin, storage, origin } = backend;
  const bytes = wav();
  assert.equal((await upload()).status, 200);
  const asset = readWorkspace(db, admin.id).songs[0].audio.original;
  assert.equal(asset.duration, 1); assert.equal(asset.size, bytes.length); assert.equal(asset.name, 'È prova.wav');
  const other = apiSession(origin); await other.login('user@example.test');
  assert.equal((await other.request(`/audio/${asset.id}`)).status, 404);
  assert.equal((await fetch(origin + `/api/audio/${asset.id}`)).status, 401);
  assert.equal((await upload('original', bytes, { headers: { 'X-CSRF-Token': '' } })).status, 403);
  const stale = client.etag;
  for (const id of ['one', 'two']) await client.request('/setlists', post({ id, name: id, songIds: [song.id] }));
  assert.equal((await upload('original', bytes, { headers: { 'If-Match': stale } })).status, 412);
  assert.equal((await upload('instrumental')).status, 200);
  assert.equal((await upload()).status, 200); // Replacement at quota discounts the previous reference.
  const before = readWorkspace(db, admin.id);
  assert.equal((await upload('original', Buffer.from('RIFFinvalid'))).status, 400);
  assert.equal((await upload('original', wav(2))).status, 413);
  assert.deepEqual(readWorkspace(db, admin.id), before);
  const current = before.songs[0].audio.original;
  for (const [range, status, expected] of [['bytes=0-9',206,bytes.subarray(0,10)],['bytes=-10',206,bytes.subarray(-10)],['bytes=10-',206,bytes.subarray(10)],['bytes=999999-',416],['bytes=10-2',416],['bytes=0-1,3-5',416],['bytes=-0',416]]) {
    const response = await client.request(`/audio/${current.id}`, { headers: { Range: range } });
    assert.equal(response.status, status, range); if (expected) assert.deepEqual(response.data, expected);
  }
  const head = await fetch(origin + `/api/audio/${current.id}`, { method: 'HEAD', headers: { Cookie: client.cookie } });
  assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), String(bytes.length));
  await client.request('/setlists/one', { method: 'DELETE' });
  assert.ok(readWorkspace(db, admin.id).songs[0].audio.original);
  assert.equal((await client.request('/backup')).status, 409);
  const emergency = await client.request('/backup?metadata=1'); assert.equal(emergency.data.incomplete, true); assert.equal(emergency.data.excludedAudio.length, 2);
  await client.request(`/songs/${song.id}/audio/original`, { method: 'DELETE' });
  assert.equal((await client.request(`/audio/${current.id}`)).status, 404);
  assert.ok(existsSync(storage.filePath(db.prepare('SELECT storage_key FROM audio_assets WHERE user_id=? AND id=?').get(admin.id, current.id).storage_key)));
  await client.request(`/songs/${song.id}`, { method: 'DELETE' });
  assert.equal(db.prepare('SELECT count(*) AS n FROM song_audio').get().n, 0);
  assert.equal(storage.usage(db, admin.id), 0);
});

test('audio archive restores into a clean account, rejects truncation, hash errors and hostile IDs without changing existing data; v1 removes audio', async t => {
  const { client, upload, raw, db, admin, ordinary } = await setup(t);
  await upload(); await upload('instrumental', wav(0.5));
  const response = await client.request('/backup/archive'); assert.equal(response.status, 200);
  const archive = response.data; assert.ok(archive.subarray(0,8).equals(ARCHIVE_MAGIC));
  const expected = readWorkspace(db, admin.id);
  await client.login('user@example.test'); await client.request('/workspace');
  const restore = bytes => raw('/restore/archive', bytes, { method: 'POST', headers: { 'Content-Type': 'application/vnd.vocalsheet.backup' } });
  assert.equal((await restore(archive)).status, 200);
  const restored = readWorkspace(db, ordinary.id); assert.deepEqual(restored, expected);
  const data = db.prepare('SELECT storage_key FROM audio_assets WHERE user_id=?').all(ordinary.id);
  assert.equal(data.length, 2);
  const corrupt = Buffer.from(archive); corrupt[corrupt.length - 1] ^= 1;
  for (const bytes of [corrupt, archive.subarray(0, archive.length-4), Buffer.concat([archive, Buffer.from('trailing')])]) {
    assert.equal((await restore(bytes)).status, 400); assert.deepEqual(readWorkspace(db, ordinary.id), expected);
  }
  const { manifest } = archiveManifest(db, admin.id); manifest.audio[0].id = '../evil';
  const json = Buffer.from(JSON.stringify(manifest)); const size = Buffer.alloc(4); size.writeUInt32BE(json.length);
  assert.equal((await restore(Buffer.concat([ARCHIVE_MAGIC, size, json]))).status, 400);
  const legacy = exportBackup(db, ordinary.id); for (const item of legacy.workspace.songs) delete item.audio;
  assert.equal((await client.request('/restore', post(legacy))).status, 200);
  assert.equal(readWorkspace(db, ordinary.id).songs[0].audio, undefined);
});

test('validation reads PCM and MPEG frame structure, enforces durations and reconciles only old unreferenced server keys', async t => {
  const { storage, directory, db, admin, upload } = await setup(t);
  await upload();
  const file = join(directory, 'fixture.wav'); writeFileSync(file, wav());
  assert.equal((await inspectAudio(file, 'audio/wav')).duration, 1);
  await assert.rejects(inspectAudio(file, 'audio/mpeg'), error => error.code === 'AUDIO_FORMAT');
  const broken = wav(); broken.writeUInt32LE(999, 40); writeFileSync(file, broken);
  await assert.rejects(inspectAudio(file, 'audio/wav'));
  const frame = Buffer.alloc(417); frame.set([255,251,144,0]);
  writeFileSync(file, Buffer.concat([frame,frame]));
  assert.ok((await inspectAudio(file, 'audio/mpeg')).duration > 0);
  writeFileSync(file, frame); await assert.rejects(inspectAudio(file, 'audio/mpeg'));
  assert.throws(() => createAudioStorage('public/private-audio'));
  const staged = await storage.receive(Readable.from([wav()]), { mime: 'audio/wav' });
  const orphan = storage.stabilize(staged); const old = new Date(Date.now() - 8 * 86400000); utimesSync(storage.filePath(orphan), old, old);
  const release = storage.pin(db, [orphan]); storage.reconcile(db); assert.ok(existsSync(storage.filePath(orphan)));
  release(); storage.reconcile(db); assert.equal(existsSync(storage.filePath(orphan)), false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM song_audio WHERE user_id=?').get(admin.id).n, 1);
  assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
});

test('session is rechecked after the upload wait and SQLite rollback preserves the old attachment', async t => {
  const { storage, upload, db, admin, client } = await setup(t);
  await upload(); const before = readWorkspace(db, admin.id);
  const receive = storage.receive;
  storage.receive = async (...args) => { const asset = await receive(...args); db.prepare('DELETE FROM sessions WHERE user_id=?').run(admin.id); return asset; };
  assert.equal((await upload()).status, 401); assert.deepEqual(readWorkspace(db, admin.id), before);
  storage.receive = receive; await client.login();
  db.exec("CREATE TRIGGER reject_audio BEFORE UPDATE ON song_audio BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END");
  assert.equal((await upload()).status, 500); assert.deepEqual(readWorkspace(db, admin.id), before);
  assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
});

test('bounded concurrent uploads, cancellation and simulated full disk never replace confirmed audio', async t => {
  const { storage, upload, db, admin, origin, client } = await setup(t);
  await upload(); const before = readWorkspace(db, admin.id); const receive = storage.receive;
  const stabilize = storage.stabilize;
  storage.stabilize = () => { throw Object.assign(new Error('simulated full disk'), { code: 'ENOSPC' }); };
  assert.equal((await upload()).status, 507); assert.deepEqual(readWorkspace(db, admin.id), before);
  storage.stabilize = stabilize;
  let waiting = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  storage.receive = async (...args) => { const result = await receive(...args); waiting++; await gate; return result; };
  const first = upload(); const second = upload('instrumental');
  try {
    for (let i = 0; i < 200 && waiting < 2; i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(waiting, 2);
    assert.equal((await upload()).status, 429);
  } finally { release(); }
  const statuses = await Promise.all([first, second]); assert.deepEqual(statuses.map(r => r.status).sort(), [200, 412]);
  storage.receive = receive;
  const current = readWorkspace(db, admin.id);
  const controller = new AbortController(); let started;
  const began = new Promise(resolve => { started = resolve; });
  const stream = new ReadableStream({ start(control) { control.enqueue(wav().subarray(0, 100)); started(); } });
  const aborted = fetch(origin + `/api/songs/${song.id}/audio/original`, { method: 'PUT', duplex: 'half', body: stream, signal: controller.signal,
    headers: { Cookie: client.cookie, Origin: origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav' } });
  await began; await new Promise(resolve => setTimeout(resolve, 30)); controller.abort();
  await assert.rejects(aborted);
  for (let i = 0; i < 200 && readdirSync(join(storage.root, 'temporary')).length; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []); assert.deepEqual(readWorkspace(db, admin.id), current);
});

test('installation snapshot copies audio and refuses partial or corrupt media on empty restore', async t => {
  const { db, admin, directory, filename, storage, upload } = await setup(t);
  await upload(); const snapshot = join(directory, 'snapshot.sqlite'); const target = join(directory, 'restored.sqlite');
  const destinationMedia = join(directory, 'restored-media');
  const run = (command, dbPath, media) => spawnSync(process.execPath, ['server/cli.mjs', command, snapshot], { encoding: 'utf8', env: { ...process.env, VOCALSHEET_DB: dbPath, VOCALSHEET_MEDIA_DIR: media } });
  const backup = run('db:backup', filename, storage.root); assert.equal(backup.status, 0, backup.stderr);
  assert.ok(readdirSync(snapshot + '.media').length);
  const restore = run('db:restore', target, destinationMedia); assert.equal(restore.status, 0, restore.stderr);
  const restored = openDatabase(target); try { assert.deepEqual(readWorkspace(restored, admin.id), readWorkspace(db, admin.id)); } finally { restored.close(); }
  const key = readdirSync(snapshot + '.media')[0]; writeFileSync(join(snapshot + '.media', key), Buffer.from('corrupt'));
  const failed = run('db:restore', join(directory, 'failed.sqlite'), join(directory, 'failed-media')); assert.notEqual(failed.status, 0);
  assert.equal(existsSync(join(directory, 'failed.sqlite')), false);
});

test('Deezer catalog uses bounded public requests, validates results and leaves song metadata independent', async t => {
  const artworkUrl = 'https://e-cdns-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg';
  const fixture = { data: [{ id: 42, title: 'Brano (Live)', artist: { name: 'Artista' }, album: { title: 'Live', cover_medium: artworkUrl }, duration: 180, title_version: 'Live' }] };
  const tracks = await searchDeezer('Brano', { fetchImpl: async url => { assert.equal(url.hostname, 'api.deezer.com'); assert.equal(url.searchParams.get('limit'), '12'); return new Response(JSON.stringify(fixture)); } });
  assert.equal(tracks[0].version, 'Live');
  assert.equal(tracks[0].artworkUrl, artworkUrl);
  fixture.data[0].album.cover_medium = 'https://e-cdns-images.dzcdn.net.evil.example/cover.jpg';
  const unsafe = await searchDeezer('Brano', { fetchImpl: async () => new Response(JSON.stringify(fixture)) });
  assert.equal(unsafe[0].artworkUrl, '');
  assert.equal(safeDeezerPreview('https://evil.example/test.mp3'), '');
  assert.equal(safeDeezerPreview('https://cdnt-preview.dzcdn.net.evil.example/api/1/1/a.mp3'), '');
  assert.equal(safeDeezerPreview('https://cdnt-preview.dzcdn.net/api/1/1/a/b/ab.mp3?q=1'), 'https://cdnt-preview.dzcdn.net/api/1/1/a/b/ab.mp3?q=1');
  await assert.rejects(searchDeezer('Brano', { fetchImpl: async () => new Response('{}') }), error => error.code === 'DEEZER_UNAVAILABLE');
  const { client, upload, db, admin } = await setup(t, { findDeezer: async () => tracks });
  await upload(); const result = await client.request('/deezer/search?q=Brano'); assert.deepEqual(result.data.tracks, tracks);
  assert.equal((await client.request('/deezer/search?q=Brano')).status, 429);
  await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { deezer: tracks[0] } });
  const updated = readWorkspace(db, admin.id).songs[0]; assert.equal(updated.title, song.title); assert.equal(updated.duration, undefined); assert.ok(updated.audio.original);
  await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { deezer: null } });
  assert.equal(readWorkspace(db, admin.id).songs[0].deezer, null);
});

test('Text edits preserve private audio and the independent catalog association', async t => {
  const { client, upload, db, admin, ordinary } = await setup(t);
  const deezer = { id: 42, title: 'Versione scelta', artist: 'Altro artista', album: '', duration: 250 };
  const lyricsOrigin = { source: 'lrclib', externalId: '42' };
  await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { lyricsOrigin, deezer } });
  await upload(); const audio = readWorkspace(db, admin.id).songs[0].audio;
  const edit = await client.request('/songs/' + song.id, { method: 'PATCH', body: { lyrics: 'Nuovo testo' } });
  assert.equal(edit.status, 200);
  assert.deepEqual(edit.data.workspace.songs[0].lyricsOrigin, lyricsOrigin);
  const updated = readWorkspace(db, admin.id).songs[0]; assert.deepEqual(updated.audio, audio); assert.deepEqual(updated.deezer, deezer);
  assert.throws(() => db.prepare('INSERT INTO song_audio VALUES (?,?,?,?)').run(ordinary.id, song.id, 'original', audio.original.id));
  await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { lyrics: 'Modifica personale', audio: {} } });
  assert.deepEqual(readWorkspace(db, admin.id).songs[0].audio, audio);
});

test('Vite denies custom private media and @fs paths, including files outside the checkout', async t => {
  const { directory } = await setup(t);
  const previous = { VOCALSHEET_DB: process.env.VOCALSHEET_DB, VOCALSHEET_MEDIA_DIR: process.env.VOCALSHEET_MEDIA_DIR };
  process.env.VOCALSHEET_DB = join(directory, 'vite.sqlite'); process.env.VOCALSHEET_MEDIA_DIR = join(directory, 'external-media');
  const { createServer } = await import('vite'); let server;
  try {
    server = await createServer({ envFile: false, cacheDir: join(directory, 'vite-cache'), server: { host: '127.0.0.1', port: 0, strictPort: true, hmr: false }, logLevel: 'silent' });
    // Vite's listen(0) normalizes zero to 5173; the native test listener explicitly requests an ephemeral port.
    await new Promise((resolve, reject) => { server.httpServer.once('error', reject); server.httpServer.listen(0, '127.0.0.1', resolve); });
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    const secret = join(process.env.VOCALSHEET_MEDIA_DIR, 'audio', 'private.wav'); writeFileSync(secret, wav());
    for (const path of [secret, process.env.VOCALSHEET_DB]) {
      const response = await fetch(origin + '/@fs/' + path.replaceAll('\\', '/'));
      assert.equal(response.status, 403); assert.ok(!(await response.text()).includes('RIFF'));
    }
    assert.equal(server.httpServer.address().address, '127.0.0.1');
    assert.equal((await fetch(origin + '/api/auth/me')).status, 401);
  } finally {
    await server?.close();
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
