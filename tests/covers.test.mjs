import test from 'node:test';
import assert from 'node:assert/strict';
import { testBackend, apiSession, png } from './helpers/database.mjs';

const upload = { method: 'PUT', body: { mime: 'image/png', base64: png.toString('base64') } };
test('shared cover replacement is private, atomic, revision protected and included in backups', async t => {
  const backend = await testBackend(); t.after(() => backend.close());
  const a = apiSession(backend.origin), b = apiSession(backend.origin), stale = apiSession(backend.origin);
  await a.login(); await b.login('user@example.test'); await stale.login();
  await a.request('/workspace'); await b.request('/workspace');
  await a.request('/songs', { method: 'POST', body: { id: 'shared', title: 'Brano', artist: 'Artista', lyrics: 'Testo è 🌟' } });
  for (const id of ['one', 'two']) await a.request('/setlists', { method: 'POST', body: { id, name: id, songIds: ['shared'] } });
  await stale.request('/workspace');
  const result = await a.request('/songs/shared/cover', upload); assert.equal(result.status, 200);
  const song = result.data.workspace.songs[0]; assert.match(song.cover, /^\/api\/covers\//);
  assert.deepEqual(result.data.workspace.setlists.map(set => set.songIds), [['shared'], ['shared']]);
  assert.equal(song.lyrics, 'Testo è 🌟');
  assert.deepEqual((await a.request(song.cover.slice(4))).data, png);
  assert.equal((await b.request(song.cover.slice(4))).status, 404);
  assert.equal((await b.request('/songs/shared/cover', upload)).status, 404);
  assert.equal((await stale.request('/songs/shared/cover', upload)).status, 412);
  for (const body of [{ mime: 'image/svg+xml', base64: png.toString('base64') }, { mime: 'image/png', base64: 'broken' },
    { mime: 'image/jpeg', base64: png.toString('base64') }, { mime: 'image/png', base64: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64') }]) {
    assert.ok((await a.request('/songs/shared/cover', { method: 'PUT', body })).status >= 400);
    assert.equal((await a.request('/workspace')).data.workspace.songs[0].cover, song.cover);
  }
  const backup = await a.request('/backup'); assert.equal(backup.data.attachments.length, 1);
  assert.equal(backup.data.attachments[0].base64, png.toString('base64'));
  assert.equal((await a.request('/songs/shared/cover', { ...upload, headers: { 'X-CSRF-Token': 'wrong' } })).status, 403);
  const removed = await a.request('/songs/shared/cover', { method: 'DELETE' }); assert.equal(removed.status, 200);
  assert.equal(removed.data.workspace.songs[0].cover, '/covers/fallback.svg');
  assert.deepEqual(removed.data.workspace.setlists.map(set => set.songIds), [['shared'], ['shared']]);
  assert.equal((await a.request(song.cover.slice(4))).status, 404);
});
