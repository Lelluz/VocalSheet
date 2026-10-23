import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readdirSync, copyFileSync, chmodSync, unlinkSync, rmdirSync } from 'node:fs';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { inspectAudio } from './audio-storage.mjs';

const assetsIn = db => db.prepare('SELECT * FROM audio_assets WHERE id IN (SELECT asset_id FROM song_audio WHERE user_id=audio_assets.user_id)').all();
export async function verifyStoredAudio(row, path, limits) {
  const metadata = await inspectAudio(path, row.mime, limits);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (metadata.size !== row.size || Math.abs(metadata.duration - row.duration) > 0.01 || hash.digest('hex') !== row.hash) throw new Error('Snapshot audio incompleto o hash non valido.');
}

export async function snapshotInstallation(db, storage, destination) {
  storage.bind(db);
  const sidecar = destination + '.media';
  if (existsSync(destination) || existsSync(sidecar)) throw new Error('La destinazione snapshot o la directory media esiste già.');
  const release = db.transaction(() => storage.pin(db, assetsIn(db).map(row => row.storage_key)))();
  const copied = []; let snapshot;
  try {
    await db.backup(destination); copied.push(destination); chmodSync(destination, 0o600);
    snapshot = new Database(destination);
    if (snapshot.prepare("SELECT 1 FROM sqlite_master WHERE name='audio_jobs'").get()) {
      snapshot.prepare("UPDATE audio_jobs SET state='interrupted',delegate_hash='',storage_key=NULL,staging_key=NULL,size=0,updated=?").run(Date.now());
    }
    const assets = assetsIn(snapshot);
    if (assets.length) {
      mkdirSync(sidecar, { mode: 0o700 });
      for (const asset of assets) {
        const filename = join(sidecar, asset.storage_key);
        // filePath validates server-generated keys, including those read from SQLite.
        copyFileSync(storage.filePath(asset.storage_key), filename, 1); copied.push(filename); chmodSync(filename, 0o600);
        await verifyStoredAudio(asset, filename, storage.limits);
      }
    }
  } catch (error) {
    snapshot?.close(); snapshot = null;
    for (const filename of copied.reverse()) unlinkSync(filename);
    if (existsSync(sidecar)) rmdirSync(sidecar);
    throw error;
  } finally { snapshot?.close(); release(); }
}

export async function restoreInstallationMedia(snapshot, source, storage) {
  const assets = snapshot.prepare("SELECT 1 FROM sqlite_master WHERE name='audio_assets'").get() ? assetsIn(snapshot) : [];
  if (!assets.length) return () => {};
  storage.bind(snapshot);
  if (readdirSync(join(storage.root, 'audio')).length || readdirSync(join(storage.root, 'temporary')).length) throw new Error('Il ripristino richiede una directory media vuota.');
  const copied = [];
  try {
    for (const asset of assets) {
      const destination = storage.filePath(asset.storage_key);
      const origin = join(source + '.media', asset.storage_key);
      await verifyStoredAudio(asset, origin, storage.limits);
      copyFileSync(origin, destination, 1); copied.push(destination); chmodSync(destination, 0o600);
    }
  } catch (error) { for (const filename of copied) unlinkSync(filename); throw error; }
  return () => { for (const filename of copied) unlinkSync(filename); };
}
