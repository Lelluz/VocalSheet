import { compareTiming, complete, savedVerses } from './karaoke-alignment.js';
import { isLyricsOrigin } from './model.js';
import { isCatalogOrigin, lrcCredits } from './timing-origin.js';

export const timingLimit = 6 * 1024 * 1024;
export const mapLimit = 256 * 1024;
const day = 86400000;
const graphemes = new Intl.Segmenter('it', { granularity: 'grapheme' });
const uint = (value, max = day) => Number.isSafeInteger(value) && value >= 0 && value <= max;
const revision = value => uint(value, 2 ** 48) && value > 0;
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const only = (item, keys) => item && typeof item === 'object' && !Array.isArray(item)
  && Object.keys(item).every(key => keys.includes(key));
const list = (value, max) => Array.isArray(value) && value.length <= max;
const bounded = (value, limit) => new TextEncoder().encode(JSON.stringify(value)).length <= limit;
const check = (condition, message = 'Struttura o riferimenti dei tempi non validi.') => {
  if (!condition) throw new RangeError(message);
};

export function recording(asset) {
  return asset ? { id: asset.id, hash: asset.hash, durationMs: Math.round(asset.duration * 1000) } : null;
}

function checkEdges(part, offset, duration) {
  const { start, end, corrected } = part;
  check(corrected === undefined || corrected === true);
  check((start === null || uint(start) && start + offset >= 0 && start + offset < duration)
    && (end === null || uint(end) && end + offset > 0 && end + offset <= duration)
    && (start === null || end === null || end > start), 'Intervallo invertito o fuori dalla durata della registrazione.');
}

// Only compare observed edges. A missing end never becomes a lyric boundary.
function bounds(part) {
  return { first: part.start ?? part.end, last: part.end ?? part.start,
    starts: part.start !== null, ends: part.end !== null };
}

function ordered(a, b) {
  check(!a || a.last < b.first || (a.last === b.first && a.ends && b.starts),
    'Tempi sovrapposti o fuori ordine. Controlla anche parole e pause.');
}

function checkLine(line, verse, lyrics, offset, duration) {
  check(only(line, ['index', 'from', 'to', 'start', 'end', 'words', 'fragments', 'corrected'])
    && verse && line.from === verse.from && line.to === verse.to);
  checkEdges(line, offset, duration);
  const tokens = new Map(verse.tokens.map(token => [verse.from + token.from, verse.from + token.to]));
  const parts = [];
  let boundaries;
  if (line.fragments.length || line.words.length) {
    boundaries = new Set([line.to]);
    for (const { index } of graphemes.segment(lyrics.slice(line.from, line.to))) {
      boundaries.add(line.from + index);
    }
  }
  for (const group of [line.words, line.fragments]) {
    let cursor = line.from;
    for (const part of group) {
      check(only(part, ['from', 'to', 'start', 'end', 'corrected']) && uint(part.from) && uint(part.to)
        && cursor <= part.from && part.from < part.to && part.to <= line.to);
      check(boundaries.has(part.from) && boundaries.has(part.to));
      check(group === line.words ? tokens.get(part.from) === part.to : lyrics.slice(part.from, part.to).trim());
      checkEdges(part, offset, duration);
      check(part.start !== null || part.end !== null);
      cursor = part.to;
      parts.push(part);
    }
  }
  let previous, first;
  for (const part of parts.sort((a, b) => a.from - b.from)) {
    const range = bounds(part);
    check(!previous || previous.to <= part.from);
    ordered(previous, range);
    check((line.start === null || range.first > line.start || range.first === line.start && range.starts)
      && (line.end === null || range.last < line.end || range.last === line.end && range.ends),
    'Parola o frammento fuori dalla riga.');
    first ??= range;
    previous = { ...range, to: part.to };
  }
  check(first || line.start !== null || line.end !== null);
  return { first: line.start ?? first?.first ?? line.end, last: line.end ?? previous?.last ?? line.start,
    starts: line.start !== null || Boolean(first?.starts), ends: line.end !== null || Boolean(previous?.ends) };
}

export function validateDocument(doc, lyrics, textHash) {
  check(only(doc, ['version', 'textRevision', 'textHash', 'revision', 'recording', 'origin', 'offsetMs', 'lines', 'pauses', 'ambiguous'])
    && doc.version === 1 && revision(doc.textRevision) && revision(doc.revision)
    && hash(doc.textHash) && doc.textHash === textHash && Number.isSafeInteger(doc.offsetMs) && Math.abs(doc.offsetMs) <= day
    && list(doc.lines, 20000) && doc.lines.length && list(doc.pauses, 20000));
  const { recording: audio, origin, offsetMs } = doc;
  check(only(audio, ['id', 'hash', 'durationMs']) && typeof audio.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(audio.id)
    && hash(audio.hash) && uint(audio.durationMs) && audio.durationMs > 0);
  check(isLyricsOrigin(origin) || isCatalogOrigin(origin) || (only(origin, ['source', 'externalId'])
    && ['manual', 'ai', 'simpmusic'].includes(origin.source) && origin.externalId === null));
  const verses = new Map(savedVerses(lyrics).map(row => [row.index, row]));
  check(verses.size <= 20000, 'Il testo supera 20.000 righe cantabili.');
  if (doc.ambiguous !== undefined) {
    check(list(doc.ambiguous, 20000));
    const assigned = new Set(doc.lines.map(line => line?.index));
    check(doc.ambiguous.every((index, i) => verses.has(index) && !assigned.has(index) && (!i || index > doc.ambiguous[i - 1])));
  }
  const intervals = [];
  let lastIndex = -1, words = 0, fragments = 0;
  for (const line of doc.lines) {
    check(line && uint(line.index) && line.index > lastIndex && list(line.words, 50000) && list(line.fragments, 30000));
    lastIndex = line.index;
    words += line.words.length;
    fragments += line.fragments.length;
    check(words <= 50000 && fragments <= 30000, 'Troppe parole o frammenti.');
    const range = checkLine(line, verses.get(line.index), lyrics, offsetMs, audio.durationMs);
    ordered(intervals.at(-1), range);
    intervals.push(range);
  }
  let previous;
  for (const pause of doc.pauses) {
    check(only(pause, ['start', 'end', 'corrected']) && (pause.start !== null || pause.end !== null));
    checkEdges(pause, offsetMs, audio.durationMs);
    const range = bounds(pause);
    ordered(previous, range);
    intervals.push(range);
    previous = range;
  }
  intervals.sort((a, b) => a.first - b.first || Number(a.starts) - Number(b.starts));
  for (let i = 1; i < intervals.length; i++) ordered(intervals[i - 1], intervals[i]);
  check(bounded(doc, timingLimit), 'La sincronizzazione supera 6 MiB.');
  return verses.size === doc.lines.length && doc.lines.every(complete) ? 'complete' : 'partial';
}

