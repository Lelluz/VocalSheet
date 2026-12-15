import { invalidQuery, invalidResponse, lyricsResult } from './common.mjs';

const userAgent = 'VocalSheet/1.0.0 (http://127.0.0.1:3000/)';
const validId = id => Number.isSafeInteger(id) && id > 0;

function plainText(track) {
  const { plainLyrics, syncedLyrics } = track;
  for (const value of [plainLyrics, syncedLyrics]) {
    if (value != null && typeof value !== 'string') throw invalidResponse();
  }
  if (track.instrumental) return '';
  const raw = plainLyrics?.trim() ? plainLyrics : syncedLyrics || '';
  if (raw.length > 200000) throw invalidResponse();
  return raw.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
    .filter(line => !/^\s*\[(?:ar|al|ti|au|by|length|offset|re|ve|la):[^\]]*\]\s*$/i.test(line))
    .map(line => line.replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\] ?/g, '')
      .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, ''))
    .join('\n');
}

function record(track, expectedId) {
  if (!validId(track?.id) || (expectedId && String(track.id) !== expectedId)
    || typeof track.instrumental !== 'boolean') throw invalidResponse();
  const result = lyricsResult('lrclib', { externalId: String(track.id), title: track.trackName,
    artist: track.artistName, album: track.albumName, duration: track.duration,
    instrumental: track.instrumental, lyrics: plainText(track) });
  if (!result.metadata.title || !result.metadata.artist) throw invalidResponse();
  return result;
}

export async function lrclib(requested, { getJson, signal }) {
  if (requested.externalId !== undefined) {
    const id = requested.externalId;
    if (typeof id !== 'string' || !validId(Number(id)) || String(Number(id)) !== id) throw invalidQuery();
    const track = await getJson(new URL('https://lrclib.net/api/get/' + id), { signal, userAgent });
    return [record(track, id)];
  }
  const url = new URL('https://lrclib.net/api/search');
  url.searchParams.set('track_name', requested.title);
  url.searchParams.set('artist_name', requested.artist);
  if (requested.album) url.searchParams.set('album_name', requested.album);
  const tracks = await getJson(url, { signal, userAgent });
  if (!Array.isArray(tracks) || tracks.length > 20) throw invalidResponse();
  return tracks.map(track => record(track));
}
