import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { fetchCatalogCover } from '../server/catalog-covers.mjs';
import { validateImage } from '../server/covers.mjs';
import { rankCovers, searchCovers } from '../src/cover-search.js';
import { WorkspaceSaver } from '../src/api-client.js';
import { createInitialState } from '../src/data.js';
import { COVER_LIMIT } from '../src/model.js';
import { testBackend, apiSession, png } from './helpers/database.mjs';
import { youtubeTrack, youtubeArtwork } from './helpers/youtube.mjs';
import { deezerTrack } from './helpers/deezer.mjs';

const artworkUrl = 'https://e-cdns-images.dzcdn.net/images/cover/fixture/250x250.jpg';
const track = { ...deezerTrack, title: 'Città', artist: 'Isole', album: 'Porto', duration: 183, artworkUrl };
const song = { id: 'song', title: 'CITTA', artist: 'Isole', album: 'Porto', lyrics: 'Solo in locale' };
const choice = { provider: 'deezer', trackId: track.id };
const post = body => ({ method: 'POST', body });
const put = body => ({ method: 'PUT', body });

test('a queued metadata edit keeps the new private cover returned by the previous commit', async () => {
  const draft = createInitialState();
  draft.songs.push({ ...song, cover: '/covers/fallback.svg' });
  const remote = structuredClone(draft);
  const saver = new WorkspaceSaver({ generation: 0, async request(path, { body }) {
    assert.equal(path, '/songs/song');
    Object.assign(remote.songs[0], body);
    return { workspace: remote };
  } }, draft);
  const cover = saver.run(async () => {
    remote.songs[0].cover = '/api/covers/local';
    return { workspace: remote };
  });
  draft.songs[0].title = 'Nuovo titolo';
  const edit = saver.save(draft);
  await cover;
  assert.deepEqual((await edit).songs[0], { ...song, title: 'Nuovo titolo', cover: '/api/covers/local' });
});

test('cover suggestions require matching editions and resolve ties by album and duration, never by order', () => {
  const alt = { ...track, id: 45, album: 'Raccolta', artworkUrl: artworkUrl + '?alt' };
  const rank = (tracks, overrides) => rankCovers(tracks, 'deezer', { ...song, ...overrides }).suggested;
  assert.equal(rank([alt, track])?.id, track.id);
  assert.equal(rank([track, alt], { album: '' }), null);
  assert.equal(rank([alt, { ...track, duration: 240 }], { album: '', duration: 182 })?.id, alt.id);
  assert.equal(rank([track, { ...track, id: 44 }])?.id, track.id);
  const remaster = { ...track, title: 'Città (Remastered 2010)', version: '(Remastered 2010)' };
  assert.equal(rank([remaster], { duration: 182 })?.id, track.id);
  assert.equal(rank([remaster], { title: 'Isole - Città', album: 'Porto: Isole', duration: 182 })?.id, track.id);
  assert.equal(rank([remaster], { title: 'Isole - Città (Live)', duration: 182 }), null);
  assert.equal(rank([remaster], { duration: 182, album: '' }), null);
  assert.equal(rank([remaster]), null);
  for (const changes of [{ artist: 'Altro' }, { title: 'Città (live)' }, { album: 'Raccolta' },
    { version: 'Remix' }, { artworkUrl: 'https://evil.example/cover.png' }]) {
    assert.equal(rank([{ ...track, ...changes }]), null);
  }
  assert.equal(rank([track], { audio: { original: { duration: 299 } } }), null);
});

test('YouTube Music is a fallback and searches receive only title and artist', async () => {
  const calls = [];
  let available = true;
  const api = { async request(path) {
    calls.push(decodeURIComponent(path));
    if (path.startsWith('/deezer')) {
      if (!available) throw new Error('offline');
      return { tracks: [track] };
    }
    return { tracks: [{ ...track, id: youtubeTrack.id, artworkUrl: youtubeArtwork }] };
  } };
  const lookup = () => searchCovers(api, song, new AbortController().signal);
  assert.equal((await lookup()).suggested.provider, 'deezer');
  assert.deepEqual(calls, ['/deezer/search?q=CITTA Isole']);
  available = false;
  assert.equal((await lookup()).suggested.provider, 'youtube-music');
  assert.deepEqual(calls.slice(1), ['/deezer/search?q=CITTA Isole', '/youtube-music/search?q=CITTA Isole']);
});

