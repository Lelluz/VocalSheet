import { invalidQuery, invalidResponse, lyricsResult } from './common.mjs';
import { stripLrcTimes } from './timed-text.mjs';

const validId = id => Number.isSafeInteger(id) && id > 0;

// Alcune edizioni ripetono i tag separandoli con U+001F (Unit Separator).
function tag(value) {
  if (typeof value !== 'string' || value.length > 2000 || !value.includes('\u001f')
    || /[\u0000-\u001e\u007f]/.test(value)) return value;
  return [...new Set(value.split('\u001f').map(part => part.trim()).filter(Boolean))].join(' / ');
}

function plainText(track) {
  const { plainLyrics, syncedLyrics } = track;
  if (plainLyrics != null && typeof plainLyrics !== 'string') throw invalidResponse();
  if (!plainLyrics?.trim() && syncedLyrics != null && typeof syncedLyrics !== 'string') throw invalidResponse();
  if (track.instrumental) return '';
  const raw = plainLyrics?.trim() ? plainLyrics : syncedLyrics || '';
  if (raw.length > 200000) throw invalidResponse();
  return raw.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
    .filter(line => !/^\s*\[(?:ar|al|ti|au|by|length|offset|re|ve|la):[^\]]*\]\s*$/i.test(line))
    .map(stripLrcTimes)
    .join('\n');
}

function record(track, parseTiming, expectedId) {
  if (!validId(track?.id) || (expectedId && String(track.id) !== expectedId)
    || typeof track.instrumental !== 'boolean') throw invalidResponse();
  const result = lyricsResult('lrclib', { externalId: String(track.id), title: tag(track.trackName),
    artist: tag(track.artistName), album: tag(track.albumName), duration: track.duration,
    instrumental: track.instrumental, lyrics: plainText(track) });
  if (!result.metadata.title || !result.metadata.artist) throw invalidResponse();
  if (parseTiming) {
    result.timing = parseTiming(result, track.syncedLyrics, track.lyricsfile);
    if (result.status === 'missing' && result.timing.origin.format === 'lyricsfile') {
      result.lyrics = result.timing.lines.map(line => line.text).join('\n');
      result.status = 'available';
    }
  }
  return result;
}

export async function lrclib(requested, { getJson, signal, parseTiming }) {
  if (requested.externalId !== undefined) {
    const id = requested.externalId;
    if (typeof id !== 'string' || !validId(Number(id)) || String(Number(id)) !== id) throw invalidQuery();
    const track = await getJson(new URL('https://lrclib.net/api/get/' + id), { signal });
    return [record(track, parseTiming, id)];
  }
  const url = new URL('https://lrclib.net/api/search');
  if (requested.q) url.searchParams.set('q', requested.q);
  else {
    url.searchParams.set('track_name', requested.title);
    url.searchParams.set('artist_name', requested.artist);
    if (requested.album) url.searchParams.set('album_name', requested.album);
  }
  const tracks = await getJson(url, { signal });
  if (!Array.isArray(tracks) || tracks.length > 20) throw invalidResponse();
  return tracks.map(track => record(track, parseTiming));
}
