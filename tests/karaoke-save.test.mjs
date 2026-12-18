import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase, readWorkspace } from '../server/db.mjs';
import { readTiming, timingBytes } from '../server/karaoke.mjs';
import { manifestBytes } from '../server/backup-manifest.mjs';
import { snapshotInstallation } from '../server/media-snapshots.mjs';
import { apiSession, png, testBackend } from './helpers/database.mjs';
import { wav } from './helpers/audio.mjs';
import { path, timing, lyrics, prepare, source, upload } from './helpers/karaoke.mjs';
import { savedVerses } from '../src/karaoke-alignment.js';
import { exportLrc, mappedTime, timingProposal, validateMap } from '../src/karaoke.js';
import { createLyricsSearch } from '../server/lyrics/index.mjs';
import { parseTiming } from '../server/lyrics/timing.mjs';
import { BACKUP_LIMIT } from '../src/model.js';

const hash = text => createHash('sha256').update(text).digest('hex');
const post = body => ({ method: 'POST', body });
const mapping = { version: 1, method: 'manual', status: 'verified', segments: [[[0, 100], [500, 600]], [[2000, 2200], [3000, 3400], [4000, 4500]]] };
const manual = () => ({ version: 1, offsetMs: 5, origin: { source: 'manual', externalId: null },
  lines: savedVerses(lyrics).map(({ index, from, to, tokens }, i) => ({
    index, from, to, start: 100 + i * 1000, end: 800 + i * 1000,
    words: tokens.map(token => ({ from: from + token.from, to: from + token.to, start: 200 + i * 1000, end: 500 + i * 1000 })),
    fragments: [],
  })), pauses: [{ start: 900, end: null }] });

async function setup(t, options) {
  const b = await testBackend(options);
  t.after(() => b.close());
  const client = await prepare(b);
  const get = async () => (await client.request(timing)).data;
  const write = async (method, content, map = false, snapshot) => client.request(timing + (map ? '/map' : ''),
    { method, body: { expected: (snapshot || await get()).expected, content } });
  const workspace = () => readWorkspace(b.db, b.admin.id);
  const song = () => workspace().songs[0];
  const audio = async (role, seconds) => {
    const endpoint = path + '/audio/' + role;
    const status = seconds ? await upload(b, client, endpoint, wav(seconds)) : (await client.request(endpoint, { method: 'DELETE' })).status;
    assert.equal(status, 200);
  };
  return { ...b, client, get, write, workspace, song, audio };
}

test('010 su schema 009 preserva righe, ordine, revisione e dati e inizializza una volta sola', async t => {
  const b = await setup(t);
  const filename = join(b.directory, 'old.sqlite');
  const db = new Database(filename);
  const directory = new URL('../server/migrations/', import.meta.url);
  db.exec('CREATE TABLE schema_migrations(name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  for (const name of readdirSync(directory).sort().filter(name => name < '010')) {
    if (!name.startsWith('009')) db.exec(readFileSync(new URL(name, directory), 'utf8'));
    db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(name, 'fixture');
  }
  db.prepare('ATTACH DATABASE ? AS fixture').run(b.filename);
  const tables = ['users', 'songs', 'setlists', 'setlist_items', 'user_settings', 'audio_assets', 'song_audio'];
  for (const table of tables) db.exec('INSERT INTO main.' + table + ' SELECT * FROM fixture.' + table);
  const snapshot = db => tables.map(table => db.prepare('SELECT rowid,* FROM main.' + table + ' ORDER BY rowid').all());
  const original = snapshot(db);
  db.close();
  const next = openDatabase(filename);
  assert.deepEqual(snapshot(next), original);
  assert.deepEqual(readWorkspace(next, b.admin.id), b.workspace());
  const first = readTiming(next, b.admin.id, 'fixture');
  assert.equal(first.document, null);
  assert.equal(first.expected.textRevision, 1);
  next.close();
  const reopened = openDatabase(filename);
  assert.deepEqual(readTiming(reopened, b.admin.id, 'fixture'), first);
  reopened.close();
});