test('catalog image transport pins public DNS, rejects redirects, oversized streams and forged image types', async () => {
  let calls = 0;
  const request = ({ url = artworkUrl, address = '8.8.8.8', statusCode = 200, mime = 'image/png', chunks = [png] } = {}) =>
    fetchCatalogCover(url, 'deezer', {
      resolveHost: async () => [{ address, family: 4 }],
      transport(value, options, deliver) {
        calls++;
        const req = new EventEmitter();
        assert.equal(options.agent, false);
        assert.equal(options.headers.Cookie, undefined);
        options.lookup(new URL(value).hostname, { all: true }, (error, records) => {
          if (error) return req.emit('error', error);
          assert.deepEqual(records, [{ address: '8.8.8.8', family: 4 }]);
          deliver(Object.assign(Readable.from(chunks), { statusCode, headers: { 'content-type': mime } }));
        });
        return req;
      },
    });
  await assert.rejects(request({ url: 'https://i.ytimg.com/cover.jpg' }));
  assert.equal(calls, 0);
  assert.deepEqual((await request()).bytes, png);
  await assert.rejects(request({ address: '127.0.0.1' }));
  await assert.rejects(request({ statusCode: 302 }));
  await assert.rejects(request({ chunks: [png, Buffer.alloc(COVER_LIMIT)] }));
  await assert.rejects(request({ mime: 'image/jpeg' }));
  await assert.rejects(request({ mime: 'image/svg+xml' }));
});

test('catalog IDs are scoped to a session, create atomically and protect existing artwork and backups', async t => {
  const fetched = [];
  const backend = await testBackend({ findDeezer: async () => [track],
    fetchCover: async (url, provider) => { fetched.push([url, provider]); return validateImage(png, 'image/png'); } });
  t.after(() => backend.close());
  const a = apiSession(backend.origin), b = apiSession(backend.origin);
  await a.login(); await a.request('/workspace');
  await b.login('user@example.test'); await b.request('/workspace');
  await a.request('/deezer/search?q=Citta');
  const body = { catalogCover: choice };
  await b.request('/songs', post(song));
  const path = '/songs/song/cover';
  assert.equal((await b.request(path, put(body))).status, 422);
  assert.deepEqual(fetched, []);
  const result = await a.request('/songs', post({ ...song, ...body }));
  const saved = result.data.workspace.songs[0];
  assert.match(saved.cover, /^\/api\/covers\//);
  assert.deepEqual(saved, { ...song, cover: saved.cover });
  assert.equal((await a.request(path, put(body))).status, 409);
  assert.equal((await a.request(path, put({ catalogCover: { ...choice, url: artworkUrl } }))).status, 400);
  assert.deepEqual(fetched, [[artworkUrl, 'deezer']]);
  assert.equal((await a.request(path, put({ ...body, replace: true }))).status, 200);
  assert.equal((await b.request(saved.cover.slice(4))).status, 404);
  const backup = (await a.request('/backup')).data;
  assert.equal(backup.attachments.length, 1);
  assert.equal(backup.attachments[0].base64, png.toString('base64'));
  assert.ok(!JSON.stringify(backup).includes(artworkUrl));
});

test('image failure preserves a new song and a late cover cannot overwrite a concurrent change', async t => {
  const gate = Promise.withResolvers(), started = Promise.withResolvers();
  let offline = true;
  const backend = await testBackend({ findDeezer: async () => [track], fetchCover: async () => {
    if (offline) throw new Error('offline');
    started.resolve();
    await gate.promise;
    return validateImage(png, 'image/png');
  } });
  t.after(() => backend.close());
  const a = apiSession(backend.origin), b = apiSession(backend.origin);
  await a.login(); await a.request('/workspace'); await a.request('/deezer/search?q=Citta');
  const result = await a.request('/songs', post({ ...song, catalogCover: choice }));
  assert.deepEqual(result.data.workspace.songs[0], { ...song, cover: '/covers/fallback.svg' });
  await b.login(); await b.request('/workspace');
  offline = false;
  const pending = a.request('/songs/song/cover', put({ catalogCover: choice }));
  await started.promise;
  await b.request('/songs/song', { method: 'PATCH', body: { title: 'Cambio' } });
  gate.resolve();
  assert.equal((await pending).status, 412);
  const backup = (await b.request('/backup')).data;
  assert.deepEqual(backup.attachments, []);
  assert.equal(backup.workspace.songs[0].title, 'Cambio');
});
