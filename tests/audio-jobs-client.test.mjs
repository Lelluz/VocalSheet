import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { RecoverableAudioCompanion } from '../src/audio-jobs-client.js';

const bytes = Buffer.alloc(70000, 17);
const row = () => ({ id: 'a-job', state: 'ready', updated: Date.now(), draftUntil: Date.now() + 86400000,
  source: { songId: 'song', title: '<Titolo>', assetId: 'source', hash: 'a'.repeat(64) },
  result: { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } });
function setup(t) {
  const client = new RecoverableAudioCompanion(), job = row();
  const calls = [], api = { generation: 1,
    request: async (path, options) => { calls.push([path, options]); if (path === '/audio-jobs') return { jobs: [job] }; return { workspace: {} }; },
    audioRange: async (_, start, end) => bytes.subarray(start, end) };
  t.after(() => client.forget());
  return { client, job, api, calls };
}

test('a fresh controller recovers a private draft without pairing; changed source only blocks association and playback', async t => {
  const { client, api } = setup(t); await client.recover(api);
  assert.equal(client.state.job.phase, 'ready'); assert.equal(client.legacy.state.status, 'disconnected');
  const preview = client.createPreview(); assert.equal((await preview.read(0, 20)).length, 20);
  client.reconcileSongs([]); assert.equal(preview.signal.aborted, true); assert.equal(client.state.sourceChanged, true);
  const blocks = []; let closed = false;
  await client.downloadResult({ write: async block => blocks.push(block), close: async () => { closed = true; }, abort: async () => {} });
  assert.equal(closed, true); assert.deepEqual(Buffer.concat(blocks), bytes);
  await assert.rejects(client.saveGenerated(api), /non disponibile/);
});

test('a lost explicit commit response blocks repeated saves and preserves the backend draft across polling', async t => {
  const { client, api, calls } = setup(t); await client.recover(api);
  const request = api.request;
  api.request = async (path, options) => {
    if (path.endsWith('/commit')) { calls.push([path, options]); throw Object.assign(new Error('Risposta persa'), { code: 'NETWORK' }); }
    return request(path, options);
  };
  await assert.rejects(client.saveGenerated(api, true), /Risposta persa/);
  await client.recover(api);
  assert.equal(client.state.saveUncertain, true);
  await assert.rejects(client.saveGenerated(api, true), /non disponibile/);
  assert.equal(calls.filter(([path]) => path.endsWith('/commit')).length, 1);
  assert.equal(client.state.job.phase, 'ready');
});

test('logout during the last writable wait aborts the destination and cannot confirm stale bytes', async t => {
  const { client, api } = setup(t); await client.recover(api);
  let release, entered, closed = false, aborted = false;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  const download = client.downloadResult({ write: async () => { entered(); await gate; }, close: async () => { closed = true; }, abort: async () => { aborted = true; } });
  await started; await client.forget(); release();
  await assert.rejects(download, /cambiati/); assert.equal(closed, false); assert.equal(aborted, true);
});

test('an old paired component cannot create a persistent job or promise browser-independent generation', async t => {
  const { client, api, calls } = setup(t);
  client.legacy.state = { status: 'linked', version: '0.3.0', jobsAvailable: true, durableAvailable: false };
  await client.generateStored(api, { id: 'song', audio: { original: { duration: 1, size: 10 } } });
  assert.match(client.state.message, /Aggiorna VocalSheet Audio/);
  assert.equal(calls.length, 0);
  assert.equal(client.selected, null);
});

test('an unprepared model blocks persistent job creation before any backend mutation', async t => {
  const { client, api, calls } = setup(t);
  client.legacy.state = { status: 'linked', version: '0.4.1', jobsAvailable: true, durableAvailable: true, model: { status: 'missing' } };
  await client.generateStored(api, { id: 'song', audio: { original: { duration: 1, size: 10 } } });
  assert.match(client.state.message, /Installa modello nel passo 1/);
  assert.equal(calls.length, 0);
  assert.equal(client.selected, null);
});