test('011 ripristina il calcolo del budget su 010 incompleta senza perdere tempi, mappa o revisioni', async t => {
  const b = await setup(t);
  await b.audio('instrumental', 6);
  assert.equal((await b.write('POST', manual())).status, 200);
  assert.equal((await b.write('PUT', mapping, true)).status, 200);
  const before = await b.get();
  const workspace = b.workspace();
  const bytes = timingBytes(b.db, b.admin.id);
  const tables = ['karaoke_documents', 'karaoke_maps'];
  for (const missing of [[], tables, [tables[0]], [tables[1]]]) {
    b.db.prepare("DELETE FROM schema_migrations WHERE name='011-karaoke-bytes.sql'").run();
    for (const table of missing) b.db.exec(`ALTER TABLE ${table} DROP COLUMN bytes`);
    const db = openDatabase(b.filename);
    try {
      assert.equal(timingBytes(db, b.admin.id), bytes);
      assert.deepEqual(readWorkspace(db, b.admin.id), workspace);
      assert.deepEqual(db.pragma('foreign_key_check'), []);
    } finally { db.close(); }
    assert.deepEqual(await b.get(), before);
  }
  assert.equal((await b.write('DELETE')).status, 200);
  assert.equal((await b.write('POST', manual())).status, 200);
  assert.equal((await b.write('PUT', mapping, true)).status, 200);
  const reopened = openDatabase(b.filename);
  try {
    assert.deepEqual(readTiming(reopened, b.admin.id, 'fixture').map.segments, mapping.segments);
    assert.equal(timingBytes(reopened, b.admin.id), bytes);
  } finally { reopened.close(); }
});

test('documento condiviso, proprietari isolati, controllo sessione, correzioni, sostituzione e riapertura', async t => {
  const b = await setup(t);
  const before = await b.get();
  assert.equal(before.expected.textHash, hash(lyrics));
  const body = { expected: before.expected, content: manual() };
  const other = apiSession(b.origin);
  await other.login('user@example.test');
  await other.request('/workspace');
  assert.equal((await other.request(timing)).status, 404);
  await other.request('/songs', post({ id: 'fixture', title: 'Riva', artist: 'Isole', lyrics }));
  assert.equal((await other.request(timing, post(body))).status, 412);
  for (const headers of [{ Origin: 'https://other.invalid' }, { 'X-CSRF-Token': '' }, { 'If-Match': '"0"' }]) {
    assert.ok([403, 412].includes((await b.client.request(timing, { ...post(body), headers })).status));
  }
  assert.equal((await b.write('POST', manual())).status, 200);
  assert.equal((await b.write('POST', manual())).status, 412);
  assert.equal((await other.request(timing)).data.document, null);
  assert.equal(b.song().timing.coverage, 'complete');
  assert.deepEqual(b.workspace().setlists.map(set => set.songIds), [['fixture'], ['fixture']]);
  assert.ok(!JSON.stringify(b.workspace()).includes('"words"'));
  const detail = await b.get();
  assert.ok(!JSON.stringify(detail.document).includes('estate'));
  assert.equal(detail.document.recording.hash, hash(wav(5)));
  assert.equal(exportLrc(lyrics, detail.document).text, '[00:00.11]  L’estate 🌙\n[00:01.11]Citta\u0300\n[00:02.11]Citta\u0300\n');
  const updated = manual();
  updated.lines[0].end = null;
  updated.lines[1].start = null;
  updated.lines[1].words[0].end = null;
  assert.equal((await b.write('PATCH', updated)).status, 200);
  assert.equal(b.song().timing.coverage, 'partial');
  const partial = await b.get();
  assert.ok(partial.document.lines[0].corrected);
  assert.equal(exportLrc(lyrics, partial.document).missing, 1);
  assert.equal((await b.write('DELETE', undefined, false, detail)).status, 412);
  const reopened = openDatabase(b.filename);
  assert.deepEqual(readTiming(reopened, b.admin.id, 'fixture').document, partial.document);
  reopened.close();
  assert.equal((await b.write('PUT', manual())).status, 200);
  assert.equal((await b.get()).document.revision, 3);
  assert.equal((await b.write('DELETE')).status, 200);
  assert.equal((await b.get()).document, null);
  assert.equal((await b.write('POST', manual(), false, before)).status, 412);
});

