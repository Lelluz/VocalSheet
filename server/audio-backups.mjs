import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BACKUP_LIMIT, isWorkspace, isAudioAsset, isDatabaseBackup, normalizeWorkspace } from '../src/model.js';
import { exportBackup, validateBackup, restoreBackup } from './backups.mjs';
import { audioMetadata, storeAudio, inspectAudio } from './audio-storage.mjs';
import { fail } from './auth.mjs';

// VSB2: 8-byte magic, uint32be JSON length, UTF-8 manifest, then each audio's exact bytes in manifest order.
// No entry paths, compression, extraction commands or arbitrary filenames are accepted.
export const ARCHIVE_MAGIC = Buffer.from('VSB2\r\n\x1a\n');
const invalid = () => fail(400, 'BACKUP_INVALID', 'Archivio audio VocalSheet non valido o incompleto.');

export function archiveManifest(db, userId) {
  const backup = exportBackup(db, userId);
  const assets = db.prepare('SELECT * FROM audio_assets WHERE user_id=? AND id IN (SELECT asset_id FROM song_audio WHERE user_id=?) ORDER BY id').all(userId, userId);
  return { manifest: { ...backup, version: 2, audio: assets.map(audioMetadata) }, assets };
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
    let manifest; try { manifest = JSON.parse((await bytes(size)).toString('utf8')); } catch { throw invalid(); }
    if (manifest?.format !== 'vocalsheet-database-backup' || manifest.version !== 2 || !isWorkspace(manifest.workspace)
      || !Array.isArray(manifest.audio) || manifest.audio.length > 10000 || !manifest.audio.every(isAudioAsset)
      || new Set(manifest.audio.map(a => a.id)).size !== manifest.audio.length
      || manifest.audio.reduce((n,a) => n+a.size,0) > storage.limits.quota) throw invalid();
    const referenced = new Set();
    for (const song of manifest.workspace.songs) for (const asset of Object.values(song.audio || {})) {
      const entry = manifest.audio.find(a => a.id === asset.id);
      if (!entry || ['id', 'name', 'mime', 'size', 'hash', 'duration', 'source', 'createdAt'].some(key => entry[key] !== asset[key])) throw invalid();
      if (Boolean(entry.provenance) !== Boolean(asset.provenance) || entry.provenance && ['model', 'modelHash', 'profile', 'componentVersion', 'sourceAssetId', 'sourceHash'].some(key => entry.provenance[key] !== asset.provenance[key])) throw invalid();
      referenced.add(asset.id);
    }
    if (referenced.size !== manifest.audio.length) throw invalid();
    const legacy = structuredClone(manifest); legacy.version = 1;
    for (const song of legacy.workspace.songs) delete song.audio;
    if (!isDatabaseBackup(legacy)) throw invalid();
    const validated = validateBackup(legacy);
    for (const asset of manifest.audio) {
      const received = await storage.receive(Readable.from(read(asset.size)), { ...asset, expectedSize: asset.size, expectedHash: asset.hash });
      staged.push({ ...asset, ...received });
      if (asset.source === 'generated') await inspectAudio(received.temporary, asset.mime, storage.limits, true);
      if (Math.abs(received.duration - asset.duration) > 0.01) throw invalid();
    }
    if (buffer.length || !(await iterator.next()).done) throw invalid();
    finished = true;
    return { ...validated, workspace: normalizeWorkspace(manifest.workspace), staged, discard() { for (const asset of staged) asset.discard(); } };
  } finally {
    if (!finished) { for (const asset of staged) asset.discard(); await iterator.return?.(); source.resume?.(); }
  }
}

export function restoreArchive(db, userId, storage, validated) {
  restoreBackup(db, userId, validated);
  for (const asset of validated.staged) storeAudio(db, storage, userId, asset, asset.id);
  const insert = db.prepare('INSERT INTO song_audio VALUES (?,?,?,?)');
  for (const song of validated.workspace.songs) for (const [role, asset] of Object.entries(song.audio || {})) insert.run(userId, song.id, role, asset.id);
}
