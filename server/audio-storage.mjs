import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, statSync, unlinkSync, renameSync, existsSync, realpathSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { resolve, join, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { fail } from './auth.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
export const mediaPath = () => resolve(project, process.env.VOCALSHEET_MEDIA_DIR || 'data/media');
const configured = (name, fallback) => {
  const value = process.env[name] === undefined ? fallback : Number(process.env[name]);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name}: usa un intero positivo.`);
  return value;
};
export const audioLimits = () => ({ file: configured('VOCALSHEET_AUDIO_MAX_BYTES', 100 * 1024 ** 2),
  duration: configured('VOCALSHEET_AUDIO_MAX_SECONDS', 7200), quota: configured('VOCALSHEET_AUDIO_QUOTA_BYTES', 10 * 1024 ** 3),
  concurrent: configured('VOCALSHEET_AUDIO_UPLOADS', 2) });
const within = (root, path) => { const part = relative(root, path); return !part || !isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep); };
const invalid = () => fail(400, 'AUDIO_FORMAT', 'Audio non valido. Scegli MP3 oppure WAV PCM mono/stereo a 8 o 16 bit.');

// 32 frames fit in a single 64 KiB Range even at the largest Layer III frame size.
const indexStride = 32;

export async function mp3Index(filename, limits, signal) {
  const index = { offsets: [], step: 0 };
  await scanAudio(filename, 'audio/mpeg', limits, false, index, signal);
  return index;
}

export async function inspectAudio(filename, mime, limits = audioLimits(), generated = false) {
  return scanAudio(filename, mime, limits, generated);
}

// Only fixed-size headers are read; audio payloads are never buffered in their entirety.
async function scanAudio(filename, mime, limits, generated, seekIndex, signal) {
  const file = await open(filename, 'r');
  try {
    const size = (await file.stat()).size;
    if (!size || size > limits.file) throw fail(413, 'AUDIO_SIZE', 'Il file supera il limite audio configurato o è vuoto.');
    let cached = Buffer.alloc(0), cacheOffset = -1;
    const read = async (offset, count) => {
      if (offset < 0 || offset + count > size || count > 65536) throw invalid();
      if (offset < cacheOffset || offset + count > cacheOffset + cached.length) {
        signal?.throwIfAborted();
        cached = Buffer.alloc(Math.min(65536, size - offset)); cacheOffset = offset;
        const { bytesRead } = await file.read(cached, 0, cached.length, offset);
        if (bytesRead !== cached.length) throw invalid();
      }
      return cached.subarray(offset - cacheOffset, offset - cacheOffset + count);
    };
    const header = await read(0, Math.min(12, size));
    let duration = 0;
    if (mime === 'audio/wav' && header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WAVE') {
      if (header.readUInt32LE(4) + 8 !== size) throw invalid();
      let offset = 12; let format; let data = 0; let chunks = 0;
      while (offset + 8 <= size) {
        if (++chunks > 4096) throw invalid();
        const chunk = await read(offset, 8); const length = chunk.readUInt32LE(4); const kind = chunk.toString('ascii', 0, 4);
        if (offset + 8 + length > size) throw invalid();
        if (kind === 'fmt ') {
          if (format || length < 16) throw invalid();
          const fmt = await read(offset + 8, 16);
          const channels = fmt.readUInt16LE(2), rate = fmt.readUInt32LE(4), bits = fmt.readUInt16LE(14), block = channels * bits / 8;
          if (fmt.readUInt16LE(0) !== 1 || ![1, 2].includes(channels) || ![8, 16].includes(bits) || rate < 8000 || rate > 96000
            || fmt.readUInt16LE(12) !== block || fmt.readUInt32LE(8) !== rate * block) throw invalid();
          format = { rate, block };
        }
        if (kind === 'data') { if (!format || data || length % format.block) throw invalid(); data = length; }
        offset += 8 + length + length % 2;
      }
      if (offset !== size || !format || !data) throw invalid();
      duration = data / format.rate / format.block;
    } else if (mime === 'audio/mpeg') {
      let offset = 0, frames = 0, sampleRate, end = size;
      if (header.toString('ascii', 0, 3) === 'ID3') {
        const id3 = await read(0, 10);
        if (![3, 4].includes(id3[3]) || [...id3.subarray(6)].some(byte => byte > 127)) throw invalid();
        offset = 10 + id3.subarray(6).reduce((n, byte) => n * 128 + byte, 0) + (id3[3] === 4 && id3[5] & 16 ? 10 : 0);
      }
      while (offset < size) {
        if (size - offset === 128 && (await read(offset, 3)).toString('ascii') === 'TAG') { end = offset; break; }
        if (seekIndex && frames % indexStride === 0) seekIndex.offsets.push(offset);
        const frame = await read(offset, 4);
        const version = frame[1] >> 3 & 3, layer = frame[1] >> 1 & 3, index = frame[2] >> 4, frequency = frame[2] >> 2 & 3;
        if (frame[0] !== 255 || (frame[1] & 224) !== 224 || version === 1 || layer !== 1 || index === 0 || index === 15 || frequency === 3) throw invalid();
        const rate = [44100, 48000, 32000][frequency] / (version === 3 ? 1 : version === 2 ? 2 : 4);
        if (sampleRate && sampleRate !== rate) throw invalid();
        sampleRate = rate;
        const bitrate = (version === 3 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[index];
        if (generated && (version !== 3 || rate !== 44100 || bitrate !== 256 || frame[3] >> 6 === 3)) throw invalid();
        offset += Math.floor((version === 3 ? 144000 : 72000) * bitrate / rate) + (frame[2] >> 1 & 1);
        const seconds = (version === 3 ? 1152 : 576) / rate;
        if (seekIndex && !frames) seekIndex.step = seconds * indexStride;
        duration += seconds; frames++;
        if (duration > limits.duration) throw fail(413, 'AUDIO_DURATION', 'La durata supera il limite audio configurato.');
      }
      if (offset !== end || frames < 2) throw invalid();
      if (seekIndex) seekIndex.offsets.push(end);
    } else throw invalid();
    if (!Number.isFinite(duration) || duration <= 0 || duration > limits.duration) throw fail(413, 'AUDIO_DURATION', 'La durata supera il limite audio configurato.');
    return { size, mime, duration };
  } finally { await file.close(); }
}

export function createAudioStorage(directory = mediaPath(), limits = audioLimits()) {
  const root = resolve(directory);
  // Resolve existing ancestors too: a symlink must not expose files beneath a static directory.
  let ancestor = root;
  while (!existsSync(ancestor)) ancestor = resolve(ancestor, '..');
  const physical = resolve(realpathSync(ancestor), relative(ancestor, root));
  for (const path of ['public', 'dist']) if (within(resolve(project, path), root) || within(resolve(project, path), physical)) throw new Error('La directory media deve essere fuori da public/ e dist/.');
  for (const path of [root, join(root, 'audio'), join(root, 'temporary')]) mkdirSync(path, { recursive: true, mode: 0o700 });
  const active = new Map();
  const filePath = key => { if (!/^[a-f0-9-]{36}$/.test(key)) throw invalid(); return join(root, 'audio', key); };
  const usage = (db, userId) => db.prepare(`SELECT coalesce(sum(size),0) AS bytes FROM (
    SELECT storage_key,size FROM audio_assets WHERE user_id=? AND id IN (SELECT asset_id FROM song_audio WHERE user_id=?)
    UNION SELECT coalesce(storage_key,staging_key),size FROM audio_jobs WHERE user_id=? AND state IN ('receiving','ready','saved')
  )`).get(userId, userId, userId).bytes;
  return { root, limits, filePath, usage,
    bind(db) {
      const id = db.prepare('SELECT id FROM installation').get().id;
      const marker = join(root, '.vocalsheet-installation');
      try { writeFileSync(marker, id, { flag: 'wx', mode: 0o600 }); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
      if (readFileSync(marker, 'utf8') !== id) throw new Error('Questa directory media appartiene a un altro database. Configura VOCALSHEET_DB e VOCALSHEET_MEDIA_DIR come coppia.');
    },
    pin(db, keys) {
      const token = randomUUID(); const expires = Date.now() + 86400000;
      const insert = db.prepare('INSERT INTO media_pins VALUES (?,?,?)');
      for (const key of keys) insert.run(token, key, expires);
      return () => { if (db.open) db.prepare('DELETE FROM media_pins WHERE token=?').run(token); };
    },
    reserve(userId) {
      if ((active.get(userId) || 0) >= limits.concurrent || [...active.values()].reduce((a,b) => a+b,0) >= 8) throw fail(429, 'AUDIO_BUSY', 'Troppi caricamenti contemporanei. Attendi il completamento.');
      active.set(userId, (active.get(userId) || 0) + 1);
      return () => { const count = active.get(userId) - 1; if (count) active.set(userId, count); else active.delete(userId); };
    },
    async receive(source, { mime, name, expectedHash, expectedSize } = {}) {
      const temporary = join(root, 'temporary', randomUUID()); const hash = createHash('sha256'); let size = 0;
      let output;
      try {
        output = await open(temporary, 'wx', 0o600);
        const iterator = source.iterator ? source.iterator({ destroyOnReturn: false }) : source;
        for await (const chunk of iterator) {
          size += chunk.length;
          if (size > limits.file) throw fail(413, 'AUDIO_SIZE', 'Il file supera il limite audio configurato.');
          hash.update(chunk); await output.writeFile(chunk);
        }
        await output.sync(); await output.close(); output = null;
        const metadata = await inspectAudio(temporary, mime, limits);
        const digest = hash.digest('hex');
        if (expectedHash && expectedHash !== digest || expectedSize !== undefined && expectedSize !== size) throw fail(400, 'AUDIO_HASH', 'Dimensione o hash audio non valido.');
        return { ...metadata, hash: digest, name: String(name || 'audio').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 255), temporary,
          discard() { try { unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; } } };
      } catch (error) {
        await output?.close(); source.resume?.();
        try { unlinkSync(temporary); } catch {}
        if (error.code === 'ENOSPC') throw fail(507, 'AUDIO_DISK', 'Spazio sul disco esaurito. Il precedente audio è conservato.');
        throw error;
      }
    },
    stabilize(asset) { const key = randomUUID(); renameSync(asset.temporary, filePath(key)); return key; },
    reconcile(db, now = Date.now()) {
      this.bind(db);
      // Delayed deletion keeps failed replacements recoverable and concurrent exports/snapshots readable.
      const referenced = new Set(db.prepare('SELECT storage_key FROM audio_assets WHERE id IN (SELECT asset_id FROM song_audio WHERE user_id=audio_assets.user_id)').all().map(row => row.storage_key));
      for (const row of db.prepare("SELECT storage_key FROM audio_jobs WHERE state IN ('ready','saved') AND draft_until>?").all(now)) referenced.add(row.storage_key);
      const staging = new Set(db.prepare("SELECT staging_key FROM audio_jobs WHERE state='receiving' AND expires>?").all(now).map(row => row.staging_key));
      for (const row of db.prepare('SELECT storage_key FROM media_pins WHERE expires_at>?').all(now)) referenced.add(row.storage_key);
      for (const subdir of ['audio', 'temporary']) for (const key of readdirSync(join(root, subdir))) {
        if (!/^[a-f0-9-]{36}$/.test(key) || subdir === 'audio' && referenced.has(key) || subdir === 'temporary' && staging.has(key)) continue;
        const path = join(root, subdir, key);
        if (statSync(path).mtimeMs < now - 7 * 86400000) unlinkSync(path);
      }
      db.prepare('DELETE FROM audio_assets WHERE NOT EXISTS (SELECT 1 FROM song_audio WHERE song_audio.user_id=audio_assets.user_id AND asset_id=audio_assets.id)').run();
      db.prepare('DELETE FROM media_pins WHERE expires_at<=?').run(now);
    },
  };
}

export function audioMetadata(row) {
  return { id: row.id, name: row.name, mime: row.mime, size: row.size, hash: row.hash, duration: row.duration, source: row.source, createdAt: row.created_at,
    ...(row.provenance ? { provenance: JSON.parse(row.provenance) } : {}) };
}

export function replacedAudioBytes(db, userId, asset) {
  if (!asset || db.prepare('SELECT count(*) AS n FROM song_audio WHERE user_id=? AND asset_id=?').get(userId, asset.id).n !== 1) return 0;
  // A confirmed file may still be retained as a private draft after the role is replaced.
  return db.prepare(`SELECT 1 FROM audio_jobs WHERE user_id=? AND state IN ('ready','saved')
    AND storage_key=(SELECT storage_key FROM audio_assets WHERE user_id=? AND id=?)`).get(userId, userId, asset.id) ? 0 : asset.size;
}

export function storeAudio(db, storage, userId, asset, id = randomUUID()) {
  const key = storage.stabilize(asset);
  db.prepare('INSERT INTO audio_assets (user_id,id,storage_key,name,mime,size,hash,duration,source,created_at,provenance) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(userId, id, key, asset.name, asset.mime, asset.size, asset.hash, asset.duration, asset.source || 'upload', asset.createdAt || new Date().toISOString(), asset.provenance ? JSON.stringify(asset.provenance) : null);
  return id;
}

export async function streamAudio(req, res, row, storage) {
  let start = 0, end = row.size - 1, status = 200;
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, row.size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(Number(match[2]), end) : end;
    } else start = row.size;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= row.size || !match?.[1] && Number(match?.[2]) === 0) {
      res.writeHead(416, { 'Content-Range': `bytes */${row.size}` }); return res.end();
    }
    status = 206;
  }
  const file = await open(storage.filePath(row.storage_key), 'r').catch(() => { throw fail(404, 'AUDIO_MISSING', 'Il file audio non è disponibile. Ripristina un backup completo.'); });
  res.writeHead(status, { 'Content-Type': row.mime, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
    ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${row.size}` } : {}) });
  if (req.method === 'HEAD') { await file.close(); return res.end(); }
  try { await pipeline(file.createReadStream({ start, end }), res); } catch { res.destroy(); }
}
