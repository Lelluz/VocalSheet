import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { testBackend, apiSession } from './helpers/database.mjs';
import { openDatabase, readWorkspace } from '../server/db.mjs';
import { createInitialState } from '../src/data.js';
import { isWorkspace, normalizeWorkspace } from '../src/model.js';
import { ApiClient, WorkspaceSaver } from '../src/api-client.js';
import { wav } from './helpers/audio.mjs';

const song = { id: 'pitch-song', title: 'Tonalità è 🌟', artist: 'Prova', lyrics: 'Testo invariato', key: 'Re' };
const post = body => ({ method: 'POST', body });

test('pitch validation rejects malformed maps and canonicalizes valid zeros while accepting old workspaces', () => {
  const workspace = normalizeWorkspace({ ...createInitialState(), songs: [song], setlists: [{ id: 'set', name: 'Prova', songIds: [song.id] }] });
  assert.ok(isWorkspace(workspace));
  for (const pitchOffsets of [null, [], '1', { ghost: 1 }, { [song.id]: 13 }, { [song.id]: -13 }, { [song.id]: 1.5 }, { [song.id]: '2' }, { [song.id]: NaN }, { [song.id]: true }]) {
    assert.equal(Boolean(isWorkspace({ ...workspace, setlists: [{ ...workspace.setlists[0], pitchOffsets }] })), false);
  }
  for (const pitch of [-12, -2, 0, 2, 12]) {
    const value = { ...workspace, setlists: [{ ...workspace.setlists[0], pitchOffsets: { [song.id]: pitch } }] };
    assert.ok(isWorkspace(value));
    assert.deepEqual(normalizeWorkspace(value).setlists[0].pitchOffsets, pitch ? { [song.id]: pitch } : undefined);
  }
});

