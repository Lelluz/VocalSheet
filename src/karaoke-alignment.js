// Gli indici UTF-16 puntano alle stringhe originali. Solo le chiavi sono normalizzate.
export function words(text) {
  return Array.from(text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu),
    match => ({ from: match.index, to: match.index + match[0].length,
      key: match[0].normalize('NFD').toLowerCase().replace(/[\p{M}'’ʼ]/gu, '') }));
}

function verse(text, index, from = 0) {
  if (/^\s*\[[^\]\r\n]+\]\s*$/u.test(text)) return null;
  const tokens = words(text);
  if (!tokens.length) return null;
  return { index, from, to: from + text.length, tokens, key: tokens.map(token => token.key).join(' ') };
}

export function savedVerses(text) {
  if (typeof text !== 'string' || text.length >= 500000 || !text.isWellFormed()) throw new RangeError('Testo non valido');
  const lines = [];
  let from = 0, index = 0;
  for (const match of text.matchAll(/\r\n?|\n|$/g)) {
    const row = verse(text.slice(from, match.index), index++, from);
    if (row) lines.push(row);
    from = match.index + match[0].length;
  }
  return lines;
}

// Solo coppie obbligate in TUTTE le sottosequenze comuni massime.
// Due coppie possibili nella stessa posizione rendono ambigua quell'occorrenza.
export function pairs(local, online, issues, ambiguous = new Set()) {
  const n = local.length, m = online.length;
  if (!n || !m) return [];
  if (n === m && local.every((line, i) => line.key === online[i].key)) return local.map((_, i) => [i, i]);
  if (n * m > 2000000) { issues.add('comparison-limit'); return []; }
  const width = m + 1, prefix = new Uint16Array((n + 1) * width);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const k = i * width + j;
      prefix[k + width + 1] = local[i].key === online[j].key
        ? prefix[k] + 1 : Math.max(prefix[k + width], prefix[k + 1]);
    }
  }
  const size = prefix.at(-1), matches = new Array(size), suffix = new Uint16Array(width);
  for (let i = n - 1; i >= 0; i--) {
    let diagonal = 0;
    for (let j = m - 1; j >= 0; j--) {
      const below = suffix[j];
      if (local[i].key === online[j].key) {
        const rank = prefix[i * width + j];
        if (rank + 1 + diagonal === size) {
          if (matches[rank] !== undefined) {
            if (matches[rank]) ambiguous.add(local[matches[rank][0]].index);
            ambiguous.add(local[i].index);
            matches[rank] = null;
            issues.add('ambiguous');
          }
          else matches[rank] = [i, j];
        }
        suffix[j] = diagonal + 1;
      } else suffix[j] = Math.max(below, suffix[j + 1]);
      diagonal = below;
    }
  }
  return matches.filter(Boolean);
}

export function compareTiming(savedText, doc, { durationMs, incompatible = false } = {}) {
  const issues = new Set(doc.issues);
  const local = savedVerses(savedText);
  const online = doc.lines.map((line, i) => verse(line.text, i)).filter(Boolean);
  const ambiguous = new Set();
  const links = pairs(local, online, issues, ambiguous);
  const lines = [], matched = new Set(), used = new Set();
  for (const [i, j] of links) {
    const a = local[i], b = online[j], line = doc.lines[b.index];
    const parts = new Map(line.fragments.filter(p => p.word !== undefined).map(p => [p.word, p]));
    const tokens = a.tokens.map((token, k) => {
      const part = parts.get(b.tokens[k].from);
      return { from: a.from + token.from, to: a.from + token.to, start: part?.start ?? null, end: part?.end ?? null };
    });
    lines.push({ index: a.index, sourceIndex: b.index, from: a.from, to: a.to,
      start: line.start, end: line.end, words: tokens });
    matched.add(i);
    used.add(j);
  }
  const missing = local.filter((_, i) => !matched.has(i)).map(v => v.index);
  const extra = online.filter((_, j) => !used.has(j)).map(v => v.index);
  if (missing.length || extra.length) issues.add('text');
  if (incompatible) issues.add('recording');
  const outside = part => part.start >= durationMs || part.end > durationMs;
  if (durationMs !== undefined && doc.lines.some(line => outside(line) || line.fragments.some(outside))) issues.add('outside');
  const pauses = doc.lines.filter(line => line.pause).map(({ start, end }) => ({ start, end }));
  return { lines, missing, extra, pauses, ambiguous: missing.filter(index => ambiguous.has(index)),
    issues: [...issues], recording: incompatible ? 'incompatible' : 'unverified' };
}

export const complete = part => part.start !== null && part.end !== null && part.end > part.start;

// In elenco il denominatore è la trascrizione temporizzata del catalogo.
// In anteprima e dopo il salvataggio comprende anche i versi senza riscontro.
export function timingCoverage(doc, lyrics = '', saved = false) {
  const rows = doc?.lines ?? [];
  const text = saved || !rows.length ? savedVerses(lyrics) : rows.map((row, i) => verse(row.text, i)).filter(Boolean);
  const matched = saved ? new Map(rows.map(row => [row.index, row])) : null;
  let total = 0, starts = 0, intervals = 0, lineStarts = 0, lines = 0, fragments = 0;
  let hasEnd = false;
  for (const { index, tokens } of text) {
    total += tokens.length;
    const row = saved ? matched.get(index) : rows[index];
    if (!row) continue;
    if (row.start != null) lineStarts++;
    if (row.end != null) hasEnd = true;
    if (complete(row)) lines++;
    for (const part of row.words ?? row.fragments ?? []) {
      if (!saved && part.word === undefined) {
        if (part.start != null || part.end != null) fragments++;
        continue;
      }
      if (part.start != null) starts++;
      if (part.end != null) hasEnd = true;
      if (complete(part)) intervals++;
    }
    if (saved) fragments += row.fragments.length;
  }
  let label = 'Solo testo';
  if (starts && starts === total) label = 'Parola per parola';
  else if (!starts && lines && lines === text.length) label = 'Sincronizzazione per frase';
  else if (starts || lineStarts || fragments || hasEnd) label = 'Sincronizzazione parziale';
  return { label, total, starts, intervals, lineStarts, lines, verses: text.length, fragments };
}

// Il riferimento è esterno alla ricerca. Un'annotazione per occorrenza locale,
// senza assegnare alle lacune un errore pari a zero.
export function measure(lines, references, edge) {
  if (!['start', 'end'].includes(edge)) throw new TypeError('Estremità non valida');
  const times = new Map(lines.map(line => [line.index, line[edge]]));
  const deltas = [];
  let total = 0;
  for (const reference of references) {
    if (!Number.isSafeInteger(reference[edge])) continue;
    total++;
    const time = times.get(reference.index);
    if (Number.isSafeInteger(time)) deltas.push(time - reference[edge]);
  }
  const sorted = values => values.sort((a, b) => a - b);
  const n = deltas.length;
  const median = values => n ? (values[Math.floor(n / 2)] + values[Math.floor((n - 1) / 2)]) / 2 : null;
  const p95 = values => n ? values[Math.ceil(n * .95) - 1] : null;
  const shift = median(sorted(deltas));
  const absolute = sorted(deltas.map(Math.abs));
  const residuals = sorted(deltas.map(value => Math.abs(value - shift)));
  return { total, n, median: median(absolute), p95: p95(absolute), shift,
    residualMedian: median(residuals), residualP95: p95(residuals) };
}

// Offset di prova positivo = ritardo. Nessuna deduzione dalle durate dei file.
export function activeAt(comparison, positionMs, delayMs = 0) {
  if (comparison.recording === 'incompatible' || !Number.isSafeInteger(delayMs)) return null;
  const time = positionMs - delayMs;
  const active = part => complete(part) && part.start <= time && time < part.end;
  if (comparison.pauses.some(active)) return null;
  let current = null;
  for (const line of comparison.lines) {
    const word = line.words.find(active);
    if (!active(line) && !word) continue;
    if (current) return null;
    current = { line, word };
  }
  return current;
}
