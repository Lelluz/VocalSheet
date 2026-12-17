import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { runMediaTool } from '../server/youtube-music.mjs';
import { createAudioStorage } from '../server/audio-storage.mjs';
import { readWorkspace } from '../server/db.mjs';
import { isStoredSong } from '../src/model.js';
import { testBackend, apiSession, png } from './helpers/database.mjs';
import { validateImage } from '../server/covers.mjs';
import { youtubeFixture, youtubeTrack, youtubeSearchTrack, mediaFixturePath } from './helpers/youtube.mjs';
import { mp3, wav } from './helpers/audio.mjs';

function storageFixture(t, limits) {
  const directory = mkdtempSync(join(tmpdir(), 'vocalsheet-youtube-test-'));
  t.after(() => { assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep)); rmSync(directory, { recursive: true }); });
  return createAudioStorage(join(directory, 'media'), limits);
}

test('YouTube Music searches the songs category, enriches and deduplicates results, bounds requests and never accepts executable user arguments', async () => {
  const calls = [], youtube = youtubeFixture('normal', calls);
  assert.equal((await youtube.status()).acquisitionAvailable, true);
  const query = '--exec "echo secret" & È così';
  const result = await youtube.search(query); assert.deepEqual(result, [youtubeSearchTrack]);
  assert.equal((await youtubeFixture('unsafe-artwork').search('Brano'))[0].artworkUrl, 'https://lh3.googleusercontent.com/fixture-album');
  const search = calls.find(call => call.args.includes('--flat-playlist'));
  assert.equal(new URL(search.args.at(-1)).hostname, 'music.youtube.com');
  assert.equal(new URL(search.args.at(-1)).searchParams.get('q'), query); assert.equal(new URL(search.args.at(-1)).hash, '#songs');
  assert.ok(search.args.includes('--ignore-config')); assert.ok(search.args.includes('--no-plugin-dirs'));
  const count = calls.length;
  await assert.rejects(youtube.search('a'.repeat(301)), error => error.status === 400); assert.equal(calls.length, count);
  assert.equal((await youtubeFixture('missing-tools').status()).acquisitionAvailable, false);
});

test('YouTube Music streams through real child processes, validates MP3, fails safely on truncation, live content and oversized streams', async t => {
  const storage = storageFixture(t), progress = [];
  const { asset, track } = await youtubeFixture().acquire(youtubeTrack.id, { storage, onProgress: value => progress.push(value) });
  assert.equal(asset.source, 'youtube-music'); assert.deepEqual(track, youtubeTrack); assert.deepEqual(readFileSync(asset.temporary), mp3()); asset.discard();
  assert.ok(progress.some(event => event.phase === 'download')); assert.equal(progress.at(-1).phase, 'verify');
  for (const mode of ['failure', 'truncated', 'wrong-id', 'live']) {
    await assert.rejects(youtubeFixture(mode).acquire(youtubeTrack.id, { storage }), error => {
      assert.doesNotMatch(error.message, /secret-provider|private\.example/); return error.status === 502;
    });
    assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
  }
  const small = storageFixture(t, { file: 10000, duration: 300, quota: 20000, concurrent: 2 });
  await assert.rejects(youtubeFixture('huge').acquire(youtubeTrack.id, { storage: small }), error => error.status === 413);
  assert.deepEqual(readdirSync(join(small.root, 'temporary')), []);
  await assert.rejects(youtubeFixture().acquire('https://127.0.0.1/private', { storage }), error => error.status === 400);
});

