import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable, PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { acquireDeezer, decryptDeezer, parseDeezerSong, validateDeezerMediaUrl, deezerRequest } from '../server/deezer-download.mjs';
import { readWorkspace } from '../server/db.mjs';
import { testBackend, apiSession, png } from './helpers/database.mjs';
import { validateImage } from '../server/covers.mjs';
import { deezerFixture, deezerTrack } from './helpers/deezer.mjs';
import { wav } from './helpers/audio.mjs';
import { ApiClient } from '../src/api-client.js';

const arl = 'a'.repeat(192);
const connector = fixture => (id, options) => acquireDeezer(id, { ...options, arl, requestImpl: fixture.requestImpl });
const song = { id: 'download-song', title: 'Titolo editoriale', artist: 'Autore editoriale', lyrics: 'Le mie parole', duration: 180, key: 'Re' };
async function setup(t, fixture = deezerFixture(), options = {}) {
  const backend = await testBackend({ hasDeezer: () => true, downloadDeezer: connector(fixture), ...options });
  t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', { method: 'POST', body: song });
  return { ...backend, client, fixture };
}
async function download(client, id = song.id) {
  const response = await client.request(`/songs/${id}/audio/deezer`, { method: 'POST', body: { trackId: 42 } });
  const events = Buffer.isBuffer(response.data) ? response.data.toString().trim().split('\n').map(line => JSON.parse(line)) : [];
  const result = events.at(-1); if (result?.type === 'result') client.etag = result.etag;
  return { ...response, events, result };
}

test('Deezer stripe decryption preserves every byte across arbitrary network chunks, zero tails and an incomplete final stripe', async () => {
  const { encrypted, bytes } = deezerFixture();
  // Independently generated with OpenSSL BF-CBC, without automatic padding.
  assert.equal(encrypted.subarray(0, 24).toString('hex'), 'ababd8990cda3bf4b999a7087a5bbb80c1078ff962467633');
  for (const chunkSize of [1, 7, 2047, 2048, 6145, encrypted.length]) {
    const chunks = []; for (let i = 0; i < encrypted.length; i += chunkSize) chunks.push(encrypted.subarray(i, i + chunkSize));
    const actual = []; for await (const chunk of decryptDeezer(Readable.from(chunks), 42, { total: bytes.length })) actual.push(chunk);
    assert.deepEqual(Buffer.concat(actual), bytes, `chunk size ${chunkSize}`);
  }
  const truncated = decryptDeezer(Readable.from([encrypted.subarray(0, -1)]), 42, { total: bytes.length });
  await assert.rejects(async () => { for await (const _ of truncated) {} }, error => error.code === 'DEEZER_DOWNLOAD');
  const controller = new AbortController(); controller.abort();
  await assert.rejects(async () => { for await (const _ of decryptDeezer(Readable.from([encrypted]), 42, { signal: controller.signal })) {} });
});

test('Deezer state never executes scripts, requires the selected recording and rejects untrusted media destinations', () => {
  const data = { DATA: { SNG_ID: '42', TRACK_TOKEN: 'token', SNG_TITLE: 'Testo con } e \\" parentesi' } };
  assert.equal(parseDeezerSong(`<script nonce="x">window.__DZR_APP_STATE__ = ${JSON.stringify(data)}; throw new Error('must not run');</script>`, 42).SNG_TITLE, data.DATA.SNG_TITLE);
  assert.throws(() => parseDeezerSong(`<script>${JSON.stringify(data)}</script>`, 43));
  assert.throws(() => parseDeezerSong('<script>{"DATA": malformed}</script>', 42));
  for (const url of ['http://cdns-proxy-0.dzcdn.net/mobile/1/a', 'https://cdns-proxy-0.dzcdn.net.evil.test/mobile/1/a',
    'https://127.0.0.1/mobile/1/a', 'https://user@cdns-proxy-0.dzcdn.net/mobile/1/a', 'https://cdns-proxy-0.dzcdn.net/preview/a', 'https://cdns-proxy-0.dzcdn.net:444/mobile/1/a']) {
    assert.throws(() => validateDeezerMediaUrl(url), undefined, url);
  }
});

test('Deezer HTTPS transport pins public DNS to the connection and rejects private DNS and redirects', async () => {
  let requests = 0;
  const transport = status => (url, options, callback) => {
    requests++; const req = new EventEmitter(); req.setTimeout = () => req;
    req.destroy = error => { if (error) queueMicrotask(() => req.emit('error', error)); };
    req.end = () => options.lookup(url.hostname, { all: true }, (error, addresses) => {
      if (error) return req.emit('error', error);
      assert.deepEqual(addresses, [{ address: '8.8.8.8', family: 4 }]);
      const res = new PassThrough(); res.statusCode = status; res.headers = { location: 'https://127.0.0.1/private' }; callback(res); res.end('ok');
    });
    return req;
  };
  const url = new URL('https://cdns-proxy-0.dzcdn.net/mobile/1/a');
  const resolveHost = async () => [{ address: '8.8.8.8', family: 4 }];
  const res = await deezerRequest(url, { resolveHost, transport: transport(200) }); res.resume();
  await assert.rejects(deezerRequest(url, { resolveHost, transport: transport(302) }));
  assert.equal(requests, 2);
  await assert.rejects(deezerRequest(url, { resolveHost: async () => [{ address: '127.0.0.1', family: 4 }], transport: transport(200) }));
});

