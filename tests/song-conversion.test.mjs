import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { apiSession, png, testBackend } from './helpers/database.mjs';
import { wav } from './helpers/audio.mjs';
import { openDatabase, readWorkspace, saveSetlist, saveSettings } from '../server/db.mjs';
import { storeCover, validateImage } from '../server/covers.mjs';
import { createAudioStorage } from '../server/audio-storage.mjs';
import { verifyStoredAudio } from '../server/media-snapshots.mjs';
import { convertBackup, isDatabaseBackup, isStoredSong, newSongId, songIdMap } from '../src/model.js';

const post = body => ({ method: 'POST', body });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const migration = '009-local-song-ids.sql';
const local = { id: 'abc-73', title: 'Rive', artist: 'Noi', lyrics: '', source: 'custom' };
const origin = { source: 'lrclib', externalId: '37' };
const catalog = { title: 'Un concerto', artist: 'Insieme', album: 'Teatro', duration: 123 };
const edited = { ...local, id: 'song-73', album: 'Mio', lyrics: '\n  Lungo il fiume 🪶 海 \r\n\r\n  Ancora  \n',
  copyright: '© Livia · testo personale', lyricsOrigin: origin, trackId: 73, partial: true,
  deezer: { ...catalog, id: 21 }, youtubeMusic: { ...catalog, id: 'catalog-123' } };
const missing = { ...local, id: 'vuoto', trackId: 36, copyright: 'Credito senza testo' };
const sources = ['lrclib', 'better-lyrics', 'qq', 'kugou'].map(source => ({
  ...local, id: newSongId(), lyrics: 'Luce', lyricsOrigin: { source, externalId: null },
}));
const library = [local, edited, ...sources, missing];
const layout = { columns: 2, fontSize: 21, font: 'serif', showNotes: true };
const sets = ['sera', 'giorno'].map((id, i) => ({
  id, name: id, description: 'Live', layout: { ...layout, columns: i + 1 },
  songIds: i ? [edited.id, local.id] : [missing.id, local.id, edited.id],
  liveNotes: { [edited.id]: '  Canta 🌟 ' + id }, pitchOffsets: { [edited.id]: i ? -12 : 4 },
}));
const prefs = { activeSetId: 'giorno', selectedSongId: edited.id, settings: { theme: 'dark' } };
const workspace = { version: 1, ...prefs, songs: library, setlists: sets };
const backup = { format: 'vocalsheet-database-backup', version: 1, attachments: [], workspace };

function checkWorkspace(actual, previous) {
  const [unmodified, changed, ...others] = actual.songs;
  const empty = others.at(-1);
  assert.match(changed.id, /^song-[a-f0-9-]{36}$/);
  assert.match(empty.id, /^song-[a-f0-9-]{36}$/);
  assert.notEqual(changed.id, empty.id);
  assert.deepEqual(unmodified, previous.songs[0]);
  assert.ok(actual.songs.every(isStoredSong));
  const expected = structuredClone(previous);
  const rename = id => id === edited.id ? changed.id : id === missing.id ? empty.id : id;
  expected.selectedSongId = changed.id;
  for (const song of expected.songs) {
    song.id = rename(song.id);
    for (const key of ['trackId', 'lyricsPath', 'partial']) delete song[key];
  }
  for (const set of expected.setlists) {
    set.songIds = set.songIds.map(rename);
    set.liveNotes = { [changed.id]: set.liveNotes[edited.id] };
    set.pitchOffsets = { [changed.id]: set.pitchOffsets[edited.id] };
  }
  assert.deepEqual(actual, expected);
  return changed;
}

test('ID indipendenti, collisioni con brani e lavori orfani, seconda conversione stabile', () => {
  const reserved = newSongId(), free = newSongId(), next = newSongId();
  const candidates = [sources[3].id, reserved, free, free, next];
  const changes = songIdMap([...library, { ...edited, id: newSongId() }], [reserved], () => candidates.shift());
  assert.deepEqual([...changes], [[edited.id, free], [missing.id, next]]);
  assert.throws(() => songIdMap(library, [], () => local.id));
  const result = convertBackup(backup);
  checkWorkspace(result.workspace, workspace);
  assert.deepEqual(convertBackup(result), result);
  assert.equal(edited.id, 'song-73');
});