export function validateMap(map, doc, base) {
  check(only(map, ['version', 'revision', 'timingRevision', 'originalHash', 'baseHash', 'method', 'status', 'segments'])
    && map.version === 1 && revision(map.revision) && map.timingRevision === doc.revision
    && map.originalHash === doc.recording.hash && base && map.baseHash === base.hash
    && map.method === 'manual' && ['unverified', 'verified', 'incompatible'].includes(map.status)
    && list(map.segments, 1000) && (map.status !== 'verified' || map.segments.length), 'Mappa o registrazione della base non valida.');
  let count = 0, x = -1, y = -1;
  for (const segment of map.segments) {
    check(list(segment, 10000) && segment.length >= 2 && (count += segment.length) <= 10000);
    for (const pair of segment) {
      check(list(pair, 2) && pair.length === 2 && uint(pair[0], doc.recording.durationMs) && uint(pair[1], base.durationMs)
        && pair[0] > x && pair[1] > y, 'Gli ancoraggi devono crescere su entrambe le tracce e restare entro la durata.');
      [x, y] = pair;
    }
  }
  check(bounded(map, mapLimit), 'La mappa supera 256 KiB.');
}

// Each segment is a closed interval. No extrapolation across cuts or beyond the anchors.
export function mappedTime(map, ms, inverse = false) {
  if (map?.status !== 'verified' || !Number.isFinite(ms)) return null;
  const x = inverse ? 1 : 0, y = 1 - x;
  let lo = 0, hi = map.segments.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (map.segments[mid].at(-1)[x] < ms) lo = mid + 1;
    else hi = mid;
  }
  const segment = map.segments[lo];
  if (!segment || ms < segment[0][x]) return null;
  lo = 1;
  hi = segment.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segment[mid][x] < ms) lo = mid + 1;
    else hi = mid;
  }
  const a = segment[lo - 1], b = segment[lo];
  return a[y] + (ms - a[x]) * (b[y] - a[y]) / (b[x] - a[x]);
}

export function exportLrc(lyrics, doc, map = null) {
  const rows = [];
  const pad = n => String(n).padStart(2, '0');
  for (const line of doc.lines) {
    if (line.start === null) continue;
    const time = line.start + doc.offsetMs;
    const ms = map ? mappedTime(map, time) : time;
    if (ms === null) continue;
    const cs = Math.round(ms / 10);
    rows.push('[' + pad(Math.floor(cs / 6000)) + ':' + pad(Math.floor(cs / 100) % 60) + '.' + pad(cs % 100) + ']'
      + lyrics.slice(line.from, line.to));
  }
  return { text: rows.length ? lrcCredits(doc.origin) + rows.join('\n') + '\n' : '', missing: savedVerses(lyrics).length - rows.length };
}

export function timingProposal(lyrics, timing, durationMs) {
  const comparison = compareTiming(lyrics, timing, { durationMs });
  check(comparison.lines.length + comparison.missing.length <= 20000, 'Il testo supera 20.000 righe cantabili.');
  const lines = [...comparison.recovered];
  const timed = part => part.start !== null || part.end !== null;
  for (const { sourceIndex, words, ...line } of comparison.lines) {
    const raw = timing.lines[sourceIndex];
    // Non-lexical fragments are portable only with identical spelling and spacing.
    const fragments = line.fragments ?? (raw.text === lyrics.slice(line.from, line.to)
      ? raw.fragments.filter(part => timed(part) && part.word === undefined && raw.text.slice(part.from, part.to).trim())
        .map(({ from, to, start, end }) => ({ from: line.from + from, to: line.from + to, start, end })) : []);
    const matched = words.filter(timed);
    if (timed(line) || matched.length || fragments.length) lines.push({ ...line, words: matched, fragments });
  }
  lines.sort((a, b) => a.index - b.index);
  const { format, ...origin } = timing.origin;
  return { comparison, content: { version: 1, origin, offsetMs: 0, lines, pauses: comparison.pauses,
    ...(comparison.ambiguous.length ? { ambiguous: comparison.ambiguous } : {}) } };
}
