import { createLyricsSearch } from '../../server/lyrics/index.mjs';
import { parseTiming } from '../../server/lyrics/timing.mjs';

export { parseTiming };
export const createTimingSearch = options => createLyricsSearch({ ...options, parseTiming });
