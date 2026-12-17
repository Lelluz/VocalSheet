import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import { recording, validateDocument, validateMap } from '../src/karaoke.js';
import { fail } from './auth.mjs';

const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const invalid = (message = 'Dati della sincronizzazione non validi.') => fail(400, 'TIMING_INVALID', message);
const conflict = () => fail(412, 'TIMING_CONFLICT', 'Testo, tempi o audio cambiati. Confronta la versione salvata prima di riprovare.');
const fields = (item, allowed) => {
  if (!item || typeof item !== 'object' || Array.isArray(item) || !same(Object.keys(item).sort(), allowed.sort())) throw invalid();
};
function validate(document, lyrics, map, base) {
  try {
    const coverage = validateDocument(document, lyrics, digest(lyrics));
    if (map !== null) validateMap(map, document, base);
    return coverage;
  } catch (error) { throw invalid(error instanceof RangeError ? error.message : undefined); }
}

// The 009 migration also reads a workspace and checks its budget, before 010 exists.
export const karaokeInstalled = db => Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='karaoke_state'").get());

export function attachTimingSummaries(db, owner, songs) {
  if (!karaokeInstalled(db)) return;
  const rows = db.prepare(`SELECT s.song_id, s.generation, s.text_revision, s.revision, s.map_revision,
      d.coverage, d.original_hash, m.status
    FROM karaoke_documents d JOIN karaoke_state s USING(user_id,song_id)
    LEFT JOIN karaoke_maps m USING(user_id,song_id) WHERE d.user_id=?`).all(owner);
  const byId = new Map(rows.map(row => [row.song_id, row]));
  for (const song of songs) {
    const row = byId.get(song.id);
    if (!row) continue;
    const audio = song.audio;
    song.timing = {
      generation: row.generation, textRevision: row.text_revision, revision: row.revision, mapRevision: row.map_revision,
      coverage: row.coverage,
      original: !audio?.original ? 'absent' : audio.original.hash === row.original_hash ? 'verified' : 'unverified',
      base: audio?.instrumental ? row.status ?? 'unverified' : 'absent',
    };
  }
}

export function readTiming(db, owner, id) {
  const row = db.prepare(`SELECT s.*, songs.data AS song, d.data AS document, m.data AS map
    FROM karaoke_state s JOIN songs ON songs.user_id=s.user_id AND songs.id=s.song_id
    LEFT JOIN karaoke_documents d ON d.user_id=s.user_id AND d.song_id=s.song_id
    LEFT JOIN karaoke_maps m ON m.user_id=s.user_id AND m.song_id=s.song_id
    WHERE s.user_id=? AND s.song_id=?`).get(owner, id);
  if (!row) throw fail(404, 'NOT_FOUND', 'Brano non trovato.');
  const assets = db.prepare(`SELECT role,id,hash,duration FROM song_audio s JOIN audio_assets a
    ON a.user_id=s.user_id AND a.id=s.asset_id WHERE s.user_id=? AND s.song_id=?`).all(owner, id);
  const song = JSON.parse(row.song);
  const expected = {
    generation: row.generation, textRevision: row.text_revision, textHash: digest(song.lyrics),
    revision: row.revision, mapRevision: row.map_revision,
    original: recording(assets.find(asset => asset.role === 'original')),
    instrumental: recording(assets.find(asset => asset.role === 'instrumental')),
  };
  return { songId: id, lyrics: song.lyrics, expected, document: JSON.parse(row.document), map: JSON.parse(row.map) };
}

function removeTiming(db, owner, id) {
  db.prepare('DELETE FROM karaoke_documents WHERE user_id=? AND song_id=?').run(owner, id);
  db.prepare('UPDATE karaoke_state SET revision=revision+1 WHERE user_id=? AND song_id=?').run(owner, id);
}

export function confirmLyricsChange(db, owner, current, lyrics, confirmation) {
  if (current.timing && lyrics !== current.lyrics) {
    if (!confirmation) throw fail(409, 'TIMING_CONFIRM', 'Conferma la perdita della sincronizzazione in tutte le scalette.');
    if (!same(confirmation, current.timing)) throw conflict();
    removeTiming(db, owner, current.id);
  } else if (confirmation !== undefined) throw conflict();
}

function storeDocument(db, owner, id, document, coverage) {
  db.prepare(`INSERT INTO karaoke_documents(user_id,song_id,data,coverage) VALUES (?,?,?,?)
    ON CONFLICT(user_id,song_id) DO UPDATE SET data=excluded.data,coverage=excluded.coverage`)
    .run(owner, id, JSON.stringify(document), coverage);
  db.prepare('UPDATE karaoke_state SET text_revision=?,revision=? WHERE user_id=? AND song_id=?')
    .run(document.textRevision, document.revision, owner, id);
}

function storeMap(db, owner, id, map) {
  db.prepare(`INSERT INTO karaoke_maps(user_id,song_id,data) VALUES (?,?,?)
    ON CONFLICT(user_id,song_id) DO UPDATE SET data=excluded.data`).run(owner, id, JSON.stringify(map));
  db.prepare('UPDATE karaoke_state SET map_revision=? WHERE user_id=? AND song_id=?').run(map.revision, owner, id);
}

