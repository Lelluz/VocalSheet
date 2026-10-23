import test from 'node:test';
import assert from 'node:assert/strict';
import { testBackend, apiSession } from './helpers/database.mjs';
import { wav } from './helpers/audio.mjs';
import { openDatabase, readWorkspace } from '../server/db.mjs';
import { songDuration, formatDuration } from '../src/model.js';
import { rankDeezerTracks } from '../src/deezer-client.js';
import { ARCHIVE_MAGIC } from '../server/audio-backups.mjs';

const song = { id: 'timing', title: 'Brano è 🌟', artist: 'Artista', lyrics: 'Testo' };
const legacySong = { ...song, bpm: '92', duration: 239 };
const post = body => ({ method: 'POST', body });

test('song timing ignores editorial, instrumental and catalog durations and formats fractional audio seconds', () => {
  const original = { duration: 179.75 };
  const instrumental = { duration: 600 };
  for (const value of [legacySong, { ...legacySong, audio: { instrumental } }, { ...song, deezer: { duration: 239 }, youtubeMusic: { duration: 239 } }]) {
    assert.equal(songDuration(value), 0);
  }
  assert.equal(songDuration({ ...legacySong, audio: { original, instrumental } }), 179.75);
  for (const duration of [undefined, null, '180', NaN, Infinity, -1]) {
    assert.equal(songDuration({ ...song, audio: { original: { duration } } }), 0);
  }
  for (const [seconds, label] of [[0, '0:00'], [59.49, '0:59'], [59.5, '1:00'], [179.75, '3:00'], [3600.1, '60:00']]) {
    assert.equal(formatDuration(seconds), label);
  }
  const tracks = [{ ...song, id: 1, duration: 239 }, { ...song, id: 2, duration: 180 }];
  assert.deepEqual(rankDeezerTracks(tracks, { ...legacySong, audio: { instrumental } }), tracks);
  assert.equal(rankDeezerTracks(tracks, { ...legacySong, audio: { original, instrumental } })[0].id, 2);
});

test('migration cleans all owners once, preserves audio and setlists, and rejects stale revisions', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const { db, admin, ordinary } = backend;
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', post(song));
  await client.request('/setlists', post({ id: 'live', name: 'Live', songIds: [song.id], liveNotes: { timing: 'Intro è 🌟' }, pitchOffsets: { timing: 2 } }));
  const response = await fetch(`${backend.origin}/api/songs/${song.id}/audio/original`, { method: 'PUT', body: wav(1.75),
    headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav', 'X-File-Name': 'voce.wav' } });
  assert.equal(response.status, 200); client.etag = response.headers.get('etag'); await response.json();
  // Recreate the data and migration ledger immediately before the data-only migration 008.
  db.prepare('UPDATE songs SET data=? WHERE user_id=?').run(JSON.stringify(legacySong), admin.id);
  db.prepare('INSERT INTO songs VALUES (?,?,?,NULL)').run(ordinary.id, song.id, JSON.stringify({ ...song, bpm: null, duration: 0 }));
  db.prepare('INSERT INTO users(id,email,name,role,created_at,revision) VALUES (?,?,?,?,?,?)').run('clean', 'clean@example.test', 'Fixture', 'user', '2026-10-23', 5);
  db.prepare('INSERT INTO songs VALUES (?,?,?,NULL)').run('clean', song.id, JSON.stringify(song));
  db.prepare("DELETE FROM schema_migrations WHERE name='008-remove-song-timing.sql'").run();
  const expected = readWorkspace(db, admin.id);
  const assets = db.prepare('SELECT * FROM audio_assets').all();
  const links = db.prepare('SELECT * FROM song_audio').all();
  const revisions = db.prepare('SELECT id,revision FROM users ORDER BY id').all();
  const expectedRevisions = revisions.map(row => ({ ...row, revision: row.revision + (row.id === 'clean' ? 0 : 1) }));
  const upgraded = openDatabase(backend.filename); upgraded.close();
  for (const row of db.prepare('SELECT data FROM songs').all()) assert.deepEqual(JSON.parse(row.data), song);
  assert.deepEqual(readWorkspace(db, admin.id), expected);
  assert.deepEqual(db.prepare('SELECT * FROM audio_assets').all(), assets);
  assert.deepEqual(db.prepare('SELECT * FROM song_audio').all(), links);
  assert.deepEqual(db.prepare('SELECT id,revision FROM users ORDER BY id').all(), expectedRevisions);
  assert.equal((await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { title: 'Scheda obsoleta' } })).status, 412);
  const reopened = openDatabase(backend.filename); reopened.close();
  assert.deepEqual(db.prepare('SELECT id,revision FROM users ORDER BY id').all(), expectedRevisions);
});

test('writers and legacy v1/v2 restores discard song timing while preserving complete audio durations and bytes', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  const saved = () => readWorkspace(backend.db, backend.admin.id).songs[0];
  const assertClean = () => {
    for (const value of [saved(), JSON.parse(backend.db.prepare('SELECT data FROM songs WHERE user_id=?').get(backend.admin.id).data)]) {
      assert.equal(Object.hasOwn(value, 'bpm'), false); assert.equal(Object.hasOwn(value, 'duration'), false);
    }
  };
  assert.equal((await client.request('/songs', post(legacySong))).status, 200); assertClean();
  assert.equal((await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { bpm: 110, duration: 500, album: 'Album' } })).status, 200);
  assertClean(); assert.equal(saved().album, 'Album');
  const backup = (await client.request('/backup')).data;
  Object.assign(backup.workspace.songs[0], { bpm: 110, duration: 500 });
  assert.equal((await client.request('/restore', post(backup))).status, 200); assertClean();
  const bytes = wav(1.75);
  const uploaded = await fetch(`${backend.origin}/api/songs/${song.id}/audio/original`, { method: 'PUT', body: bytes,
    headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav', 'X-File-Name': 'voce.wav' } });
  assert.equal(uploaded.status, 200); client.etag = uploaded.headers.get('etag'); await uploaded.json();
  const expectedAudio = saved().audio;
  const archive = (await client.request('/backup/archive')).data;
  const previousLength = archive.readUInt32BE(8);
  const manifest = JSON.parse(archive.subarray(12, 12 + previousLength));
  Object.assign(manifest.workspace.songs[0], { bpm: '92', duration: 239 });
  const json = Buffer.from(JSON.stringify(manifest)), size = Buffer.alloc(4); size.writeUInt32BE(json.length);
  const legacyArchive = Buffer.concat([ARCHIVE_MAGIC, size, json, archive.subarray(12 + previousLength)]);
  const restored = await fetch(`${backend.origin}/api/restore/archive`, { method: 'POST', body: legacyArchive,
    headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'application/vnd.vocalsheet.backup' } });
  assert.equal(restored.status, 200); await restored.json(); assertClean();
  assert.deepEqual(saved().audio, expectedAudio); assert.equal(songDuration(saved()), 1.75);
  assert.deepEqual((await client.request(`/audio/${saved().audio.original.id}`)).data, bytes);
});
