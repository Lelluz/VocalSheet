import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase, readWorkspace } from '../server/db.mjs';
import { createInitialState } from '../src/data.js';
import { isWorkspace, normalizeWorkspace, normalizeLayout } from '../src/model.js';
import { ApiClient, WorkspaceSaver } from '../src/api-client.js';
import { testBackend, apiSession } from './helpers/database.mjs';
import { ARCHIVE_MAGIC } from '../server/audio-backups.mjs';

const song = { id: 'shared', title: 'Brano è 🌟', artist: 'Artista', lyrics: 'Testo' };
const legacy = () => ({ ...createInitialState(), settings: { fontSize: 22, font: 'serif', columns: 2, showNotes: false, theme: 'dark' },
  songs: [{ ...song, notes: 'Intro è 🌟', key: 'Re', bpm: '92', duration: 180 }],
  setlists: ['one', 'two'].map(id => ({ id, name: id, songIds: [song.id], pitchOffsets: { shared: 1 } })) });
const patch = body => ({ method: 'PATCH', body });
const post = body => ({ method: 'POST', body });

test('legacy backup normalization copies layout and notes per setlist, strips key and is idempotent', () => {
  const old = legacy(), migrated = normalizeWorkspace(old);
  assert.ok(isWorkspace(migrated));
  assert.deepEqual(migrated.settings, { theme: 'dark' });
  assert.deepEqual(migrated.songs, [song]);
  for (const set of migrated.setlists) {
    assert.deepEqual(set.layout, normalizeLayout(old.settings));
    assert.deepEqual(set.liveNotes, { shared: 'Intro è 🌟' });
    assert.deepEqual(set.pitchOffsets, { shared: 1 });
  }
  migrated.setlists[0].liveNotes.shared = '';
  migrated.setlists[0].layout.fontSize = 14;
  assert.equal(migrated.setlists[1].layout.fontSize, 22);
  assert.equal(migrated.setlists[1].liveNotes.shared, 'Intro è 🌟');
  assert.deepEqual(normalizeWorkspace(normalizeWorkspace(migrated)), normalizeWorkspace(migrated));
  assert.equal(old.songs[0].key, 'Re');
  const explicit = legacy(); explicit.setlists[0].liveNotes = {};
  assert.equal(normalizeWorkspace(explicit).setlists[0].liveNotes, undefined);
  for (const liveNotes of [null, [], { ghost: 'note' }, { shared: 1 }, { shared: 'x'.repeat(4001) }]) {
    assert.equal(Boolean(isWorkspace({ ...migrated, setlists: [{ ...migrated.setlists[0], liveNotes }] })), false);
  }
  for (const layout of [null, [], { fontSize: 25 }, { theme: 'dark' }, { columns: 3 }, { showNotes: 'false' }]) {
    assert.equal(Boolean(isWorkspace({ ...migrated, setlists: [{ ...migrated.setlists[0], layout }] })), false);
  }
});

