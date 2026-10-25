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

test('ready drafts do not block the next song; polling retains its context and active work blocks another handoff', async t => {
  const { client, job, api } = setup(t);
  let jobs = [job], creates = 0, handoffs = 0;
  client.legacy.state = { status: 'linked', durableAvailable: true };
  api.request = async (path, options) => {
    if (options?.method === 'POST') {
      creates++;
      const next = { ...row(), id: 'next-job', state: 'transfer', source: { ...job.source, songId: options.body.songId } };
      jobs = [next, ...jobs]; return { job: next };
    }
    return { jobs };
  };
  client.legacy.handoff = async () => { handoffs++; jobs[0].state = 'accepted'; };
  await client.recover(api);
  client.selectSong('second'); await client.recover(api);
  assert.equal(client.selected, null); assert.equal(client.state.status, 'linked');
  await client.generateStored(api, { id: 'second', audio: { original: { size: 10, duration: 1 } } });
  assert.equal(creates, 1); assert.equal(handoffs, 1);
  assert.equal(client.state.jobSource.songId, 'second');
  assert.equal(client.jobs.find(item => item.id === job.id).state, 'ready');
  client.selectSong('song');
  assert.equal(client.selected.id, job.id);
  assert.match(client.state.generationBlocked, /già in corso/);
  await client.generateStored(api, { id: 'song', audio: { original: { size: 10, duration: 1 } } });
  assert.equal(creates, 1);
  jobs[0].state = 'ready'; await client.recover(api);
  assert.equal(client.state.generationBlocked, '');
  client.selectSong('second'); assert.equal(client.state.jobSource.songId, 'second');
});

test('twenty unsaved drafts block creation and a confirmed save releases a slot while preserving receipts', async t => {
  const { client, api } = setup(t);
  client.legacy.state = { status: 'linked', durableAvailable: true };
  let creates = 0;
  const jobs = Array.from({ length: 24 }, (_, index) => ({ ...row(), id: `job-${index}`, state: index < 20 ? 'ready' : 'saved' }));
  api.request = async (path, options) => {
    if (options?.method === 'POST') creates++;
    return { jobs };
  };
  await client.recover(api); client.selectSong('second');
  assert.match(client.state.generationBlocked, /20 basi pronte non ancora salvate/);
  await client.generateStored(api, { id: 'second', audio: { original: { size: 10, duration: 1 } } });
  assert.equal(creates, 0); assert.equal(client.jobs.length, 24);
  jobs[0].state = 'saved'; await client.recover(api);
  assert.equal(client.state.generationBlocked, '');
  assert.equal(client.jobs.length, 24, 'Saved receipts remain available without occupying slots');
});

test('switching jobs cannot erase an uncertain commit or attach its late response to another song', async t => {
  const { client, job, api } = setup(t);
  const other = { ...row(), id: 'other-job', source: { ...job.source, songId: 'other' } };
  let rejectCommit;
  api.request = async (path, options) => path.endsWith('/commit')
    ? new Promise((resolve, reject) => { rejectCommit = reject; }) : { jobs: [job, other] };
  await client.recover(api);
  const save = client.saveGenerated(api);
  client.selectSong('other');
  rejectCommit(new Error('Risposta persa'));
  await assert.rejects(save, /Risposta persa/);
  assert.equal(client.state.jobSource.songId, 'other'); assert.ok(!client.state.saveUncertain);
  client.selectSong('song'); await client.recover(api);
  assert.equal(client.state.saveUncertain, true);
  await assert.rejects(client.saveGenerated(api), /non disponibile/);
  client.reconcileSongs([]); client.selectSong('other'); client.selectJob(job.id);
  assert.equal(client.state.sourceChanged, true);
});
