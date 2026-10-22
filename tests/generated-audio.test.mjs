import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { testBackend, apiSession } from './helpers/database.mjs';
import { wav, mp3 } from './helpers/audio.mjs';
import { readWorkspace } from '../server/db.mjs';
import { ARCHIVE_MAGIC } from '../server/audio-backups.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const post = body => ({ method: 'POST', body });
function generatedMp3(frames = 39) {
  const frame = Buffer.alloc(835); frame.set([255, 251, 208, 0]);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}
async function setup(t, options) {
  const backend = await testBackend(options); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', post({ id: 'song', title: 'Titolo', artist: 'Autore', lyrics: 'Parole' }));
  const raw = async (path, bytes, headers = {}, method = 'PUT', who = client) => {
    const response = await fetch(backend.origin + '/api' + path, { method, body: bytes, headers: { Cookie: who.cookie, Origin: backend.origin,
      'X-CSRF-Token': who.csrf, 'If-Match': who.etag, 'Content-Type': 'application/octet-stream', ...headers } });
    if (response.headers.get('etag')) who.etag = response.headers.get('etag');
    return response;
  };
  const upload = (role, bytes = wav()) => raw(`/songs/song/audio/${role}`, bytes, { 'Content-Type': 'audio/wav' });
  await upload('original'); await upload('instrumental');
  const source = readWorkspace(backend.db, backend.admin.id).songs[0].audio.original;
  const provenance = { model: 'mdx-karaoke', modelHash: 'bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4',
    profile: 'cpu-fp32-mp3-256k-v1', componentVersion: '0.3.0', sourceAssetId: source.id, sourceHash: source.hash };
  const begin = (bytes = generatedMp3(), metadata = provenance) => client.request('/songs/song/audio/generated', post({ size: bytes.length, hash: hash(bytes), provenance: metadata }));
  const stage = async (bytes = generatedMp3()) => {
    const response = await begin(bytes); assert.equal(response.status, 201);
    for (let start = 0; start < bytes.length; start += 65536) assert.equal((await raw(`/audio/generated/${response.data.id}/chunks/${start / 65536}`, bytes.subarray(start, start + 65536))).status, 200);
    return response.data.id;
  };
  const commit = id => client.request(`/audio/generated/${id}/commit`, post({}));
  return { ...backend, client, raw, upload, source, provenance, begin, stage, commit };
}

test('generated base commits atomically, keeps source and metadata; restores bytes/provenance without original or companion', async t => {
  const b = await setup(t); const before = readWorkspace(b.db, b.admin.id);
  const id = await b.stage(generatedMp3(100));
  assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  assert.equal((await b.commit(id)).status, 200);
  const saved = readWorkspace(b.db, b.admin.id), base = saved.songs[0].audio.instrumental;
  assert.deepEqual(base.provenance, b.provenance); assert.equal(base.source, 'generated');
  assert.deepEqual(saved.songs[0].audio.original, before.songs[0].audio.original);
  assert.equal(saved.songs[0].lyrics, 'Parole');
  assert.deepEqual((await b.client.request(`/audio/${base.id}`)).data, generatedMp3(100));
  assert.equal((await b.commit(id)).status, 404, 'A completed commit cannot be replayed');
  await b.client.request('/songs/song/audio/original', { method: 'DELETE' });
  const archive = (await b.client.request('/backup/archive')).data;
  const other = apiSession(b.origin); await other.login('user@example.test'); await other.request('/workspace');
  assert.equal((await b.raw('/restore/archive', archive, { 'Content-Type': 'application/vnd.vocalsheet.backup' }, 'POST', other)).status, 200);
  const restored = readWorkspace(b.db, b.ordinary.id).songs[0];
  assert.equal(restored.audio.original, undefined); assert.deepEqual(restored.audio.instrumental, base);
  assert.deepEqual((await other.request(`/audio/${base.id}`)).data, generatedMp3(100));
  const jsonLength = archive.readUInt32BE(8), manifest = JSON.parse(archive.subarray(12, 12 + jsonLength));
  manifest.audio[0].provenance.sourceHash = 'a'.repeat(64);
  const json = Buffer.from(JSON.stringify(manifest)), length = Buffer.alloc(4); length.writeUInt32BE(json.length);
  const mismatch = Buffer.concat([ARCHIVE_MAGIC, length, json, archive.subarray(12 + jsonLength)]);
  assert.equal((await b.raw('/restore/archive', mismatch, { 'Content-Type': 'application/vnd.vocalsheet.backup' }, 'POST', other)).status, 400);
  assert.deepEqual(readWorkspace(b.db, b.ordinary.id).songs[0], restored);
});

