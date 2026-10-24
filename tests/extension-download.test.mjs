import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { testBackend, apiSession } from './helpers/database.mjs';

test('authenticated users download the current installable extension without checkout or private files', async t => {
  const backend = await testBackend();
  t.after(() => backend.close());
  const client = apiSession(backend.origin);
  const path = '/extensions/musixmatch/download';
  assert.equal((await client.request(path)).status, 401);
  await client.login('user@example.test');
  const response = await client.request(path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const entries = unzipSync(response.data);
  const names = ['README.md', 'background.js', 'bridge.js', 'manifest.json', 'page-data.js', 'policy.js'];
  assert.deepEqual(Object.keys(entries).sort(), names.map(name => `vocalsheet-musixmatch/${name}`).sort());
  for (const name of names) {
    assert.deepEqual(Buffer.from(entries[`vocalsheet-musixmatch/${name}`]), await readFile(new URL(`../extension/musixmatch/${name}`, import.meta.url)));
  }
  const manifest = JSON.parse(Buffer.from(entries['vocalsheet-musixmatch/manifest.json']));
  assert.equal(response.headers.get('content-disposition'), `attachment; filename="vocalsheet-musixmatch-${manifest.version}.zip"`);
  for (const name of [manifest.background.service_worker, ...manifest.content_scripts.flatMap(script => script.js)]) {
    assert.ok(entries[`vocalsheet-musixmatch/${name}`]);
  }
  const head = await client.request(path, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.data.length, 0);
  assert.equal(head.headers.get('content-length'), response.headers.get('content-length'));
  assert.equal((await client.request(path + '/.env')).status, 404);
});
