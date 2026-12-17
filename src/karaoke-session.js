import { complete, savedVerses } from './karaoke-alignment.js';
import { mappedTime, validateDocument, validateMap } from './karaoke.js';

const known = part => part.start !== null || part.end !== null;
const edges = part => [part.start, part.end].filter(ms => ms !== null);
const lineEdges = line => [...edges(line), ...line.words.flatMap(edges), ...line.fragments.flatMap(edges)];

export function timingDraft(doc) {
  if (!doc) return { version: 1, origin: { source: 'manual', externalId: null }, offsetMs: 0, lines: [], pauses: [] };
  const { version, origin, offsetMs, lines, pauses, ambiguous } = doc;
  return { version, origin, offsetMs, lines, pauses, ...(ambiguous ? { ambiguous } : {}) };
}

export function mapDraft(map) {
  return { version: 1, method: 'manual', status: map?.status ?? 'unverified', segments: map?.segments ?? [] };
}

export function checkDraft(snapshot, draft, replacing = false) {
  const { expected, document: doc, lyrics } = snapshot;
  if (draft.segments) {
    if (draft.segments.some(segment => segment.length < 2)) throw new Error('Servono almeno due ancoraggi per tratto.');
    validateMap({ ...draft, revision: expected.mapRevision + 1, timingRevision: doc.revision,
      originalHash: doc.recording.hash, baseHash: expected.instrumental.hash }, doc, expected.instrumental);
    return;
  }
  if (!draft.lines.length) throw new Error('Segna almeno un punto del testo.');
  return validateDocument({ ...draft, recording: doc && !replacing ? doc.recording : expected.original,
    textRevision: expected.textRevision, textHash: expected.textHash, revision: expected.revision + 1 }, lyrics, expected.textHash);
}

export function emptyLine({ index, from, to }) {
  return { index, from, to, start: null, end: null, words: [], fragments: [] };
}

// Keep the document sparse. Editing one occurrence never propagates to a repeated verse.
export function putLine(draft, line) {
  const lines = draft.lines.filter(row => row.index !== line.index);
  if (!known(line) && !line.words.length && !line.fragments.length) return { ...draft, lines };
  const next = lines.findIndex(row => row.index > line.index);
  lines.splice(next < 0 ? lines.length : next, 0, line);
  const ambiguous = draft.ambiguous?.filter(index => index !== line.index);
  return { ...draft, lines, ...(ambiguous ? { ambiguous } : {}) };
}

export function editPart(line, group, { from, to }, edge, ms) {
  const parts = line[group].filter(part => part.from !== from);
  const current = line[group].find(part => part.from === from) || { from, to, start: null, end: null };
  const part = { ...current, [edge]: ms, corrected: true };
  if (known(part)) {
    if (group === 'words' && line.fragments.some(piece => piece.from < to && piece.to > from)) {
      throw new Error('Prima rimuovi il frammento che copre questa parola.');
    }
    parts.push(part);
    parts.sort((a, b) => a.from - b.from);
  }
  return { ...line, [group]: parts };
}

export function moveSelection(draft, first, last, delta) {
  const selected = line => line.index >= first && line.index <= last;
  const times = draft.lines.filter(selected).flatMap(lineEdges);
  if (!times.length || !Number.isSafeInteger(delta)) throw new Error('Scegli righe con tempi e uno spostamento in millisecondi interi.');
  const min = times.reduce((a, b) => Math.min(a, b)), max = times.reduce((a, b) => Math.max(a, b));
  const move = part => ({ ...part, start: part.start === null ? null : part.start + delta,
    end: part.end === null ? null : part.end + delta, corrected: true });
  const lines = draft.lines.map(line => selected(line)
    ? { ...move(line), words: line.words.map(move), fragments: line.fragments.map(move) } : line);
  const pauses = draft.pauses.map(pause => edges(pause).every(ms => min <= ms && ms <= max) ? move(pause) : pause);
  return { ...draft, lines, pauses };
}

// Una fine di visualizzazione non entra nel documento né nell'editor. Non
// scavalcare parole mancanti, pause lunghe o l'ultima parola di un verso.
function displayWords(line, verse, source) {
  if (source !== 'lrclib') return line.words.filter(complete);
  const positions = new Map(verse.tokens.map((token, i) => [verse.from + token.from, i]));
  const result = [];
  let fragment = 0;
  for (const [i, word] of line.words.entries()) {
    if (complete(word)) { result.push(word); continue; }
    if (word.start === null || word.corrected) continue;
    const next = verse.tokens[positions.get(word.from) + 1];
    const marker = line.words[i + 1];
    if (next && marker?.from !== verse.from + next.from) continue;
    while (line.fragments[fragment]?.to <= word.from) fragment++;
    if (line.fragments[fragment]?.from < (marker?.from ?? line.to)) continue;
    const end = next ? marker.start : line.end;
    if (end > word.start && end - word.start <= 1500) result.push({ ...word, end, derived: true });
  }
  return result;
}

// Build a seekable index once per validated revision, never once per frame.
export function timeline(lyrics, doc, verses = savedVerses(lyrics)) {
  const positions = new Map(verses.map((verse, i) => [verse.index, i]));
  const cues = (doc?.lines ?? []).map(line => ({
    row: positions.get(line.index), line, first: lineEdges(line).reduce((a, b) => Math.min(a, b)),
    words: displayWords(line, verses[positions.get(line.index)], doc.origin?.source),
  }));
  function preceding(list, ms, key) {
    let lo = 0, hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid][key] <= ms) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }
  function at(originalMs) {
    if (!Number.isFinite(originalMs) || !cues.length) return { row: 0 };
    const ms = originalMs - doc.offsetMs;
    const i = preceding(cues, ms, 'first');
    const cue = cues[i];
    if (!cue) return { row: 0 };
    const word = cue.words[preceding(cue.words, ms, 'start')];
    if (word && ms < word.end) return { row: cue.row, active: true, word };
    if (complete(cue.line) && cue.line.start <= ms && ms < cue.line.end) return { row: cue.row, active: true };
    return { row: complete(cue.line) && cues[i + 1] ? cues[i + 1].row : cue.row };
  }
  return { verses, at, wordCount: cues.reduce((count, cue) => count + cue.words.length, 0) };
}

export function verseHTML(lyrics, verse, word, escape) {
  if (!word) return escape(lyrics.slice(verse.from, verse.to));
  return escape(lyrics.slice(verse.from, word.from)) + '<mark>' + escape(lyrics.slice(word.from, word.to))
    + '</mark>' + escape(lyrics.slice(word.to, verse.to));
}

export function originalTime(snapshot, role, ms) {
  const doc = snapshot?.document;
  if (!doc || !Number.isFinite(ms)) return null;
  if (role === 'instrumental') return mappedTime(snapshot.map, ms, true);
  return snapshot.expected.original?.hash === doc.recording.hash ? ms : null;
}

export function transferPosition(snapshot, target, ms) {
  const { document: doc, expected, map } = snapshot;
  if (!doc || doc.recording.hash !== expected.original?.hash || map?.status !== 'verified') return { time: null };
  const inverse = target === 'original';
  const time = mappedTime(map, ms, inverse);
  if (time !== null) return { time };
  // Prefer the next covered phrase, then the beginning of the final segment.
  const next = map.segments.find(segment => segment[0][Number(inverse)] > ms) ?? map.segments.at(-1);
  return { time: null, suggestion: next[0][Number(!inverse)] };
}
