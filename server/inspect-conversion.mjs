// Offline inspection of an explicit recovery copy. Never open the application
// database through the migration runner or start media reconciliation here.
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateImage } from './covers.mjs';
import { verifyStoredAudio } from './media-snapshots.mjs';
import { audioLimits } from './audio-storage.mjs';

const [filename, media, dictionary] = process.argv.slice(2);
const fold = text => text.replace(/%([a-f0-9]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  .normalize('NFKC').toLowerCase();

async function inspect(db, terms) {
  if (db.pragma('integrity_check', { simple: true }) !== 'ok' || db.pragma('foreign_key_check').length) throw new Error();
  if (readFileSync(join(media, '.vocalsheet-installation'), 'utf8') !== db.prepare('SELECT id FROM installation').pluck().get()) throw new Error();
  const report = { tables: {}, matches: [], covers: 0, audio: 0 };
  // Only fixed table/field names and row numbers may leave this process.
  const scan = (table, rowid, field, value) => {
    if (typeof value !== 'string') return;
    const text = fold(value);
    if (terms.some(term => text.includes(term))) report.matches.push({ table, rowid, field });
  };
  for (const [table, columns] of Object.entries({
    songs: ['id', 'data', 'cover_id'], setlists: ['id', 'name', 'description', 'layout'],
    setlist_items: ['song_id', 'live_notes'], user_settings: ['data'], audio_assets: ['name', 'provenance'],
    song_audio: ['song_id'], audio_jobs: ['source', 'saved_asset'], covers: ['id'],
  })) {
    report.tables[table] = 0;
    for (const row of db.prepare('SELECT rowid,' + columns.join(',') + ' FROM ' + table + ' ORDER BY rowid').iterate()) {
      report.tables[table]++;
      for (const key of columns) {
        const value = row[key];
        if (table === 'songs' && key === 'data') {
          const song = JSON.parse(value);
          for (const field of ['title', 'artist', 'album', 'lyrics', 'copyright']) {
            scan(table, row.rowid, field, song[field]);
            delete song[field];
          }
          scan(table, row.rowid, 'metadata', JSON.stringify(song));
        } else scan(table, row.rowid, key, value);
      }
    }
  }
  for (const row of db.prepare('SELECT * FROM covers').iterate()) {
    if (row.size !== row.bytes.length || validateImage(row.bytes, row.mime).hash !== row.hash) throw new Error();
    report.covers++;
  }
  const limits = audioLimits();
  for (const row of db.prepare('SELECT * FROM audio_assets WHERE id IN (SELECT asset_id FROM song_audio WHERE user_id=audio_assets.user_id)').iterate()) {
    if (!/^[a-f0-9-]{36}$/.test(row.storage_key)) throw new Error();
    await verifyStoredAudio(row, join(media, 'audio', row.storage_key), limits);
    report.audio++;
  }
  return report;
}

let db;
try {
  if (!filename || !media || !dictionary) throw new Error();
  const terms = readFileSync(dictionary, 'utf8').split(/\r?\n/).map(term => fold(term.trim())).filter(Boolean);
  if (!terms.length) throw new Error();
  db = new Database(filename, { readonly: true, fileMustExist: true });
  console.log(JSON.stringify(await inspect(db, terms)));
} catch {
  console.error('Controllo non completato. Verifica copia SQLite, media, limiti audio e dizionario esterno.');
  process.exitCode = 1;
} finally { db?.close(); }