test('rifiuta tipi, riferimenti, grafemi spezzati, ordine, offset, quantità e durata senza mutare lo studio', async t => {
  const b = await setup(t);
  const initial = await b.get();
  for (const change of [
    c => c.version++, c => c.extra = null, c => c.origin.externalId = '2', c => c.origin.source = 'bogus',
    c => c.lines[0].from++, c => c.lines[0].index = 2, c => c.lines[2].index = 3.1,
    c => c.lines[0].words[0].from++, c => c.lines[1].words[0].to--, c => c.lines[0].words[0].start = 99,
    c => c.lines[0].fragments.push({ from: 11, to: 12, start: 510, end: 555 }),
    c => c.lines[0].fragments.push({ ...c.lines[0].words[0] }),
    c => c.lines[0].start = '1', c => c.lines[0].end = 123.5, c => delete c.lines[0].end,
    c => c.lines[1].start = 750, c => c.lines.reverse(), c => c.lines[2].end = 4996,
    c => c.pauses[0].start = 200, c => c.offsetMs = -101, c => c.offsetMs = null,
    c => c.lines = Array(20001).fill(null), c => c.lines[0].fragments = Array(30001).fill(null),
    c => c.lines[0].words = Array(50001).fill(null),
  ]) {
    const content = manual();
    change(content);
    assert.equal((await b.write('POST', content, false, initial)).status, 400, String(change));
  }
  assert.equal((await b.write('POST', { ...manual(), huge: 'x'.repeat(7 * 1024 ** 2) }, false, initial)).status, 413);
  initial.expected.original.hash = '1'.repeat(64);
  assert.equal((await b.write('POST', manual(), false, initial)).status, 412);
  assert.equal((await b.get()).etag, initial.etag);
  assert.equal(b.song().timing, undefined);
});

test('conferma legata a testo, tempi e mappa, rollback del brano e della cover, A→B→A', async t => {
  const b = await setup(t);
  const old = await b.get();
  const patch = body => b.client.request(path, { method: 'PATCH', body });
  await b.client.request(path + '/cover', { method: 'PUT', body: { mime: 'image/png', base64: png.toString('base64') } });
  await b.write('POST', manual());
  const first = b.song().timing;
  assert.equal((await patch({ title: 'Altra', album: 'Disco', artist: 'Noi', copyright: '©' })).status, 200);
  await b.client.request('/setlists/prima/items/fixture', { method: 'PATCH', body: { notes: 'Prova', pitchSemitones: 2 } });
  assert.deepEqual(b.song().timing, first);
  const change = { title: 'B', lyrics: lyrics + ' ', cover: '/covers/fallback.svg' };
  assert.equal((await patch(change)).status, 409);
  await b.write('PATCH', { ...manual(), offsetMs: 42 });
  assert.equal((await patch({ ...change, removeTiming: first })).status, 412);
  const second = b.song().timing;
  await b.audio('instrumental', 6);
  assert.equal((await b.write('PUT', mapping, true)).status, 200);
  assert.equal((await patch({ ...change, removeTiming: second })).status, 412);
  const before = b.workspace(), detail = await b.get();
  const confirmed = { ...change, removeTiming: b.song().timing };
  b.db.exec("CREATE TRIGGER stop_change BEFORE UPDATE OF revision ON users BEGIN SELECT RAISE(ABORT,'rollback'); END");
  assert.equal((await patch(confirmed)).status, 500);
  assert.deepEqual(b.workspace(), before);
  assert.deepEqual(await b.get(), detail);
  assert.deepEqual((await b.client.request(b.song().cover.slice(4))).data, png);
  b.db.exec('DROP TRIGGER stop_change');
  assert.equal((await patch(confirmed)).status, 200);
  assert.equal((await b.get()).map, null);
  assert.equal(b.song().timing, undefined);
  assert.equal((await patch({ lyrics })).status, 200);
  const current = await b.get();
  assert.equal(current.expected.textHash, old.expected.textHash);
  assert.equal(current.expected.textRevision, old.expected.textRevision + 2);
  assert.equal((await b.write('POST', manual(), false, { expected: { ...current.expected, textRevision: old.expected.textRevision } })).status, 412);
  await b.write('POST', manual());
  assert.equal((await patch(confirmed)).status, 412);
  assert.equal((await b.client.request(path, { method: 'DELETE' })).status, 200);
  assert.equal((await b.client.request(timing)).status, 404);
  assert.equal(b.db.prepare('SELECT count(*) n FROM karaoke_state').get().n, 0);
});

