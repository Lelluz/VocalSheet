import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { createReadStream, existsSync, lstatSync, openSync, closeSync, fsyncSync, writeSync, readSync, ftruncateSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
import { fail, hashToken } from './auth.mjs';
import { inspectAudio, streamAudio } from './audio-storage.mjs';
import { readWorkspace } from './db.mjs';
import { checkBackupBudget } from './backups.mjs';
import { AUDIO_JOB_READY_LIMIT } from '../src/audio-jobs-policy.js';

const DAY = 86400000, CHUNK = 65536, MAX = 32 * 1024 ** 2;
export const AUDIO_JOB_ORIGINS = new Set(['http://127.0.0.1:5173', 'http://127.0.0.1:4173', 'http://127.0.0.1:3000']);
const active = ['transfer', 'accepted', 'processing', 'delivery', 'receiving'];
const valid = condition => { if (!condition) throw fail(409, 'JOB_INVALID', 'Stato o dati del lavoro non validi.'); };
const missing = () => fail(404, 'JOB_MISSING', 'Lavoro non disponibile.');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fields = (body, names) => valid(Object.keys(body).sort().join() === [...names].sort().join());
const original = (db, user, song) => db.prepare("SELECT a.* FROM audio_assets a JOIN song_audio s ON a.user_id=s.user_id AND a.id=s.asset_id WHERE s.user_id=? AND s.song_id=? AND s.role='original'").get(user, song);
const publicJob = row => ({ id: row.id, state: row.state, phase: row.phase, source: JSON.parse(row.source),
  claim: row.claim,
  created: row.created, updated: row.updated, acceptUntil: row.accept_until, expires: row.expires, draftUntil: row.draft_until,
  received: row.received, lastHash: row.last_hash, savedAsset: row.saved_asset,
  ...(row.hash ? { result: { size: row.size, sha256: row.hash, mime: 'audio/mpeg', duration: row.duration } } : {}) });

// Delegations never refresh the originating session. Technical updates never revise the workspace.
export function audioJobs(db, storage, origins = AUDIO_JOB_ORIGINS) {
  const busy = new Set();
  const get = (user, id) => { const row = db.prepare('SELECT * FROM audio_jobs WHERE user_id=? AND id=?').get(user, id); if (!row) throw missing(); return row; };
  const update = (row, data) => {
    const values = { ...data, updated: Date.now() };
    db.prepare(`UPDATE audio_jobs SET ${Object.keys(values).map(key => `${key}=?`).join(',')} WHERE user_id=? AND id=?`).run(...Object.values(values), row.user_id, row.id);
    return get(row.user_id, row.id);
  };
  const sessionValid = row => db.prepare(`SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.user_id=?
    AND s.expires_at>? AND s.last_seen>? AND u.active=1 AND u.must_change_password=0`).get(row.session_hash, row.user_id, Date.now(), Date.now() - DAY);
  const sweep = () => {
    for (const row of db.prepare('SELECT * FROM audio_jobs').all()) {
      if (busy.has(row.id)) continue;
      if (['ready', 'saved'].includes(row.state)) {
        if (row.draft_until <= Date.now()) update(row, { state: 'expired', delegate_hash: '', size: 0, storage_key: null });
      } else if (active.includes(row.state) && (row.expires <= Date.now() || row.state === 'transfer' && row.accept_until <= Date.now() || !sessionValid(row))) {
        update(row, { state: row.expires <= Date.now() || row.accept_until <= Date.now() && row.state === 'transfer' ? 'expired' : 'cancelled', delegate_hash: '', size: 0, staging_key: null });
      }
      if (get(row.user_id, row.id).state !== 'transfer') db.prepare('DELETE FROM media_pins WHERE token=?').run(row.id);
    }
    db.prepare(`DELETE FROM audio_jobs WHERE state IN ('expired','cancelled','error','interrupted') AND (updated<? OR rowid NOT IN (
      SELECT rowid FROM audio_jobs j WHERE j.user_id=audio_jobs.user_id AND j.state IN ('expired','cancelled','error','interrupted') ORDER BY updated DESC,rowid DESC LIMIT 32
    ))`).run(Date.now() - DAY);
  };
  const native = (req, id) => {
    if (req.headers.cookie || req.headers.origin || req.headers['x-csrf-token']) throw fail(403, 'JOB_CREDENTIALS', 'Usa soltanto la delega del lavoro.');
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization || '')?.[1];
    const row = token && db.prepare('SELECT * FROM audio_jobs WHERE id=? AND delegate_hash=?').get(id, hashToken(token));
    if (!row || req.headers.host !== new URL(row.origin).host || row.expires <= Date.now() || !sessionValid(row)) throw fail(401, 'JOB_REVOKED', 'Delega scaduta o revocata.');
    if (!active.includes(row.state) && !['ready', 'saved'].includes(row.state)) throw fail(410, 'JOB_ENDED', 'Lavoro terminato.');
    return row;
  };
  const stagePath = row => {
    valid(/^[a-f0-9-]{36}$/.test(row.staging_key));
    const path = join(storage.root, 'temporary', row.staging_key), info = lstatSync(path);
    valid(info.isFile() && !info.isSymbolicLink()); return path;
  };
  const draft = row => {
    if (!['ready', 'saved'].includes(row.state) || !row.storage_key || row.draft_until <= Date.now()) throw missing();
    const info = lstatSync(storage.filePath(row.storage_key));
    if (!info.isFile() || info.isSymbolicLink()) throw missing(); return { ...row, mime: 'audio/mpeg' };
  };
  // Crash between fsync and offset commit: the acknowledged prefix is authoritative.
  for (const row of db.prepare("SELECT * FROM audio_jobs WHERE state='receiving'").all()) {
    try {
      const path = stagePath(row), info = lstatSync(path); valid(info.isFile() && !info.isSymbolicLink() && info.size >= row.received);
      const fd = openSync(path, 'r+'); try { ftruncateSync(fd, row.received); fsyncSync(fd); } finally { closeSync(fd); }
    } catch { update(row, { state: 'delivery', received: 0, staging_key: null, last_hash: null }); }
  }
  for (const row of db.prepare("SELECT * FROM audio_jobs WHERE state IN ('ready','saved')").all()) {
    if (!row.storage_key || !existsSync(storage.filePath(row.storage_key)) || lstatSync(storage.filePath(row.storage_key)).isSymbolicLink()) update(row, { state: 'interrupted', delegate_hash: '', size: 0, storage_key: null });
  }
  sweep();
  const timer = setInterval(() => { if (db.open) sweep(); else clearInterval(timer); }, 1000); timer.unref();
  return {
    close() { clearInterval(timer); },
    async handleNative(req, res, path, json, readJson) {
      const match = /^\/audio-jobs\/native\/([a-f0-9-]{36})(?:\/(accept|status|result|complete|chunks\/(\d+)))?$/.exec(path);
      if (!match) throw missing();
      sweep(); let row = native(req, match[1]);
      if (busy.has(row.id)) throw fail(409, 'JOB_BUSY', 'Operazione in corso: rileggi lo stato.');
      if (req.method === 'GET' && !match[2]) return json(publicJob(row));
      const check = () => { row = native(req, row.id); return row; };
      if (req.method === 'POST' && match[2] === 'accept') {
        const body = await readJson(req, 2048); fields(body, ['claim', 'sourceHash', 'componentVersion']); check();
        const source = JSON.parse(row.source);
        valid(/^[A-Za-z0-9_-]{32}$/.test(body.claim) && body.sourceHash === source.hash && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(body.componentVersion));
        if (row.claim) { valid(row.claim === body.claim); return json(publicJob(row)); }
        valid(row.state === 'transfer' && row.accept_until > Date.now());
        row = update(row, { claim: body.claim, state: 'accepted', phase: 'prepare', provenance: JSON.stringify({ model: 'mdx-karaoke',
          modelHash: 'bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4', profile: 'cpu-fp32-mp3-256k-v1',
          componentVersion: body.componentVersion, sourceAssetId: source.assetId, sourceHash: source.hash }) });
        db.prepare('DELETE FROM media_pins WHERE token=?').run(row.id);
        return json(publicJob(row));
      }
      if (req.method === 'POST' && match[2] === 'status') {
        const body = await readJson(req, 1024); fields(body, ['phase']); check();
        valid(['prepare', 'copy', 'separate', 'convert', 'delivery', 'error', 'interrupted', 'cancelled'].includes(body.phase));
        const ended = ['error', 'interrupted', 'cancelled'].includes(body.phase);
        if (ended && active.includes(row.state)) row = update(row, { phase: body.phase, state: body.phase, delegate_hash: '', size: 0, staging_key: null });
        else if (['accepted', 'processing', 'delivery'].includes(row.state)) row = update(row, { phase: body.phase, state: body.phase === 'delivery' ? 'delivery' : 'processing' });
        return json(publicJob(row));
      }
      if (req.method === 'POST' && match[2] === 'result') {
        const body = await readJson(req, 1024); fields(body, ['size', 'sha256']); check(); valid(row.claim);
        valid(Number.isSafeInteger(body.size) && body.size > 0 && body.size <= Math.min(MAX, storage.limits.file) && /^[a-f0-9]{64}$/.test(body.sha256));
        if (row.hash) valid(row.hash === body.sha256 && row.size === body.size);
        if (['ready', 'saved', 'receiving'].includes(row.state)) return json(publicJob(row));
        valid(['accepted', 'processing', 'delivery'].includes(row.state));
        if (storage.usage(db, row.user_id) + body.size > storage.limits.quota) throw fail(413, 'AUDIO_QUOTA', 'Quota audio esaurita. Il risultato resta sul PC entro la scadenza.');
        const disk = statfsSync(storage.root);
        if (disk.bavail * disk.bsize < body.size * 2 + MAX) throw fail(507, 'AUDIO_DISK', 'Spazio insufficiente per ricezione e verifica della bozza.');
        const staging_key = randomUUID(), fd = openSync(join(storage.root, 'temporary', staging_key), 'wx', 0o600); closeSync(fd);
        row = update(row, { size: body.size, hash: body.sha256, state: 'receiving', phase: 'receiving', staging_key, received: 0, last_hash: null });
        return json(publicJob(row));
      }
      busy.add(row.id);
      try {
        if (req.method === 'PUT' && match[3] !== undefined) {
          valid(row.state === 'receiving' && req.headers['content-type'] === 'application/octet-stream');
          const offset = Number(match[3]) * CHUNK, length = Math.min(CHUNK, row.size - offset);
          valid(length > 0 && offset <= row.received);
          const parts = []; let size = 0;
          for await (const bytes of req.iterator({ destroyOnReturn: false })) { size += bytes.length; valid(size <= length); parts.push(bytes); }
          check(); valid(size === length && row.state === 'receiving');
          const bytes = Buffer.concat(parts), fd = openSync(stagePath(row), 'r+');
          try {
            if (offset < row.received) { const previous = Buffer.alloc(length); valid(readSync(fd, previous, 0, length, offset) === length && previous.equals(bytes)); }
            else { valid(writeSync(fd, bytes, 0, length, offset) === length); fsyncSync(fd); row = update(row, { received: offset + length, last_hash: hash(bytes) }); }
          } finally { closeSync(fd); }
          return json({ ...publicJob(row), chunkHash: hash(bytes) });
        }
        if (req.method === 'POST' && match[2] === 'complete') {
          const body = await readJson(req, 128); fields(body, []); check();
          if (['ready', 'saved'].includes(row.state)) return json(publicJob(row));
          valid(row.state === 'receiving' && row.received === row.size);
          const release = storage.reserve(row.user_id); let asset;
          try {
            asset = await storage.receive(createReadStream(stagePath(row)), { mime: 'audio/mpeg', name: 'base-mdx.mp3', expectedSize: row.size, expectedHash: row.hash });
            await inspectAudio(asset.temporary, 'audio/mpeg', { ...storage.limits, duration: 301 }, true);
            valid(Math.abs(asset.duration - JSON.parse(row.source).duration) <= 3);
            db.transaction(() => { check(); valid(row.state === 'receiving');
              if (storage.usage(db, row.user_id) > storage.limits.quota) throw fail(413, 'AUDIO_QUOTA', 'Quota audio esaurita.');
              const key = storage.stabilize(asset);
              row = update(row, { state: 'ready', phase: 'ready', storage_key: key, duration: asset.duration, draft_until: Date.now() + DAY, staging_key: null });
            })();
            return json(publicJob(row));
          } finally { asset?.discard(); release(); }
        }
        throw missing();
      } finally { busy.delete(row.id); }
    },
    async handleBrowser(req, res, path, session, json, readJson, authorized, assertRevision, workspaceResponse) {
      if (!path.startsWith('/audio-jobs')) return false;
      sweep();
      if (path === '/audio-jobs' && req.method === 'GET') { json({ jobs: db.prepare('SELECT * FROM audio_jobs WHERE user_id=? ORDER BY created DESC').all(session.id).map(publicJob) }); return true; }
      if (path === '/audio-jobs' && req.method === 'POST') {
        const body = await readJson(req, 1024); fields(body, ['songId', 'id']); authorized();
        valid(/^[a-f0-9-]{36}$/.test(body.id));
        const previous = db.prepare('SELECT 1 FROM audio_jobs WHERE user_id=? AND id=?').get(session.id, body.id);
        if (previous) throw fail(409, 'JOB_EXISTS', 'Lavoro già creato. Rileggi lo stato; non ripetere la creazione.');
        const source = original(db, session.id, body.songId), song = db.prepare('SELECT data FROM songs WHERE user_id=? AND id=?').get(session.id, body.songId);
        if (!source || !song) throw missing(); valid(source.size <= 100 * 1024 ** 2 && source.duration <= 300);
        const rows = db.prepare('SELECT * FROM audio_jobs WHERE user_id=?').all(session.id);
        if (rows.some(row => active.includes(row.state))) throw fail(409, 'JOB_LIMIT', 'Attendi il completamento del lavoro attivo prima di generare un’altra base.');
        if (rows.filter(row => row.state === 'ready').length >= AUDIO_JOB_READY_LIMIT) throw fail(409, 'JOB_LIMIT', `Hai ${AUDIO_JOB_READY_LIMIT} basi pronte non ancora salvate. Salva o scarta una base per generarne un’altra.`);
        const origin = req.headers.origin;
        valid(origins.has(origin));
        const token = randomBytes(32).toString('base64url'), now = Date.now();
        const data = JSON.parse(song.data);
        try { db.transaction(() => {
          db.prepare(`INSERT INTO audio_jobs(user_id,id,session_hash,delegate_hash,origin,source,created,updated,accept_until,expires) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(
          session.id, body.id, session.token_hash, hashToken(token), origin, JSON.stringify({ songId: body.songId, title: data.title, artist: data.artist,
            assetId: source.id, hash: source.hash, size: source.size, duration: source.duration, mime: source.mime, name: source.name }), now, now, now + 300000, Math.min(now + DAY, session.expires_at, session.last_seen + DAY));
          db.prepare('INSERT INTO media_pins VALUES (?,?,?)').run(body.id, source.storage_key, now + 300000);
        })(); } catch (error) {
          if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') throw fail(409, 'JOB_LIMIT', 'Un lavoro è già stato creato. Rileggi lo stato prima di riprovare.');
          throw error;
        }
        json({ job: publicJob(get(session.id, body.id)), delegate: token }, 201); return true;
      }
      const match = /^\/audio-jobs\/([a-f0-9-]{36})(?:\/(result|commit))?$/.exec(path); if (!match) throw missing();
      let row = get(session.id, match[1]);
      if (req.method === 'GET' && !match[2]) { json(publicJob(row)); return true; }
      if (req.method === 'DELETE' && !match[2]) {
        if (busy.has(row.id)) throw fail(409, 'JOB_BUSY', 'Operazione in corso. Riprova lo scarto.');
        json(publicJob(update(row, { state: 'cancelled', phase: 'cancelled', delegate_hash: '', size: 0, storage_key: null, staging_key: null }))); return true;
      }
      if (['GET', 'HEAD'].includes(req.method) && match[2] === 'result') {
        const asset = draft(row), unpin = storage.pin(db, [row.storage_key]);
        try { await streamAudio(req, res, asset, storage); return true; } finally { unpin(); }
      }
      if (req.method === 'POST' && match[2] === 'commit') {
        const body = await readJson(req, 128); fields(body, ['replace']); valid(typeof body.replace === 'boolean');
        assertRevision(); draft(row);
        if (row.state === 'saved') throw fail(409, 'JOB_SAVED', 'Questa bozza è già stata salvata. Ricarica lo studio.');
        if (busy.has(row.id)) throw fail(409, 'JOB_BUSY', 'Salvataggio in corso.');
        const source = JSON.parse(row.source), current = original(db, session.id, source.songId);
        if (!current || current.id !== source.assetId || current.hash !== source.hash) throw fail(409, 'GENERATED_SOURCE', 'Originale cambiato o brano eliminato. La bozza resta scaricabile.');
        busy.add(row.id); const unpin = storage.pin(db, [row.storage_key, current.storage_key]); let asset;
        try {
          const sourceHash = createHash('sha256'); let sourceSize = 0;
          for await (const bytes of createReadStream(storage.filePath(current.storage_key))) { sourceSize += bytes.length; valid(sourceSize <= current.size); sourceHash.update(bytes); }
          valid(sourceSize === current.size && sourceHash.digest('hex') === source.hash);
          asset = await storage.receive(createReadStream(storage.filePath(row.storage_key)), { mime: 'audio/mpeg', name: 'base-mdx.mp3', expectedSize: row.size, expectedHash: row.hash });
          db.transaction(() => {
            authorized(); assertRevision(); row = get(session.id, row.id); draft(row); valid(row.state === 'ready');
            const nowSource = original(db, session.id, source.songId);
            if (!nowSource || nowSource.id !== source.assetId || nowSource.hash !== source.hash) throw fail(409, 'GENERATED_SOURCE', 'Originale cambiato. Bozza conservata.');
            if (!body.replace && db.prepare("SELECT 1 FROM song_audio WHERE user_id=? AND song_id=? AND role='instrumental'").get(session.id, source.songId)) throw fail(409, 'REPLACE_REQUIRED', 'Conferma la sostituzione della base.');
            // The draft charge transfers to the confirmed asset; the old base remains charged until this commit.
            if (storage.usage(db, session.id) > storage.limits.quota) throw fail(413, 'AUDIO_QUOTA', 'Quota audio esaurita.');
            const id = randomUUID();
            db.prepare(`INSERT INTO audio_assets(user_id,id,storage_key,name,mime,size,hash,duration,source,created_at,provenance) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
              session.id, id, row.storage_key, 'base-mdx.mp3', 'audio/mpeg', row.size, row.hash, row.duration, 'generated', new Date().toISOString(), row.provenance);
            db.prepare("INSERT INTO song_audio VALUES (?,?,?,?) ON CONFLICT(user_id,song_id,role) DO UPDATE SET asset_id=excluded.asset_id").run(session.id, source.songId, 'instrumental', id);
            update(row, { state: 'saved', phase: 'saved', saved_asset: id });
            checkBackupBudget(db, session.id, readWorkspace(db, session.id));
            db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(session.id);
          })();
          workspaceResponse(); return true;
        } finally { asset?.discard(); unpin(); busy.delete(row.id); }
      }
      throw missing();
    },
  };
}
