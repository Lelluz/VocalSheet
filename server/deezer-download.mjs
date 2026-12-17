import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { Blowfish } from 'egoroof-blowfish';
import { isPublicAddress } from './covers.mjs';
import { isDeezerTrack } from '../src/model.js';
import { fail } from './auth.mjs';

const unavailable = () => fail(502, 'DEEZER_DOWNLOAD', 'Deezer non ha fornito una traccia completa compatibile. L’audio precedente è conservato.');
const credential = () => (process.env.VOCALSHEET_DEEZER_ARL || '').trim();
export const deezerConfigured = () => /^[a-zA-Z0-9_-]{32,1024}$/.test(credential());
const cdnHosts = new Set([...Array(16)].flatMap((_, i) => [`cdns-proxy-${i.toString(16)}.dzcdn.net`, `e-cdns-proxy-${i.toString(16)}.dzcdn.net`]));

export function validateDeezerMediaUrl(value) {
  let url; try { url = new URL(value); } catch { throw unavailable(); }
  if (url.protocol !== 'https:' || !cdnHosts.has(url.hostname) || url.port || url.username || url.password || url.hash
    || !url.pathname.startsWith('/mobile/1/')) throw unavailable();
  return url;
}

// Independent streaming implementation of the BF_CBC_STRIPE wire format used
// by the Deezer web player (also documented in OnTheSpot's Deezer connector).
function deezerCipher(trackId) {
  const digest = createHash('md5').update(String(trackId)).digest('hex');
  const salt = Buffer.from('g4el58wc0zvf9na1');
  const key = Buffer.from([...salt].map((byte, i) => byte ^ digest.charCodeAt(i) ^ digest.charCodeAt(i + 16)));
  const cipher = new Blowfish(key, Blowfish.MODE.CBC, Blowfish.PADDING.NULL);
  cipher.setIv(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
  return cipher;
}

export async function* decryptDeezer(source, trackId, { signal, total, onProgress = () => {} } = {}) {
  const cipher = deezerCipher(trackId);
  let remainder = Buffer.alloc(0), block = 0, received = 0;
  for await (const chunk of source) {
    signal?.throwIfAborted(); received += chunk.length;
    if (total !== undefined && received > total) throw unavailable();
    const bytes = remainder.length ? Buffer.concat([remainder, chunk]) : chunk;
    let offset = 0;
    for (; offset + 2048 <= bytes.length; offset += 2048, block++) {
      const stripe = bytes.subarray(offset, offset + 2048);
      if (block % 3 === 0) {
        // NULL padding removes actual trailing zero bytes. Restore the exact
        // stripe length: media stripes have no padding at all.
        const plain = Buffer.alloc(2048);
        plain.set(cipher.decode(stripe, Blowfish.TYPE.UINT8_ARRAY));
        yield plain;
      } else yield stripe;
    }
    remainder = Buffer.from(bytes.subarray(offset));
    await onProgress({ phase: 'download', received, total });
  }
  signal?.throwIfAborted();
  if (total !== undefined && received !== total) throw unavailable();
  if (remainder.length) yield remainder; // A final incomplete stripe is cleartext.
}

export function parseDeezerSong(html, trackId) {
  // The state is JSON inside a script. Find its balanced object without
  // evaluating JavaScript or accepting HTML from the provider.
  for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const start = script[1].search(/\{\s*"DATA"\s*:/);
    if (start < 0) continue;
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < script[1].length; i++) {
      const char = script[1][i];
      if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
      else if (char === '"') quoted = true;
      else if (char === '{' || char === '[') depth++;
      else if (char === '}' || char === ']') {
        if (--depth !== 0) continue;
        let data; try { data = JSON.parse(script[1].slice(start, i + 1)).DATA; } catch { break; }
        if (String(data?.SNG_ID) !== String(trackId) || typeof data.TRACK_TOKEN !== 'string' || !data.TRACK_TOKEN) break;
        return data;
      }
    }
  }
  throw unavailable();
}

// HTTPS only, no redirects, DNS checked and pinned to the actual connection.
// Cookies are attached only by the caller to www.deezer.com, never to a CDN.
export function deezerRequest(url, { signal, body, headers = {}, resolveHost = lookup, transport = request } = {}) {
  if (!['www.deezer.com', 'media.deezer.com'].includes(url.hostname)) validateDeezerMediaUrl(url.href);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) throw unavailable();
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = transport(url, { method: payload === undefined ? 'GET' : 'POST', agent: false, signal,
      lookup: (host, options, callback) => {
        resolveHost(host, { all: true, family: 4 }).then(addresses => {
          if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) return callback(unavailable());
          callback(null, options.all ? [addresses[0]] : addresses[0].address, 4);
        }, () => callback(unavailable()));
      },
      headers: { Accept: '*/*', 'Accept-Encoding': 'identity', ...headers,
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }) },
    }, response => {
      if (response.statusCode !== 200 || response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity') {
        response.destroy(); reject(unavailable()); return;
      }
      resolve(response);
    });
    req.setTimeout(15000, () => req.destroy(fail(504, 'DEEZER_TIMEOUT', 'Deezer non risponde. L’audio precedente è conservato.')));
    req.on('error', reject); req.end(payload);
  });
}

async function readLimited(response, limit) {
  const chunks = []; let size = 0;
  try {
    if (Number(response.headers['content-length']) > limit) throw unavailable();
    for await (const chunk of response) { size += chunk.length; if (size > limit) throw unavailable(); chunks.push(chunk); }
    return Buffer.concat(chunks).toString('utf8');
  } finally { response.destroy(); }
}

