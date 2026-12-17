import Database from 'better-sqlite3';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInitialState } from '../src/data.js';
import { normalizeWorkspace, normalizeLayout, pitchOffset, liveNote, localSong, isStoredSong, isWorkspace } from '../src/model.js';
import { migrateSongs } from './song-migration.mjs';
import { checkBackupBudget } from './backup-manifest.mjs';
import { audioMetadata } from './audio-storage.mjs';
import { attachTimingSummaries } from './karaoke.mjs';

export const databasePath = () => resolve(process.env.VOCALSHEET_DB || 'data/vocalsheet.sqlite');

export function openDatabase(filename = databasePath()) {
  if (filename !== ':memory:') {
    const target = resolve(filename).toLowerCase();
    for (const directory of ['../dist/', '../public/']) {
      const root = fileURLToPath(new URL(directory, import.meta.url)).toLowerCase();
      if (target.startsWith(root.endsWith(sep) ? root : root + sep)) throw new Error('Il database deve essere fuori da dist/ e public/.');
    }
  }
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const directory = new URL('./migrations/', import.meta.url);
  const migrate = db.transaction(() => {
    for (const name of readdirSync(directory).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
      if (db.prepare('SELECT 1 FROM schema_migrations WHERE name=?').get(name)) continue;
      const sql = readFileSync(new URL(name, directory), 'utf8');
      if (name === '009-local-song-ids.sql') {
        migrateSongs(db, sql, owner => {
          const workspace = readWorkspace(db, owner);
          if (!isWorkspace(workspace)) throw new Error('Studio non valido dopo la conversione.');
          checkBackupBudget(db, owner, workspace);
        });
      } else if (name === '011-karaoke-bytes.sql') {
        // table_info omits generated columns, including the STORED ones in the final 010.
        for (const table of ['karaoke_documents', 'karaoke_maps']) {
          if (!db.pragma(`table_xinfo(${table})`).some(column => column.name === 'bytes')) {
            db.exec(sql.replace('__karaoke_table__', table));
          }
        }
      } else db.exec(sql);
      db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(name, new Date().toISOString());
    }
  });
  try { migrate.immediate(); }
  catch (error) { db.close(); throw error; }
  return db;
}

export function readWorkspace(db, userId) {
  const settings = db.prepare('SELECT data FROM user_settings WHERE user_id=?').get(userId);
  const items = db.prepare('SELECT * FROM setlist_items WHERE user_id=? ORDER BY position').all(userId);
  const audio = db.prepare('SELECT a.*,s.song_id,s.role FROM audio_assets a JOIN song_audio s ON a.user_id=s.user_id AND a.id=s.asset_id WHERE a.user_id=?').all(userId);
  const workspace = normalizeWorkspace({
    ...createInitialState(), ...(settings ? JSON.parse(settings.data) : {}),
    songs: db.prepare('SELECT * FROM songs WHERE user_id=? ORDER BY rowid').all(userId).map(row => ({
      ...JSON.parse(row.data), cover: row.cover_id ? `/api/covers/${row.cover_id}` : '/covers/fallback.svg',
      ...(audio.some(asset => asset.song_id === row.id) ? { audio: Object.fromEntries(audio.filter(asset => asset.song_id === row.id).map(asset => [asset.role, audioMetadata(asset)])) } : {}),
    })),
    setlists: db.prepare('SELECT * FROM setlists WHERE user_id=? ORDER BY rowid').all(userId).map(row => ({
      id: row.id, name: row.name, description: row.description,
      layout: JSON.parse(row.layout),
      songIds: items.filter(item => item.setlist_id === row.id).map(item => item.song_id),
      liveNotes: Object.fromEntries(items.filter(item => item.setlist_id === row.id && item.live_notes).map(item => [item.song_id, item.live_notes])),
      pitchOffsets: Object.fromEntries(items.filter(item => item.setlist_id === row.id && item.pitch_semitones !== 0).map(item => [item.song_id, item.pitch_semitones])),
    })),
  });
  attachTimingSummaries(db, userId, workspace.songs);
  return workspace;
}

export function saveSettings(db, userId, workspace) {
  const { settings, activeSetId, selectedSongId } = normalizeWorkspace(workspace);
  db.prepare('INSERT INTO user_settings VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data')
    .run(userId, JSON.stringify({ settings, activeSetId, selectedSongId }));
}

export function saveSong(db, userId, song, coverId = null) {
  const { cover, audio, ...data } = localSong(song);
  if (!isStoredSong(data)) throw new Error('Brano non valido.');
  db.prepare('INSERT INTO songs VALUES (?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET data=excluded.data,cover_id=excluded.cover_id')
    .run(userId, song.id, JSON.stringify(data), coverId);
}

export function saveSetlist(db, userId, setlist) {
  const now = new Date().toISOString();
  const offsets = setlist.pitchOffsets ?? Object.fromEntries(db.prepare('SELECT song_id,pitch_semitones FROM setlist_items WHERE user_id=? AND setlist_id=?').all(userId, setlist.id).map(item => [item.song_id, item.pitch_semitones]));
  const notes = setlist.liveNotes ?? Object.fromEntries(db.prepare('SELECT song_id,live_notes FROM setlist_items WHERE user_id=? AND setlist_id=?').all(userId, setlist.id).map(item => [item.song_id, item.live_notes]));
  const layout = setlist.layout ?? JSON.parse(db.prepare('SELECT layout FROM setlists WHERE user_id=? AND id=?').get(userId, setlist.id)?.layout || '{}');
  db.prepare(`INSERT INTO setlists (user_id,id,name,description,created_at,updated_at,layout) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,id)
    DO UPDATE SET name=excluded.name,description=excluded.description,updated_at=excluded.updated_at,layout=excluded.layout`)
    .run(userId, setlist.id, setlist.name, setlist.description || '', now, now, JSON.stringify(normalizeLayout(layout)));
  db.prepare('DELETE FROM setlist_items WHERE user_id=? AND setlist_id=?').run(userId, setlist.id);
  const insert = db.prepare('INSERT INTO setlist_items (user_id,setlist_id,song_id,position,pitch_semitones,live_notes) VALUES (?,?,?,?,?,?)');
  setlist.songIds.forEach((id, position) => insert.run(userId, setlist.id, id, position, pitchOffset({ pitchOffsets: offsets }, id), liveNote({ liveNotes: notes }, id)));
}

export function cleanupCovers(db, userId) {
  db.prepare('DELETE FROM covers WHERE user_id=? AND id NOT IN (SELECT cover_id FROM songs WHERE user_id=? AND cover_id IS NOT NULL)').run(userId, userId);
}
