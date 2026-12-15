import test from 'node:test';
import assert from 'node:assert/strict';
import { apiSession, png, testBackend } from './helpers/database.mjs';
import { wav } from './helpers/audio.mjs';
import { readWorkspace } from '../server/db.mjs';
import { newSongId, isDatabaseBackup } from '../src/model.js';

const post = body => ({ method: 'POST', body });
const origin = { source: 'lrclib', externalId: '37' };
const version = { lyrics: '\n  È  qui 海 🎵\n\nÈ qui\n', lyricsOrigin: origin, copyright: '© Voci' };

async function setup(t) {
  const backend = await testBackend();
  t.after(() => backend.close());
  const client = apiSession(backend.origin);
  await client.login();
  await client.request('/workspace');
  return { ...backend, client, read: () => readWorkspace(backend.db, backend.admin.id) };
}

test('creazione atomica, rollback dopo INSERT, revisione, isolamento e ripristino JSON v1', async t => {
  const { client, db, read, origin: url } = await setup(t);
  const song = { id: newSongId(), title: 'Riva', artist: 'Due', ...version };
  const b = apiSession(url);
  await b.login('user@example.test');
  await b.request('/workspace');
  await b.request('/setlists', post({ id: 'foreign', name: 'Altra', songIds: [] }));
  await client.request('/setlists', post({ id: 'live', name: 'Serata', songIds: [] }));
  const before = read(), etag = client.etag;
  assert.equal((await client.request('/songs', post({ ...song, setlistId: 'foreign' }))).status, 404);
  assert.deepEqual(read(), before);
  const create = post({ ...song, setlistId: 'live' });
  db.exec("CREATE TRIGGER stop_item BEFORE INSERT ON setlist_items BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  assert.equal((await client.request('/songs', create)).status, 500);
  assert.deepEqual(read(), before);
  db.exec('DROP TRIGGER stop_item');
  assert.equal((await client.request('/songs', create)).status, 200);
  assert.equal(JSON.parse(client.etag) - JSON.parse(etag), 1);
  assert.deepEqual(read().setlists[0].songIds, [song.id]);
  assert.equal((await client.request('/songs', { ...create, headers: { 'If-Match': etag } })).status, 412);
  assert.equal((await b.request('/songs/' + song.id, { method: 'PATCH', body: version })).status, 404);
  const backup = (await client.request('/backup')).data;
  assert.ok(isDatabaseBackup(backup));
  assert.equal((await b.request('/restore', post(backup))).status, 200);
  assert.deepEqual((await b.request('/workspace')).data.workspace, read());
  assert.equal((await b.request('/songs/' + song.id, { method: 'PATCH', body: { lyrics: 'Solo qui' } })).status, 200);
  assert.equal(read().songs[0].lyrics, version.lyrics);
});

test('provenienza facoltativa a campi chiusi, nessun ID inventato o dato temporale nei backup', async t => {
  const { client, read } = await setup(t);
  const song = { id: newSongId(), title: 'Riva', artist: 'Due', ...version };
  const backup = (await client.request('/backup')).data;
  for (const lyricsOrigin of [null, [], {}, { source: 'altro', externalId: null }, { ...origin, externalId: '01' },
    { ...origin, externalId: 37 }, { ...origin, source: 'qq' }, { ...origin, duration: 89 }, { ...origin, uri: 'privato' }]) {
    const invalid = { ...song, lyricsOrigin };
    assert.equal((await client.request('/songs', post(invalid))).status, 400);
    backup.workspace.songs = [invalid];
    assert.equal(isDatabaseBackup(backup), false);
    assert.equal((await client.request('/restore', post(backup))).status, 400);
  }
  assert.deepEqual(read().songs, []);
  for (const source of ['better-lyrics', 'qq', 'kugou']) {
    assert.equal((await client.request('/songs', post({ ...song, id: newSongId(), lyricsOrigin: { source, externalId: null } }))).status, 200);
  }
  assert.equal(new Set(read().songs.map(item => item.id)).size, 3);
});

test('PATCH condivisa conserva cover, due audio, cataloghi, lavori e impostazioni delle scalette, anche in archivio v2', async t => {
  const { client, db, admin, read, origin: url } = await setup(t);
  const id = newSongId(), path = '/songs/' + id;
  const track = { title: 'Registrazione', artist: 'Voci', album: 'Teatro', duration: 215 };
  await client.request('/songs', post({ id, title: 'Brano', artist: 'Due', album: 'Sala', lyrics: 'Privato', copyright: 'Miei',
    deezer: { ...track, id: 33 }, youtubeMusic: { ...track, id: 'YtFixture01' } }));
  for (const [name, offset] of [['prima', 2], ['altra', -1]]) {
    await client.request('/setlists', post({ id: name, name, songIds: [id], liveNotes: { [id]: name },
      pitchOffsets: { [id]: offset }, layout: { columns: offset === 2 ? 2 : 1 } }));
  }
  const raw = async (endpoint, body, method = 'PUT', mime = 'audio/wav') => {
    const response = await fetch(url + '/api' + endpoint, { method, body,
      headers: { Cookie: client.cookie, Origin: url, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag, 'Content-Type': mime } });
    assert.equal(response.status, 200);
    client.etag = response.headers.get('etag');
    await response.body.cancel();
  };
  await raw(path + '/audio/original', wav());
  await raw(path + '/audio/instrumental', wav(2));
  const cover = { method: 'PUT', body: { base64: png.toString('base64'), mime: 'image/png' } };
  assert.equal((await client.request(path + '/cover', cover)).status, 200);
  for (const state of ['ready', 'saved']) {
    db.prepare(`INSERT INTO audio_jobs (user_id,id,source,state,session_hash,delegate_hash,origin,created,updated,accept_until,expires,saved_asset)
      VALUES (?,?,?,?,'','','',0,0,0,?,?)`).run(admin.id, state, JSON.stringify({ songId: id }), state, Date.now() + 60000,
      state === 'saved' ? JSON.stringify(read().songs[0].audio.instrumental) : null);
  }
  const jobs = () => db.prepare('SELECT * FROM audio_jobs ORDER BY id').all();
  const expected = read(), previous = jobs();
  const update = { method: 'PATCH', body: { lyrics: version.lyrics, lyricsOrigin: origin } };
  assert.equal((await client.request(path, { ...update, headers: { 'If-Match': '"0"' } })).status, 412);
  assert.deepEqual(read(), expected);
  assert.equal((await client.request(path, update)).status, 200);
  Object.assign(expected.songs[0], update.body);
  assert.deepEqual(read(), expected);
  assert.deepEqual(jobs(), previous);
  assert.deepEqual((await client.request(read().songs[0].cover.slice(4))).data, png);
  const archive = (await client.request('/backup/archive')).data;
  await client.login('user@example.test');
  await client.request('/workspace');
  await raw('/restore/archive', archive, 'POST', 'application/vnd.vocalsheet.backup');
  const restored = (await client.request('/workspace')).data.workspace;
  assert.deepEqual((await client.request(restored.songs[0].cover.slice(4))).data, png);
  assert.deepEqual(restored, expected);
});
