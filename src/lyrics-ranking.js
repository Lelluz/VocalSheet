import { timingCoverage } from './karaoke-alignment.js';
import { timingProposal, validateDocument } from './karaoke.js';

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

// Una sola proposta per registrazione e trascrizione identiche. Conserva le
// varianti LRC, i crediti e gli ID della versione importata.
function signature({ source, metadata, timing, lyrics, credits }) {
  const { lines, offsetMs, origin, lrc } = timing;
  return JSON.stringify([source, metadata.title, metadata.artist, source === 'unison' ? origin.videoId : metadata.album,
    metadata.duration, credits, lyrics, lines, offsetMs, lrc?.lines, lrc?.offsetMs]);
}

const editions = /\b(live|acoustic|acustic[ao]|remix|instrumental|karaoke|cover|demo|radio edit|sped up|slowed)\b/g;

export function rankTimings(results, { title, artist, album, lyrics, originId, expected, youtubeMusic }) {
  const { original, textRevision, textHash } = expected;
  const originalId = item => Boolean(originId && item.source === 'lrclib' && item.externalId === originId);
  const unique = new Map();
  for (const item of results) {
    const id = signature(item), previous = unique.get(id);
    if (!previous || originalId(item) || !originalId(previous) && !previous.metadata.album && item.metadata.album) unique.set(id, item);
  }
  const ranked = [...unique.values()].map(item => {
    const { metadata: meta, timing } = item;
    const track = affinity(key(title), key(meta.title)), performer = affinity(key(artist), key(meta.artist));
    const release = affinity(key(album), key(meta.album));
    const video = item.source === 'unison' && timing.origin.videoId === youtubeMusic?.id;
    const distance = meta.duration > 0 ? Math.abs(meta.duration - original.durationMs / 1000) : null;
    const warnings = [];
    if (meta.title && !track || meta.artist && !performer) warnings.push('Titolo o interprete diverso');
    else if (meta.title && key(title).match(editions)?.join() !== key(meta.title).match(editions)?.join()) {
      warnings.push('Edizione diversa');
    }
    if (distance > 3) warnings.push('Durata diversa di ' + Math.ceil(distance) + ' s');
    const versionWarnings = [...warnings];
    if (item.source === 'paxsenix' && (!meta.title || !meta.artist)) {
      versionWarnings.push('Verifica che il link corrisponda alla registrazione');
    }
    let coverage, valid = false, matches = 0, ambiguous = false;
    try {
      const { content, comparison } = timingProposal(lyrics, timing, original.durationMs);
      coverage = timingCoverage(content, lyrics, true);
      matches = comparison.lines.length / Math.max(coverage.verses, comparison.lines.length + comparison.extra.length, 1);
      ambiguous = comparison.issues.includes('ambiguous');
      if (content.lines.length) {
        validateDocument({ ...content, recording: original, revision: 1, textRevision, textHash }, lyrics, textHash);
        valid = true;
      } else if (timing.lines.length) warnings.push('Nessun tempo trasferibile');
    } catch { warnings.push('Tempi da verificare sulla traccia'); }
    const starts = coverage?.starts / coverage?.total || 0;
    const full = coverage?.intervals / coverage?.total || 0;
    const rows = coverage?.lines / coverage?.verses || 0;
    const agreement = Math.max(matches, starts);
    const compatible = valid && !warnings.length && agreement >= .45;
    const score = 3 * (track + performer) + release + (video ? 3 : 0) + (distance === null ? 0 : 3 / (1 + distance / 4))
      + 9 * agreement + 12 * starts + 16 * full + 3 * rows - Number(ambiguous);
    if (valid && agreement < .45) warnings.push('Poche corrispondenze nel testo');
    if (ambiguous) warnings.push('Ripetizioni da verificare');
    if (timing.issues.includes('backing')) warnings.push('Cori separati esclusi');
    if (timing.issues.includes('overlap')) warnings.push('Voci sovrapposte');
    const recommend = compatible && track === 1 && performer === 1 && distance !== null && distance <= 2
      && !ambiguous && starts >= .85 && !timing.issues.length && (!album || !meta.album || release === 1);
    return { ...item, assessment: { coverage, warnings, versionWarnings, compatible, score, valid, recommend, detailed: starts >= .6 } };
  });
  ranked.sort((a, b) => b.assessment.compatible - a.assessment.compatible
    || b.assessment.valid - a.assessment.valid || b.assessment.detailed - a.assessment.detailed
    || b.assessment.score - a.assessment.score);
  if (ranked[0]?.assessment.recommend && (!ranked[1] || !ranked[1].assessment.compatible
    || ranked[0].assessment.score - ranked[1].assessment.score >= 1)) ranked[0].assessment.recommended = true;
  return ranked.sort((a, b) => originalId(b) - originalId(a));
}
