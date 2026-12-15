import { BlockList, isIP } from 'node:net';
import { createHash, randomUUID } from 'node:crypto';
import { COVER_LIMIT } from '../src/model.js';
import { fail } from './auth.mjs';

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

export function storeCover(db, userId, image) {
  const existing = db.prepare('SELECT id FROM covers WHERE user_id=? AND hash=?').get(userId, image.hash);
  if (existing) return existing.id;
  const id = image.id || randomUUID();
  db.prepare('INSERT INTO covers VALUES (?,?,?,?,?,?)').run(userId, id, image.bytes, image.mime, image.bytes.length, image.hash);
  return id;
}
