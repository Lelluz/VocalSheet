import { SaxesParser } from 'saxes';
import { invalidResponse } from './common.mjs';

const reject = () => { throw invalidResponse(); };

// Nessun DOM o risolutore esterno. Limiti anche per documenti piccoli con molti nodi.
export function readXml(xml, { open, text, close }) {
  const parser = new SaxesParser({ xmlns: true });
  const path = [];
  let nodes = 0, attributes = 0;
  parser.on('error', reject);
  parser.on('doctype', reject);
  parser.on('processinginstruction', reject);
  parser.on('opentagstart', () => {
    if (++nodes > 30000 || path.length >= 32) reject();
    attributes = 0;
  });
  parser.on('attribute', () => { if (++attributes > 64) reject(); });
  parser.on('opentag', tag => {
    path.push(tag.local);
    open(tag, path);
  });
  parser.on('text', text);
  parser.on('cdata', text);
  parser.on('closetag', tag => {
    close?.(tag, path);
    path.pop();
  });
  parser.write(xml).close();
}

export function qrcBody(xml) {
  let content;
  // XML normalizza a spazi i ritorni a capo letterali negli attributi.
  // QQ usa proprio questi separatori per distinguere i versi.
  const preserved = xml.replace(/(\bLyricContent\s*=\s*)("[^"]*"|'[^']*')/g,
    (_, key, value) => key + value.replace(/\r\n?|\n/g, '&#10;').replace(/\t/g, '&#9;'));
  readXml(preserved, {
    open(tag, path) {
      if (tag.uri || path[0] !== 'QrcInfos') reject();
      if (path.join('/') === 'QrcInfos/LyricInfo/Lyric_1') {
        if (content !== undefined || !tag.attributes.LyricContent) reject();
        content = tag.attributes.LyricContent.value;
      }
    },
    text(value) { if (value.trim()) reject(); },
  });
  if (content === undefined) reject();
  return content;
}

function duration(value) {
  if (!value) return;
  const match = value.match(/^(?:(?:(\d{1,2}):)?(\d{1,3}):)?(\d{1,5})(\.\d+)?s?$/);
  if (!match) return;
  const [, hours = 0, minutes = 0, seconds, fraction = ''] = match;
  if ((match[1] && minutes >= 60) || (match[2] && seconds >= 60)) return;
  const whole = hours * 3600 + minutes * 60 + Number(seconds);
  return Number(whole + fraction);
}

export function ttml(xml) {
  const lines = [], credits = [];
  const result = {};
  let head = false, body = false, stanza = false, line, field, value;
  readXml(xml, {
    open(tag, path) {
      const name = tag.local;
      const parent = path.at(-2);
      if (path[0] !== 'tt') reject();
      if (path[1] === 'head') {
        head = true;
        if ((parent === 'songwriters' && name === 'songwriter')
          || (parent === 'metadata' && ['title', 'copyright'].includes(name))) {
          field = name;
          value = '';
        }
        return;
      }
      if (tag.uri && tag.uri !== 'http://www.w3.org/ns/ttml') reject();
      if (path.length === 1) return;
      if (name === 'body' && path.length === 2 && !body) {
        body = true;
        result.duration = duration(tag.attributes.dur?.value);
      } else if (name === 'div' && ['body', 'div'].includes(parent)) {
        stanza = true;
      } else if (name === 'p' && ['body', 'div'].includes(parent)) {
        if (stanza && lines.at(-1)?.trim()) lines.push('');
        stanza = false;
        line = '';
      } else if (['p', 'span'].includes(parent) && name === 'br') {
        line += '\n';
      } else if (!['p', 'span'].includes(parent) || name !== 'span') reject();
    },
    text(chunk) {
      if (field) value += chunk;
      else if (line !== undefined) line += chunk;
      else if (!head && chunk.trim()) reject();
    },
    close(tag, path) {
      if (path.length === 2 && tag.local === 'head') head = false;
      if (tag.local === field) {
        if (field === 'title') result.title = value;
        else if (value.trim()) credits.push(value.trim());
        field = undefined;
      }
      if (tag.local === 'p' && line !== undefined) {
        lines.push(line);
        line = undefined;
      }
    },
  });
  if (!body) reject();
  return { ...result, lyrics: lines.join('\n'), credits: credits.join(' · ') || null };
}
