import { invalidQuery, lyricsResult, searchMetadata } from './common.mjs';
import { lyricsClient } from './http.mjs';
import { lrclib } from './lrclib.mjs';
import { betterLyrics, isBetterSource } from './better-lyrics.mjs';
import { paxsenix, unison } from './catalogs.mjs';

export function createLyricsSearch({ parseTiming, ...options } = {}) {
  const getLibrary = lyricsClient(options);
  const getBetter = lyricsClient(options);
  const getUnison = lyricsClient({ ...options, reportBusy: true });
  const getPaxsenix = lyricsClient({ ...options, reportBusy: true });
  return async (input, { signal, timing = parseTiming } = {}) => {
    const source = input?.source;
    if (timing && (source === 'unison' || source === 'paxsenix')) {
      const lookup = source === 'unison' ? unison : paxsenix;
      const getJson = source === 'unison' ? getUnison : getPaxsenix;
      const response = await lookup(input, { getJson, signal, parseTiming: timing });
      signal?.throwIfAborted();
      return response;
    }
    // SimpMusic consente la consultazione sul proprio sito. L'LRC incollato resta locale.
    if (source === 'simpmusic') {
      if (!timing || Object.keys(input).length !== 2 || typeof input.lrc !== 'string' || !input.lrc.trim()) throw invalidQuery();
      signal?.throwIfAborted();
      const doc = timing({ source, externalId: null, status: 'available' }, input.lrc);
      if (!doc.lines.some(line => line.start !== null && line.text.trim())) throw invalidQuery();
      const result = lyricsResult(source, { lyrics: doc.lines.map(line => line.text).join('\n') });
      return { source, requested: {}, results: [{ ...result, timing: doc }] };
    }
    if (source !== 'lrclib' && !isBetterSource(source)) throw invalidQuery();
    let requested;
    if (Object.hasOwn(input, 'externalId')) {
      if (source !== 'lrclib' || Object.keys(input).length !== 2 || typeof input.externalId !== 'string') throw invalidQuery();
      requested = { externalId: input.externalId };
    } else requested = searchMetadata(input);
    const results = source === 'lrclib'
      ? await lrclib(requested, { getJson: getLibrary, signal, parseTiming: timing })
      : await betterLyrics(source, requested, { getJson: getBetter, signal, parseTiming: timing });
    signal?.throwIfAborted();
    return { source, requested, results };
  };
}

export const searchLyrics = createLyricsSearch();