test('Deezer acquisition streams a verified full MP3, keeps credentials off CDN requests and does not expose provider errors', async t => {
  const { storage } = await setup(t);
  const fixture = deezerFixture();
  const progress = [];
  const { asset, track } = await acquireDeezer(42, { storage, arl, requestImpl: fixture.requestImpl, onProgress: value => progress.push(value) });
  assert.deepEqual(readFileSync(asset.temporary), fixture.bytes); assert.equal(asset.source, 'deezer'); assert.deepEqual(track, deezerTrack);
  assert.match(fixture.calls[1].options.headers.Cookie, /sid=private-session/);
  assert.equal(fixture.calls[2].options.headers?.Cookie, undefined); assert.equal(fixture.calls[3].options.headers?.Cookie, undefined);
  assert.ok(progress.some(event => event.phase === 'download')); assert.equal(progress.at(-1).phase, 'verify'); asset.discard();
  for (const options of [{ invalidSession: true }, { failure: true }, { truncate: true }, { duration: 180 }, { mediaUrl: 'https://127.0.0.1/private' }]) {
    const bad = deezerFixture(options);
    await assert.rejects(acquireDeezer(42, { storage, arl, requestImpl: bad.requestImpl }), error => {
      assert.doesNotMatch(error.message, /private-|127\.0\.0\.1/); return error.status === 502;
    });
    assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
  }
});

test('Deezer API commits the audio and catalog association together, preserves editorial data and backs up the actual bytes', async t => {
  const { client, storage, db, admin, ordinary, origin } = await setup(t);
  assert.equal((await client.request('/deezer/status')).data.acquisitionAvailable, true);
  const before = client.etag;
  const result = await download(client);
  assert.equal(result.result.type, 'result'); assert.notEqual(client.etag, before);
  const saved = readWorkspace(db, admin.id).songs[0];
  assert.equal(saved.title, song.title); assert.equal(saved.lyrics, song.lyrics); assert.equal(saved.duration, undefined);
  assert.deepEqual(saved.deezer, deezerTrack); assert.equal(saved.audio.original.source, 'deezer');
  assert.equal(saved.audio.instrumental, undefined);
  const row = db.prepare('SELECT * FROM audio_assets WHERE user_id=? AND id=?').get(admin.id, saved.audio.original.id);
  assert.deepEqual(readFileSync(storage.filePath(row.storage_key)), deezerFixture().bytes);
  const archive = await client.request('/backup/archive'); assert.equal(archive.status, 200);
  const other = apiSession(origin); await other.login('user@example.test'); await other.request('/workspace');
  assert.equal((await other.request('/deezer/status')).data.acquisitionAvailable, false);
  assert.equal((await download(other)).status, 403);
  assert.equal((await other.request(`/audio/${saved.audio.original.id}`)).status, 404);
  const restore = await fetch(origin + '/api/restore/archive', { method: 'POST', body: archive.data,
    headers: { Origin: origin, Cookie: other.cookie, 'X-CSRF-Token': other.csrf, 'If-Match': other.etag, 'Content-Type': 'application/vnd.vocalsheet.backup' } });
  assert.equal(restore.status, 200); assert.deepEqual(readWorkspace(db, ordinary.id).songs[0].audio, saved.audio);
  assert.deepEqual(readWorkspace(db, ordinary.id).songs[0].deezer, saved.deezer);
  assert.equal((await download(client, 'foreign-song')).status, 404);
  assert.equal((await client.request(`/songs/${song.id}/audio/deezer`, { method: 'POST', body: { trackId: 42 }, headers: { 'X-CSRF-Token': '' } })).status, 403);
  assert.equal((await client.request(`/songs/${song.id}/audio/deezer`, { method: 'POST', body: { trackId: 42 }, headers: { 'If-Match': before } })).status, 412);
});

