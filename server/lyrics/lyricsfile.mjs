import { Composer, CST, Lexer, Parser } from 'yaml';
import { pairs, words } from '../../src/karaoke-alignment.js';

const reject = () => { throw new RangeError('Lyricsfile non valido'); };
const graphemes = new Intl.Segmenter('it', { granularity: 'grapheme' });

// Limita la pila durante il parsing, prima della composizione ricorsiva.
function* tokens(raw) {
  const parser = new Parser();
  let count = 0;
  for (const token of new Lexer().lex(raw)) {
    if (++count > 100000 || parser.stack.length > 12) reject();
    yield* parser.next(token);
  }
  yield* parser.end();
}

function readDocument(raw) {
  if (typeof raw !== 'string' || raw.length > 250000 || !raw.isWellFormed()) reject();
  const stream = [];
  let items = 0;
  const unsafe = token => ['anchor', 'tag', 'alias'].includes(token.type);
  for (const token of tokens(raw)) {
    if (token.type === 'document') {
      CST.visit(token, ({ start, key, sep, value }, path) => {
        if (++items > 25000 || path.length > 8 || start.some(unsafe) || sep?.some(unsafe)
          || (key && (unsafe(key) || key.items)) || (value && unsafe(value))) reject();
        // Il controllo delle chiavi duplicate è quadratico per singola mappa.
        if ((value?.type === 'block-map' || value?.start?.type === 'flow-map-start') && value.items.length > 64) reject();
      });
    } else if (!['comment', 'space', 'newline', 'doc-end'].includes(token.type)) reject();
    stream.push(token);
  }
  const docs = [...new Composer({ resolveKnownTags: false, stringKeys: true }).compose(stream)];
  if (docs.length !== 1 || docs[0].errors.length || docs[0].warnings.length) reject();
  const doc = docs[0].toJS({ maxAliasCount: 0 });
  if (!Array.isArray(doc?.lines) || (doc.version != null && !['1.0', 1].includes(doc.version))) reject();
  return doc.lines;
}

function edges(item) {
  return { start: item.start_ms ?? null, end: item.end_ms ?? null };
}

function fragments(text, parts, issues, budget) {
  if (parts == null) return [];
  if (!Array.isArray(parts) || parts.some(p => typeof p?.text !== 'string' || !p.text.isWellFormed())) {
    issues.add('words');
    return [];
  }
  if (!parts.length) return [];
  // Gli spazi finali sono significativi. Due pezzi contigui possono essere sillabe.
  if (parts.map(p => p.text).join('') === text) {
    const boundaries = new Set([text.length]);
    for (const { index } of graphemes.segment(text)) boundaries.add(index);
    let cursor = 0;
    return parts.flatMap(part => {
      const from = cursor, to = from + part.text.length;
      cursor = to;
      if (!boundaries.has(from) || !boundaries.has(to)) { issues.add('words'); return []; }
      return part.text.trim() ? [{ from, to, ...edges(part) }] : [];
    });
  }
  // Mancano separatori o parole. Usa solo token interi di occorrenza certa.
  const local = words(text);
  const online = parts.map(({ text }, index) => {
    const tokens = words(text);
    return { index, key: tokens.length === 1 ? tokens[0].key : null };
  });
  if ((budget.remaining -= local.length * online.length) < 0) {
    issues.add('words');
    return [];
  }
  const links = pairs(local, online, issues);
  if (links.length < local.length || links.length < online.length) issues.add('words');
  return links.map(([i, j]) => ({ from: local[i].from, to: local[i].to, ...edges(parts[j]) }));
}

export function lyricsfileLines(raw, add, issues) {
  const budget = { remaining: 2000000 };
  for (const row of readDocument(raw)) {
    if (typeof row?.text !== 'string' || !row.text.isWellFormed() || /[\r\n]/.test(row.text)) reject();
    add({ text: row.text, ...edges(row), fragments: fragments(row.text, row.words, issues, budget) });
  }
}
