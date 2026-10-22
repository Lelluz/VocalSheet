import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, WorkspaceSaver } from '../src/api-client.js';
import { createInitialState } from '../src/data.js';

test('queued workspace operations cannot run under a new account generation', async () => {
  const api = { generation: 0, requests: 0, request() { this.requests++; throw new Error('Must not send'); } };
  const saver = new WorkspaceSaver(api, createInitialState());
  const target = createInitialState(); target.songs.push({ id: 'private', title: 'Privato', artist: 'Io', lyrics: 'Segreto' });
  const pending = saver.save(target);
  api.generation++;
  await assert.rejects(pending, error => error.code === 'ABORTED');
  assert.equal(api.requests, 0);
});

test('repeated retry cannot adopt a newer revision and overwrite another tab', async () => {
  const api = { generation: 0, etag: '"1"', async request() { this.etag = '"2"'; return { workspace: createInitialState() }; } };
  const saver = new WorkspaceSaver(api, createInitialState());
  for (let i = 0; i < 2; i++) {
    await assert.rejects(saver.retry(), error => error.status === 412);
    assert.equal(api.etag, '"1"');
  }
});

test('aborted generated commit cannot adopt a late workspace or ETag', async t => {
  const nativeFetch = globalThis.fetch; t.after(() => { globalThis.fetch = nativeFetch; });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  globalThis.fetch = async () => { await gate; return new Response(JSON.stringify({ workspace: createInitialState() }), { headers: { etag: '"2"' } }); };
  const api = new ApiClient(); api.etag = '"1"'; const controller = new AbortController();
  const pending = api.request('/audio/generated/id/commit', { method: 'POST', revision: true, body: {}, signal: controller.signal });
  const rejected = assert.rejects(pending, error => error.code === 'ABORTED');
  controller.abort(); release(); await rejected;
  assert.equal(api.etag, '"1"');
});

test('authenticated source Range reader bounds false lengths and ignores logout responses', async t => {
  const nativeFetch = globalThis.fetch; t.after(() => { globalThis.fetch = nativeFetch; });
  const api = new ApiClient(), asset = { id: 'source', size: 3 };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/audio/source'); assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers.Range, 'bytes=0-2');
    return new Response(new Uint8Array([1, 2, 3, 4]), { status: 206, headers: { 'Content-Length': '3', 'Content-Range': 'bytes 0-2/3' } });
  };
  await assert.rejects(api.audioRange(asset, 0, 3), /fuori limite/);
  let release;
  api.onUnauthorized = () => assert.fail('Una vecchia risposta 401 non deve disconnettere il nuovo account');
  globalThis.fetch = async () => { await new Promise(resolve => { release = resolve; }); return new Response('{}', { status: 401 }); };
  const pending = api.audioRange(asset, 0, 3), rejected = assert.rejects(pending, /Sessione cambiata/);
  api.reset(); release(); await rejected;
});
