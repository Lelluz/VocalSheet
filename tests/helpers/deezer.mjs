import { Readable } from 'node:stream';
import { Blowfish } from 'egoroof-blowfish';
import { mp3 } from './audio.mjs';

export const deezerTrack = { id: 42, title: 'Versione scelta', artist: 'Artista', album: 'Album', duration: 100 * 1152 / 44100, version: '' };
export function deezerFixture({ bytes = mp3(), duration = deezerTrack.duration, invalidSession = false, mediaUrl = 'https://cdns-proxy-0.dzcdn.net/mobile/1/fixture', truncate = false, failure, beforeAudio } = {}) {
  // Fixed key for track 42, cross-checked with OpenSSL BF-CBC independently of
  // the connector's derivation. Stripes include trailing zero bytes (MP3 silence).
  const cipher = new Blowfish(Buffer.from('623d356a673e2468652827373b653230', 'hex'), Blowfish.MODE.CBC, Blowfish.PADDING.NULL);
  cipher.setIv(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
  const encrypted = Buffer.from(bytes);
  for (let offset = 0; offset + 2048 <= bytes.length; offset += 6144) encrypted.set(cipher.encode(bytes.subarray(offset, offset + 2048)), offset);
  const calls = [];
  const response = (body, headers = {}) => {
    const result = Readable.from([Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]);
    result.headers = headers; return result;
  };
  const requestImpl = async (url, options) => {
    calls.push({ url, options }); options.signal.throwIfAborted();
    if (url.pathname.endsWith('gw-light.php')) return response({ results: { USER: { USER_ID: invalidSession ? 0 : 7,
      OPTIONS: { license_token: 'private-license', web_hq: true } } } }, { 'set-cookie': ['sid=private-session; Secure; HttpOnly'] });
    if (url.hostname === 'www.deezer.com') return response(`<script>window.__DZR_APP_STATE__ = ${JSON.stringify({ DATA: {
      SNG_ID: '42', TRACK_TOKEN: 'private-track-token', SNG_TITLE: deezerTrack.title, ART_NAME: deezerTrack.artist,
      ALB_TITLE: deezerTrack.album, DURATION: duration, FILESIZE_MP3_128: String(bytes.length), FILESIZE_MP3_320: String(bytes.length),
    } })}; window.other = {};</script>`);
    if (url.hostname === 'media.deezer.com') {
      if (failure) throw new Error('private-license private-track-token private-session');
      return response({ data: [{ media: [{ media_type: 'FULL', cipher: { type: 'BF_CBC_STRIPE' }, format: 'MP3_320', sources: [{ url: mediaUrl }] }] }] });
    }
    await beforeAudio?.(options.signal);
    options.signal.throwIfAborted();
    return response(truncate ? encrypted.subarray(0, encrypted.length - 417) : encrypted);
  };
  return { bytes, encrypted, calls, requestImpl };
}
