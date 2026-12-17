import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isYouTubeMusicTrack } from '../src/model.js';
import { safeAudioArtwork } from '../src/audio-artwork.js';
import { fail } from './auth.mjs';

const unavailable = () => fail(502, 'YOUTUBE_UNAVAILABLE', 'YouTube Music non ha fornito un audio completo accessibile senza login. Riprova più tardi o scegli un altro risultato o servizio.');
const cancelled = () => fail(400, 'AUDIO_CANCELLED', 'Operazione annullata. L’audio precedente è conservato.');
const missing = () => fail(503, 'YOUTUBE_TOOLS', 'Installa o aggiorna yt-dlp e FFmpeg oppure configura i relativi percorsi sul server. Consulta docs/audio.md.');
export function mediaToolPaths() {
  const root = process.platform === 'win32' ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'VocalSheet', 'tools') : join(homedir(), '.local', 'share', 'vocalsheet', 'tools');
  const executable = name => process.platform === 'win32' ? `${name}.exe` : name;
  const local = name => existsSync(join(root, name, executable(name))) ? join(root, name, executable(name)) : name;
  return { ytDlp: process.env.VOCALSHEET_YTDLP_PATH || local('yt-dlp'), ffmpeg: process.env.VOCALSHEET_FFMPEG_PATH || local('ffmpeg') };
}