test('tool cancellation kills the owned process tree, enforces timeouts and leaves no staged files', async t => {
  const storage = storageFixture(t), pidFile = join(storage.root, 'child.pid');
  const controller = new AbortController();
  const pending = runMediaTool(process.execPath, [mediaFixturePath, 'tree', pidFile], { signal: controller.signal });
  const rejected = assert.rejects(pending, error => error.code === 'AUDIO_CANCELLED');
  for (let tries = 0; !existsSync(pidFile) && tries < 80; tries++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.ok(existsSync(pidFile)); const pid = Number(readFileSync(pidFile, 'utf8'));
  controller.abort(); await rejected;
  assert.throws(() => process.kill(pid, 0));
  await assert.rejects(runMediaTool(process.execPath, [mediaFixturePath, 'slow', 'yt-dlp'], { timeout: 100 }), error => error.status === 504);
  const cancel = new AbortController();
  const acquisition = youtubeFixture('slow').acquire(youtubeTrack.id, { storage, signal: cancel.signal, onProgress: value => {
    if (value.phase === 'prepare') setTimeout(() => cancel.abort(), 300);
  } });
  await assert.rejects(acquisition, error => error.code === 'AUDIO_CANCELLED');
  assert.deepEqual(readdirSync(join(storage.root, 'temporary')), []);
});

test('ordinary users choose YouTube Music, keep both provider associations and round-trip bytes and origin in v2 backups', async t => {
  const backend = await testBackend({ youtube: youtubeFixture(), hasDeezer: () => false,
    fetchCover: async () => validateImage(png, 'image/png') }); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login('user@example.test'); await client.request('/workspace');
  const deezer = { id: 42, title: 'Altra registrazione', artist: 'Altro artista', album: '', duration: 180 };
  const song = { id: 'yt-song', title: 'Titolo personale', artist: 'Cantante', lyrics: 'Non perdere il testo', duration: 180, deezer };
  await client.request('/songs', { method: 'POST', body: song });
  assert.equal((await client.request('/youtube-music/status')).data.acquisitionAvailable, true);
  assert.equal((await client.request('/deezer/status')).data.acquisitionAvailable, false);
  const search = await client.request('/youtube-music/search?q=Brano'); assert.deepEqual(search.data.tracks, [youtubeSearchTrack]);
  assert.equal((await client.request('/youtube-music/search?q=Brano')).status, 429);
  const result = await client.request('/songs/yt-song/audio/youtube-music', { method: 'POST', body: { trackId: youtubeTrack.id } });
  const events = result.data.toString().trim().split('\n').map(line => JSON.parse(line)); const savedResult = events.at(-1);
  assert.equal(savedResult.type, 'result'); client.etag = savedResult.etag;
  const saved = savedResult.workspace.songs[0]; assert.equal(saved.audio.original.source, 'youtube-music');
  assert.match(saved.cover, /^\/api\/covers\//);
  assert.deepEqual((await client.request(saved.cover.slice(4))).data, png);
  assert.deepEqual(saved.deezer, deezer); assert.deepEqual(saved.youtubeMusic, youtubeTrack); assert.equal(saved.title, song.title); assert.equal(saved.duration, undefined); assert.ok(isStoredSong(saved));
  const bytes = await client.request(`/audio/${saved.audio.original.id}`); assert.deepEqual(bytes.data, mp3());
  const admin = apiSession(backend.origin); await admin.login(); await admin.request('/workspace');
  assert.equal((await admin.request('/songs/yt-song/audio/youtube-music', { method: 'POST', body: { trackId: youtubeTrack.id } })).status, 404);
  assert.equal((await admin.request(`/audio/${saved.audio.original.id}`)).status, 404);
  const archive = await client.request('/backup/archive');
  const restore = await fetch(backend.origin + '/api/restore/archive', { method: 'POST', body: archive.data,
    headers: { Origin: backend.origin, Cookie: admin.cookie, 'X-CSRF-Token': admin.csrf, 'If-Match': admin.etag, 'Content-Type': 'application/vnd.vocalsheet.backup' } });
  assert.equal(restore.status, 200); const restored = readWorkspace(backend.db, backend.admin.id).songs[0];
  assert.deepEqual(restored.youtubeMusic, youtubeTrack); assert.deepEqual(restored.audio, saved.audio);
  assert.deepEqual((await admin.request(restored.cover.slice(4))).data, png);
  const edit = await client.request('/songs/yt-song', { method: 'PATCH', body: { lyrics: 'Testo aggiornato' } });
  assert.equal(edit.status, 200);
  const updated = edit.data.workspace.songs[0];
  assert.deepEqual(updated.youtubeMusic, youtubeTrack); assert.deepEqual(updated.audio, saved.audio);
  assert.equal((await client.request('/songs/yt-song/audio/youtube-music', { method: 'POST', body: { trackId: youtubeTrack.id }, headers: { 'If-Match': '"0"' } })).status, 412);
  assert.equal((await client.request('/songs/yt-song/audio/youtube-music', { method: 'POST', body: { trackId: youtubeTrack.id }, headers: { 'X-CSRF-Token': '' } })).status, 403);
});

test('YouTube Music quota and revision errors preserve an uploaded original and independent association', async t => {
  let release, started;
  const gate = new Promise(resolve => { release = resolve; }), entered = new Promise(resolve => { started = resolve; });
  const base = youtubeFixture();
  const backend = await testBackend({ youtube: { ...base, acquire: async (...args) => { started(); await gate; return base.acquire(...args); } },
    limits: { file: 100000, duration: 300, quota: 20000, concurrent: 2 } }); t.after(() => backend.close());
  const client = apiSession(backend.origin); await client.login(); await client.request('/workspace');
  await client.request('/songs', { method: 'POST', body: { id: 'song', title: 'Brano', artist: 'Artista', lyrics: '' } });
  const uploaded = await fetch(backend.origin + '/api/songs/song/audio/original', { method: 'PUT', body: wav(0.1),
    headers: { Origin: backend.origin, Cookie: client.cookie, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': 'audio/wav' } });
  client.etag = uploaded.headers.get('etag'); await uploaded.arrayBuffer();
  const original = readWorkspace(backend.db, backend.admin.id).songs[0].audio.original;
  const pending = client.request('/songs/song/audio/youtube-music', { method: 'POST', body: { trackId: youtubeTrack.id } });
  await entered; await client.request('/songs/song', { method: 'PATCH', body: { notes: 'Da conservare' } }); release();
  const failed = await pending; assert.equal(failed.status, 412);
  const quota = await client.request('/songs/song/audio/youtube-music', { method: 'POST', body: { trackId: youtubeTrack.id } });
  assert.equal(JSON.parse(quota.data.toString().trim().split('\n').at(-1)).error.code, 'AUDIO_QUOTA');
  const saved = readWorkspace(backend.db, backend.admin.id).songs[0]; assert.deepEqual(saved.audio.original, original); assert.equal(saved.youtubeMusic, undefined); assert.equal(saved.notes, undefined);
});
