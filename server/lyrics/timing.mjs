import { qrcBody, readXml } from './xml.mjs';
import { timedText } from './timed-text.mjs';
import { words } from '../../src/karaoke-alignment.js';
import { lyricsfileLines } from './lyricsfile.mjs';

const formats = { lrclib: 'lrc', simpmusic: 'lrc', kugou: 'lrc', qq: 'qrc', 'better-lyrics': 'ttml' };
const maxTime = 86400000;
const reject = () => { throw new RangeError('Tempi non interpretabili'); };

// Profilo osservato dal connettore: orologio assoluto, anche negli span.
// Non sommare il begin del paragrafo. Frame, tick e sequenze non supportati.
function clock(value) {
  if (value === undefined) return null;
  if (/^\d{1,8}ms$/.test(value)) return Number(value.slice(0, -2));
  const match = /^(?:(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)|(\d{1,5}))(?:\.(\d+))?(s?)$/.exec(value);
  if (!match || (match[1] && match[2] >= 60) || (match[2] && match[6])) return NaN;
  const seconds = (match[1] || 0) * 3600 + (match[2] || 0) * 60 + Number(match[3] ?? match[4]);
  return seconds * 1000 + Math.round(Number('0.' + (match[5] || 0)) * 1000);
}

function interval(tag) {
  const start = clock(tag.attributes.begin?.value);
  let end = clock(tag.attributes.end?.value);
  const duration = clock(tag.attributes.dur?.value);
  if (duration !== null) {
    if (start === null || (end !== null && start + duration !== end)) end = NaN;
    else end = start + duration;
  }
  return { start, end };
}

function paragraphs(raw, add, issues) {
  const spans = [];
  let line, backing = 0, hasBacking = false;
  readXml(raw, {
    open(tag, path) {
      if (path[1] === 'head') return;
      if (backing || Object.values(tag.attributes).some(a => a.local === 'role' && a.value === 'x-bg')) {
        backing++;
        if (line) hasBacking = true;
        issues.add('backing');
        return;
      }
      if (tag.attributes.timeContainer?.value === 'seq'
        || Object.values(tag.attributes).some(a => a.local === 'timeBase' && a.value !== 'media')) reject();
      if (tag.local === 'p') {
        line = { text: '', ...interval(tag), fragments: [] };
        hasBacking = false;
      }
      if (!line) return;
      if (tag.local === 'br') line.text += '\n';
      if (tag.local === 'span') spans.push({ from: line.text.length, ...interval(tag), nested: false });
    },
    text(chunk) { if (line && !backing) line.text += chunk; },
    close(tag, path) {
      if (backing) { backing--; return; }
      if (!line || path[1] === 'head') return;
      if (tag.local === 'span') {
        const { nested, ...part } = spans.pop();
        if (!nested && part.start === null && part.end === null) return;
        if (spans.length) spans.at(-1).nested = true;
        if (nested) { issues.add('nested-span'); return; }
        line.fragments.push({ ...part, to: line.text.length });
      }
      if (tag.local === 'p') {
        // Un intervallo di paragrafo non delimita le singole righe interne.
        if (line.text.includes('\n')) {
          issues.add('multiline');
          let base = 0, index = 0;
          for (const text of line.text.split('\n')) {
            const fragments = [];
            while (index < line.fragments.length && line.fragments[index].from <= base + text.length) {
              const part = line.fragments[index++];
              if (part.to <= base + text.length) fragments.push({ ...part, from: part.from - base, to: part.to - base });
            }
            add({ text, start: null, end: null, fragments });
            base += text.length + 1;
          }
        } else if (!hasBacking || line.text.trim()) add(line);
        line = undefined;
      }
    },
  });
}

function qrcLine(line, text) {
  const head = /^\s*\[(\d+),(\d+)\]/.exec(line);
  const start = Number(head[1]), fragments = [];
  let pos = head[0].length, from = 0;
  for (const marker of line.matchAll(/\((\d+),(\d+)\)/g)) {
    const to = from + marker.index - pos;
    fragments.push({ from, to, start: Number(marker[1]), end: Number(marker[1]) + Number(marker[2]) });
    pos = marker.index + marker[0].length;
    from = to;
  }
  return { text, start, end: start + Number(head[2]), fragments };
}

function lrcFragments(body) {
  const fragments = [];
  let removed = 0;
  for (const match of body.matchAll(/<(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?>/g)) {
    const from = match.index - removed;
    if (fragments.length) fragments.at(-1).to = from;
    removed += match[0].length;
    const start = Number(match[1]) * 60000 + Number(match[2]) * 1000 + Number((match[3] || '').padEnd(3, '0'));
    fragments.push({ from, to: body.length - removed, start, end: null });
  }
  return fragments;
}

function markers(source, raw, doc, add, issues) {
  let repeated = false, offsetSeen = false;
  timedText(source === 'qq' ? qrcBody(raw) : raw, source === 'qq' ? 'qrc' : source, {
    offset(value) {
      if (offsetSeen || !/^[+-]?\d{1,8}$/.test(value) || Math.abs(Number(value)) > maxTime) {
        issues.add('offset');
        doc.offsetMs = null;
      } else doc.offsetMs = Number(value);
      offsetSeen = true;
    },
    line(text, marker) {
      if (!marker) {
        if (text.trim()) {
          if (/[\[<]\d+:/.test(text)) issues.add('marker');
          add({ text, start: null, end: null, fragments: [] });
        }
      } else if (source === 'qq') add(qrcLine(marker.line, text));
      else {
        repeated ||= marker.repeated;
        const fragments = marker.repeated ? [] : lrcFragments(marker.fragments);
        if (marker.repeated && marker.fragments.includes('<')) issues.add('repeated-markers');
        // Un marcatore vuoto finale in Enhanced LRC chiude il verso.
        // Non attribuire la stessa fine all'ultima parola.
        let end = null;
        if (['unison', 'paxsenix'].includes(source) && fragments.length && fragments.at(-1).from === text.length) {
          end = fragments.pop().start;
        }
        add({ text, start: marker.time, end, fragments });
      }
    },
  });
  if (repeated) {
    if (doc.lines.some(line => line.start === null)) issues.add('unordered-repeats');
    else doc.lines.sort((a, b) => a.start - b.start);
  }
}

function validate(item, issues) {
  for (const key of ['start', 'end']) {
    const value = item[key];
    if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > maxTime)) {
      issues.add('time');
      item[key] = null;
    }
  }
  if (item.end === 0 || item.start !== null && item.end !== null && item.end <= item.start) {
    issues.add('duration');
    item.end = null;
  }
}

