import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { localSong, isStoredSong } from '../src/model.js';
import { openDatabase, readWorkspace, saveSong, saveSetlist, saveSettings, cleanupCovers } from './db.mjs';
import { isWorkspace, isPitchSemitones, setlistPitchOffsets, setlistLiveNotes, COVER_LIMIT, BACKUP_LIMIT } from '../src/model.js';
import { hashPassword, verifyPassword, createUser, issueSession, clearCookie, sessionFor, checkOrigin, publicUser, fail, audit, loginLimiter } from './auth.mjs';
import { storeCover, validateImage } from './covers.mjs';
import { catalogCovers, fetchCatalogCover } from './catalog-covers.mjs';
import { exportBackup, checkBackupBudget, validateBackup, restoreBackup } from './backups.mjs';
import { createAudioStorage, storeAudio, streamAudio, inspectAudio, mp3Index, replacedAudioBytes } from './audio-storage.mjs';
import { exportArchive, receiveArchive, restoreArchive } from './audio-backups.mjs';
import { searchDeezer } from './deezer.mjs';
import { searchLyrics } from './lyrics/index.mjs';
import { parseTiming } from './lyrics/timing.mjs';
import { confirmLyricsChange, readTiming, writeTiming } from './karaoke.mjs';
import { timingLimit, mapLimit } from '../src/karaoke.js';
import { acquireDeezer, deezerConfigured } from './deezer-download.mjs';
import { youtubeMusic } from './youtube-music.mjs';
import { createReadStream } from 'node:fs';
import { generatedUploads } from './generated-audio.mjs';
import { audioJobs } from './audio-jobs.mjs';
import { audioInstallerPath, openAudioInstaller, streamAudioInstaller } from './audio-installer.mjs';

function cleanSong(value) {
  const { audio, ...song } = localSong(value);
  requireValid(isStoredSong({ ...song, source: value.source }));
  return song;
}

const notFound = () => fail(404, 'NOT_FOUND', 'Elemento non trovato.');
const requireValid = condition => { if (!condition) throw fail(400, 'INVALID_DATA', 'Dati non validi.'); };

// Inside the song/audio transaction, roll back only the optional image if it
// would make an otherwise valid workspace impossible to back up.
function attachOptionalCover(db, userId, songId, image) {
  try {
    db.transaction(() => {
      const id = storeCover(db, userId, image);
      db.prepare('UPDATE songs SET cover_id=? WHERE user_id=? AND id=? AND cover_id IS NULL').run(id, userId, songId);
      checkBackupBudget(db, userId, readWorkspace(db, userId));
    })();
  } catch (error) {
    if (error.code !== 'WORKSPACE_SIZE') throw error;
  }
}

async function readJson(req, limit) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) throw fail(415, 'CONTENT_TYPE', 'Invia dati JSON.');
  if (Number(req.headers['content-length']) > limit) { req.resume(); throw fail(413, 'BODY_SIZE', 'Richiesta troppo grande.'); }
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail(413, 'BODY_SIZE', 'Richiesta troppo grande.');
    chunks.push(chunk);
  }
  try { const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); requireValid(value && typeof value === 'object' && !Array.isArray(value)); return value; }
  catch (error) { if (error.status) throw error; throw fail(400, 'JSON_INVALID', 'JSON non valido.'); }
}

