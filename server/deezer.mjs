import { isDeezerTrack } from '../src/model.js';
import { safeAudioArtwork } from '../src/audio-artwork.js';
import { fail } from './auth.mjs';

export function safeDeezerPreview(value) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'cdnt-preview.dzcdn.net' && !url.port && !url.username && !url.password && !url.hash
      && /^\/api\/1\/1\/[a-f0-9/]+\.mp3$/.test(url.pathname) ? url.href : '';
  } catch { return ''; }
}

export async function searchDeezer(query, { signal, fetchImpl = fetch } = {}) {
  if (typeof query !== 'string' || !query.trim() || query.length > 300) throw fail(400, 'DEEZER_QUERY', 'Inserisci una ricerca di massimo 300 caratteri.');
  const url = new URL('https://api.deezer.com/search/track'); url.searchParams.set('q', query.trim()); url.searchParams.set('limit', '12');
  try {
    const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(10000), ...(signal ? [signal] : [])]) });
    if (!response.ok || !response.body) throw new Error('Provider unavailable');
    const chunks = []; let size = 0;
    for await (const chunk of response.body) { size += chunk.length; if (size > 512 * 1024) throw new Error('Response too large'); chunks.push(chunk); }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!Array.isArray(data.data) || data.error) throw new Error('Invalid catalog');
    return data.data.slice(0, 12).map(track => ({ id: track.id, title: track.title, artist: track.artist?.name,
      album: track.album?.title, duration: track.duration, version: track.title_version || '', preview: safeDeezerPreview(track.preview),
      artworkUrl: [track.album?.cover_medium, track.album?.cover_big, track.album?.cover].map(value => safeAudioArtwork(value, 'deezer')).find(Boolean) || '',
    })).filter(isDeezerTrack);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw fail(502, 'DEEZER_UNAVAILABLE', 'Catalogo Deezer non disponibile. Puoi caricare gli audio dal computer e salvare il testo.');
  }
}