test('generated staging isolates users/sessions and enforces Origin, CSRF, source identity and bounded ordered chunks', async t => {
  const b = await setup(t), other = apiSession(b.origin); await other.login('user@example.test'); await other.request('/workspace');
  assert.equal((await other.request('/songs/song/audio/generated', post({}))).status, 404);
  for (const p of [{ ...b.provenance, sourceAssetId: 'missing' }, { ...b.provenance, sourceHash: 'a'.repeat(64) },
    { ...b.provenance, path: 'C:/secret' }, { ...b.provenance, componentVersion: 'secret' }, { ...b.provenance, model: 'other' }]) assert.ok([400, 409].includes((await b.begin(undefined, p)).status));
  const id = (await b.begin()).data.id;
  assert.equal((await b.raw(`/audio/generated/${id}/chunks/0`, generatedMp3(), {}, 'PUT', other)).status, 404);
  const sameUser = apiSession(b.origin); await sameUser.login(); await sameUser.request('/workspace');
  assert.equal((await b.raw(`/audio/generated/${id}/chunks/0`, generatedMp3(), {}, 'PUT', sameUser)).status, 404);
  for (const headers of [{ Origin: 'http://evil.test' }, { 'X-CSRF-Token': '' }]) assert.equal((await b.raw(`/audio/generated/${id}/chunks/0`, generatedMp3(), headers)).status, 403);
  assert.equal((await b.raw(`/audio/generated/${id}/chunks/1`, generatedMp3())).status, 400);
  assert.equal((await b.raw(`/audio/generated/${id}/chunks/0`, Buffer.alloc(65537))).status, 400);
  assert.equal((await b.commit(id)).status, 400);
  assert.equal((await b.raw(`/audio/generated/${id}/chunks/0`, generatedMp3())).status, 200);
  assert.equal((await b.raw(`/audio/generated/${id}/chunks/0`, generatedMp3())).status, 400);
  assert.equal((await b.client.request(`/audio/generated/${id}/commit`, post({ path: 'vietato' }))).status, 400);
  const fresh = (await b.begin()).data.id;
  assert.equal((await b.raw(`/audio/generated/${fresh}/chunks/0`, generatedMp3())).status, 200);
  assert.equal((await b.commit(fresh)).status, 200);
});

test('changed revision or source never replaces a base; source bytes are hashed independently at commit', async t => {
  const b = await setup(t), id = await b.stage();
  await b.client.request('/songs/song', { method: 'PATCH', body: { title: 'Altro titolo' } });
  const before = readWorkspace(b.db, b.admin.id);
  assert.equal((await b.commit(id)).status, 412); assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  await b.client.request(`/audio/generated/${id}`, { method: 'DELETE' });
  const second = await b.stage(); await b.upload('original', wav(0.8));
  assert.equal((await b.commit(second)).status, 412);
  assert.equal((await b.begin()).status, 409);
  await b.client.request(`/audio/generated/${second}`, { method: 'DELETE' });
  // Simulate media corruption without changing the immutable asset identity or the DB revision.
  const row = b.db.prepare('SELECT * FROM audio_assets WHERE id=?').get(b.source.id);
  writeFileSync(b.storage.filePath(row.storage_key), wav(0.7));
  // Restore only the source reference for this corruption case; never personal data.
  b.db.prepare("UPDATE song_audio SET asset_id=? WHERE user_id=? AND role='original'").run(b.source.id, b.admin.id);
  const third = await b.stage(), current = readWorkspace(b.db, b.admin.id);
  assert.equal((await b.commit(third)).status, 409); assert.deepEqual(readWorkspace(b.db, b.admin.id), current);
});

