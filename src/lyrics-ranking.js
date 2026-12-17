import { timingCoverage } from './karaoke-alignment.js';

function key(value = '') {
  return value.normalize('NFD').toLowerCase().replace(/[\p{M}'’ʼ]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function lrclibTerm({ title = '', artist = '' }) {
  const parts = title.split(/\s+[-–—]\s+/);
  if (parts.length > 1 && [parts[0], parts.at(-1)].some(part => key(part) === key(artist))) return title.trim();
  return [title.trim(), artist.trim()].filter(Boolean).join(' - ');
}

function affinity(expected, actual) {
  if (!expected || !actual) return 0;
  if (expected === actual) return 1;
  return (' ' + actual + ' ').includes(' ' + expected + ' ') ? 0.5 : 0;
}

// Confronto locale e lineare. L'allineamento verso per verso resta nell'anteprima.
export function rankLrclib(results, { title, artist, album, duration, lyrics, originId, timing }) {
  const track = key(title), performer = key(artist), release = key(album), text = key(lyrics);
  const ranked = results.map(item => {
    const meta = item.metadata;
    const lines = timing ? item.timing?.lines : null;
    const coverage = timing ? timingCoverage(item.timing, item.lyrics) : {};
    const usable = item.status === 'available' && (!timing || coverage.lineStarts || coverage.starts);
    const sameText = text && text === key(lines?.map(line => line.text).join('\n') || item.lyrics);
    const distance = duration > 0 && meta.duration > 0 ? Math.abs(duration - meta.duration) : Infinity;
    const score = 4 * affinity(track, key(meta.title)) + 4 * affinity(performer, key(meta.artist))
      + 2 * affinity(release, key(meta.album)) + 3 / (1 + distance / 4) + (sameText ? 3 : 0);
    return { item, original: Boolean(originId && originId === item.externalId), usable: Boolean(usable), score,
      words: coverage.total ? coverage.starts / coverage.total : 0,
      intervals: coverage.total ? coverage.intervals / coverage.total : 0,
      lines: coverage.verses ? coverage.lines / coverage.verses : 0 };
  });
  return ranked.sort((a, b) => b.original - a.original || b.usable - a.usable || b.score - a.score
    || b.words - a.words || b.intervals - a.intervals || b.lines - a.lines)
    .map(entry => entry.item);
}