test('mappa verificata a tratti, inversa, tagli, sostituzioni e riferimento storico senza pin', async t => {
  const b = await setup(t);
  await b.write('POST', manual());
  await b.audio('instrumental', 6);
  const initial = await b.get();
  assert.equal(b.song().timing.base, 'unverified');
  for (const segments of [[], [[[0, 0]]], [[[0, 1], [1, 1]]], [[[0, 0], [1, 1]], [[2, 1], [3, 5]]],
    [[[300, 10], [200, 300]]], [[[0, 0], [5001, 5500]]], [[[0, 0], [4000, 6001]]]]) {
    assert.equal((await b.write('PUT', { ...mapping, segments }, true)).status, 400);
  }
  for (const status of ['incompatible', 'unverified']) {
    assert.equal((await b.write('PUT', { ...mapping, status, segments: [] }, true)).status, 200);
    assert.equal(mappedTime((await b.get()).map, 25), null);
  }
  assert.equal((await b.write('DELETE', undefined, true)).status, 200);
  assert.equal((await b.write('PUT', mapping, true)).status, 200);
  const { map, document } = await b.get();
  assert.deepEqual(document, initial.document);
  assert.equal(mappedTime(map, 500), 600);
  assert.equal(mappedTime(map, 501), null);
  assert.equal(mappedTime(map, 1200, true), null);
  assert.equal(mappedTime(map, 2500), 2800);
  assert.equal(mappedTime(map, 2800, true), 2500);
  assert.equal(mappedTime(map, 4001), null);
  assert.equal(mappedTime({ ...map, segments: [[[0, 0], [4000, 4000]]] }, 106), 106);
  assert.throws(() => validateMap({ ...map, timingRevision: 42 }, document, initial.expected.instrumental));
  assert.deepEqual(exportLrc(lyrics, document, map), { text: '[00:00.21]  L’estate 🌙\n[00:02.33]Citta\u0300\n', missing: 1 });
  await b.audio('original');
  assert.equal(b.song().timing.original, 'absent');
  b.storage.reconcile(b.db);
  assert.equal(b.db.prepare('SELECT count(*) n FROM audio_assets WHERE id=?').get(document.recording.id).n, 0);
  assert.deepEqual((await b.get()).map, map);
  assert.deepEqual((await b.get()).document, document);
  await b.audio('original', 4);
  assert.equal(b.song().timing.original, 'unverified');
  assert.deepEqual((await b.get()).map, map);
  await b.audio('original', 5);
  assert.equal(b.song().timing.original, 'verified');
  assert.notEqual(b.song().audio.original.id, document.recording.id);
  await b.audio('instrumental', 6);
  assert.deepEqual((await b.get()).map, map);
  await b.audio('instrumental', 7);
  assert.equal((await b.get()).map, null);
  assert.equal(b.song().timing.base, 'unverified');
  await b.write('PUT', mapping, true);
  await b.audio('instrumental');
  assert.equal((await b.get()).map, null);
  assert.deepEqual((await b.get()).document, document);
  await b.audio('instrumental', 6);
  await b.write('PUT', mapping, true);
  await b.audio('original', 4);
  await b.write('PUT', manual());
  assert.equal((await b.get()).map, null);
  assert.equal(b.song().timing.original, 'verified');
});

