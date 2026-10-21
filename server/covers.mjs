import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { COVER_LIMIT } from '../src/model.js';
import { fail } from './auth.mjs';

export const COVER_HOSTS = new Set(['s.mxmcdn.net']);
const blocked = new BlockList();
for (const [address, prefix] of [['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8],
  ['169.254.0.0',16], ['172.16.0.0',12], ['192.0.0.0',24], ['192.0.2.0',24], ['192.168.0.0',16],
  ['192.88.99.0',24], ['198.18.0.0',15], ['198.51.100.0',24], ['203.0.113.0',24], ['224.0.0.0',4], ['240.0.0.0',4]]) blocked.addSubnet(address, prefix);

export function isPublicAddress(address) { return isIP(address) === 4 && !blocked.check(address); }
export const contentHash = bytes => createHash('sha256').update(bytes).digest('hex');

export function validateImage(bytes, declaredMime) {
  if (!bytes.length || bytes.length > COVER_LIMIT) throw fail(413, 'COVER_SIZE', 'La cover supera il limite di 5 MiB o è vuota.');
  let mime;
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.length >= 24
    && bytes.toString('ascii',12,16) === 'IHDR' && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0) mime = 'image/png';
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes.at(-2) === 255 && bytes.at(-1) === 217) mime = 'image/jpeg';
  if (bytes.length >= 20 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP'
    && ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii',12,16)) && bytes.readUInt32LE(4) + 8 === bytes.length) mime = 'image/webp';
  if (!mime || mime !== declaredMime) throw fail(400, 'COVER_FORMAT', 'Firma o tipo della cover non valido. Usa JPEG, PNG o WebP.');
  return { bytes, mime, hash: contentHash(bytes) };
}

export function validateCoverUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw fail(400, 'COVER_URL', 'URL della cover non valido.'); }
  if (url.protocol !== 'https:' || !COVER_HOSTS.has(url.hostname) || url.username || url.password || url.port || url.hash) {
    throw fail(400, 'COVER_URL', 'Dominio o URL della cover non consentito.');
  }
  return url;
}

export async function downloadCover(value, { resolveHost = lookup, transport = request } = {}) {
  const url = validateCoverUrl(value);
  let timer; let activeRequest; let expired = false;
  try {
    return await Promise.race([
      new Promise((_, reject) => { timer = setTimeout(() => {
        expired = true; const error = fail(504, 'COVER_TIMEOUT', 'Tempo scaduto per la cover.');
        activeRequest?.destroy(error); reject(error);
      }, 12000); }),
      (async () => {
        const addresses = await resolveHost(url.hostname, { all: true, family: 4 });
        if (expired) throw fail(504, 'COVER_TIMEOUT', 'Tempo scaduto per la cover.');
        if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw fail(400, 'COVER_ADDRESS', 'Indirizzo della cover non consentito.');
        return new Promise((resolve, reject) => {
          const req = transport(url, { method: 'GET', agent: false,
            lookup: (_host, options, callback) => callback(null, options.all ? [addresses[0]] : addresses[0].address, 4),
            headers: { Accept: 'image/jpeg,image/png,image/webp' } }, res => {
            if (res.statusCode !== 200) { res.resume(); return reject(fail(502, 'COVER_DOWNLOAD', 'Cover non disponibile. Riprova o scegli di salvare senza cover.')); }
            if (Number(res.headers['content-length']) > COVER_LIMIT) { req.destroy(); return reject(fail(413, 'COVER_SIZE', 'La cover supera 5 MiB.')); }
            const chunks = []; let size = 0;
            res.on('data', chunk => { size += chunk.length; if (size > COVER_LIMIT) req.destroy(fail(413, 'COVER_SIZE', 'La cover supera 5 MiB.')); else chunks.push(chunk); });
            res.on('error', reject);
            res.on('end', () => { try { resolve(validateImage(Buffer.concat(chunks), (res.headers['content-type'] || '').split(';')[0].trim())); } catch (error) { reject(error); } });
          });
          activeRequest = req;
          req.setTimeout(10000, () => req.destroy(fail(504, 'COVER_TIMEOUT', 'Tempo scaduto per la cover.')));
          req.on('error', reject); req.end();
        });
      })(),
    ]);
  } finally { clearTimeout(timer); }
}

export function storeCover(db, userId, image) {
  const existing = db.prepare('SELECT id FROM covers WHERE user_id=? AND hash=?').get(userId, image.hash);
  if (existing) return existing.id;
  const id = image.id || randomUUID();
  db.prepare('INSERT INTO covers VALUES (?,?,?,?,?,?)').run(userId, id, image.bytes, image.mime, image.bytes.length, image.hash);
  return id;
}
