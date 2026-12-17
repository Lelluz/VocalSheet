import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { safeAudioArtwork } from '../src/audio-artwork.js';
import { COVER_LIMIT } from '../src/model.js';
import { isPublicAddress, validateImage } from './covers.mjs';
import { fail } from './auth.mjs';

const unavailable = () => fail(422, 'COVER_UNAVAILABLE', 'Cover non disponibile. Scegli un’altra immagine o ripeti la ricerca.');

// Keep only recent catalog results. A browser can select an ID, never a URL to fetch.
export function catalogCovers() {
  const recent = new Map();
  const key = (session, provider, id) => JSON.stringify([session.token_hash, provider, id]);
  return {
    remember(session, provider, tracks) {
      const until = Date.now() + 30 * 60 * 1000;
      for (const track of tracks) {
        const url = safeAudioArtwork(track.artworkUrl, provider);
        if (!url) continue;
        const id = key(session, provider, track.id);
        recent.delete(id);
        recent.set(id, { url, until });
        if (recent.size > 1024) recent.delete(recent.keys().next().value);
      }
    },
    lookup(session, { provider, trackId }) {
      const item = recent.get(key(session, provider, trackId));
      return item?.until > Date.now() ? item.url : '';
    },
  };
}

export async function fetchCatalogCover(value, provider, { signal, resolveHost = lookup, transport = get } = {}) {
  const url = safeAudioArtwork(value, provider);
  if (!url) throw unavailable();
  const timeout = AbortSignal.timeout(6000);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  // No redirect, credentials or shared connection. Pin the verified address to this request.
  const response = await new Promise((resolve, reject) => {
    transport(url, {
      agent: false, signal: combined, headers: { Accept: 'image/jpeg,image/png,image/webp', 'Accept-Encoding': 'identity' },
      lookup(host, options, done) {
        resolveHost(host, { all: true, family: 4 }).then(addresses => {
          if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) return done(unavailable());
          done(null, options.all ? [addresses[0]] : addresses[0].address, 4);
        }, () => done(unavailable()));
      },
    }, resolve).on('error', reject);
  });
  try {
    const mime = response.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (response.statusCode !== 200 || !['image/png', 'image/jpeg', 'image/webp'].includes(mime)
      || (response.headers['content-encoding'] || 'identity') !== 'identity'
      || Number(response.headers['content-length']) > COVER_LIMIT) throw unavailable();
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > COVER_LIMIT) throw unavailable();
      chunks.push(chunk);
    }
    combined.throwIfAborted();
    return validateImage(Buffer.concat(chunks), mime);
  } finally { response.destroy(); }
}