test('archivi con e senza originale, hash, budget, rinomina storica, rollback e copia JSON v1', async t => {
  const b = await setup(t);
  await b.write('POST', manual());
  await b.audio('instrumental', 6);
  await b.write('PUT', mapping, true);
  const correction = manual();
  correction.lines[0].start = 0;
  await b.write('PATCH', correction);
  const original = await b.get();
  const other = apiSession(b.origin);
  await other.login('user@example.test');
  await other.request('/workspace');
  const restore = bytes => upload(b, other, '/restore/archive', bytes, true);
  const exportArchive = async () => (await b.client.request('/backup/archive')).data;
  for (const withVoice of [true, false]) {
    if (!withVoice) await b.audio('original');
    const archive = await exportArchive();
    assert.equal(await restore(archive), 200);
    const current = (await other.request(timing)).data;
    assert.deepEqual(current.document, original.document);
    assert.deepEqual(current.map, original.map);
    assert.equal(Boolean(current.expected.original), withVoice);
    assert.notEqual(current.expected.generation, original.expected.generation);
  }
  const bytes = await exportArchive();
  const size = bytes.readUInt32BE(8);
  const manifest = JSON.parse(bytes.subarray(12, size + 12));
  const { karaoke, ...without } = manifest;
  assert.equal(manifestBytes(b.db, b.admin.id, b.workspace()), size);
  assert.equal(timingBytes(b.db, b.admin.id), size - Buffer.byteLength(JSON.stringify(without)));
  assert.equal(karaoke[0].document.lines[0].corrected, true);
  const pack = callback => {
    const value = structuredClone(manifest);
    callback(value, value.karaoke[0]);
    const json = Buffer.from(JSON.stringify(value)), header = Buffer.from(bytes.subarray(0, 12));
    header.writeUInt32BE(json.length, 8);
    return Buffer.concat([header, json, bytes.subarray(size + 12)]);
  };
  const sign = entry => { entry.hash = hash(JSON.stringify([entry.songId, entry.document, entry.map])); };
  const before = (await other.request(timing)).data;
  const tooBig = Buffer.from(bytes.subarray(0, 12));
  tooBig.writeUInt32BE(BACKUP_LIMIT + 1, 8);
  for (const damaged of [
    tooBig, bytes.subarray(0, -1), pack((_, entry) => entry.hash = '1'.repeat(64)),
    pack((_, entry) => { entry.songId = 'ghost'; sign(entry); }),
    pack((_, entry) => { entry.document.textHash = '1'.repeat(64); sign(entry); }),
    pack((_, entry) => { entry.map.baseHash = '2'.repeat(64); sign(entry); }),
    pack((_, entry) => { entry.map.timingRevision++; sign(entry); }),
    pack((_, entry) => { entry.document.recording.hash = '3'.repeat(64); sign(entry); }),
    pack((_, entry) => { entry.document.lines[0].to++; sign(entry); }),
    pack((m, entry) => m.karaoke.push(entry)),
  ]) {
    assert.equal(await restore(damaged), 400);
    assert.deepEqual((await other.request(timing)).data, before);
  }
  b.db.exec("CREATE TRIGGER stop_import BEFORE INSERT ON karaoke_maps BEGIN SELECT RAISE(ABORT,'rollback'); END");
  assert.equal(await restore(bytes), 500);
  assert.deepEqual((await other.request(timing)).data, before);
  b.db.exec('DROP TRIGGER stop_import');
  const historical = pack(m => { m.workspace.songs[0].trackId = 42; });
  assert.equal(await restore(historical), 200);
  const song = readWorkspace(b.db, b.ordinary.id).songs[0];
  assert.match(song.id, /^song-/);
  assert.deepEqual((await other.request('/songs/' + song.id + '/timing')).data.map, original.map);
  assert.equal(await restore(pack(m => { delete m.karaoke; })), 200);
  assert.equal((await other.request(timing)).data.document, null);
  await b.audio('instrumental');
  assert.equal((await b.client.request('/backup')).status, 409);
  const emergency = (await b.client.request('/backup?metadata=1')).data;
  assert.equal(emergency.incomplete, true);
  assert.equal((await other.request('/restore', post(emergency))).status, 200);
  assert.equal((await other.request(timing)).data.document, null);
});