test('quota, invalid output/profile/hash and SQL rollback preserve the previous base and release staging/pins', async t => {
  const b = await setup(t), before = readWorkspace(b.db, b.admin.id);
  for (const bytes of [Buffer.from('fake MP3'), mp3(), generatedMp3(300)]) {
    const id = await b.stage(bytes), result = await b.commit(id);
    assert.equal(result.status, 400); assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  }
  const wrongHash = await b.client.request('/songs/song/audio/generated', post({ size: generatedMp3().length, hash: 'a'.repeat(64), provenance: b.provenance }));
  assert.equal(wrongHash.status, 201);
  assert.equal((await b.raw(`/audio/generated/${wrongHash.data.id}/chunks/0`, generatedMp3())).status, 200);
  assert.equal((await b.commit(wrongHash.data.id)).status, 400);
  const id = await b.stage();
  b.storage.limits.quota = 20000;
  assert.equal((await b.commit(id)).status, 413); assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  b.storage.limits.quota = 10737418240;
  const second = await b.stage();
  b.db.exec("CREATE TRIGGER reject_generated BEFORE UPDATE ON song_audio BEGIN SELECT RAISE(ABORT, 'fixture rollback'); END");
  assert.equal((await b.commit(second)).status, 500); assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  assert.deepEqual(readdirSync(join(b.storage.root, 'temporary')), []);
  assert.equal(b.db.prepare('SELECT count(*) AS n FROM media_pins').get().n, 0);
});

test('session revocation or revision changes during validation cannot commit a generated result', async t => {
  const b = await setup(t), before = readWorkspace(b.db, b.admin.id), receive = b.storage.receive;
  for (const revoke of [false, true]) {
    const id = await b.stage();
    b.storage.receive = async (...args) => {
      const asset = await receive(...args);
      if (revoke) b.db.prepare('DELETE FROM sessions WHERE user_id=?').run(b.admin.id);
      else b.db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(b.admin.id);
      return asset;
    };
    assert.equal((await b.commit(id)).status, revoke ? 401 : 412);
    assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
    b.storage.receive = receive; await b.client.request('/workspace');
  }
  assert.deepEqual(readdirSync(join(b.storage.root, 'temporary')), []);
});

test('generated commit enforces the full manifest budget and rolls back the association', async t => {
  const b = await setup(t), before = readWorkspace(b.db, b.admin.id), id = await b.stage();
  // Synthetic BLOBs only: exceed the manifest budget without creating personal media.
  const insert = b.db.prepare('INSERT INTO covers VALUES (?,?,zeroblob(?),?,?,?)');
  b.db.transaction(() => {
    for (let index = 0; index < 16; index++) insert.run(b.admin.id, `budget-${index}`, 5 * 1024 * 1024, 'image/png', 5 * 1024 * 1024, index.toString(16).repeat(64));
  })();
  const result = await b.commit(id);
  assert.equal(result.status, 413); assert.equal(result.data.error.code, 'WORKSPACE_SIZE');
  assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  assert.deepEqual(readdirSync(join(b.storage.root, 'temporary')), []);
});

test('generated staging expires, reserves slots and pins source until discard; close releases everything', async t => {
  const b = await setup(t), first = (await b.begin()).data.id, second = (await b.begin()).data.id;
  assert.equal((await b.begin()).status, 429);
  assert.equal(b.db.prepare('SELECT count(*) AS n FROM media_pins').get().n, 2);
  assert.equal((await b.client.request(`/audio/generated/${first}`, { method: 'DELETE' })).status, 200);
  assert.equal((await b.commit(first)).status, 404);
  const originalNow = Date.now;
  Date.now = () => originalNow() + 300001;
  try { assert.equal((await b.commit(second)).status, 404); }
  finally { Date.now = originalNow; }
  assert.equal((await b.client.request(`/audio/generated/${second}`, { method: 'DELETE' })).status, 404);
  assert.deepEqual(readdirSync(join(b.storage.root, 'temporary')), []);
});
