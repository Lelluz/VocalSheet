import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { testBackend, apiSession } from './helpers/database.mjs';
import { wav } from './helpers/audio.mjs';
import { openDatabase, readWorkspace } from '../server/db.mjs';
import { appApi } from '../server/app-api.mjs';
import { snapshotInstallation } from '../server/media-snapshots.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const post = body => ({ method: 'POST', body });
const result = () => Buffer.concat(Array.from({ length: 100 }, () => { const b = Buffer.alloc(835); b.set([255, 251, 208, 0]); return b; }));
async function setup(t) {
  const b = await testBackend(); t.after(() => b.close());
  const client = apiSession(b.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', post({ id: 'song', title: 'Tono', artist: 'Fixture', lyrics: 'Parole' }));
  const raw = async (role, bytes = wav()) => {
    const response = await fetch(b.origin + `/api/songs/song/audio/${role}`, { method: 'PUT', body: bytes,
      headers: { Cookie: client.cookie, Origin: b.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav' } });
    client.etag = response.headers.get('etag'); assert.equal(response.status, 200);
  };
  await raw('original'); await raw('instrumental');
  const create = async () => { const r = await client.request('/audio-jobs', post({ songId: 'song', id: randomUUID() })); assert.equal(r.status, 201); return r.data; };
  const created = await create(), key = created.job.id;
  const native = async (suffix = '', data, overrides = {}) => {
    const response = await fetch(b.origin + `/api/audio-jobs/native/${key}${suffix}`, { method: data === undefined ? 'GET' : data instanceof Buffer ? 'PUT' : 'POST',
      headers: { Authorization: `Bearer ${created.delegate}`, ...(data !== undefined ? { 'Content-Type': data instanceof Buffer ? 'application/octet-stream' : 'application/json' } : {}), ...overrides },
      ...(data !== undefined ? { body: data instanceof Buffer ? data : JSON.stringify(data) } : {}) });
    return { status: response.status, data: await response.json() };
  };
  const accept = () => native('/accept', { claim: 'x'.repeat(32), sourceHash: created.job.source.hash, componentVersion: '0.4.0' });
  const send = async () => {
    await accept(); const bytes = result();
    assert.equal((await native('/result', { size: bytes.length, sha256: hash(bytes) })).status, 200);
    for (let offset = 0; offset < bytes.length; offset += 65536) assert.equal((await native(`/chunks/${offset / 65536}`, bytes.subarray(offset, offset + 65536))).status, 200);
    return native('/complete', {});
  };
  return { ...b, client, native, accept, send, create, created, key, raw };
}

test('durable delegation isolates accounts, session and origin; accepted work never renews the login', async t => {
  const b = await setup(t), before = readWorkspace(b.db, b.admin.id), etag = b.client.etag;
  const other = apiSession(b.origin); await other.login('user@example.test');
  assert.equal((await other.request(`/audio-jobs/${b.key}`)).status, 404);
  assert.equal((await b.native('', undefined, { Authorization: 'Bearer ' + 'a'.repeat(43) })).status, 401);
  for (const headers of [{ Cookie: b.client.cookie }, { Origin: b.origin }, { 'X-CSRF-Token': b.client.csrf }]) assert.ok([401,403].includes((await b.native('', undefined, headers)).status), JSON.stringify(headers));
  assert.equal((await b.accept()).status, 200);
  assert.equal((await b.accept()).status, 200);
  assert.equal((await b.native('/accept', { claim: 'z'.repeat(32), sourceHash: b.created.job.source.hash, componentVersion: '0.4.0' })).status, 409);
  b.db.prepare('UPDATE sessions SET last_seen=last_seen-60000 WHERE user_id=?').run(b.admin.id);
  const seen = b.db.prepare('SELECT last_seen FROM sessions WHERE user_id=?').get(b.admin.id).last_seen;
  assert.equal((await b.native('/status', { phase: 'separate' })).status, 200);
  assert.equal(b.db.prepare('SELECT last_seen FROM sessions WHERE user_id=?').get(b.admin.id).last_seen, seen);
  assert.deepEqual(readWorkspace(b.db, b.admin.id), before); assert.equal(b.client.etag, etag);
  assert.equal((await b.client.request('/audio-jobs', post({ songId: 'song', id: randomUUID() }))).status, 409);
  await b.client.request('/auth/logout', post({}));
  assert.equal((await b.native()).status, 401);
});

test('lost chunk/finalization replies are reconciled idempotently; draft survives reload/login, source deletion and conflicts', async t => {
  const b = await setup(t), before = readWorkspace(b.db, b.admin.id);
  await b.accept(); const bytes = result(), metadata = { size: bytes.length, sha256: hash(bytes) };
  assert.equal((await b.native('/result', metadata)).status, 200);
  const first = bytes.subarray(0, 65536);
  await b.native('/chunks/0', first); // Treat this reply as lost.
  assert.equal((await b.native()).data.received, first.length);
  assert.equal((await b.native('/chunks/0', first)).status, 200);
  assert.equal((await b.native('/chunks/0', Buffer.alloc(first.length))).status, 409);
  assert.equal((await b.native('/chunks/1', bytes.subarray(65536))).status, 200);
  assert.equal((await b.native('/complete', {})).data.state, 'ready');
  assert.equal((await b.native('/complete', {})).data.state, 'ready');
  assert.equal((await b.native('/result', metadata)).data.state, 'ready');
  assert.equal(b.db.prepare("SELECT count(*) AS n FROM audio_jobs WHERE state='ready'").get().n, 1);
  assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  const next = apiSession(b.origin); await next.login(); await next.request('/workspace');
  assert.equal((await next.request('/audio-jobs')).data.jobs[0].state, 'ready');
  assert.deepEqual((await next.request(`/audio-jobs/${b.key}/result`)).data, bytes);
  assert.equal((await next.request(`/audio-jobs/${b.key}/result`, { headers: { Range: 'bytes=10-29' } })).data.length, 20);
  const oldEtag = next.etag;
  await next.request('/songs/song', { method: 'PATCH', body: { title: 'Nuovo' } });
  assert.equal((await next.request(`/audio-jobs/${b.key}/commit`, { ...post({ replace: true }), headers: { 'If-Match': oldEtag } })).status, 412);
  assert.equal((await next.request(`/audio-jobs/${b.key}/commit`, post({ replace: false }))).status, 409);
  await next.request('/songs/song', { method: 'DELETE' });
  assert.equal((await next.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 409);
  assert.deepEqual((await next.request(`/audio-jobs/${b.key}/result`)).data, bytes);
});

test('draft quota includes the old base and partial reservation; confirmed save is explicit, atomic and never automatically replayed', async t => {
  const b = await setup(t), before = readWorkspace(b.db, b.admin.id), used = b.storage.usage(b.db, b.admin.id);
  await b.accept(); const bytes = result(); b.storage.limits.quota = used + bytes.length - 1;
  assert.equal((await b.native('/result', { size: bytes.length, sha256: hash(bytes) })).status, 413);
  b.storage.limits.quota++; assert.equal((await b.send()).status, 200);
  assert.equal(b.storage.usage(b.db, b.admin.id), used + bytes.length);
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: false }))).status, 409);
  assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 200);
  const after = readWorkspace(b.db, b.admin.id); assert.equal(after.songs[0].audio.instrumental.source, 'generated');
  assert.equal(after.songs[0].audio.instrumental.hash, hash(bytes));
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 409);
  assert.deepEqual(readWorkspace(b.db, b.admin.id), after);
  const archive = (await b.client.request('/backup/archive')).data;
  const manifest = JSON.parse(archive.subarray(12, 12 + archive.readUInt32BE(8)));
  assert.equal(manifest.jobs, undefined); assert.equal(manifest.audio.find(a => a.source === 'generated').hash, hash(bytes));
  // Replacing the confirmed role must not discount the file while its draft is retained.
  const currentUsed = b.storage.usage(b.db, b.admin.id), replacement = wav(.5);
  b.storage.limits.quota = currentUsed + replacement.length - 1;
  const denied = await fetch(b.origin + '/api/songs/song/audio/instrumental', { method: 'PUT', body: replacement,
    headers: { Cookie: b.client.cookie, Origin: b.origin, 'X-CSRF-Token': b.client.csrf, 'If-Match': b.client.etag, 'Content-Type': 'audio/wav' } });
  assert.equal(denied.status, 413); await denied.body.cancel();
  assert.deepEqual(readWorkspace(b.db, b.admin.id), after);
  b.db.prepare('UPDATE audio_jobs SET draft_until=? WHERE id=?').run(Date.now() - 1, b.key);
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/result`)).status, 404);
  assert.deepEqual(readWorkspace(b.db, b.admin.id), after, 'Expiry must never delete a confirmed asset');
});

test('backend restart truncates unacknowledged bytes and preserves a confirmed draft; snapshots strip delegations and temporary references', async t => {
  const b = await setup(t); await b.accept(); const bytes = result();
  await b.native('/result', { size: bytes.length, sha256: hash(bytes) }); await b.native('/chunks/0', bytes.subarray(0, 65536));
  const row = b.db.prepare('SELECT * FROM audio_jobs WHERE id=?').get(b.key), path = join(b.storage.root, 'temporary', row.staging_key);
  appendFileSync(path, 'unacknowledged');
  const restarted = openDatabase(b.filename), handler = appApi({ db: restarted, storage: b.storage });
  assert.equal(statSync(path).size, 65536);
  handler.close();
  await b.native('/chunks/1', bytes.subarray(65536)); await b.native('/complete', {});
  const again = appApi({ db: openDatabase(b.filename), storage: b.storage }); again.close();
  assert.equal((await b.client.request(`/audio-jobs/${b.key}`)).data.state, 'ready');
  const target = join(b.directory, 'snapshot.sqlite'); await snapshotInstallation(b.db, b.storage, target);
  const restored = openDatabase(target);
  const snapshot = restored.prepare('SELECT * FROM audio_jobs WHERE id=?').get(b.key);
  assert.equal(snapshot.delegate_hash, ''); assert.equal(snapshot.storage_key, null); assert.equal(snapshot.state, 'interrupted');
  restored.close();
  assert.equal((await b.client.request(`/audio-jobs/${b.key}`)).data.state, 'ready');
});

test('twenty unsaved results are retained; only a committed save frees the next slot and expiry preserves confirmed audio', async t => {
  const b = await setup(t); await b.send(); const bytes = result();
  const deliver = async created => {
    const request = async (suffix, value, method = 'POST') => {
      const response = await fetch(`${b.origin}/api/audio-jobs/native/${created.job.id}${suffix}`, { method,
        headers: { Authorization: `Bearer ${created.delegate}`, 'Content-Type': Buffer.isBuffer(value) ? 'application/octet-stream' : 'application/json' },
        body: Buffer.isBuffer(value) ? value : JSON.stringify(value) });
      assert.equal(response.status, 200); await response.body.cancel();
    };
    await request('/accept', { claim: 'x'.repeat(32), sourceHash: created.job.source.hash, componentVersion: '0.4.0' });
    await request('/result', { size: bytes.length, sha256: hash(bytes) });
    await request('/chunks/0', bytes.subarray(0, 65536), 'PUT'); await request('/chunks/1', bytes.subarray(65536), 'PUT');
    await request('/complete', {});
  };
  for (let index = 1; index < 20; index++) {
    await deliver(await b.create());
  }
  const refused = await b.client.request('/audio-jobs', post({ songId: 'song', id: randomUUID() }));
  assert.equal(refused.status, 409); assert.match(refused.data.error.message, /20 basi/);
  b.db.exec("CREATE TRIGGER reject_slot_commit BEFORE INSERT ON song_audio WHEN NEW.role='instrumental' BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 500);
  assert.equal((await b.client.request('/audio-jobs', post({ songId: 'song', id: randomUUID() }))).status, 409, 'Rollback must not free a slot');
  b.db.exec('DROP TRIGGER reject_slot_commit');
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 200);
  const saved = readWorkspace(b.db, b.admin.id).songs[0].audio.instrumental;
  assert.equal((await b.client.request(`/audio-jobs/${b.key}`)).data.savedAsset, saved.id);
  await deliver(await b.create());
  assert.equal((await b.client.request('/audio-jobs', post({ songId: 'song', id: randomUUID() }))).status, 409);
  const states = (await b.client.request('/audio-jobs')).data.jobs;
  assert.equal(states.filter(job => job.state === 'ready').length, 20);
  assert.equal(states.filter(job => job.state === 'saved').length, 1);
  const used = b.storage.usage(b.db, b.admin.id);
  const other = apiSession(b.origin); await other.login('user@example.test');
  assert.equal((await other.request(`/audio-jobs/${b.key}/result`)).status, 404);
  b.db.prepare('UPDATE audio_jobs SET draft_until=?').run(Date.now() - 1);
  const expired = await b.client.request('/audio-jobs'); assert.equal(expired.data.jobs.length, 21);
  assert.ok(expired.data.jobs.every(job => job.state === 'expired'));
  assert.equal(b.storage.usage(b.db, b.admin.id), used - bytes.length * 20);
  assert.deepEqual(readWorkspace(b.db, b.admin.id).songs[0].audio.instrumental, saved);
  assert.deepEqual((await b.client.request(`/audio/${saved.id}`)).data, bytes);
  const created = await b.create();
  b.db.prepare('UPDATE audio_jobs SET accept_until=? WHERE id=?').run(Date.now() - 1, created.job.id);
  assert.equal((await b.client.request(`/audio-jobs/${created.job.id}`)).data.state, 'expired');
});

test('failed SQL commit, replaced source and account revocation never adopt a draft or lose the previous base', async t => {
  const b = await setup(t); await b.send(); const before = readWorkspace(b.db, b.admin.id);
  b.db.exec("CREATE TRIGGER reject_generated BEFORE INSERT ON song_audio WHEN NEW.role='instrumental' BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 500);
  assert.deepEqual(readWorkspace(b.db, b.admin.id), before);
  assert.equal((await b.client.request(`/audio-jobs/${b.key}`)).data.state, 'ready');
  b.db.exec('DROP TRIGGER reject_generated');
  await b.raw('original', wav(.5));
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/commit`, post({ replace: true }))).status, 409);
  assert.deepEqual((await b.client.request(`/audio-jobs/${b.key}/result`)).data, result());
  b.db.prepare('UPDATE users SET active=0 WHERE id=?').run(b.admin.id);
  assert.equal((await b.native()).status, 401);
  assert.equal((await b.client.request(`/audio-jobs/${b.key}/result`)).status, 401);
});
