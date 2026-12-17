import { BACKUP_LIMIT } from '../src/model.js';
import { audioMetadata } from './audio-storage.mjs';
import { fail } from './auth.mjs';
import { archiveTimings, timingBytes } from './karaoke.mjs';

export function backupData(db, userId, workspace) {
  return { format: 'vocalsheet-database-backup', version: 1,
    workspace: { ...workspace, songs: workspace.songs.map(({ timing, ...song }) => song) },
    attachments: db.prepare('SELECT * FROM covers WHERE user_id=? ORDER BY id').all(userId).map(row => ({
      id: row.id, mime: row.mime, hash: row.hash, base64: row.bytes.toString('base64'),
    })) };
}

export function buildManifest(db, userId, workspace, includeTiming = true) {
  const backup = backupData(db, userId, workspace);
  const assets = db.prepare('SELECT * FROM audio_assets WHERE user_id=? AND id IN (SELECT asset_id FROM song_audio WHERE user_id=?) ORDER BY id').all(userId, userId);
  const karaoke = includeTiming ? archiveTimings(db, userId) : [];
  return { manifest: { ...backup, version: 2, audio: assets.map(audioMetadata), ...(karaoke.length ? { karaoke } : {}) }, assets };
}

export function checkBackupBudget(db, userId, workspace) {
  const { manifest } = buildManifest(db, userId, workspace, false);
  if (Buffer.byteLength(JSON.stringify(manifest)) + timingBytes(db, userId) > BACKUP_LIMIT) {
    throw fail(413, 'WORKSPACE_SIZE', 'Lo studio supera 100 MiB nel backup. Riduci i dati prima di salvare.');
  }
}
