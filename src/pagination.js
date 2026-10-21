export const PAPER = { width: 794, height: 1123, padding: 62, bodyTop: 242, bodyBottom: 1022, gap: 35 };

export function wrapText(text, width, measure) {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const output = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= width) { line = candidate; continue; }
    if (line) { output.push(line); line = ''; }
    if (measure(word) <= width) { line = word; continue; }
    for (const character of word) {
      if (line && measure(line + character) > width) { output.push(line); line = ''; }
      line += character;
    }
  }
  if (line) output.push(line);
  return output.length ? output : [''];
}

export function paginateSong(song, settings, measure) {
  const columns = settings.columns;
  const lineHeight = settings.fontSize * 1.63;
  const width = (PAPER.width - PAPER.padding * 2 - PAPER.gap * (columns - 1)) / columns;
  const capacity = Math.floor((PAPER.bodyBottom - PAPER.bodyTop) / lineHeight);
  const lines = song.lyrics.replace(/\r\n?/g, '\n').split('\n').flatMap(text => {
    const label = /^\[.+\]$/.test(text.trim());
    return wrapText(text, width, value => measure(value, label)).map(text => ({ text, label }));
  });
  const pages = [];
  let cursor = 0;
  do {
    const page = { songId: song.id, columns: [], continuation: pages.length, lineHeight };
    for (let col = 0; col < columns; col++) {
      while (lines[cursor]?.text === '') cursor++;
      let end = Math.min(cursor + capacity, lines.length);
      // Keep a section heading with at least its first two lyric lines.
      for (let offset = 1; offset <= 2 && end < lines.length; offset++) {
        if (lines[end - offset]?.label && end - offset > cursor) { end -= offset; break; }
      }
      page.columns.push(lines.slice(cursor, end));
      cursor = end;
    }
    pages.push(page);
  } while (cursor < lines.length);
  return pages;
}
