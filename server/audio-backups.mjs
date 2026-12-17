import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BACKUP_LIMIT } from '../src/model.js';
import { buildManifest } from './backup-manifest.mjs';
import { readWorkspace } from './db.mjs';
import { validateBackup, restoreBackup } from './backups.mjs';
import { storeAudio, inspectAudio } from './audio-storage.mjs';
import { fail } from './auth.mjs';
import { restoreTimings } from './karaoke.mjs';

// VSB2: 8-byte magic, uint32be JSON length, UTF-8 manifest, then each audio's exact bytes in manifest order.
// No entry paths, compression, extraction commands or arbitrary filenames are accepted.
export const ARCHIVE_MAGIC = Buffer.from('VSB2\r\n\x1a\n');
const invalid = () => fail(400, 'BACKUP_INVALID', 'Archivio audio VocalSheet non valido o incompleto.');

export function archiveManifest(db, userId) {
  return buildManifest(db, userId, readWorkspace(db, userId));
}

export async function exportArchive(db, userId, storage, res) {
  const { manifest, assets, release } = db.transaction(() => {
    const snapshot = archiveManifest(db, userId);
    return { ...snapshot, release: storage.pin(db, snapshot.assets.map(asset => asset.storage_key)) };
  })();
  const json = Buffer.from(JSON.stringify(manifest));
  try {
    if (json.length > BACKUP_LIMIT) throw fail(413, 'BACKUP_SIZE', 'Il manifest supera 100 MiB.');
    const length = Buffer.alloc(4); length.writeUInt32BE(json.length);
    res.setHeader('Content-Type', 'application/vnd.vocalsheet.backup');
    res.setHeader('Content-Disposition', 'attachment; filename="VocalSheet-backup.vsb"');
    res.setHeader('Content-Length', 12 + json.length + assets.reduce((n,a) => n+a.size, 0));
    await pipeline(Readable.from((async function* () {
      yield ARCHIVE_MAGIC; yield length; yield json;
      for (const asset of assets) yield* createReadStream(storage.filePath(asset.storage_key));
    })()), res);
  } finally { release(); }
}

export async function receiveArchive(source, storage) {
  const iterator = source.iterator ? source.iterator({ destroyOnReturn: false }) : source[Symbol.asyncIterator](); let buffer = Buffer.alloc(0); let finished = false;
  const read = async function* (size) {
    while (size > 0) {
      if (!buffer.length) { const next = await iterator.next(); if (next.done) throw invalid(); buffer = Buffer.from(next.value); }
      const count = Math.min(size, buffer.length); yield buffer.subarray(0, count); buffer = buffer.subarray(count); size -= count;
    }
  };
  const bytes = async size => { const chunks = []; for await (const chunk of read(size)) chunks.push(chunk); return Buffer.concat(chunks); };
  const staged = [];
  try {
    if (!(await bytes(8)).equals(ARCHIVE_MAGIC)) throw invalid();
    const size = (await bytes(4)).readUInt32BE(); if (size > BACKUP_LIMIT || !size) throw invalid();
    let manifest; try { manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await bytes(size))); } catch { throw invalid(); }
    const validated = validateBackup(manifest, 2);
    if (manifest.audio.reduce((n, asset) => n + asset.size, 0) > storage.limits.quota) throw invalid();
    for (const asset of manifest.audio) {
      const received = await storage.receive(Readable.from(read(asset.size)), { ...asset, expectedSize: asset.size, expectedHash: asset.hash });
      staged.push({ ...asset, ...received });
      if (asset.source === 'generated') await inspectAudio(received.temporary, asset.mime, storage.limits, true);
      if (Math.abs(received.duration - asset.duration) > 0.01) throw invalid();
    }
    if (buffer.length || !(await iterator.next()).done) throw invalid();
    finished = true;
    return { ...validated, staged, discard() { for (const asset of staged) asset.discard(); } };
  } finally {
    if (!finished) { for (const asset of staged) asset.discard(); await iterator.return?.(); source.resume?.(); }
  }
}

export function restoreArchive(db, userId, storage, validated) {
  restoreBackup(db, userId, validated);
  for (const asset of validated.staged) storeAudio(db, storage, userId, asset, asset.id);
  const insert = db.prepare('INSERT INTO song_audio VALUES (?,?,?,?)');
  for (const song of validated.workspace.songs) for (const [role, asset] of Object.entries(song.audio || {})) insert.run(userId, song.id, role, asset.id);
  restoreTimings(db, userId, validated.karaoke);
}