async function fixture(t) {
  const b = await testBackend();
  t.after(() => b.close());
  const client = apiSession(b.origin);
  await client.login();
  await client.request('/workspace');
  const second = apiSession(b.origin);
  await second.login('user@example.test');
  await second.request('/workspace');
  return { ...b, client, second };
}

function snapshot(db) {
  return Object.fromEntries(['users', 'songs', 'covers', 'audio_assets', 'song_audio', 'setlists', 'setlist_items',
    'user_settings', 'audio_jobs', 'media_pins', 'schema_migrations'].map(table =>
    [table, db.prepare('SELECT rowid,* FROM ' + table + ' ORDER BY rowid').all()]));
}

function seed(b) {
  const { db, storage } = b;
  assert.ok(db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(migration));
  assert.deepEqual(readWorkspace(db, b.admin.id).songs, []);
  // Schema 008 and 009 have identical persistent tables.
  db.prepare('DELETE FROM schema_migrations WHERE name=?').run(migration);
  db.exec("INSERT INTO users (id,name,email,role,revision,created_at) VALUES ('clean','A','a@example.test','user',7,'2026-01-01')");
  const insert = db.prepare('INSERT INTO songs VALUES (?,?,?,?)');
  for (const song of [local, ...sources]) insert.run('clean', song.id, JSON.stringify(song), null);
  for (const owner of [b.admin.id, b.ordinary.id]) {
    const cover = storeCover(db, owner, validateImage(png, 'image/png'));
    for (const song of library) insert.run(owner, song.id, JSON.stringify(song), song === edited ? cover : null);
    for (const set of sets) saveSetlist(db, owner, set);
    saveSettings(db, owner, workspace);
    for (const [role, duration] of [['original', 1], ['instrumental', 2]]) {
      const key = randomUUID(), bytes = wav(duration);
      writeFileSync(storage.filePath(key), bytes);
      db.prepare("INSERT INTO audio_assets VALUES (?,?,?,?,'audio/wav',?,?,?,'upload','2026-12-01',NULL)")
        .run(owner, role, key, role + '.wav', bytes.length, hash(bytes), duration);
      db.prepare('INSERT INTO song_audio VALUES (?,?,?,?)').run(owner, edited.id, role, role);
    }
    const audio = readWorkspace(db, owner).songs[1].audio;
    const session = db.prepare('SELECT token_hash FROM sessions WHERE user_id=?').pluck().get(owner);
    const draft = db.prepare("SELECT storage_key FROM audio_assets WHERE user_id=? AND id='instrumental'").get(owner);
    for (const state of ['processing', 'saved', 'expired', 'ready']) {
      const source = { songId: edited.id, assetId: audio.original.id, title: 'Titolo storico', hash: audio.original.hash };
      db.prepare("INSERT INTO audio_jobs (user_id,id,source,state,session_hash,delegate_hash,origin,created,updated,accept_until,expires,draft_until,storage_key,saved_asset,received,last_hash) VALUES (?,?,?,?,?,'b','',1,?,3,?,?,?,?,?,?)")
        .run(owner, randomUUID(), JSON.stringify(source), state, session, Date.now(), state === 'expired' ? 0 : Date.now() + 600000,
          Date.now() + 600000, ['ready', 'saved'].includes(state) ? draft.storage_key : null,
          state === 'saved' ? JSON.stringify(audio.instrumental) : null, audio.instrumental.size, audio.instrumental.hash);
    }
  }
}

