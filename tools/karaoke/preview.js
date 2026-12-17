import { AudioPlayer } from '../../src/audio-player.js';
import { activeAt, compareTiming, complete } from './alignment.mjs';

export function preview(savedText, timing) {
  const player = new AudioPlayer(document);
  const audio = player.audio;
  const file = document.querySelector('#file');
  const offset = document.querySelector('#offset');
  const text = document.querySelector('#lines');
  const result = compareTiming(savedText, timing);
  const rows = new Map(result.lines.map(line => [line.index, line]));
  const elements = new Map(), jumps = [];
  const delay = () => Number.isSafeInteger(offset.valueAsNumber) ? offset.valueAsNumber : 0;
  let previous, frame;

  function update() {
    cancelAnimationFrame(frame);
    const current = !audio.ended && !audio.error && audio.readyState >= 2
      ? activeAt(result, Math.round(audio.currentTime * 1000), delay()) : null;
    if (previous?.line !== current?.line || previous?.word !== current?.word) {
      elements.get(previous?.line)?.classList.remove('current');
      elements.get(previous?.word)?.classList.remove('singing');
      const row = elements.get(current?.line);
      row?.classList.add('current');
      elements.get(current?.word)?.classList.add('singing');
      if (row && previous?.line !== current.line && !audio.paused) row.scrollIntoView({ block: 'center' });
      previous = current;
    }
    if (!audio.paused && !audio.ended) frame = requestAnimationFrame(update);
  }

  for (const [index, original] of savedText.split(/\r\n?|\n/).entries()) {
    const row = document.createElement('div');
    const line = rows.get(index);
    if (line) elements.set(line, row);
    if (line && line.start !== null) {
      const button = document.createElement('button');
      button.textContent = (line.start / 1000).toFixed(3) + ' s';
      button.disabled = true;
      button.addEventListener('click', () => { audio.currentTime = (line.start + delay()) / 1000; });
      jumps.push({ button, line });
      row.append(button);
    }
    let start = 0;
    for (const word of line?.words || []) {
      if (!complete(word)) continue;
      const span = document.createElement('span');
      span.textContent = savedText.slice(word.from, word.to);
      elements.set(word, span);
      row.append(original.slice(start, word.from - line.from), span);
      start = word.to - line.from;
    }
    row.append(original.slice(start));
    text.append(row);
  }
  function refresh() {
    const length = Math.round(audio.duration * 1000);
    for (const { button, line } of jumps) button.disabled = !(line.start + delay() >= 0 && line.start + delay() < length);
    const outside = jumps.filter(({ button }) => button.disabled).length;
    document.querySelector('#summary').textContent = [
      timing.origin.source, 'Righe abbinate ' + rows.size, 'senza corrispondenza ' + result.missing.length,
      'inizi ' + jumps.length, 'intervalli ' + result.lines.filter(complete).length,
      'parole temporizzate ' + result.lines.flatMap(line => line.words).filter(complete).length,
      'anomalie ' + result.issues.length, 'offset fonte non applicato ' + (timing.offsetMs ?? '—'),
      Number.isFinite(length) ? 'inizi fuori traccia ' + outside : '',
    ].filter(Boolean).join(' · ');
    update();
  }
  file.addEventListener('change', () => {
    if (file.files.length) player.previewFile(file.files[0], { id: 'preview', artist: 'Prova locale' });
  });
  offset.addEventListener('input', refresh);
  for (const event of ['loadedmetadata', 'durationchange', 'emptied']) audio.addEventListener(event, refresh);
  for (const event of ['play', 'pause', 'seeked', 'ended', 'loadeddata', 'error']) audio.addEventListener(event, update);
  document.addEventListener('visibilitychange', update);
  refresh();
}