test('snapshot SQLite e media conserva frammenti, ambiguità e mappa della sola base', async t => {
  const b = await setup(t);
  const doc = manual();
  doc.lines.splice(1);
  doc.ambiguous = [2, 3];
  const first = doc.lines[0];
  first.words = [];
  first.fragments = [{ from: 2, to: 5, start: 200, end: 311 }, { from: 5, to: 10, start: 311, end: null }];
  assert.equal((await b.write('POST', { ...doc, ambiguous: [0] })).status, 400);
  assert.equal((await b.write('POST', doc)).status, 200);
  await b.audio('instrumental', 6);
  await b.write('PUT', mapping, true);
  await b.audio('original');
  const destination = join(b.directory, 'snapshot.sqlite');
  await snapshotInstallation(b.db, b.storage, destination);
  assert.equal(readdirSync(destination + '.media').length, 1);
  const copy = openDatabase(destination);
  try {
    const snapshot = readTiming(copy, b.admin.id, 'fixture');
    assert.deepEqual(snapshot.document.lines, doc.lines);
    assert.deepEqual(snapshot.document.ambiguous, [2, 3]);
    assert.deepEqual(snapshot.map.segments, mapping.segments);
    assert.equal(snapshot.expected.original, null);
    assert.deepEqual(copy.pragma('foreign_key_check'), []);
  } finally { copy.close(); }
});

test('SimpMusic elabora solo LRC locali, separa le provenienze e conserva i tempi nel backup', async t => {
  const calls = [];
  const b = await setup(t, { findLyrics: createLyricsSearch({ fetchImpl: async url => calls.push(url) }) });
  const initial = await b.get();
  const input = { source: 'simpmusic', lrc: '[offset:25]\n' + source };
  const parse = body => b.client.request('/lyrics/timing', post(body));
  assert.equal((await b.client.request('/lyrics/search', post(input))).status, 400);
  for (const body of [{ ...input, title: 'Riva' }, { ...input, lrc: 'Senza tempi' },
    { ...input, lrc: '[00:80.00]Errore' }, { ...input, lrc: '[00:00.00]<img src=x>' },
    { ...input, lrc: '[00:01.00]' }, { ...input, lrc: 12 }]) {
    assert.equal((await parse(body)).status, 400);
  }
  assert.equal((await parse({ ...input, lrc: source.repeat(500) })).status, 413);
  const result = await parse(input);
  assert.equal(result.status, 200);
  assert.deepEqual(calls, []);
  assert.deepEqual(await b.get(), initial);
  const [item] = result.data.results;
  assert.equal(item.timing.offsetMs, 25);
  const { content } = timingProposal(lyrics, item.timing, 5000);
  assert.deepEqual(content.origin, { source: 'simpmusic', externalId: null });
  assert.deepEqual(content.lines.map(line => [line.start, line.end]), [[105, null], [1000, null], [2300, null]]);
  assert.equal((await b.write('POST', { ...content, origin: { source: 'simpmusic', externalId: 'YtFixture01' } })).status, 400);
  assert.equal((await b.write('POST', content)).status, 200);
  const archive = (await b.client.request('/backup/archive')).data;
  assert.equal(await upload(b, b.client, '/restore/archive', archive, true), 200);
  assert.deepEqual((await b.get()).document.origin, content.origin);
  assert.equal(b.song().lyrics, lyrics);
  assert.equal(b.song().copyright, 'Miei');
  assert.equal(b.song().lyricsOrigin.source, 'qq');
});