test('009 su due proprietari, ripristino a freddo, rollback, revisione e riapertura senza rete', async t => {
  const b = await fixture(t);
  const { db, client, admin, ordinary, directory } = b;
  seed(b);
  const before = snapshot(db);
  const previous = [admin, ordinary].map(({ id }) => readWorkspace(db, id));
  const recovery = join(directory, 'recovery.sqlite');
  await db.backup(recovery);
  cpSync(b.storage.root, recovery + '.media', { recursive: true });
  const target = join(directory, 'restore.sqlite');
  cpSync(recovery, target);
  cpSync(recovery + '.media', target + '.media', { recursive: true });
  const dictionary = join(directory, 'terms.txt');
  writeFileSync(dictionary, 'LIVIA\nfiume\ntrackId\n');
  const inspect = () => {
    const result = spawnSync(process.execPath, ['server/inspect-conversion.mjs', target, target + '.media', dictionary], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /livia|fiume|trackId|example\.test/i);
    return JSON.parse(result.stdout);
  };
  const report = inspect();
  assert.equal(report.covers, 2);
  assert.equal(report.audio, 4);
  assert.equal(report.matches.filter(item => item.field === 'metadata').length, 4);
  const copy = new Database(target, { readonly: true });
  try {
    assert.deepEqual(snapshot(copy), before);
    const media = createAudioStorage(target + '.media');
    media.bind(copy);
    for (const asset of before.audio_assets) await verifyStoredAudio(asset, media.filePath(asset.storage_key), media.limits);
  } finally { copy.close(); }
  openDatabase(target).close();
  assert.deepEqual(inspect().matches, report.matches.filter(item => item.field !== 'metadata'));
  db.exec("CREATE TRIGGER stop_audio BEFORE UPDATE ON song_audio BEGIN SELECT RAISE(ABORT,'simulazione'); END");
  assert.throws(() => openDatabase(b.filename), /simulazione/);
  assert.deepEqual(snapshot(db), before);
  db.exec('DROP TRIGGER stop_audio');
  openDatabase(b.filename).close();
  const after = snapshot(db);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  assert.deepEqual(after.users, before.users.map(user => ({ ...user, revision: user.revision + (user.id === 'clean' ? 0 : 1) })));
  for (const table of ['covers', 'audio_assets', 'setlists', 'media_pins']) assert.deepEqual(after[table], before[table]);
  for (const row of after.audio_assets) assert.equal(hash(readFileSync(b.storage.filePath(row.storage_key))), row.hash);
  assert.deepEqual(after.songs.filter(row => row.user_id === 'clean'), before.songs.filter(row => row.user_id === 'clean'));
  assert.deepEqual(after.songs.map(row => row.rowid), before.songs.map(row => row.rowid));
  for (const row of after.songs) {
    const data = JSON.parse(row.data);
    assert.ok(isStoredSong(data));
    assert.equal(data.id, row.id);
  }
  const ids = new Map();
  for (const [i, owner] of [admin.id, ordinary.id].entries()) {
    const converted = readWorkspace(db, owner);
    ids.set(owner, checkWorkspace(converted, previous[i]).id);
    assert.equal(converted.songs[1].lyrics, edited.lyrics);
    assert.deepEqual(converted.songs[1].lyricsOrigin, origin);
    assert.equal(converted.songs.at(-1).lyricsOrigin, undefined);
  }
  assert.notEqual(ids.get(admin.id), ids.get(ordinary.id));
  assert.deepEqual(after.audio_jobs, before.audio_jobs.map(row => ({ ...row,
    source: JSON.stringify({ ...JSON.parse(row.source), songId: ids.get(row.user_id) }) })));
  assert.deepEqual(after.song_audio, before.song_audio.map(row => ({ ...row, song_id: ids.get(row.user_id) })));
  openDatabase(b.filename).close();
  assert.deepEqual(snapshot(db), after);
  assert.equal((await client.request('/songs/' + edited.id, { method: 'PATCH', body: { lyrics: 'Copia vecchia' } })).status, 412);
  assert.deepEqual(snapshot(db), after);
  db.prepare('DELETE FROM schema_migrations WHERE name=?').run(migration);
  openDatabase(b.filename).close();
  const repeated = snapshot(db);
  assert.deepEqual({ ...repeated, schema_migrations: after.schema_migrations }, after);
  assert.equal(repeated.schema_migrations.at(-1).name, migration);
});