test('migration adds zero pitch to an existing association and enforces integer bounds in SQLite', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vocalsheet-pitch-migration-'));
  const file = join(directory, 'test.sqlite'); let db;
  try {
    db = new Database(file);
    db.exec(readFileSync(new URL('../server/migrations/001-initial.sql', import.meta.url), 'utf8'));
    db.exec("CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL); INSERT INTO schema_migrations VALUES ('001-initial.sql','2026-10-23');");
    db.prepare('INSERT INTO users(id,email,name,role,created_at) VALUES (?,?,?,?,?)').run('user', 'u@example.test', 'Prova', 'user', '2026-10-23');
    db.prepare('INSERT INTO songs VALUES (?,?,?,?)').run('user', song.id, JSON.stringify(song), null);
    db.prepare('INSERT INTO setlists VALUES (?,?,?,?,?,?)').run('user', 'set', 'Concerto', '', '2026-10-23', '2026-10-23');
    db.prepare('INSERT INTO setlist_items VALUES (?,?,?,?)').run('user', 'set', song.id, 0);
    db.close(); db = openDatabase(file);
    assert.equal(db.prepare('SELECT pitch_semitones FROM setlist_items').get().pitch_semitones, 0);
    for (const value of [13, -13, 1.5, 'bad']) assert.throws(() => db.prepare('UPDATE setlist_items SET pitch_semitones=?').run(value));
    assert.deepEqual(readWorkspace(db, 'user').setlists[0].songIds, [song.id]);
  } finally { db?.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('pitch API isolates owners, preserves offsets across operations and round-trips v2/v1 backups', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const client = apiSession(backend.origin), other = apiSession(backend.origin);
  await client.login(); await client.request('/workspace');
  await other.login('user@example.test'); await other.request('/workspace');
  await client.request('/songs', post(song));
  await client.request('/songs', post({ ...song, id: 'second' }));
  const one = { id: 'one', name: 'Concerto', songIds: [song.id, 'second'], pitchOffsets: { [song.id]: -2 } };
  assert.equal((await client.request('/setlists', post(one))).status, 200);
  assert.equal((await client.request('/setlists', post({ ...one, id: 'two', pitchOffsets: { [song.id]: 1 } }))).status, 200);
  assert.equal((await client.request('/setlists/one', { method: 'PATCH', body: { pitchOffsets: { ghost: 1 } } })).status, 400);
  const path = `/setlists/one/items/${song.id}`;
  const patch = pitchSemitones => ({ method: 'PATCH', body: { pitchSemitones } });
  assert.equal((await other.request(path, patch(4))).status, 404);
  for (const body of [{ pitchSemitones: 13 }, { pitchSemitones: '2' }, { pitchSemitones: .5 }, { pitchSemitones: 1, extra: 1 }, {}]) {
    assert.equal((await client.request(path, { method: 'PATCH', body })).status, 400);
  }
  assert.equal((await client.request(path, { ...patch(-4), headers: { 'X-CSRF-Token': '' } })).status, 403);
  assert.equal((await client.request(path, { ...patch(-4), headers: { Origin: 'https://evil.example' } })).status, 403);
  const stale = client.etag;
  assert.equal((await client.request(path, patch(-4))).status, 200);
  assert.equal((await client.request(path, { ...patch(3), headers: { 'If-Match': stale } })).status, 412);
  await client.request('/setlists/one/items', { method: 'PUT', body: { songIds: ['second', song.id] } });
  await client.request('/setlists/one', { method: 'PATCH', body: { name: 'Rinominata', description: 'Dettagli' } });
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).setlists.map(set => set.pitchOffsets), [{ [song.id]: -4 }, { [song.id]: 1 }]);
  // The complete archive has no extra audio for transposition.
  const raw = async (target, bytes, mime) => {
    const response = await fetch(backend.origin + '/api' + target, { method: target.startsWith('/songs/') ? 'PUT' : 'POST', body: bytes,
      headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': mime, 'X-File-Name': 'fixture.wav' } });
    if (response.headers.get('etag')) client.etag = response.headers.get('etag');
    return response;
  };
  assert.equal((await raw(`/songs/${song.id}/audio/original`, wav(), 'audio/wav')).status, 200);
  assert.equal(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets[song.id], -4);
  const archive = (await client.request('/backup/archive')).data;
  const expected = readWorkspace(backend.db, backend.admin.id);
  assert.equal((await raw('/restore/archive', archive, 'application/vnd.vocalsheet.backup')).status, 200);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id), expected);
  assert.equal(backend.db.prepare('SELECT count(*) AS n FROM audio_assets WHERE user_id=?').get(backend.admin.id).n, 1);
  await client.request(`/songs/${song.id}/audio/original`, { method: 'DELETE' });
  const backup = (await client.request('/backup')).data;
  assert.equal(backup.workspace.setlists[0].pitchOffsets[song.id], -4);
  const bad = structuredClone(backup); bad.workspace.setlists[0].pitchOffsets.ghost = 2;
  assert.equal((await client.request('/restore', post(bad))).status, 400);
  assert.equal((await client.request('/restore', post(backup))).status, 200);
  await client.request('/setlists/one/items', { method: 'PUT', body: { songIds: ['second'] } });
  assert.equal((await client.request(path, patch(2))).status, 404);
  await client.request('/setlists/one/items', { method: 'PUT', body: { songIds: [song.id, 'second'] } });
  assert.equal(readWorkspace(backend.db, backend.admin.id).setlists[0].pitchOffsets, undefined);
  for (const set of backup.workspace.setlists) delete set.pitchOffsets;
  assert.equal((await client.request('/restore', post(backup))).status, 200);
  assert.ok(readWorkspace(backend.db, backend.admin.id).setlists.every(set => set.pitchOffsets === undefined));
  await client.request('/setlists/two/items/' + song.id, patch(12));
  await client.request('/songs/' + song.id, { method: 'DELETE' });
  assert.ok(readWorkspace(backend.db, backend.admin.id).setlists.every(set => set.pitchOffsets === undefined));
  for (const id of ['constructor', '__proto__']) await client.request('/songs', post({ ...song, id }));
  assert.equal((await client.request('/setlists', post({ id: 'prototype', name: 'ID validi', songIds: ['constructor', '__proto__'], pitchOffsets: {} }))).status, 200);
  assert.equal((await client.request('/setlists/prototype/items/__proto__', patch(2))).status, 200);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).setlists.at(-1).pitchOffsets, { ['__proto__']: 2 });
});

test('WorkspaceSaver serializes pitch operations, retains partial commits and stops on conflicts', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', post(song));
  await client.request('/setlists', post({ id: 'set', name: 'Prova', songIds: [song.id] }));
  const api = new ApiClient(); api.etag = client.etag;
  const calls = [];
  api.request = async (path, options) => {
    calls.push(path);
    const response = await client.request(path, options);
    if (response.status !== 200) throw Object.assign(new Error('Conflitto'), { status: response.status });
    api.etag = client.etag; return response.data;
  };
  const saver = new WorkspaceSaver(api, readWorkspace(backend.db, backend.admin.id));
  const target = structuredClone(saver.confirmed);
  target.setlists[0].name = 'Concerto'; target.setlists[0].pitchOffsets = { [song.id]: -2 };
  const newer = structuredClone(target); newer.setlists[0].pitchOffsets[song.id] = 3;
  await Promise.all([saver.save(target), saver.save(newer)]);
  assert.equal(saver.confirmed.setlists[0].pitchOffsets[song.id], 3);
  assert.deepEqual(calls, ['/setlists/set', `/setlists/set/items/${song.id}`, `/setlists/set/items/${song.id}`]);
  const stale = client.etag;
  await client.request('/setlists/set', { method: 'PATCH', body: { description: 'Altra scheda' } }); client.etag = stale;
  const failed = structuredClone(newer); failed.setlists[0].pitchOffsets[song.id] = 4;
  await assert.rejects(saver.save(failed), error => error.status === 412);
  assert.equal(saver.confirmed.setlists[0].pitchOffsets[song.id], 3);
  assert.equal(failed.setlists[0].pitchOffsets[song.id], 4);
});