test('ricerca con limiti HTTP condivisi e salvataggio esplicito di LRC, TTML e QRC su testo indipendente', async t => {
  let now = 0;
  const calls = [];
  const findLyrics = createLyricsSearch({ now: () => now, fetchImpl: async url => {
    calls.push(url.href);
    if (url.hostname === 'lrclib.net') return Response.json([{ trackName: 'Riva', artistName: 'Isole', id: 21,
      instrumental: false, syncedLyrics: source, plainLyrics: 'Testo semplice' }]);
    if (url.pathname.includes('/qq/')) return Response.json({ provider: 'qq',
      lyrics: '<QrcInfos><LyricInfo><Lyric_1 LyricContent="[1200,600]Città(1200,500)"/></LyricInfo></QrcInfos>' });
    return Response.json({ ttml: '<tt><body><p begin="0.1s" end="0.8s"><span begin="0.2s" end="0.6s">L’estate</span></p></body></tt>' });
  } });
  const b = await setup(t, { findLyrics });
  const query = { source: 'lrclib', title: 'Riva', artist: 'Isole' };
  const initial = await b.get();
  assert.equal((await b.client.request('/lyrics/timing', { ...post(query), headers: { 'X-CSRF-Token': '' } })).status, 403);
  const search = async source => (await b.client.request('/lyrics/timing', post({ ...query, source }))).data.results[0];
  const lrc = await search('lrclib');
  assert.equal(lrc.lyrics, 'Testo semplice');
  assert.equal((await b.client.request('/lyrics/search', post(query))).status, 429);
  now += 1001;
  assert.equal((await b.client.request('/lyrics/search', post(query))).data.results[0].timing, undefined);
  const ttml = await search('better-lyrics');
  assert.equal((await b.client.request('/lyrics/search', post({ ...query, source: 'qq' }))).status, 429);
  now += 1001;
  const qrc = await search('qq');
  assert.ok(calls.every(url => !url.includes('Miei') && !url.includes('estate')));
  assert.deepEqual(await b.get(), initial);
  const proposal = timingProposal(lyrics, lrc.timing, 5000);
  assert.equal((await b.write('POST', proposal.content)).status, 200);
  assert.equal((await b.get()).document.lines[1].end, null);
  assert.equal((await b.write('PUT', timingProposal(lyrics, ttml.timing, 5000).content)).status, 200);
  assert.equal((await b.get()).document.lines[0].words[0].start, 200);
  const ambiguous = timingProposal(lyrics, qrc.timing, 5000);
  assert.equal(ambiguous.content.lines.length, 0);
  assert.deepEqual(ambiguous.content.ambiguous, [2, 3]);
  assert.ok(ambiguous.comparison.issues.includes('ambiguous'));
  const paired = parseTiming(qrc, '<QrcInfos><LyricInfo><Lyric_1 LyricContent="[1200,600]Città(1200,500)\n[2300,600]Città(2300,500)"/></LyricInfo></QrcInfos>');
  assert.equal((await b.write('PUT', timingProposal(lyrics, paired, 5000).content)).status, 200);
  assert.equal((await b.get()).document.lines[1].words[0].end, 2800);
  assert.equal(b.song().lyrics, lyrics);
  assert.equal(b.song().lyricsOrigin.source, 'qq');
});
