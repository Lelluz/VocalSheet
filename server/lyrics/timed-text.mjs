import { invalidResponse } from './common.mjs';

const lrcTime = /\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\] ?/g;
const wordTime = /<\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?>/g;
const credit = /^(?:lyrics by|written by|composed by|arranged by|producer|作词|作曲|编曲|制作人|词|曲)\s*[:：]/i;

export function stripLrcTimes(line) {
  return line.replace(lrcTime, '').replace(wordTime, '');
}

export function timedText(raw, format, timing) {
  const metadata = {}, credits = [], lines = [];
  let length = 0, repeated = false, previous = 0;
  function add(text, time = previous, marker) {
    length += text.length + 1;
    if (length > 200001 || lines.length >= 20000) throw invalidResponse();
    lines.push({ text, time });
    timing?.line(text, marker);
  }
  for (const line of raw.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const header = line.match(/^\s*\[([a-z]+):([^\]]*)\]\s*$/i);
    if (header) {
      const key = header[1].toLowerCase(), value = header[2].trim();
      if (key === 'offset') timing?.offset(value);
      if (key === 'ti') metadata.title = value;
      if (key === 'ar') metadata.artist = value;
      if (key === 'al') metadata.album = value;
      if (value && ['by', 'au', 'copyright'].includes(key)) credits.push(key + ': ' + value);
      continue;
    }
    if (!line.trim()) { add(line); continue; }
    let text, times, fragments;
    if (format === 'qrc') {
      const match = line.match(/^\s*\[(\d+),\d+\]/);
      if (!match) throw invalidResponse();
      text = line.slice(match[0].length).replace(/\(\d+,\d+\)/g, '');
      if (/\[\d+,|\(\d+,/.test(text)) throw invalidResponse();
    } else {
      times = [...line.matchAll(lrcTime)];
      if (!times.length && format === 'lrclib') { add(line); continue; }
      if (!times.length || line.slice(0, times[0].index).trim()) throw invalidResponse();
      if (timing) {
        if (times.length > 1 && line.slice(0, times.at(-1).index).replace(lrcTime, '').trim()) throw invalidResponse();
        fragments = line.replace(lrcTime, '');
      }
      text = stripLrcTimes(line);
      if (/[\[<]\d+:/.test(text)) throw invalidResponse();
    }
    const label = text.trim();
    if (credit.test(label)) { credits.push(label); continue; }
    if (!lines.length && metadata.artist && metadata.title && label.endsWith(' - ' + metadata.artist)) {
      const title = label.slice(0, -metadata.artist.length - 3);
      if (metadata.title === title || metadata.title.startsWith(title + ' (')) continue;
    }
    if (times?.length) {
      if (times.length > 1) repeated = true;
      for (const match of times) {
        const [, min, sec, fraction = ''] = match;
        const time = Number(min) * 60000 + Number(sec) * 1000 + Number(fraction.padEnd(3, '0'));
        if (match === times[0]) previous = time;
        add(text, time, timing && { time, fragments, repeated: times.length > 1 });
      }
    } else add(text, previous, timing && { line });
  }
  if (repeated) lines.sort((a, b) => a.time - b.time);
  return { ...metadata, credits: credits.join(' · ') || null, lyrics: lines.map(line => line.text).join('\n') };
}