// Only a fixed argument array is accepted by callers; no shell, browser cookies,
// application credentials, user configs, plugins or implicit tool updates.
export async function runMediaTool(executable, args, { signal, timeout = 30000, input, output, maxBytes = 2 * 1024 * 1024, onBytes = () => {} } = {}) {
  if (signal?.aborted) throw cancelled();
  const allowed = new Set(['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
  env.PYTHONUTF8 = '1';
  let child;
  try { child = spawn(executable, args, { shell: false, windowsHide: true, detached: process.platform !== 'win32', env, stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch { throw missing(); }
  let reason, killing, ended = false;
  const stop = error => {
    reason ||= error;
    input?.destroy(reason); output?.destroy(reason);
    if (ended || killing || !child.pid) return;
    if (process.platform === 'win32') {
      killing = new Promise(resolve => execFile(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve()));
    } else {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
      killing = Promise.resolve();
    }
  };
  const abort = () => stop(cancelled());
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => stop(fail(504, 'YOUTUBE_TIMEOUT', 'Tempo scaduto per YouTube Music. L’audio precedente è conservato.')), timeout);
  const closed = new Promise(resolve => {
    child.once('error', () => { stop(missing()); resolve(null); });
    child.once('close', code => { ended = true; if (code !== 0) stop(unavailable()); resolve(code); });
  });
  child.stdin.on('error', () => {});
  let received = 0, stderrBytes = 0;
  child.stderr.on('data', chunk => { stderrBytes += chunk.length; if (stderrBytes > 128 * 1024) stop(unavailable()); });
  const limit = new Transform({ transform(chunk, encoding, callback) {
    received += chunk.length;
    if (received > maxBytes) return callback(output ? fail(413, 'AUDIO_SIZE', 'Il file supera il limite audio configurato.') : unavailable());
    Promise.resolve().then(() => onBytes(received)).then(() => callback(null, chunk), callback);
  } });
  const guard = promise => promise.catch(error => { stop(error.status ? error : unavailable()); throw error; });
  const chunks = [];
  const consume = output ? pipeline(child.stdout, limit, output) : pipeline(child.stdout, limit, async source => { for await (const chunk of source) chunks.push(chunk); });
  const feed = input ? pipeline(input, child.stdin) : Promise.resolve(child.stdin.end());
  try {
    if (signal?.aborted) abort();
    await Promise.allSettled([closed, guard(consume), guard(feed)]);
    await killing;
    if (reason) throw reason;
    if (signal?.aborted) throw cancelled();
    return Buffer.concat(chunks).toString('utf8');
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

const commonArgs = () => ['--ignore-config', '--no-plugin-dirs', '--no-remote-components', '--no-cache-dir', '--no-update',
  '--no-js-runtimes', '--js-runtimes', `node:${process.execPath}`, '--encoding', 'utf-8', '--no-warnings', '--no-progress',
  '--use-extractors', 'youtube.*', '--socket-timeout', '15', '--retries', '0', '--fragment-retries', '0'];
export function youtubeTrack(info) {
  const track = { id: info?.id, title: info?.track || info?.title, artist: info?.artist || info?.uploader || info?.channel || '',
    album: info?.album || '', duration: Number(info?.duration) || 0, version: '' };
  return isYouTubeMusicTrack(track) ? track : null;
}

function youtubeArtwork(info) {
  return [info.thumbnail, ...(Array.isArray(info.thumbnails) ? info.thumbnails.map(image => image?.url).reverse() : [])]
    .map(value => safeAudioArtwork(value, 'youtube-music')).find(Boolean) || '';
}

export function createYouTubeMusic({ run = runMediaTool, paths = mediaToolPaths } = {}) {
  let checked, checking, searches = 0;
  const details = new Map();
  const status = async () => {
    const tools = paths(), key = JSON.stringify(tools);
    if (checked?.key === key && checked.until > Date.now()) return checked.value;
    if (checking?.key === key) return checking.promise;
    const promise = (async () => {
      const results = await Promise.allSettled([run(tools.ytDlp, ['--ignore-config', '--no-plugin-dirs', '--version'], { timeout: 8000, maxBytes: 32768 }),
        run(tools.ffmpeg, ['-version'], { timeout: 8000, maxBytes: 32768 })]);
      const searchAvailable = results[0].status === 'fulfilled' && /^\d{4}\.\d{2}\.\d{2}/.test(results[0].value.trim()) && results[0].value.trim().slice(0, 10) >= '2026.10.21';
      const acquisitionAvailable = searchAvailable && results[1].status === 'fulfilled' && /^ffmpeg version\s/.test(results[1].value);
      const value = { searchAvailable, acquisitionAvailable, message: acquisitionAvailable
        ? 'Scarica la versione scelta nella traccia con voce. Un audio presente verrà sostituito soltanto a download completato.'
        : missing().message };
      checked = { key, value, until: Date.now() + 30000 }; return value;
    })();
    checking = { key, promise };
    try { return await promise; } finally { if (checking?.promise === promise) checking = null; }
  };
  const search = async (query, { signal } = {}) => {
    if (typeof query !== 'string' || !query.trim() || query.length > 300) throw fail(400, 'YOUTUBE_QUERY', 'Inserisci una ricerca di massimo 300 caratteri.');
    if (searches >= 2) throw fail(429, 'YOUTUBE_BUSY', 'Troppe ricerche YouTube Music. Attendi il completamento.');
    searches++;
    try {
      if (!(await status()).searchAvailable) throw missing();
      const url = new URL('https://music.youtube.com/search'); url.searchParams.set('q', query.trim()); url.hash = 'songs';
      const text = await run(paths().ytDlp, [...commonArgs(), '--flat-playlist', '--playlist-end', '12', '--dump-single-json', '--', url.href], { signal });
      let data; try { data = JSON.parse(text); } catch { throw unavailable(); }
      if (!Array.isArray(data.entries)) throw unavailable();
      const tracks = [...new Map(data.entries.slice(0, 12).map(youtubeTrack).filter(Boolean).map(track => [track.id, track])).values()].slice(0, 6);
      const enriched = new Array(tracks.length), combined = AbortSignal.any([AbortSignal.timeout(45000), ...(signal ? [signal] : [])]);
      let next = 0;
      const worker = async () => {
        while (next < tracks.length) {
          combined.throwIfAborted(); const index = next++, item = tracks[index], cached = details.get(item.id);
          if (cached?.until > Date.now()) { enriched[index] = cached.track; continue; }
          try {
            const raw = await run(paths().ytDlp, [...commonArgs(), '--no-playlist', '--dump-single-json', '--', `https://music.youtube.com/watch?v=${item.id}`], { signal: combined, timeout: 20000 });
            const info = JSON.parse(raw), track = youtubeTrack(info);
            if (!track || track.id !== item.id || info.is_live || ['is_live', 'is_upcoming'].includes(info.live_status)) continue;
            enriched[index] = { ...track, artworkUrl: youtubeArtwork(info) };
            details.set(track.id, { track: enriched[index], until: Date.now() + 300000 });
            if (details.size > 120) details.delete(details.keys().next().value);
          } catch (error) { if (combined.aborted) throw error; }
        }
      };
      await Promise.allSettled([worker(), worker()]);
      if (combined.aborted) throw signal?.aborted ? cancelled() : fail(504, 'YOUTUBE_TIMEOUT', 'Tempo scaduto per la ricerca YouTube Music.');
      const result = enriched.filter(Boolean);
      if (tracks.length && !result.length) throw unavailable();
      return result;
    } finally { searches--; }
  };
  const acquire = async (trackId, { storage, signal, onProgress = () => {} } = {}) => {
    if (typeof trackId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(trackId)) throw fail(400, 'YOUTUBE_TRACK', 'Scegli una traccia YouTube Music valida.');
    const controller = new AbortController();
    const combined = AbortSignal.any([controller.signal, AbortSignal.timeout(300000), ...(signal ? [signal] : [])]);
    let asset;
    const source = new PassThrough(), encoded = new PassThrough();
    // Pipelines can fail before storage attaches its iterator.
    source.on('error', () => {}); encoded.on('error', () => {});
    try {
      await onProgress({ phase: 'prepare' });
      if (!(await status()).acquisitionAvailable) throw missing();
      combined.throwIfAborted();
      const tools = paths(), url = `https://music.youtube.com/watch?v=${trackId}`;
      const text = await run(tools.ytDlp, [...commonArgs(), '--no-playlist', '--dump-single-json', '--', url], { signal: combined });
      let info; try { info = JSON.parse(text); } catch { throw unavailable(); }
      const track = youtubeTrack(info);
      if (!track || track.id !== trackId || track.duration <= 0 || info.is_live || info.live_status === 'is_upcoming' || info.live_status === 'is_live') throw unavailable();
      if (track.duration > storage.limits.duration) throw fail(413, 'AUDIO_DURATION', 'La durata supera il limite audio configurato.');
      const tasks = [
        run(tools.ytDlp, [...commonArgs(), '--no-playlist', '--no-part', '--fixup', 'never', '--format', 'bestaudio', '--max-filesize', String(storage.limits.file), '--output', '-', '--', url], {
          signal: combined, timeout: 300000, output: source, maxBytes: storage.limits.file,
          onBytes: received => onProgress({ phase: 'download', received }),
        }),
        run(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'pipe', '-i', 'pipe:0', '-map', '0:a:0', '-vn', '-map_metadata', '-1',
          '-c:a', 'libmp3lame', '-q:a', '2', '-f', 'mp3', 'pipe:1'], { signal: combined, timeout: 300000, input: source, output: encoded, maxBytes: storage.limits.file }),
        storage.receive(encoded, { mime: 'audio/mpeg', name: `${track.artist} - ${track.title}.mp3` }).then(value => { asset = value; }),
      ];
      try { await Promise.all(tasks); }
      catch (error) { controller.abort(); source.destroy(); encoded.destroy(); await Promise.allSettled(tasks); throw error; }
      combined.throwIfAborted();
      if (Math.abs(asset.duration - track.duration) > Math.max(3, track.duration * 0.02)) throw unavailable();
      await onProgress({ phase: 'verify' });
      return { asset: Object.assign(asset, { source: 'youtube-music' }), track, artworkUrl: youtubeArtwork(info) };
    } catch (error) {
      asset?.discard();
      if (signal?.aborted) throw cancelled();
      if (combined.reason?.name === 'TimeoutError') throw fail(504, 'YOUTUBE_TIMEOUT', 'Tempo scaduto per YouTube Music. L’audio precedente è conservato.');
      if (error.status) throw error;
      throw unavailable();
    } finally { source.destroy(); encoded.destroy(); }
  };
  return { status, search, acquire };
}

export const youtubeMusic = createYouTubeMusic();