export function appApi({ db = openDatabase(), storage = createAudioStorage(), findDeezer = searchDeezer,
  findLyrics = searchLyrics, fetchCover = fetchCatalogCover,
  downloadDeezer = acquireDeezer, hasDeezer = deezerConfigured, youtube = youtubeMusic, audioJobOrigins, audioInstaller = audioInstallerPath() } = {}) {
  const limitLogin = loginLimiter();
  const searches = new Map();
  const artwork = catalogCovers();
  storage.reconcile(db);
  const generated = generatedUploads(db, storage);
  const jobs = audioJobs(db, storage, audioJobOrigins);
  const handler = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const json = (value, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
    let audioOperation = false, audioCommitted = false;
    try {
      const path = new URL(req.url, 'http://127.0.0.1').pathname.replace(/^\/api(?=\/)/, '');
      const method = req.method;
      if (path.startsWith('/audio-jobs/native/')) {
        const timeout = setTimeout(() => req.destroy(), 8000);
        try { return await jobs.handleNative(req, res, path, json, readJson); }
        finally { clearTimeout(timeout); }
      }
      const writing = !['GET', 'HEAD'].includes(method);
      if (writing) checkOrigin(req);
      if (path === '/auth/login' && method === 'POST') {
        const body = await readJson(req, 8192);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 255) : '';
        limitLogin(email, req.socket.remoteAddress);
        const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
        const valid = await verifyPassword(body.password, user?.password_hash);
        const current = user && db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
        if (!valid || !current?.active || current.password_hash !== user.password_hash) throw fail(401, 'LOGIN_FAILED', 'Email o password non validi.');
        const previous = sessionFor(db, req);
        if (previous) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(previous.token_hash);
        const csrf = issueSession(db, user.id, res);
        db.prepare('UPDATE users SET last_login=? WHERE id=?').run(new Date().toISOString(), user.id);
        return json({ user: publicUser(current), csrf });
      }
      let session = sessionFor(db, req);
      if (!session) throw fail(401, 'AUTH_REQUIRED', 'Accedi per aprire il tuo studio.');
      const authorized = () => {
        const current = sessionFor(db, req);
        if (!current) throw fail(401, 'SESSION_EXPIRED', 'Sessione scaduta. Accedi nuovamente.');
        if (writing && req.headers['x-csrf-token'] !== current.csrf) throw fail(403, 'CSRF_INVALID', 'Richiesta scaduta o non valida. Ricarica la pagina.');
        return current;
      };
      if (writing) session = authorized();
      if (path === '/auth/me' && method === 'GET') return json({ user: publicUser(session), csrf: session.csrf });
      if (path === '/auth/logout' && method === 'POST') {
        db.prepare('DELETE FROM sessions WHERE token_hash=?').run(session.token_hash); clearCookie(res); return json({ ok: true });
      }
      if (path === '/auth/change-password' && method === 'POST') {
        const body = await readJson(req, 8192);
        if (!await verifyPassword(body.currentPassword, session.password_hash)) throw fail(400, 'PASSWORD_CURRENT', 'Password attuale non valida.');
        requireValid(body.password !== body.currentPassword);
        const hash = await hashPassword(body.password);
        const csrf = db.transaction(() => {
          const current = authorized();
          requireValid(current.password_hash === session.password_hash);
          db.prepare('UPDATE users SET password_hash=?,must_change_password=0 WHERE id=?').run(hash, session.id);
          db.prepare('DELETE FROM sessions WHERE user_id=?').run(session.id);
          return issueSession(db, session.id, res);
        })();
        return json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(session.id)), csrf });
      }
      if (session.must_change_password) throw fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Cambia la password temporanea prima di continuare.');
      if (['/downloads/audio-installer', '/downloads/audio-installer/status'].includes(path) && ['GET', 'HEAD'].includes(method)) {
        let installer;
        try {
          installer = await openAudioInstaller(audioInstaller);
          authorized();
          if (path.endsWith('/status')) return json({ available: true });
          return await streamAudioInstaller(req, res, installer);
        } catch (error) {
          if (path.endsWith('/status') && error.code === 'AUDIO_INSTALLER_UNAVAILABLE') return json({ available: false });
          throw error;
        } finally { await installer?.file.close(); }
      }
      if (path.startsWith('/admin/')) {
        if (session.role !== 'admin') throw fail(403, 'ADMIN_REQUIRED', 'Accesso riservato agli amministratori.');
        if (path === '/admin/users' && method === 'GET') {
          const query = new URL(req.url, 'http://127.0.0.1').searchParams.get('q')?.toLowerCase() || '';
          return json({ users: db.prepare('SELECT * FROM users ORDER BY created_at,id').all().filter(user => `${user.name} ${user.email}`.toLowerCase().includes(query)).map(publicUser) });
        }
        if (path === '/admin/users' && method === 'POST') {
          const body = await readJson(req, 8192); const password = randomBytes(18).toString('base64url');
          const passwordHash = await hashPassword(password);
          const user = db.transaction(() => { authorized(); const user = createUser(db, { ...body, role: 'user', mustChange: true, passwordHash }); audit(db, session.id, user.id, 'create'); return user; })();
          return json({ user: publicUser(user), temporaryPassword: password }, 201);
        }
        const match = /^\/admin\/users\/([^/]+)(?:\/(reset-password|revoke-sessions))?$/.exec(path);
        if (!match) throw notFound();
        const user = db.prepare('SELECT * FROM users WHERE id=?').get(match[1]); if (!user) throw notFound();
        if (method === 'PATCH' && !match[2]) {
          const body = await readJson(req, 8192);
          requireValid(Object.keys(body).every(key => ['name','active'].includes(key)) && (body.name === undefined || typeof body.name === 'string' && body.name.trim() && body.name.length <= 100)
            && (body.active === undefined || typeof body.active === 'boolean'));
          db.transaction(() => {
            authorized();
            if (body.active === false && user.role === 'admin' && db.prepare("SELECT count(*) AS count FROM users WHERE role='admin' AND active=1").get().count <= 1) throw fail(409, 'LAST_ADMIN', 'Non puoi disabilitare l’ultimo amministratore attivo.');
            db.prepare('UPDATE users SET name=?,active=? WHERE id=?').run(body.name?.trim() || user.name, body.active === undefined ? user.active : Number(body.active), user.id);
            if (body.active === false) db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
            audit(db, session.id, user.id, body.active === undefined ? 'rename' : body.active ? 'enable' : 'disable');
          })();
          return json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)) });
        }
        if (method === 'POST' && match[2]) {
          const password = match[2] === 'reset-password' ? randomBytes(18).toString('base64url') : null;
          const hash = password ? await hashPassword(password) : null;
          db.transaction(() => { authorized();
            if (hash) db.prepare('UPDATE users SET password_hash=?,must_change_password=1 WHERE id=?').run(hash, user.id);
            db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id); audit(db, session.id, user.id, match[2]);
          })();
          return json(password ? { temporaryPassword: password } : { ok: true });
        }
        throw notFound();
      }
      const userId = session.id;
      const getArtwork = async (choice, signal, source) => {
        const url = artwork.lookup(session, choice) || source;
        if (!url) return null;
        try { return await fetchCover(url, choice.provider, { signal }); }
        catch { signal.throwIfAborted(); return null; }
      };
      const revision = () => db.prepare('SELECT revision FROM users WHERE id=?').get(userId).revision;
      const assertRevision = () => { if (req.headers['if-match'] !== `"${revision()}"`) throw fail(412, 'REVISION_CONFLICT', 'Lo studio è cambiato in un’altra scheda. Conserva la tua copia e ricarica prima di riprovare.'); };
      const workspaceResponse = () => { res.setHeader('ETag', `"${revision()}"`); return json({ workspace: readWorkspace(db, userId) }); };
      if (await jobs.handleBrowser(req, res, path, session, json, readJson, authorized, assertRevision, workspaceResponse)) return;
      if (path === '/workspace' && method === 'GET') return db.transaction(workspaceResponse)();
      const timing = /^\/songs\/([a-zA-Z0-9_-]{1,128})\/timing(\/map)?$/.exec(path);
      if (timing && !timing[2] && method === 'GET') {
        const snapshot = db.transaction(() => {
          authorized();
          return { ...readTiming(db, userId, timing[1]), etag: `"${revision()}"` };
        })();
        res.setHeader('ETag', snapshot.etag);
        return json(snapshot);
      }
      if (['/lyrics/search', '/lyrics/timing'].includes(path) && method === 'POST') {
        const input = await readJson(req, 16384);
        authorized();
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.once('close', cancel);
        try {
          const result = await findLyrics(input, { signal: controller.signal, ...(path === '/lyrics/timing' ? { timing: parseTiming } : {}) });
          authorized();
          return json(result);
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
          throw error;
        } finally { res.off('close', cancel); }
      }
      if (path === '/audio/usage' && method === 'GET') return json({ used: storage.usage(db, userId), limits: storage.limits });
      const deezerStatus = () => ({ acquisitionAvailable: session.role === 'admin' && hasDeezer(),
        message: session.role !== 'admin' ? 'Download riservato agli amministratori locali.' : hasDeezer()
          ? 'Scarica la versione scelta nella traccia con voce. Un audio presente verrà sostituito soltanto a download completato.'
          : 'Download non configurato. Aggiungi la tua sessione Deezer in VOCALSHEET_DEEZER_ARL nel file .env e riavvia il server.' });
      if (path === '/deezer/status' && method === 'GET') return json(deezerStatus());
      if (path === '/youtube-music/status' && method === 'GET') { const status = await youtube.status(); authorized(); return json(status); }
      if (path === '/youtube-music/search' && method === 'GET') {
        const key = `youtube:${userId}`, now = Date.now();
        for (const [id, time] of searches) if (time < now - 60000) searches.delete(id);
        if (now - (searches.get(key) || 0) < 1000) throw fail(429, 'YOUTUBE_RATE', 'Attendi un secondo prima di una nuova ricerca.');
        searches.set(key, now);
        const controller = new AbortController(), cancel = () => controller.abort(); res.once('close', cancel);
        try {
          const tracks = await youtube.search(new URL(req.url, 'http://127.0.0.1').searchParams.get('q'), { signal: controller.signal });
          const status = await youtube.status(); authorized();
          artwork.remember(session, 'youtube-music', tracks);
          return json({ tracks, ...status });
        } finally { res.off('close', cancel); }
      }
      if (path === '/deezer/search' && method === 'GET') {
        const now = Date.now(); for (const [id, time] of searches) if (time < now - 60000) searches.delete(id);
        if (now - (searches.get(userId) || 0) < 1000) throw fail(429, 'DEEZER_RATE', 'Attendi un secondo prima di una nuova ricerca.');
        searches.set(userId, now);
        const controller = new AbortController(); const cancel = () => controller.abort(); res.once('close', cancel);
        try {
          const tracks = await findDeezer(new URL(req.url, 'http://127.0.0.1').searchParams.get('q'), { signal: controller.signal });
          authorized();
          artwork.remember(session, 'deezer', tracks);
          return json({ tracks, ...deezerStatus() });
        } finally { res.off('close', cancel); }
      }
      if (path === '/backup/archive' && method === 'GET') return await exportArchive(db, userId, storage, res);
      if (path === '/backup' && method === 'GET') {
        const workspace = readWorkspace(db, userId);
        const excludedTiming = workspace.songs.some(song => song.timing);
        const backup = exportBackup(db, userId, workspace);
        const excludedAudio = backup.workspace.songs.flatMap(song => Object.entries(song.audio || {}).map(([role, asset]) => ({ songId: song.id, role, ...asset })));
        if ((excludedAudio.length || excludedTiming) && !new URL(req.url, 'http://127.0.0.1').searchParams.has('metadata')) throw fail(409, 'BACKUP_AUDIO', 'Usa il backup completo .vsb per includere audio e sincronizzazioni.');
        for (const song of backup.workspace.songs) delete song.audio;
        return json({ ...backup, ...(excludedAudio.length || excludedTiming ? { incomplete: true, excludedAudio } : {}) });
      }
      const audio = /^\/audio\/([a-zA-Z0-9_-]{1,128})(\/index)?$/.exec(path);
      if (audio && ['GET', 'HEAD'].includes(method)) {
        const find = () => db.prepare('SELECT * FROM audio_assets WHERE user_id=? AND id=? AND EXISTS (SELECT 1 FROM song_audio WHERE user_id=? AND asset_id=audio_assets.id)').get(userId, audio[1], userId);
        const asset = find();
        if (!asset) throw notFound();
        if (!audio[2]) return await streamAudio(req, res, asset, storage);
        if (method !== 'GET' || asset.mime !== 'audio/mpeg') throw notFound();
        const controller = new AbortController();
        res.once('close', () => controller.abort());
        try {
          const limits = { file: asset.size, duration: Math.ceil(asset.duration) };
          const index = await mp3Index(storage.filePath(asset.storage_key), limits, controller.signal);
          authorized();
          if (find()?.storage_key !== asset.storage_key) throw notFound();
          return json(index);
        } catch (error) {
          if (!controller.signal.aborted) throw error;
          return;
        }
      }
      const cover = /^\/covers\/([a-zA-Z0-9_-]+)$/.exec(path);
      if (cover && method === 'GET') {
        const image = db.prepare('SELECT bytes,mime FROM covers WHERE user_id=? AND id=?').get(userId, cover[1]);
        if (!image) throw notFound(); res.writeHead(200, { 'Content-Type': image.mime }); return res.end(image.bytes);
      }
      if (!writing) throw notFound();
      const generatedSong = /^\/songs\/([a-zA-Z0-9_-]{1,128})\/audio\/generated$/.exec(path);
      const generatedPart = /^\/audio\/generated\/([a-f0-9-]{36})(?:\/(commit|chunks\/(\d+)))?$/.exec(path);
      if ((generatedSong && method === 'POST') || generatedPart) {
        audioOperation = true;
        assertRevision();
        const original = songId => db.prepare("SELECT a.* FROM audio_assets a JOIN song_audio s ON a.user_id=s.user_id AND a.id=s.asset_id WHERE s.user_id=? AND s.song_id=? AND s.role='original'").get(userId, songId);
        if (generatedSong) {
          if (!db.prepare('SELECT 1 FROM songs WHERE user_id=? AND id=?').get(userId, generatedSong[1])) throw notFound();
          const body = await readJson(req, 2048);
          authorized(); assertRevision();
          return json(generated.create(session, generatedSong[1], req.headers['if-match'], body, original(generatedSong[1])), 201);
        }
        const upload = generated.get(generatedPart[1], session);
        const check = () => {
          checkOrigin(req);
          authorized(); assertRevision();
          if (req.headers['if-match'] !== upload.revision) throw fail(412, 'REVISION_CONFLICT', 'La revisione del caricamento è cambiata.');
          const source = original(upload.songId);
          if (!source || source.id !== upload.provenance.sourceAssetId || source.hash !== upload.provenance.sourceHash) throw fail(409, 'GENERATED_SOURCE', 'La traccia con voce è cambiata. Genera una nuova base.');
          if (upload.expires <= Date.now() || res.destroyed) throw fail(409, 'GENERATED_EXPIRED', 'Caricamento scaduto o annullato.');
        };
        if (method === 'DELETE' && !generatedPart[2]) { generated.dispose(upload); return json({ ok: true }); }
        check();
        if (method === 'PUT' && generatedPart[3] !== undefined) return json(await generated.chunk(upload, req, Number(generatedPart[3]), check));
        if (method !== 'POST' || generatedPart[2] !== 'commit') throw notFound();
        requireValid(upload.received === upload.size);
        upload.busy = true; let asset;
        try {
          const timer = setTimeout(() => req.destroy(), Math.min(8000, Math.max(1, upload.expires - Date.now())));
          let body;
          try { body = await readJson(req, 128); } finally { clearTimeout(timer); }
          requireValid(Object.keys(body).length === 0); check();
          await generated.verifySource(upload); check();
          asset = await storage.receive(createReadStream(upload.path), { mime: 'audio/mpeg', name: 'base-mdx.mp3', expectedHash: upload.hash, expectedSize: upload.size });
          await inspectAudio(asset.temporary, 'audio/mpeg', { ...storage.limits, duration: 301 }, true);
          requireValid(Math.abs(asset.duration - upload.source.duration) <= 3);
          db.transaction(() => {
            check();
            const previous = db.prepare("SELECT a.* FROM audio_assets a JOIN song_audio s ON a.user_id=s.user_id AND a.id=s.asset_id WHERE s.user_id=? AND s.song_id=? AND s.role='instrumental'").get(userId, upload.songId);
            const replacedSize = replacedAudioBytes(db, userId, previous);
            if (storage.usage(db, userId) - replacedSize + asset.size > storage.limits.quota) throw fail(413, 'AUDIO_QUOTA', 'Quota audio esaurita. La base precedente è conservata.');
            const id = storeAudio(db, storage, userId, { ...asset, source: 'generated', provenance: upload.provenance });
            db.prepare("INSERT INTO song_audio VALUES (?,?,?,?) ON CONFLICT(user_id,song_id,role) DO UPDATE SET asset_id=excluded.asset_id").run(userId, upload.songId, 'instrumental', id);
            checkBackupBudget(db, userId, readWorkspace(db, userId));
            db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(userId);
          })();
          audioCommitted = true;
          return workspaceResponse();
        } finally { asset?.discard(); upload.busy = false; generated.dispose(upload); }
      }
      const downloadSong = /^\/songs\/([a-zA-Z0-9_-]{1,128})\/audio\/(deezer|youtube-music)$/.exec(path);
      if (downloadSong && method === 'POST') {
        audioOperation = true;
        const isDeezer = downloadSong[2] === 'deezer';
        const association = isDeezer ? 'deezer' : 'youtubeMusic';
        if (isDeezer && session.role !== 'admin') throw fail(403, 'DEEZER_ACCESS', 'Download riservato agli amministratori locali.');
        assertRevision();
        const target = db.prepare('SELECT cover_id FROM songs WHERE user_id=? AND id=?').get(userId, downloadSong[1]);
        if (!target) throw notFound();
        const body = await readJson(req, 1024);
        requireValid(Object.keys(body).length === 1 && (isDeezer ? Number.isSafeInteger(body.trackId) && body.trackId > 0 : typeof body.trackId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(body.trackId)));
        if (isDeezer && !hasDeezer()) throw fail(503, 'DEEZER_CONFIG', deezerStatus().message);
        const release = storage.reserve(userId), controller = new AbortController();
        const cancel = () => controller.abort(); res.once('close', cancel);
        let acquired, lastProgress = 0, lastPhase;
        const event = async value => {
          controller.signal.throwIfAborted();
          if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' });
          if (!res.write(JSON.stringify(value) + '\n')) await once(res, 'drain', { signal: controller.signal });
        };
        try {
          acquired = await (isDeezer ? downloadDeezer : youtube.acquire)(body.trackId, { storage, signal: controller.signal, onProgress: async progress => {
            controller.signal.throwIfAborted(); authorized(); assertRevision();
            if (progress.phase === lastPhase && Date.now() - lastProgress < 250) return;
            lastPhase = progress.phase; lastProgress = Date.now();
            await event({ type: 'progress', phase: progress.phase,
              ...(Number.isSafeInteger(progress.received) ? { received: progress.received } : {}),
              ...(Number.isSafeInteger(progress.total) ? { total: progress.total } : {}) });
          } });
          controller.signal.throwIfAborted();
          const image = target.cover_id ? null : await getArtwork({ provider: downloadSong[2], trackId: body.trackId }, controller.signal, acquired.artworkUrl);
          controller.signal.throwIfAborted();
          db.transaction(() => {
            const current = authorized(); assertRevision();
            if (isDeezer && current.role !== 'admin') throw fail(403, 'DEEZER_ACCESS', 'Download riservato agli amministratori locali.');
            const song = readWorkspace(db, userId).songs.find(item => item.id === downloadSong[1]); if (!song) throw notFound();
            const previous = song.audio?.original;
            const replacedSize = replacedAudioBytes(db, userId, previous);
            if (storage.usage(db, userId) - replacedSize + acquired.asset.size > storage.limits.quota) throw fail(413, 'AUDIO_QUOTA', 'Quota audio esaurita. Rimuovi un allegato prima di scaricare altri file.');
            const id = storeAudio(db, storage, userId, acquired.asset);
            db.prepare('INSERT INTO song_audio VALUES (?,?,?,?) ON CONFLICT(user_id,song_id,role) DO UPDATE SET asset_id=excluded.asset_id').run(userId, song.id, 'original', id);
            saveSong(db, userId, cleanSong({ ...song, [association]: acquired.track }), song.cover?.startsWith('/api/covers/') ? song.cover.slice(12) : null);
            checkBackupBudget(db, userId, readWorkspace(db, userId));
            if (image && !song.cover?.startsWith('/api/covers/')) attachOptionalCover(db, userId, song.id, image);
            db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(userId);
          })();
          audioCommitted = true;
          await event({ type: 'result', workspace: readWorkspace(db, userId), etag: `"${revision()}"` });
          res.end(); return;
        } finally { res.off('close', cancel); acquired?.asset.discard(); release(); }
      }
      const audioRole = /^\/songs\/([a-zA-Z0-9_-]{1,128})\/audio\/(original|instrumental)$/.exec(path);
      if (audioRole && ['PUT', 'DELETE'].includes(method)) {
        assertRevision();
        if (!db.prepare('SELECT 1 FROM songs WHERE user_id=? AND id=?').get(userId, audioRole[1])) throw notFound();
        let asset; const release = storage.reserve(userId);
        try {
          if (method === 'PUT') {
            const mime = req.headers['content-type'];
            if (!['audio/mpeg', 'audio/wav'].includes(mime)) throw fail(415, 'AUDIO_FORMAT', 'Scegli un file MP3 o WAV PCM.');
            if (Number(req.headers['content-length']) > storage.limits.file) { req.resume(); throw fail(413, 'AUDIO_SIZE', 'Il file supera il limite audio configurato.'); }
            let name; try { name = decodeURIComponent(req.headers['x-file-name'] || 'audio'); } catch { throw fail(400, 'AUDIO_NAME', 'Nome del file non valido.'); }
            asset = await storage.receive(req, { mime, name });
          }
          db.transaction(() => {
            authorized(); assertRevision();
            if (!db.prepare('SELECT 1 FROM songs WHERE user_id=? AND id=?').get(userId, audioRole[1])) throw notFound();
            const previous = db.prepare('SELECT a.* FROM audio_assets a JOIN song_audio s ON a.user_id=s.user_id AND a.id=s.asset_id WHERE s.user_id=? AND song_id=? AND role=?').get(userId, audioRole[1], audioRole[2]);
            const replacedSize = replacedAudioBytes(db, userId, previous);
            if (asset && storage.usage(db, userId) - replacedSize + asset.size > storage.limits.quota) throw fail(413, 'AUDIO_QUOTA', 'Quota audio esaurita. Rimuovi un allegato prima di caricare altri file.');
            if (asset) {
              const id = storeAudio(db, storage, userId, asset);
              db.prepare('INSERT INTO song_audio VALUES (?,?,?,?) ON CONFLICT(user_id,song_id,role) DO UPDATE SET asset_id=excluded.asset_id').run(userId, audioRole[1], audioRole[2], id);
            } else db.prepare('DELETE FROM song_audio WHERE user_id=? AND song_id=? AND role=?').run(userId, audioRole[1], audioRole[2]);
            checkBackupBudget(db, userId, readWorkspace(db, userId));
            db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(userId);
          })();
          return workspaceResponse();
        } finally { asset?.discard(); release(); }
      }
      if (path === '/restore/archive' && method === 'POST') {
        assertRevision();
        if (req.headers['content-type'] !== 'application/vnd.vocalsheet.backup') throw fail(415, 'CONTENT_TYPE', 'Invia un archivio VocalSheet .vsb.');
        const release = storage.reserve(userId); let restored;
        try {
          restored = await receiveArchive(req, storage);
          db.transaction(() => { authorized(); assertRevision(); restoreArchive(db, userId, storage, restored);
            checkBackupBudget(db, userId, readWorkspace(db, userId)); db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(userId); })();
          return workspaceResponse();
        } finally { restored?.discard(); release(); }
      }
      const coverUpdate = /^\/songs\/([a-zA-Z0-9_-]{1,128})\/cover$/.exec(path);
      const body = timing ? await readJson(req, (timing[2] ? mapLimit : timingLimit) + 2048)
        : method === 'DELETE' ? {} : await readJson(req, path === '/restore' ? BACKUP_LIMIT : coverUpdate ? Math.ceil(COVER_LIMIT / 3) * 4 + 1024 : 2 * 1024 * 1024);
      requireValid(!('user_id' in body) && !('userId' in body) && !('owner' in body));
      assertRevision();
      let restored = null;
      if (path === '/restore' && method === 'POST') restored = validateBackup(body);
      let catalogImage;
      if (body.catalogCover !== undefined) {
        const creating = path === '/songs' && method === 'POST';
        const choice = body.catalogCover;
        requireValid((creating || coverUpdate && method === 'PUT') && choice && Object.keys(choice).length === 2
          && (choice.provider === 'deezer' ? Number.isSafeInteger(choice.trackId) && choice.trackId > 0
            : choice.provider === 'youtube-music' && typeof choice.trackId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(choice.trackId)));
        if (!creating) {
          requireValid(Object.keys(body).every(key => ['catalogCover', 'replace'].includes(key)) && (body.replace === undefined || body.replace === true));
          const current = db.prepare('SELECT cover_id FROM songs WHERE user_id=? AND id=?').get(userId, coverUpdate[1]);
          if (!current) throw notFound();
          if (current.cover_id && !body.replace) throw fail(409, 'COVER_EXISTS', 'Il brano ha già una cover.');
        }
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.once('close', cancel);
        try {
          catalogImage = await getArtwork(choice, controller.signal);
          if (res.destroyed) return;
          if (!creating && !catalogImage) throw fail(422, 'COVER_UNAVAILABLE', 'Cover non disponibile. Scegli un’altra immagine o ripeti la ricerca.');
        } catch (error) {
          if (controller.signal.aborted) return;
          throw error;
        } finally { res.off('close', cancel); }
      }
      const committed = db.transaction(() => {
        authorized(); assertRevision();
        const workspace = readWorkspace(db, userId);
        const match = /^\/(songs|setlists)\/([a-zA-Z0-9_-]{1,128})(?:\/(items))?$/.exec(path);
        const itemPitch = /^\/setlists\/([a-zA-Z0-9_-]{1,128})\/items\/([a-zA-Z0-9_-]{1,128})$/.exec(path);
        if (timing) {
          writeTiming(db, userId, timing[1], Boolean(timing[2]), method, body);
        } else if (coverUpdate && ['PUT', 'DELETE'].includes(method)) {
          const current = workspace.songs.find(song => song.id === coverUpdate[1]); if (!current) throw notFound();
          let coverId = null;
          if (catalogImage) {
            if (current.cover?.startsWith('/api/covers/') && !body.replace) throw fail(409, 'COVER_EXISTS', 'Il brano ha già una cover.');
            coverId = storeCover(db, userId, catalogImage);
          } else if (method === 'PUT') {
            requireValid(Object.keys(body).every(key => ['base64', 'mime'].includes(key)) && typeof body.base64 === 'string'
              && body.base64.length <= Math.ceil(COVER_LIMIT / 3) * 4 && Buffer.from(body.base64, 'base64').toString('base64') === body.base64);
            const uploaded = validateImage(Buffer.from(body.base64, 'base64'), body.mime);
            coverId = storeCover(db, userId, uploaded);
          }
          saveSong(db, userId, cleanSong(current), coverId);
        } else if (itemPitch && method === 'PATCH') {
          requireValid(Object.keys(body).length > 0 && Object.keys(body).every(key => ['pitchSemitones', 'notes'].includes(key))
            && (body.pitchSemitones === undefined || isPitchSemitones(body.pitchSemitones))
            && (body.notes === undefined || typeof body.notes === 'string' && body.notes.length <= 4000));
          const result = db.prepare('UPDATE setlist_items SET pitch_semitones=COALESCE(?,pitch_semitones),live_notes=COALESCE(?,live_notes) WHERE user_id=? AND setlist_id=? AND song_id=?')
            .run(body.pitchSemitones ?? null, body.notes ?? null, userId, itemPitch[1], itemPitch[2]);
          if (!result.changes) throw notFound();
        } else if (restored) restoreBackup(db, userId, restored);
        else if (path === '/songs' && method === 'POST') {
          const song = cleanSong(body);
          if (workspace.songs.some(current => current.id === song.id)) throw fail(409, 'SONG_EXISTS', 'Il brano è già nella libreria. Ricarica prima di riprovare.');
          requireValid(!song.cover || song.cover === '/covers/fallback.svg');
          saveSong(db, userId, song);
          if (body.setlistId !== undefined && body.setlistId !== null) {
            requireValid(typeof body.setlistId === 'string' && body.setlistId.length > 0);
            const setlist = workspace.setlists.find(set => set.id === body.setlistId); if (!setlist) throw notFound();
            saveSetlist(db, userId, { ...setlist, songIds: [...setlist.songIds, song.id] });
          }
        } else if (path === '/setlists' && method === 'POST') {
          const setlist = { id: body.id, name: body.name, description: body.description || '', songIds: body.songIds || [],
            ...(body.layout !== undefined ? { layout: body.layout } : {}), ...(body.liveNotes !== undefined ? { liveNotes: body.liveNotes } : {}),
            ...(body.pitchOffsets !== undefined ? { pitchOffsets: body.pitchOffsets } : {}) };
          if (workspace.setlists.some(set => set.id === setlist.id)) throw fail(409, 'SETLIST_EXISTS', 'La scaletta esiste già.');
          if (Array.isArray(setlist.songIds) && setlist.songIds.some(id => !workspace.songs.some(song => song.id === id))) throw notFound();
          requireValid(isWorkspace({ ...workspace, setlists: [...workspace.setlists, setlist] })); saveSetlist(db, userId, setlist);
        } else if (match) {
          const [, type, id, items] = match;
          const current = workspace[type].find(item => item.id === id); if (!current) throw notFound();
          if (method === 'DELETE' && !items) db.prepare(`DELETE FROM ${type} WHERE user_id=? AND id=?`).run(userId, id);
          else if (type === 'songs' && method === 'PATCH' && !items) {
            requireValid(body.id === undefined || body.id === id);
            const song = cleanSong({ ...current, ...body, id });
            confirmLyricsChange(db, userId, current, song.lyrics, body.removeTiming);
            if (song.cover?.startsWith('/api/covers/') && !db.prepare('SELECT 1 FROM covers WHERE user_id=? AND id=?').get(userId, song.cover.slice(12))) throw notFound();
            saveSong(db, userId, song, song.cover?.startsWith('/api/covers/') ? song.cover.slice(12) : null);
          } else if (type === 'setlists' && ((method === 'PATCH' && !items) || (method === 'PUT' && items))) {
            requireValid(Object.keys(body).every(key => (method === 'PUT' ? ['songIds'] : ['name', 'description', 'layout']).includes(key)));
            const setlist = method === 'PUT' ? { ...current, songIds: body.songIds } : { ...current, name: body.name ?? current.name, description: body.description ?? current.description, layout: body.layout === undefined ? current.layout : body.layout };
            if (method === 'PUT' && Array.isArray(setlist.songIds)) {
              setlist.pitchOffsets = setlistPitchOffsets(setlist);
              setlist.liveNotes = setlistLiveNotes(setlist);
            }
            if (Array.isArray(setlist.songIds) && setlist.songIds.some(id => !workspace.songs.some(song => song.id === id))) throw notFound();
            requireValid(isWorkspace({ ...workspace, setlists: workspace.setlists.map(set => set.id === id ? setlist : set) })); saveSetlist(db, userId, setlist);
          } else throw notFound();
        } else if (path === '/settings' && method === 'PATCH') {
          requireValid(Object.keys(body).every(key => ['settings','activeSetId','selectedSongId'].includes(key)));
          requireValid(['activeSetId','selectedSongId'].every(key => body[key] === undefined || body[key] === null || typeof body[key] === 'string'));
          if (body.settings !== undefined) requireValid(isWorkspace({ ...workspace, settings: body.settings })
            && Object.keys(body.settings).every(key => ['theme', 'karaokeMode'].includes(key)));
          if (body.activeSetId && !workspace.setlists.some(set => set.id === body.activeSetId)) throw notFound();
          if (body.selectedSongId && !workspace.songs.some(song => song.id === body.selectedSongId)) throw notFound();
          saveSettings(db, userId, { ...workspace, ...body, settings: { ...workspace.settings, ...body.settings } });
        } else throw notFound();
        if (catalogImage && path === '/songs') attachOptionalCover(db, userId, body.id, catalogImage);
        const updated = readWorkspace(db, userId);
        requireValid(isWorkspace(updated));
        saveSettings(db, userId, updated); cleanupCovers(db, userId); checkBackupBudget(db, userId, updated);
        db.prepare('UPDATE users SET revision=revision+1 WHERE id=?').run(userId);
        return { workspace: updated, revision: revision() };
      })();
      res.setHeader('ETag', `"${committed.revision}"`);
      return json({ workspace: committed.workspace });
    } catch (error) {
      if (!req.readableEnded) req.resume();
      if (error.code === 'ENOSPC') error = fail(507, 'AUDIO_DISK', 'Spazio sul disco esaurito. I dati e gli audio precedenti sono conservati.');
      if (res.headersSent) {
        if (audioOperation && !res.destroyed) res.end(JSON.stringify({ type: 'error', status: error.status || 500,
          rejected: !audioCommitted, error: { code: audioCommitted ? 'AUDIO_UNCERTAIN' : error.status ? error.code : 'SERVER_ERROR',
            message: audioCommitted ? 'Il salvataggio potrebbe essere completato. Ricarica lo studio prima di riprovare.' : error.status ? error.message : 'Download non riuscito. L’audio precedente è conservato.' } }) + '\n');
        else res.end();
        return;
      }
      if (!error.status) console.error('Errore API VocalSheet:', error.code || error.name);
      json({ ...(audioOperation ? { rejected: !audioCommitted } : {}), error: { code: error.code && error.status ? error.code : 'SERVER_ERROR', message: error.status ? error.message : 'Salvataggio non riuscito. I dati confermati restano nel database.' } }, error.status || 500);
    }
  };
  handler.close = () => { jobs.close(); generated.close(); db.close(); }; handler.db = db;
  return handler;
}
