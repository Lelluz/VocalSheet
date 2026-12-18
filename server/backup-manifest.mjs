import { BACKUP_LIMIT } from '../src/model.js';
import { audioMetadata } from './audio-storage.mjs';
import { fail } from './auth.mjs';
import { archiveTimings, timingBytes } from './karaoke.mjs';

function backupContent(workspace, covers) {
  return { format: 'vocalsheet-database-backup', version: 1,
    workspace: { ...workspace, songs: workspace.songs.map(({ timing, ...song }) => song) },
    attachments: covers.map(({ id, mime, hash, bytes }) => ({
      id, mime, hash, base64: bytes?.toString('base64') ?? '',
    })) };
}

export function backupData(db, userId, workspace) {
  const covers = db.prepare('SELECT id,mime,hash,bytes FROM covers WHERE user_id=? ORDER BY id').all(userId);
  return backupContent(workspace, covers);
}

function withAudio(db, userId, backup, karaoke) {
  const assets = db.prepare('SELECT * FROM audio_assets WHERE user_id=? AND id IN (SELECT asset_id FROM song_audio WHERE user_id=?) ORDER BY id').all(userId, userId);
  return { manifest: { ...backup, version: 2, audio: assets.map(audioMetadata), ...(karaoke.length ? { karaoke } : {}) }, assets };
}

export function buildManifest(db, userId, workspace) {
  return withAudio(db, userId, backupData(db, userId, workspace), archiveTimings(db, userId));
}

export function manifestBytes(db, userId, workspace) {
  const covers = db.prepare('SELECT id,mime,hash,size FROM covers WHERE user_id=?').all(userId);
  const { manifest } = withAudio(db, userId, backupContent(workspace, covers), []);
  // Empty strings already include the JSON quotes. Each cover has its own Base64 padding.
  const encodedBytes = covers.reduce((sum, cover) => sum + 4 * Math.ceil(cover.size / 3), 0);
  return Buffer.byteLength(JSON.stringify(manifest)) + encodedBytes + timingBytes(db, userId);
}

export function checkBackupBudget(db, userId, workspace) {
  if (manifestBytes(db, userId, workspace) > BACKUP_LIMIT) {
    throw fail(413, 'WORKSPACE_SIZE', 'Lo studio supera 100 MiB nel backup. Riduci i dati prima di salvare.');
  }
}