test('009 rifiuta una selezione orfana prima che la lettura possa normalizzarla', async t => {
  const b = await fixture(t);
  seed(b);
  b.db.prepare("UPDATE user_settings SET data=json_set(data,'$.selectedSongId','ghost') WHERE user_id=?").run(b.admin.id);
  const before = snapshot(b.db);
  assert.throws(() => openDatabase(b.filename), /Selezione/);
  assert.deepEqual(snapshot(b.db), before);
});

test('JSON v1 storico e di emergenza, controlli prima della conversione e nuovo export', async t => {
  const { client, db, admin } = await fixture(t);
  const expected = structuredClone(workspace);
  for (const song of expected.songs) song.cover = '/covers/fallback.svg';
  const restored = await client.request('/restore', post(backup));
  assert.equal(restored.status, 200);
  checkWorkspace(restored.data.workspace, expected);
  const clean = (await client.request('/backup')).data;
  assert.deepEqual(clean.workspace, restored.data.workspace);
  assert.deepEqual(convertBackup(clean), clean);
  const version = client.etag;
  for (const damage of [
    value => value.songs.push(edited),
    value => value.setlists.push(sets[0]),
    value => value.setlists[0].songIds.push(edited.id),
    value => value.setlists[0].pitchOffsets.ghost = 3,
    value => value.setlists[0].liveNotes[missing.id] = 123,
    value => value.selectedSongId = 'assente',
    value => value.activeSetId = 'assente',
    value => value.songs[1].owner = 'account',
    value => value.songs[1].audio = 1,
    value => value.songs[1].trackId = -1,
    value => value.songs[1].lyricsPath = '/test/x/%2f',
    value => value.songs[1].lyricsPath = '/other/Noi/Rive',
    value => value.songs[1].source = 'unknown',
    value => value.songs[1].shareUrl = 'https://example.test/path/Noi/Rive',
    value => value.songs[1].partial = 1,
    value => value.songs[1].lyricsOrigin.externalId = '07',
    value => value.songs[1].cover = '/api/covers/missing',
    value => delete value.songs[1].lyrics,
    value => value.songs[1].lyrics = 'è'.repeat(500000),
    value => value.setlists[0] = null,
  ]) {
    const broken = structuredClone(backup);
    damage(broken.workspace);
    assert.equal(isDatabaseBackup(broken), false);
    assert.equal((await client.request('/restore', post(broken))).status, 400);
    assert.equal(client.etag, version);
    assert.deepEqual(readWorkspace(db, admin.id), clean.workspace);
  }
  const emergency = { ...backup, incomplete: true,
    pendingAudio: [{ songId: edited.id, role: 'original', state: 'temporary-not-included', name: 'prova.wav', size: 12 }],
    excludedAudio: [{ songId: missing.id, role: 'instrumental', state: 'confirmed-not-included', name: 'base.wav',
      size: wav().length, hash: hash(wav()), id: 'asset', source: 'upload', mime: 'audio/wav', duration: 1, createdAt: '2026-01-02' }] };
  const converted = convertBackup(emergency);
  assert.equal(converted.pendingAudio[0].songId, converted.workspace.selectedSongId);
  assert.equal(converted.excludedAudio[0].songId, converted.workspace.songs.at(-1).id);
  assert.deepEqual(convertBackup(converted), converted);
  assert.equal((await client.request('/restore', post(emergency))).status, 200);
  emergency.pendingAudio[0].songId = 'ghost';
  assert.equal(isDatabaseBackup(emergency), false);
  await client.login('user@example.test'); await client.request('/workspace');
  assert.deepEqual((await client.request('/restore', post(clean))).data.workspace, clean.workspace);
});

function unpack(bytes) {
  const end = 12 + bytes.readUInt32BE(8);
  return { manifest: JSON.parse(bytes.subarray(12, end)), payload: bytes.subarray(end) };
}