test('SQL migration preserves owners and existing pitch, copies settings/notes and removes obsolete JSON fields once', () => {
  const directory = mkdtempSync(join(tmpdir(), 'vocalsheet-preferences-'));
  const filename = join(directory, 'test.sqlite'); let db;
  try {
    db = new Database(filename);
    db.exec('PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
    const migrations = new URL('../server/migrations/', import.meta.url);
    for (const name of readdirSync(migrations).filter(name => /^00[1-6].*sql$/.test(name)).sort()) {
      db.exec(readFileSync(new URL(name, migrations), 'utf8'));
      db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(name, '2026-10-23');
    }
    for (const id of ['owner', 'other']) {
      db.prepare('INSERT INTO users(id,email,name,role,created_at,revision) VALUES (?,?,?,?,?,?)').run(id, `${id}@example.test`, id, 'user', '2026-10-23', 5);
      db.prepare('INSERT INTO songs VALUES (?,?,?,NULL)').run(id, song.id, JSON.stringify({ ...song, notes: id, key: 'Re' }));
      for (const set of legacy().setlists) {
        db.prepare('INSERT INTO setlists VALUES (?,?,?,?,?,?)').run(id, set.id, set.name, 'Descrizione', '2026-10-23', '2026-10-23');
        db.prepare('INSERT INTO setlist_items VALUES (?,?,?,?,?)').run(id, set.id, song.id, 0, -2);
      }
    }
    db.prepare('INSERT INTO user_settings VALUES (?,?)').run('owner', JSON.stringify({ settings: legacy().settings, activeSetId: 'two', selectedSongId: song.id }));
    db.close(); db = openDatabase(filename);
    const workspace = readWorkspace(db, 'owner');
    assert.equal(workspace.activeSetId, 'two'); assert.equal(workspace.selectedSongId, song.id);
    for (const id of ['owner', 'other']) for (const set of readWorkspace(db, id).setlists) {
      assert.deepEqual(set.layout, id === 'owner' ? normalizeLayout(legacy().settings) : normalizeLayout());
      assert.deepEqual(set.liveNotes, { shared: id }); assert.deepEqual(set.pitchOffsets, { shared: -2 });
    }
    for (const row of db.prepare('SELECT data FROM songs').all()) assert.deepEqual(JSON.parse(row.data), song);
    assert.deepEqual(JSON.parse(db.prepare('SELECT data FROM user_settings').get().data).settings, { theme: 'dark' });
    assert.equal(db.prepare('SELECT revision FROM users WHERE id=?').get('owner').revision, 6);
    db.close(); db = openDatabase(filename);
    assert.deepEqual(readWorkspace(db, 'owner'), workspace);
    assert.equal(db.prepare('SELECT revision FROM users WHERE id=?').get('owner').revision, 6);
  } finally { db?.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('setlist layout and notes use scoped revisions, survive saver/backup and clear on removal', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const client = apiSession(backend.origin), other = apiSession(backend.origin);
  await client.login(); await client.request('/workspace'); await other.login('user@example.test'); await other.request('/workspace');
  await client.request('/songs', post({ ...song, key: 'Re', notes: 'Do not store' }));
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).songs[0], { ...song, cover: '/covers/fallback.svg' });
  for (const set of legacy().setlists) await client.request('/setlists', post(set));
  const path = '/setlists/one/items/shared';
  assert.equal((await other.request(path, patch({ notes: 'rubato' }))).status, 404);
  assert.equal((await client.request(path, { ...patch({ notes: 'no' }), headers: { 'X-CSRF-Token': '' } })).status, 403);
  assert.equal((await client.request(path, { ...patch({ notes: 'no' }), headers: { Origin: 'https://evil.example' } })).status, 403);
  for (const notes of [null, false, 4, 'x'.repeat(4001)]) assert.equal((await client.request(path, patch({ notes }))).status, 400);
  assert.equal((await other.request('/setlists/one', patch({ layout: normalizeLayout() }))).status, 404);
  const stale = client.etag;
  assert.equal((await client.request(path, patch({ notes: 'Prima serata è 🌟', pitchSemitones: 2 }))).status, 200);
  assert.equal((await client.request(path, { ...patch({ notes: 'obsoleto' }), headers: { 'If-Match': stale } })).status, 412);
  assert.equal((await client.request('/settings', patch({ settings: { fontSize: 24 } }))).status, 400);
  const api = new ApiClient();
  api.request = async (path, options) => {
    const response = await client.request(path, options);
    assert.equal(response.status, 200); return response.data;
  };
  const saver = new WorkspaceSaver(api, readWorkspace(backend.db, backend.admin.id));
  const target = structuredClone(saver.confirmed);
  target.setlists[0].layout = { fontSize: 24, font: 'serif', columns: 2, showNotes: false };
  target.setlists[0].liveNotes.shared = 'Solo prima serata';
  await saver.save(target);
  let workspace = readWorkspace(backend.db, backend.admin.id);
  assert.equal(workspace.setlists[1].liveNotes, undefined);
  assert.deepEqual(workspace.setlists[1].layout, normalizeLayout());
  assert.deepEqual(workspace.setlists[0].pitchOffsets, { shared: 2 });
  const copy = { ...structuredClone(workspace.setlists[0]), id: 'copy' };
  assert.equal((await client.request('/setlists', post(copy))).status, 200);
  await client.request('/setlists/copy/items/shared', patch({ notes: 'Copia diversa' }));
  await client.request('/setlists/one/items', { method: 'PUT', body: { songIds: [song.id] } });
  workspace = readWorkspace(backend.db, backend.admin.id);
  const archive = (await client.request('/backup/archive')).data;
  const response = await fetch(`${backend.origin}/api/restore/archive`, { method: 'POST', body: archive,
    headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'application/vnd.vocalsheet.backup' } });
  assert.equal(response.status, 200); client.etag = response.headers.get('etag'); await response.json();
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id), workspace);
  const backup = (await client.request('/backup')).data;
  assert.equal((await client.request('/restore', post(backup))).status, 200);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id), workspace);
  await client.request('/setlists/one/items', { method: 'PUT', body: { songIds: [] } });
  await client.request('/setlists/one/items', { method: 'PUT', body: { songIds: [song.id] } });
  assert.equal(readWorkspace(backend.db, backend.admin.id).setlists[0].liveNotes, undefined);
  await client.request('/setlists/copy/items/shared', patch({ notes: '' }));
  assert.equal(readWorkspace(backend.db, backend.admin.id).setlists[2].liveNotes, undefined);
  // Both older portable formats migrate before persistence, never resurrecting key.
  const old = { format: backup.format, version: 1, workspace: legacy(), attachments: [] };
  assert.equal((await client.request('/restore', post(old))).status, 200);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).setlists[0].liveNotes, { shared: 'Intro è 🌟' });
  const manifest = Buffer.from(JSON.stringify({ ...old, version: 2, audio: [] }));
  const size = Buffer.alloc(4); size.writeUInt32BE(manifest.length);
  const restored = await fetch(`${backend.origin}/api/restore/archive`, { method: 'POST', body: Buffer.concat([ARCHIVE_MAGIC, size, manifest]),
    headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'application/vnd.vocalsheet.backup' } });
  assert.equal(restored.status, 200); await restored.json();
  assert.equal(readWorkspace(backend.db, backend.admin.id).songs[0].key, undefined);
  assert.deepEqual(readWorkspace(backend.db, backend.admin.id).setlists[0].layout, normalizeLayout(old.workspace.settings));
});