// Called only inside the workspace transaction. A PATCH edits the historical time axis.
// A PUT explicitly replaces it with the current recording and discards old corrections.
export function writeTiming(db, owner, id, isMap, method, body) {
  const { expected, document, map, lyrics } = readTiming(db, owner, id);
  fields(body, method === 'DELETE' ? ['expected'] : ['expected', 'content']);
  if (!same(body.expected, expected)) throw conflict();
  if (method === 'DELETE') {
    if (!document || isMap && !map) throw conflict();
    if (isMap) db.prepare('DELETE FROM karaoke_maps WHERE user_id=? AND song_id=?').run(owner, id);
    else removeTiming(db, owner, id);
    return;
  }
  const { content } = body;
  if (isMap) {
    if (!document || !expected.instrumental || method !== 'PUT') throw invalid();
    fields(content, ['version', 'method', 'status', 'segments']);
    const next = { ...content, revision: expected.mapRevision + 1, timingRevision: document.revision,
      originalHash: document.recording.hash, baseHash: expected.instrumental.hash };
    validate(document, lyrics, next, expected.instrumental);
    storeMap(db, owner, id, next);
    return;
  }
  if (!['POST', 'PATCH', 'PUT'].includes(method) || Boolean(document) !== (method !== 'POST')) throw conflict();
  fields(content, ['version', 'origin', 'offsetMs', 'lines', 'pauses', ...(content?.ambiguous !== undefined ? ['ambiguous'] : [])]);
  const correcting = method === 'PATCH';
  if (correcting && !same(document.origin, content.origin)) throw invalid();
  const audio = correcting ? document.recording : expected.original;
  if (!audio) throw invalid('Collega la traccia con voce prima di creare una sincronizzazione.');
  const next = { ...content, recording: audio, textRevision: expected.textRevision,
    textHash: expected.textHash, revision: expected.revision + 1 };
  const keepMap = map && audio.hash === map.originalHash;
  const updatedMap = keepMap ? { ...map, timingRevision: next.revision } : null;
  const coverage = validate(next, lyrics, updatedMap, expected.instrumental);
  if (correcting) {
    const before = new Map(document.lines.map(line => [line.index, line]));
    for (const line of next.lines) {
      if (!same(before.get(line.index), line)) line.corrected = true;
    }
    validate(next, lyrics, updatedMap, expected.instrumental);
  }
  storeDocument(db, owner, id, next, coverage);
  if (updatedMap) storeMap(db, owner, id, updatedMap);
  else if (map) db.prepare('DELETE FROM karaoke_maps WHERE user_id=? AND song_id=?').run(owner, id);
}

const checksum = (songId, document, map) => digest(JSON.stringify([songId, document, map]));
export function archiveTimings(db, owner) {
  return db.prepare(`SELECT d.song_id, d.data AS document, m.data AS map FROM karaoke_documents d
    LEFT JOIN karaoke_maps m USING(user_id,song_id) WHERE d.user_id=? ORDER BY d.song_id`).all(owner).map(row => {
    const document = JSON.parse(row.document), map = JSON.parse(row.map), songId = row.song_id;
    return { songId, document, map, hash: checksum(songId, document, map) };
  });
}

// Account for the exact UTF-8 envelope without reading other songs' documents on every write.
export function timingBytes(db, owner) {
  if (!karaokeInstalled(db)) return 0;
  const rows = db.prepare(`SELECT d.song_id, d.bytes AS doc,
    coalesce(m.bytes,4) AS mapping FROM karaoke_documents d
    LEFT JOIN karaoke_maps m USING(user_id,song_id) WHERE d.user_id=?`).all(owner);
  return rows.length ? Buffer.byteLength(',"karaoke":[]') + rows.length - 1 + rows.reduce((total, row) =>
    total + row.doc + row.mapping + Buffer.byteLength(JSON.stringify({ songId: row.song_id, document: null, map: null, hash: '0'.repeat(64) })) - 8, 0) : 0;
}

export function validateArchiveTimings(entries, songs, audio) {
  const library = new Map(songs.map(song => [song.id, song]));
  const assets = new Map(audio.map(asset => [asset.id, recording(asset)]));
  const durations = new Map(audio.map(asset => [asset.hash, recording(asset).durationMs]));
  for (const entry of entries) {
    fields(entry, ['songId', 'document', 'map', 'hash']);
    const { songId, document, map, hash } = entry;
    const song = library.get(songId);
    if (!song || hash !== checksum(songId, document, map)) throw invalid('Impronta della sincronizzazione non valida.');
    library.delete(songId);
    validate(document, song.lyrics, map, recording(song.audio?.instrumental));
    const historical = document.recording;
    if (assets.has(historical.id) && !same(assets.get(historical.id), historical)
      || durations.has(historical.hash) && durations.get(historical.hash) !== historical.durationMs) throw invalid();
    assets.set(historical.id, historical);
    durations.set(historical.hash, historical.durationMs);
  }
}

export function restoreTimings(db, owner, entries) {
  for (const { songId, document, map } of entries) {
    const { lyrics, expected } = readTiming(db, owner, songId);
    const coverage = validate(document, lyrics, map, expected.instrumental);
    if (expected.original?.hash === document.recording.hash && expected.original.durationMs !== document.recording.durationMs) throw invalid();
    storeDocument(db, owner, songId, document, coverage);
    if (map) storeMap(db, owner, songId, map);
  }
}
