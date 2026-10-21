import test from 'node:test';
import assert from 'node:assert/strict';
import { WorkspaceSaver } from '../src/api-client.js';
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
