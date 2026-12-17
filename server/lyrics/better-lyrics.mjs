import { invalidResponse, lyricsResult } from './common.mjs';
import { qrcBody, ttml } from './xml.mjs';
import { timedText } from './timed-text.mjs';

const sources = new Map([
  ['better-lyrics', { path: '/getLyrics', provider: 'ttml', key: 'ttml', parse: ttml }],
  ['qq', { path: '/qq/getLyrics', provider: 'qq', key: 'lyrics', parse: xml => timedText(qrcBody(xml), 'qrc') }],
  ['kugou', { path: '/kugou/getLyrics', provider: 'kugou', key: 'lyrics', parse: raw => timedText(raw, 'lrc') }],
]);

export const isBetterSource = source => sources.has(source);

export async function betterLyrics(source, requested, { getJson, signal, parseTiming }) {
  const { path, provider, key, parse } = sources.get(source);
  const url = new URL(path, 'https://api.betterlyrics.org');
  url.searchParams.set('s', requested.title);
  if (requested.artist) url.searchParams.set('a', requested.artist);
  if (requested.album) url.searchParams.set('al', requested.album);
  if (requested.duration !== undefined) url.searchParams.set('d', Math.round(requested.duration));

  let data;
  try { data = await getJson(url, { signal, provider }); }
  catch (error) {
    if (error.code === 'LYRICS_NOT_FOUND') return [];
    throw error;
  }
  if (!data || !Object.hasOwn(data, key) || Object.hasOwn(data, 'error')
    || ((key === 'lyrics' || Object.hasOwn(data, 'provider')) && data.provider !== provider)) throw invalidResponse();
  const raw = data[key];
  if (raw !== null && (typeof raw !== 'string' || raw.length > 500000 || !raw.isWellFormed())) throw invalidResponse();
  const parsed = raw?.trim() ? parse(raw) : {};
  const result = lyricsResult(source, { ...parsed, instrumental: data.instrumental });
  if (parseTiming) result.timing = parseTiming(result, raw);
  return [result];
}