export async function acquireDeezer(trackId, { storage, signal, onProgress = () => {}, arl = credential(), requestImpl = deezerRequest } = {}) {
  if (!/^[a-zA-Z0-9_-]{32,1024}$/.test(arl)) throw fail(503, 'DEEZER_CONFIG', 'Configura la tua sessione Deezer in VOCALSHEET_DEEZER_ARL nel file .env e riavvia il server.');
  if (!Number.isSafeInteger(trackId) || trackId <= 0) throw fail(400, 'DEEZER_TRACK', 'Scegli una traccia Deezer valida.');
  signal = AbortSignal.any([AbortSignal.timeout(300000), ...(signal ? [signal] : [])]);
  const cookies = new Map([['arl', arl], ['comeback', '1']]);
  const web = async url => {
    const response = await requestImpl(url, { signal, headers: { Origin: 'https://www.deezer.com', Referer: 'https://www.deezer.com/',
      Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; ') }, ...(url.pathname.endsWith('gw-light.php') ? { body: {} } : {}) });
    for (const cookie of response.headers['set-cookie'] || []) {
      const pair = /^([a-zA-Z0-9_-]+)=([^;\r\n]*)/.exec(cookie);
      if (pair && pair[2].length <= 4096) cookies.set(pair[1], pair[2]);
    }
    return response;
  };
  let asset;
  try {
    await onProgress({ phase: 'prepare' });
    const loginUrl = new URL('https://www.deezer.com/ajax/gw-light.php?api_version=1.0&api_token=null&input=3&method=deezer.getUserData');
    const login = JSON.parse(await readLimited(await web(loginUrl), 1024 * 1024));
    const user = login.results?.USER, options = user?.OPTIONS;
    if (!Number(user?.USER_ID) || typeof options?.license_token !== 'string' || !options.license_token) {
      throw fail(502, 'DEEZER_SESSION', 'Sessione Deezer scaduta o non valida. Aggiorna VOCALSHEET_DEEZER_ARL nel file .env e riavvia il server.');
    }
    const data = parseDeezerSong(await readLimited(await web(new URL(`https://www.deezer.com/us/track/${trackId}`)), 4 * 1024 * 1024), trackId);
    const track = { id: trackId, title: data.SNG_TITLE, artist: data.ART_NAME, album: data.ALB_TITLE || '', duration: Number(data.DURATION), version: data.VERSION || '' };
    if (!isDeezerTrack(track) || track.duration <= 0) throw unavailable();
    if (track.duration > storage.limits.duration) throw fail(413, 'AUDIO_DURATION', 'La durata supera il limite audio configurato.');
    const formats = ['MP3_320', 'MP3_128'].filter(format => (format !== 'MP3_320' || options.web_hq) && Number(data[`FILESIZE_${format}`]) > 0);
    if (!formats.length) throw unavailable();
    const mediaResponse = await requestImpl(new URL('https://media.deezer.com/v1/get_url'), { signal,
      body: { license_token: options.license_token, media: [{ type: 'FULL', formats: formats.map(format => ({ cipher: 'BF_CBC_STRIPE', format })) }], track_tokens: [data.TRACK_TOKEN] } });
    const mediaData = JSON.parse(await readLimited(mediaResponse, 512 * 1024));
    const media = mediaData.data?.[0]?.media?.find(item => (item.media_type || item.type) === 'FULL' && formats.includes(item.format)
      && (item.cipher?.type || item.cipher) === 'BF_CBC_STRIPE');
    if (!media) throw unavailable();
    const total = Number(data[`FILESIZE_${media.format}`]);
    if (!Number.isSafeInteger(total) || total <= 0) throw unavailable();
    if (total > storage.limits.file) throw fail(413, 'AUDIO_SIZE', 'Il file supera il limite audio configurato.');
    const url = validateDeezerMediaUrl(media.sources?.[0]?.url);
    const response = await requestImpl(url, { signal });
    try {
      if (response.headers['content-length'] !== undefined && Number(response.headers['content-length']) !== total) throw unavailable();
      asset = await storage.receive(decryptDeezer(response, trackId, { signal, total, onProgress }), {
        mime: 'audio/mpeg', name: `${track.artist} - ${track.title}.mp3`, expectedSize: total,
      });
    } finally { response.destroy(); }
    signal.throwIfAborted();
    // A valid MP3 preview or truncated stream must never become the full track.
    if (Math.abs(asset.duration - track.duration) > Math.max(3, track.duration * 0.02)) throw unavailable();
    await onProgress({ phase: 'verify', received: total, total });
    const artworkUrl = typeof data.ALB_PICTURE === 'string' && /^[a-f0-9]{32}$/.test(data.ALB_PICTURE)
      ? `https://e-cdns-images.dzcdn.net/images/cover/${data.ALB_PICTURE}/500x500-000000-80-0-0.jpg` : '';
    return { asset: Object.assign(asset, { source: 'deezer' }), track, artworkUrl };
  } catch (error) {
    asset?.discard();
    if (error.status) throw error;
    if (signal.aborted) {
      if (signal.reason?.name === 'TimeoutError') throw fail(504, 'DEEZER_TIMEOUT', 'Tempo scaduto per il download Deezer. L’audio precedente è conservato.');
      throw fail(400, 'DEEZER_CANCELLED', 'Download annullato. L’audio precedente è conservato.');
    }
    throw unavailable(); // Never return provider bodies, tokens, URLs or cookies.
  }
}
