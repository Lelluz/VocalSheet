import { BACKUP_LIMIT, isDatabaseBackup, normalizeWorkspace } from '../src/model.js';
import { readWorkspace, saveSettings, saveSong, saveSetlist } from './db.mjs';
import { fail } from './auth.mjs';
import { validateImage, storeCover } from './covers.mjs';
import { audioMetadata } from './audio-storage.mjs';

export function exportBackup(db, userId, workspace = readWorkspace(db, userId)) {
  return { format: 'vocalsheet-database-backup', version: 1, workspace,
    attachments: db.prepare('SELECT * FROM covers WHERE user_id=? ORDER BY id').all(userId).map(row => ({
      id: row.id, mime: row.mime, hash: row.hash, base64: row.bytes.toString('base64'),
    })) };
}

export function checkBackupBudget(db, userId, workspace) {
  // Bound every commit, so every successful export can subsequently be restored.
  const backup = exportBackup(db, userId, workspace);
  backup.version = 2;
  backup.audio = db.prepare('SELECT * FROM audio_assets WHERE user_id=? AND id IN (SELECT asset_id FROM song_audio WHERE user_id=?)').all(userId, userId).map(audioMetadata);
  const encoded = JSON.stringify(backup);
  if (Buffer.byteLength(encoded) > BACKUP_LIMIT) throw fail(413, 'WORKSPACE_SIZE', 'Lo studio supera 100 MiB nel backup. Riduci i dati prima di salvare.');
}

export function validateBackup(value) {
  if (!isDatabaseBackup(value) || Buffer.byteLength(JSON.stringify(value)) > BACKUP_LIMIT) throw fail(400, 'BACKUP_INVALID', 'Backup database VocalSheet non valido. I vecchi backup browser non sono supportati.');
  let total = 0;
  const images = value.attachments.map(attachment => {
    const bytes = Buffer.from(attachment.base64, 'base64'); total += bytes.length;
    if (total > BACKUP_LIMIT) throw fail(413, 'BACKUP_SIZE', 'Gli allegati superano 100 MiB.');
    const image = validateImage(bytes, attachment.mime);
    if (image.hash !== attachment.hash || bytes.toString('base64') !== attachment.base64) throw fail(400, 'BACKUP_HASH', 'Hash o codifica della cover non valido.');
    return { ...image, id: attachment.id };
  });
  return { workspace: normalizeWorkspace(value.workspace), images };
}

export function restoreBackup(db, userId, validated) {
  db.prepare("UPDATE audio_jobs SET state='interrupted',delegate_hash='',storage_key=NULL,staging_key=NULL,size=0,updated=? WHERE user_id=?").run(Date.now(), userId);
  db.prepare('DELETE FROM setlists WHERE user_id=?').run(userId);
  db.prepare('DELETE FROM songs WHERE user_id=?').run(userId);
  db.prepare('DELETE FROM audio_assets WHERE user_id=?').run(userId);
  db.prepare('DELETE FROM covers WHERE user_id=?').run(userId);
  const covers = new Map(validated.images.map(image => [image.id, storeCover(db, userId, image)]));
  for (const song of validated.workspace.songs) saveSong(db, userId, song, covers.get(song.cover?.slice('/api/covers/'.length)) || null);
  for (const setlist of validated.workspace.setlists) saveSetlist(db, userId, setlist);
  saveSettings(db, userId, validated.workspace);
}