function checkLines(doc, issues) {
  const yaml = doc.origin.format === 'lyricsfile';
  let previous;
  for (const line of doc.lines) {
    validate(line, issues);
    if (line.start !== null) {
      if (previous && line.start < previous.start) issues.add('order');
      else if (previous && (previous.end > line.start || previous.start === line.start)) issues.add('overlap');
      previous = line;
    }
    if (!line.text.trim() && line.start !== null) line.pause = true;
    if (!line.fragments.length) continue;
    const tokens = new Map(words(line.text).map(word => [word.from, word]));
    let last;
    for (const part of line.fragments) {
      validate(part, issues);
      const text = line.text.slice(part.from, part.to);
      const [token, next] = words(text);
      const word = token && tokens.get(part.from + token.from);
      if (word && !next && word.to === part.from + token.to
        && (yaml || /^[\p{Script=Latin}\p{M}\p{N}'’ʼ]+$/u.test(text.slice(token.from, token.to)))) {
        part.word = word.from;
      }
      const first = part.start ?? part.end;
      const minimum = last ? last.end ?? last.start : line.start;
      if (first === null) continue;
      if (yaml && line.end !== null && part.end > line.end) {
        issues.add('fragment-range');
        part.end = null;
      }
      if ((minimum !== null && (first < minimum || first === minimum && (part.start === null || last?.end === null)))
        || (line.end !== null && (part.end > line.end || part.start >= line.end))) {
        issues.add('fragment-range');
        part.start = part.end = null;
      }
      if (part.start !== null || part.end !== null) last = part;
    }
  }
}

// Il documento salvato ammette una sola voce. Mantieni il testo delle righe
// sovrapposte per non spostare le occorrenze successive durante il confronto.
function separateLines(lines, issues) {
  let previous = null, closed = false;
  for (const line of lines) {
    line.fragments = line.fragments.filter(part => part.start !== null || part.end !== null);
    const head = line.fragments[0], tail = line.fragments.at(-1);
    const first = line.start ?? head?.start ?? head?.end ?? line.end;
    if (first === null) continue;
    const starts = line.start !== null || head?.start != null;
    if (previous !== null && (first < previous || first === previous && !(closed && starts))) {
      issues.add('overlap');
      line.start = line.end = null;
      line.fragments = [];
      delete line.pause;
      continue;
    }
    previous = line.end ?? tail?.end ?? tail?.start ?? line.start;
    closed = line.end !== null || tail?.end != null;
  }
}

function parseDocument({ source, externalId, status }, raw, format = formats[source]) {
  const doc = { origin: { source, externalId, format }, offsetMs: null, lines: [], issues: [] };
  if (status !== 'available' || raw == null || raw === '') return doc;
  const issues = new Set();
  let fragments = 0, length = 0;
  function add(line) {
    length += line.text.length + 1;
    fragments += line.fragments.length;
    if (length > 200001 || fragments > 30000 || doc.lines.length >= 20000
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<\/?[a-z][^<>\n]*>/i.test(line.text)) reject();
    doc.lines.push(line);
  }
  try {
    if (!doc.origin.format || typeof raw !== 'string' || raw.length > 500000 || !raw.isWellFormed()) reject();
    if (format === 'lyricsfile') lyricsfileLines(raw, add, issues);
    else if (format === 'ttml') paragraphs(raw, add, issues);
    else markers(source, raw, doc, add, issues);
    checkLines(doc, issues);
    if (format === 'lyricsfile' || source === 'unison' || source === 'paxsenix') separateLines(doc.lines, issues);
    doc.issues = [...issues];
  } catch {
    doc.lines = [];
    doc.offsetMs = null;
    doc.issues = ['invalid'];
  }
  return doc;
}

// LRCLIB può fornire due trascrizioni diverse per lo stesso ID. Non combinare
// i loro assi temporali e non dedurre la presenza di parole da hasWordSync.
export function parseTiming(result, raw, lyricsfile, format) {
  const fallback = parseDocument(result, raw, format);
  if (result.source !== 'lrclib' || !lyricsfile || result.status === 'instrumental') return fallback;
  const doc = parseDocument({ ...result, status: 'available' }, lyricsfile, 'lyricsfile');
  const usable = line => line.text.trim() && (line.start !== null || line.end !== null || line.fragments.length);
  if (!doc.lines.some(usable)) {
    if (doc.issues.length) fallback.issues.push('lyricsfile');
    return fallback;
  }
  if (fallback.lines.some(usable)) doc.lrc = fallback;
  return doc;
}