test('Deezer adds only missing artwork and image failure never prevents MP3 delivery', async t => {
  let attempts = 0;
  const { client } = await setup(t, deezerFixture(), {
    findDeezer: async () => [{ ...deezerTrack, artworkUrl: 'https://e-cdns-images.dzcdn.net/fixture.jpg' }],
    fetchCover: async () => {
      if (++attempts === 1) throw new Error('offline');
      return validateImage(png, 'image/png');
    },
  });
  await client.request('/deezer/search?q=Brano');
  const first = (await download(client)).result.workspace.songs[0];
  assert.equal(first.audio.original.source, 'deezer');
  assert.equal(first.cover, '/covers/fallback.svg');
  const second = (await download(client)).result.workspace.songs[0];
  assert.match(second.cover, /^\/api\/covers\//);
  const manual = await client.request(`/songs/${song.id}/cover`, { method: 'PUT',
    body: { mime: 'image/png', base64: Buffer.concat([png, Buffer.from('manual')]).toString('base64') } });
  const third = (await download(client)).result.workspace.songs[0];
  assert.notEqual(third.cover, second.cover);
  assert.equal(third.cover, manual.data.workspace.songs[0].cover);
  assert.equal(attempts, 2);
});

test('Deezer quota, provider errors and SQL failures preserve the previous audio and association', async t => {
  let failProvider = false;
  const fixture = deezerFixture();
  const backend = await setup(t, fixture, { limits: { file: 100000, duration: 300, quota: 20000, concurrent: 2 },
    downloadDeezer: async (id, options) => { if (failProvider) throw Object.assign(new Error('Provider non disponibile.'), { status: 502, code: 'DEEZER_DOWNLOAD' }); return connector(fixture)(id, options); } });
  const { client, db, admin, origin, storage } = backend;
  const upload = await fetch(origin + `/api/songs/${song.id}/audio/original`, { method: 'PUT', body: wav(0.1),
    headers: { Origin: origin, Cookie: client.cookie, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav' } });
  client.etag = upload.headers.get('etag'); await upload.arrayBuffer();
  await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { deezer: { ...deezerTrack, id: 99 } } });
  const before = readWorkspace(db, admin.id), revision = client.etag;
  assert.equal((await download(client)).result.error.code, 'AUDIO_QUOTA');
  failProvider = true; const failed = await download(client); assert.equal(failed.data.rejected, true); failProvider = false;
  storage.limits.quota = 100000;
  db.exec("CREATE TRIGGER reject_deezer BEFORE UPDATE ON songs BEGIN SELECT RAISE(ABORT, 'simulated'); END");
  const sql = await download(client); assert.equal(sql.result.status, 500); assert.equal(sql.result.rejected, true);
  assert.deepEqual(readWorkspace(db, admin.id), before); assert.equal(client.etag, revision);
  assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
});

test('Deezer waits recheck session and revision; disconnect cancels the provider and releases the upload slot', async t => {
  let release, started;
  let entered = new Promise(resolve => { started = resolve; });
  let gate = new Promise(resolve => { release = resolve; });
  const fixture = deezerFixture({ beforeAudio: async signal => {
    started(); await Promise.race([gate, new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }))]);
  } });
  const { client, db, admin, origin, storage } = await setup(t, fixture);
  let pending = download(client); await entered;
  await client.request(`/songs/${song.id}`, { method: 'PATCH', body: { notes: 'Modifica da conservare' } }); release();
  assert.equal((await pending).result.status, 412); assert.equal(readWorkspace(db, admin.id).songs[0].audio, undefined);
  entered = new Promise(resolve => { started = resolve; }); gate = new Promise(resolve => { release = resolve; });
  pending = download(client); await entered;
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(admin.id); release();
  assert.equal((await pending).result.status, 401); assert.equal(readWorkspace(db, admin.id).songs[0].audio, undefined);
  await client.login(); await client.request('/workspace');
  entered = new Promise(resolve => { started = resolve; }); gate = new Promise(resolve => { release = resolve; });
  const controller = new AbortController();
  const request = fetch(origin + `/api/songs/${song.id}/audio/deezer`, { method: 'POST', signal: controller.signal, body: JSON.stringify({ trackId: 42 }),
    headers: { Origin: origin, Cookie: client.cookie, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'application/json' } });
  await entered; const response = await request; controller.abort(); await response.body.cancel().catch(() => {});
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(readWorkspace(db, admin.id).songs[0].audio, undefined); assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
  const releases = [storage.reserve(admin.id), storage.reserve(admin.id)]; releases.forEach(done => done()); release();
});

test('streaming client adopts only the committed revision and detects interrupted or old-session results', async () => {
  const nativeFetch = globalThis.fetch;
  try {
    const api = new ApiClient(); api.etag = '"1"';
    const result = JSON.stringify({ type: 'result', workspace: { songs: [] }, etag: '"2"' });
    const text = JSON.stringify({ type: 'progress', phase: 'download', received: 1, total: 2 }) + '\n' + result + '\n';
    globalThis.fetch = async () => new Response(new ReadableStream({ start(controller) {
      const bytes = new TextEncoder().encode(text); for (let i = 0; i < bytes.length; i += 3) controller.enqueue(bytes.subarray(i, i + 3)); controller.close();
    } }), { headers: { 'Content-Type': 'application/x-ndjson' } });
    const progress = []; assert.deepEqual((await api.downloadDeezer('song', 42, { onProgress: event => progress.push(event) })).workspace, { songs: [] });
    assert.equal(api.etag, '"2"'); assert.equal(progress.length, 1);
    globalThis.fetch = async () => new Response('{"type":"progress","phase":"prepare"}\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
    await assert.rejects(api.downloadDeezer('song', 42), error => error.code === 'NETWORK'); assert.equal(api.etag, '"2"');
    globalThis.fetch = async () => { api.reset(); return new Response(result + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } }); };
    await assert.rejects(api.downloadDeezer('song', 42), error => error.code === 'ABORTED'); assert.equal(api.etag, '');
  } finally { globalThis.fetch = nativeFetch; }
});