test('archivio v2 storico, integrità prima del commit e ripristino tra account', async t => {
  const b = await fixture(t);
  const { db, origin, admin, ordinary, second: client, storage } = b;
  seed(b);
  openDatabase(b.filename).close();
  const archive = (await b.client.request('/backup/archive')).data;
  const { manifest, payload } = unpack(archive);
  assert.equal(manifest.version, 2);
  assert.deepEqual(Object.keys(manifest).sort(), ['attachments', 'audio', 'format', 'version', 'workspace']);
  assert.ok(manifest.workspace.songs.every(isStoredSong));
  assert.equal(manifest.audio.length, 2);
  const previous = structuredClone(manifest.workspace);
  const historical = structuredClone(manifest);
  const old = historical.workspace;
  Object.assign(old.songs[1], edited);
  Object.assign(old.songs.at(-1), missing);
  Object.assign(old, prefs, { setlists: sets });
  const pack = data => {
    const json = Buffer.from(JSON.stringify(data)), header = Buffer.from(archive.subarray(0, 12));
    header.writeUInt32BE(json.length, 8);
    return Buffer.concat([header, json, payload]);
  };
  await client.request('/workspace');
  const restore = async bytes => {
    const response = await fetch(origin + '/api/restore/archive', { method: 'POST', body: bytes,
      headers: { Cookie: client.cookie, Origin: origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag,
        'Content-Type': 'application/vnd.vocalsheet.backup' } });
    if (response.ok) client.etag = response.headers.get('etag');
    await response.body.cancel();
    return response.status;
  };
  const before = snapshot(db);
  for (const damage of [
    value => value.workspace.songs[1].audio.original.hash = '1'.repeat(64),
    value => value.workspace.songs[1].audio.instrumental.id = 'missing',
    value => value.workspace.songs[1].audio.original.owner = 'x',
    value => value.workspace.setlists[0].liveNotes.invalid = 'nota',
    value => value.workspace.setlists[0].songIds.pop(),
    value => value.audio.push(value.audio[0]),
    value => value.audio[0].duration++,
    value => value.audio[0].size++,
    value => value.audio[0].mime = 'audio/mpeg',
    value => value.attachments[0].hash = '0'.repeat(64),
    value => value.attachments[0].base64 = 'AAAA',
    value => value.attachments = [],
  ]) {
    const broken = structuredClone(historical);
    damage(broken);
    assert.equal(await restore(pack(broken)), 400);
  }
  const bytes = pack(historical), corrupt = Buffer.from(bytes);
  corrupt[corrupt.length - 1] ^= 1;
  const oversized = Buffer.from(bytes.subarray(0, 12));
  oversized.writeUInt32BE(100 * 1024 * 1024 + 1, 8);
  for (const invalid of [oversized, corrupt, bytes.subarray(0, -1), Buffer.concat([bytes, Buffer.of(0)])]) {
    assert.equal(await restore(invalid), 400);
  }
  const quota = storage.limits.quota;
  storage.limits.quota = payload.length - 1;
  assert.equal(await restore(bytes), 400);
  storage.limits.quota = quota;
  assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
  db.exec("CREATE TRIGGER stop_restore BEFORE INSERT ON song_audio BEGIN SELECT RAISE(ABORT,'simulazione'); END");
  assert.equal(await restore(bytes), 500);
  db.exec('DROP TRIGGER stop_restore');
  assert.deepEqual(snapshot(db), before);
  assert.equal(await restore(bytes), 200);
  const restored = readWorkspace(db, ordinary.id);
  const changed = checkWorkspace(restored, old);
  assert.deepEqual((await client.request(changed.cover.slice(4))).data, png);
  for (const [role, duration] of [['original', 1], ['instrumental', 2]]) {
    assert.deepEqual((await client.request('/audio/' + changed.audio[role].id)).data, wav(duration));
  }
  assert.deepEqual(readWorkspace(db, admin.id), previous);
  const clean = (await client.request('/backup/archive')).data;
  assert.deepEqual(unpack(clean), { manifest: { ...manifest, workspace: restored }, payload });
  assert.equal(await restore(clean), 200);
  assert.deepEqual(readWorkspace(db, ordinary.id), restored);
});
