import { invalidQuery, searchMetadata } from './common.mjs';
import { lyricsClient } from './http.mjs';
import { lrclib } from './lrclib.mjs';

export function createLyricsSearch(options) {
  const getJson = lyricsClient(options);
  return async (input, { signal } = {}) => {
    if (input?.source !== 'lrclib') throw invalidQuery();
    let requested;
    if (Object.hasOwn(input, 'externalId')) {
      if (Object.keys(input).length !== 2 || typeof input.externalId !== 'string') throw invalidQuery();
      requested = { externalId: input.externalId };
    } else requested = searchMetadata(input);
    const results = await lrclib(requested, { getJson, signal });
    signal?.throwIfAborted();
    return { source: input.source, requested, results };
  };
}

export const searchLyrics = createLyricsSearch();
