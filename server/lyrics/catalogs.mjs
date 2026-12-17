import { catalogId, isCatalogOrigin } from '../../src/timing-origin.js';
import { invalidQuery, invalidResponse, lyricsResult, searchMetadata } from './common.mjs';
import { timedText } from './timed-text.mjs';
import { ttml } from './xml.mjs';

function candidate(origin, metadata, format, raw, parseTiming) {
  if (!isCatalogOrigin(origin) || typeof raw !== 'string' || !raw.trim() || raw.length > 500000
    || !raw.isWellFormed()) throw invalidResponse();
  const { source, externalId } = origin;
  const parsed = format === 'ttml' ? ttml(raw) : format === 'lrc' ? timedText(raw, 'lrc') : { lyrics: raw };
  const result = lyricsResult(source, { ...parsed, ...metadata, externalId });
  if (result.credits) origin.credits = result.credits;
  if (format !== 'plain') {
    result.timing = parseTiming(result, raw, undefined, format);
    if (result.timing.issues.includes('invalid')) throw invalidResponse();
    Object.assign(result.timing.origin, origin);
  } else result.timing = { origin: { ...origin, format }, lines: [], offsetMs: null, issues: [] };
  return result;
}

function unisonEntry(entry, parseTiming) {
  if (!Number.isSafeInteger(entry?.id) || typeof entry.song !== 'string' || !entry.song.trim()
    || typeof entry.artist !== 'string' || !entry.artist.trim()
    || entry.hidden || !['ttml', 'lrc', 'plain'].includes(entry.format)) throw invalidResponse();
  return candidate({ source: 'unison', externalId: String(entry.id), videoId: entry.videoId,
    curatorId: entry.submitter?.keyId, curator: entry.submitter?.displayName },
    { title: entry.song, artist: entry.artist, album: entry.album }, entry.format, entry.lyrics, parseTiming);
}

// La ricerca per campi restituisce le trascrizioni. La ricerca libera di
// Unison restituisce solo suggerimenti e richiederebbe altre chiamate.
export async function unison(input, { getJson, signal, parseTiming }) {
  if (Object.hasOwn(input, 'videoId')) {
    const { videoId } = input;
    if (Object.keys(input).length !== 2 || typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) throw invalidQuery();
    const url = new URL('https://unison.betterlyrics.org/lyrics');
    url.searchParams.set('v', videoId);
    const response = await getJson(url, { signal });
    if (response?.success !== true || response.data?.videoId !== videoId) throw invalidResponse();
    return { source: 'unison', requested: { videoId }, results: [unisonEntry(response.data, parseTiming)] };
  }
  const requested = searchMetadata(input);
  if (!requested.artist || Object.keys(input).length !== 3) throw invalidQuery();
  const url = new URL('https://unison.betterlyrics.org/lyrics/search');
  url.search = new URLSearchParams({ song: requested.title, artist: requested.artist, limit: 5 });
  const response = await getJson(url, { signal });
  if (response?.success !== true || !Array.isArray(response.data) || response.data.length > 5) throw invalidResponse();
  const results = [];
  for (const entry of response.data) {
    try { results.push(unisonEntry(entry, parseTiming)); }
    catch (error) { if (error.code !== 'LYRICS_INVALID') throw error; }
  }
  const rejected = response.data.length - results.length;
  if (rejected && !results.length) throw invalidResponse();
  return { source: 'unison', requested, results, rejected };
}

// Solo la rotta pubblica per ID. Il TTML originale mantiene gli spazi,
// le sillabe e le durate senza la conversione in LRC della risposta JSON.
export async function paxsenix(input, { getJson, signal, parseTiming }) {
  const { externalId } = input;
  if (Object.keys(input).length !== 2 || !catalogId(externalId)) throw invalidQuery();
  const url = new URL('https://lyrics.paxsenix.org/apple-music/lyrics');
  url.searchParams.set('id', externalId);
  const response = await getJson(url, { signal });
  if (!response || response.error) throw invalidResponse();
  const fields = [['ttmlContent', 'ttml'], ['elrc', 'lrc'], ['lrc', 'lrc'], ['plain', 'plain']];
  const pair = fields.find(([key]) => response[key] != null && response[key] !== '');
  if (!pair) throw invalidResponse();
  const [key, format] = pair;
  const item = candidate({ source: 'paxsenix', externalId }, {}, format, response[key], parseTiming);
  return { source: 'paxsenix', requested: { externalId }, results: [item] };
}
