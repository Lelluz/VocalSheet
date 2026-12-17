import { complete } from './karaoke-alignment.js';

// Pesi relativi, non una sillabazione fonetica. I gruppi vocalici contigui
// contano insieme, salvo vocali forti in iato o i/u accentate.
function weight(text) {
  const lower = text.normalize('NFC').toLowerCase();
  const nuclei = lower.match(/[aeiouàèéìòóù]+/gu);
  const syllables = nuclei ? nuclei.reduce((count, group) =>
    count + Math.max(1, group.match(/[aeoàèéìòóù]/gu)?.length ?? 0), 0)
    : Math.ceil([...lower].length / 3);
  return 1 + .68 * (Math.max(1, syllables) - 1);
}

function breath(separator) {
  if (/[.!?…;:—–]/u.test(separator)) return .7;
  return /[,،]/u.test(separator) ? .35 : 0;
}

// Tutte le parole di una finestra sono comprese tra due estremi immutabili.
// Il primo attacco e l'ultima fine possono essere espliciti anche separatamente.
function distribute(lyrics, run, left, right, result, singleNote) {
  if (!run.length || !Number.isFinite(left) || !Number.isFinite(right) || right - left < run.length * 55) return;
  const weights = run.map(part => weight(lyrics.slice(part.from, part.to)));
  const rests = run.map((part, i) => i ? breath(lyrics.slice(run[i - 1].to, part.from)) : 0);
  const sum = values => values.reduce((a, b) => a + b, 0);
  const units = sum(weights);
  // Se lo spazio è sproporzionato lascia libera la coda strumentale.
  // Se l'ultima parola ha una fine isolata, accostala a quell'estremo.
  const span = right - left;
  const duration = !singleNote && span > units * 1450 + 1000 ? units * 650 + 350 : span;
  const step = duration / (units + sum(rests));
  let cursor = left;
  for (const [i, part] of run.entries()) {
    cursor += rests[i] * step;
    // Arrotonda lo stesso cursore per i confini adiacenti, anche al mezzo ms.
    const tail = part.end !== null ? span - duration : 0;
    const start = part.start ?? Math.round(cursor + tail);
    cursor += weights[i] * step;
    const end = part.end ?? Math.round(cursor);
    if (end > start) result.push({ ...part, start, end, estimatedStart: part.start == null, estimatedEnd: part.end == null });
  }
}

// La lista è temporanea. Mantieni intatti anche gli attacchi senza fine,
// le fini isolate e i limiti LRCLIB ricavati dalla parola adiacente.
export function singingWords(lyrics, verse, line, precise, limit, automatic) {
  const fragments = line.fragments.map(part => ({ ...part, fragment: true }));
  if (!automatic) return [...precise, ...fragments.filter(complete)].sort((a, b) => a.from - b.from);
  const markers = new Map(line.words.map(part => [part.from, part]));
  for (const part of precise) markers.set(part.from, part);
  const parts = [];
  let f = 0;
  for (const token of verse.tokens) {
    const from = verse.from + token.from, to = verse.from + token.to;
    while (fragments[f]?.to <= from) parts.push(fragments[f++]);
    if (fragments[f]?.from < to) continue;
    parts.push(markers.get(from) ?? { from, to, start: null, end: null });
  }
  while (f < fragments.length) parts.push(fragments[f++]);

  const result = [], run = [];
  let left = line.start;
  // Un solo vocabolo in una frase delimitata può essere una nota lunga.
  const singleNote = parts.length === 1 && complete(line);
  function flush(right) {
    distribute(lyrics, run, left, right, result, singleNote);
    run.length = 0;
  }
  for (const part of parts) {
    if (part.start !== null || part.fragment) {
      flush(part.start);
      left = part.start;
    }
    if (complete(part) || part.fragment) {
      // Un frammento parziale delimita la finestra, senza inventare sillabe.
      if (complete(part)) result.push(part);
      left = part.end;
    } else {
      run.push(part);
      if (part.end !== null) {
        flush(part.end);
        left = part.end;
      }
    }
  }
  flush(line.end ?? limit);
  return result;
}
