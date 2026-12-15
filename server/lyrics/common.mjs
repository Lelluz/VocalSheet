import { fail } from '../auth.mjs';

export const invalidQuery = () => fail(400, 'LYRICS_QUERY', 'Controlla la fonte e i dati della ricerca.');
export const invalidResponse = () => fail(502, 'LYRICS_INVALID', 'La fonte ha restituito dati non validi.');

const field = (value, limit) => typeof value === 'string' && value.length <= limit && value.isWellFormed()
  && !/[\u0000-\u001f\u007f]/.test(value);
const duration = value => Number.isFinite(value) && value >= 0 && value <= 86400;

export function searchMetadata(input) {
  if (Object.hasOwn(input, 'q')) {
    if (input.source !== 'lrclib' || Object.keys(input).length !== 2
      || !field(input.q, 2606) || !input.q.trim()) throw invalidQuery();
    return { q: input.q.trim() };
  }
  if (!Object.keys(input).every(key => ['source', 'title', 'artist', 'album', 'duration'].includes(key))
    || !field(input.title, 300) || !input.title.trim()
    || ((input.source === 'lrclib' || input.artist !== undefined) && (!field(input.artist, 300) || !input.artist.trim()))
    || (input.album !== undefined && !field(input.album, 2000))
    || (input.duration !== undefined && !duration(input.duration))) throw invalidQuery();
  const requested = { title: input.title.trim() };
  if (input.artist !== undefined) requested.artist = input.artist.trim();
  if (input.album?.trim()) requested.album = input.album.trim();
  if (input.duration !== undefined) requested.duration = input.duration;
  return requested;
}

export function lyricsResult(source, { externalId = null, title, artist, album, duration: seconds,
  instrumental = false, lyrics = '', credits = null }) {
  const metadata = {};
  for (const [key, value] of Object.entries({ title, artist, album })) {
    if (value == null) continue;
    if (!field(value, key === 'album' ? 2000 : 300)) throw invalidResponse();
    if (value.trim()) metadata[key] = value.trim();
  }
  if (seconds != null) {
    if (!duration(seconds)) throw invalidResponse();
    metadata.duration = seconds;
  }
  if ((externalId !== null && (!field(externalId, 128) || !externalId.trim()))
    || (credits !== null && !field(credits, 4000)) || typeof instrumental !== 'boolean'
    || typeof lyrics !== 'string' || lyrics.length > 200000 || !lyrics.isWellFormed()
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<\/?[a-z][^<>\n]*>/i.test(lyrics)) throw invalidResponse();
  const text = instrumental || !lyrics.trim() ? '' : lyrics.replace(/\r\n?/g, '\n');
  return { source, externalId, metadata, lyrics: text, credits: credits?.trim() || null,
    status: instrumental ? 'instrumental' : text ? 'available' : 'missing' };
}
