import { icon, refreshIcons } from './icons.js';
import { complete } from './karaoke-alignment.js';
import { waveform } from './karaoke-waveform.js';

const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const pad = n => String(n).padStart(2, '0');
export function timestamp(ms, precise = false) {
  const t = Math.max(0, Math.round(ms));
  return pad(Math.floor(t / 60000)) + ':' + pad(Math.floor(t / 1000) % 60)
    + (precise ? '.' + String(t % 1000).padStart(3, '0') : '');
}

const tool = (action, name, label) => `<button class="icon-button" data-${action} title="${label}" aria-label="${label}">${icon(name)}</button>`;

export function timelineHTML() {
  return `<section class="k-track" aria-label="Timeline dei testi">
    <div class="k-transport">
      <button data-play-track aria-label="Riproduci">${icon('play')}</button>
      <strong data-clock></strong><small data-duration></small>
      <div data-cues aria-live="off"></div>
      <div class="k-zoom">
        ${tool('earlier', 'chevron-left', 'Intervallo precedente')}
        ${tool('zoom-out', 'minus', 'Riduci zoom')}<small data-span></small>${tool('zoom-in', 'plus', 'Aumenta zoom')}
        ${tool('later', 'chevron-right', 'Intervallo successivo')}
      </div>
    </div>
    <div data-track>
      <div class="k-axis">
        <div class="k-ruler" aria-hidden="true"></div>
        <div class="k-wave" aria-hidden="true"></div>
        <input type="range" min="0" step="1" data-scrub aria-label="Posizione sulla traccia con voce">
        <div class="k-lane"><div data-clips></div><div class="k-place" aria-hidden="true"></div><div class="k-ghost" hidden></div></div>
        <div class="k-head"></div>
        <span class="k-pointer" hidden></span>
      </div>
    </div>
    <small data-hint></small>
  </section>`;
}

export function lyricTimeline(root, { api, asset, player, duration, signal, seek, select, commit, escape, lyrics }) {
  const find = selector => root.querySelector(selector);
  const axis = find('.k-axis'), scrub = find('[data-scrub]'), head = find('.k-head');
  const lane = find('.k-lane'), ghost = find('.k-ghost'), clips = find('[data-clips]');
  const clock = find('[data-clock]'), play = find('[data-play-track]'), hint = find('[data-hint]');
  const wave = find('.k-wave'), pointer = find('.k-pointer');
  const track = find('[data-track]'), zoom = find('.k-zoom'), total = find('[data-duration]');
  const read = asset && waveform(api, asset, signal);
  const scales = [1000, 2000, 4000, 8000, 12000, 20000].filter(n => n < duration);
  scales.push(Math.min(duration, 30000));
  let span = Math.min(duration, axis.clientWidth < 500 ? 8000 : 12000);
  let origin = 0, position = 0, drag, draft, verse, active, rendered, lastPlay, lastRole, lastEnabled;
  const percent = ms => (ms - origin) / span * 100 + '%';
  const label = line => lyrics.slice(line.from, line.to).trim();
  const bounds = ms => clamp(Math.round(ms), 0, duration);
  const enabled = () => asset && player.select.value === 'original' && !player.versionSwitch;
  const go = ms => { if (enabled()) seek(bounds(ms)); };

  async function drawWave(width) {
    const key = rendered;
    wave.replaceChildren();
    if (!read) return;
    try {
      const count = Math.max(1, Math.round(width / 4));
      const peaks = await read(origin / 1000, (origin + span) / 1000, count);
      if (key !== rendered || signal.aborted) return;
      const max = Math.max(.001, ...peaks);
      const bars = Array.from(peaks, (peak, i) => {
        const height = Math.round(peak / max * 44);
        return `M${i * 4 + 2} ${50 - height}v${height * 2 + 1}`;
      }).join('');
      const svg = `<svg viewBox="0 0 ${count * 4} 100" preserveAspectRatio="none"><path d="${bars}" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`;
      wave.innerHTML = svg + svg;
    } catch (error) {
      if (key === rendered && !signal.aborted && error.name !== 'AbortError') wave.textContent = 'Forma d’onda non disponibile';
    }
  }

  function draw() {
    const width = axis.clientWidth;
    const key = [width, origin, span].join('/');
    if (!width || key === rendered) return;
    pointer.hidden = true;
    rendered = key;
    const spacing = [100, 200, 500, 1000, 2000, 5000, 10000].find(step => step * width / span >= 68) || 10000;
    const ticks = [];
    for (let t = Math.ceil(origin / spacing) * spacing; t < origin + span - span * 44 / width; t += spacing) {
      const value = spacing < 1000 ? timestamp(t, true).slice(0, -2) : timestamp(t);
      ticks.push(`<span style="left:${percent(t)}">${value}</span>`);
    }
    find('.k-ruler').innerHTML = ticks.join('');
    find('[data-span]').textContent = +(span / 1000).toFixed(2) + ' s';
    find('[data-zoom-in]').disabled = span === scales[0];
    find('[data-zoom-out]').disabled = span === scales.at(-1);
    find('[data-earlier]').disabled = origin === 0;
    find('[data-later]').disabled = origin + span === duration;
    scrub.min = origin;
    scrub.max = origin + span;
    void drawWave(width);
    drawClips();
  }

  function drawClips() {
    const { lines, offsetMs, pauses } = draft;
    const pixels = axis.clientWidth;
    const blocks = [];
    for (const pause of pauses) {
      if (!complete(pause) || pause.start + offsetMs >= origin + span || pause.end + offsetMs <= origin) continue;
      blocks.push(`<span class="k-rest" style="left:${percent(pause.start + offsetMs)};width:${(pause.end - pause.start) / span * 100}%">Pausa</span>`);
    }
    for (const [i, line] of lines.entries()) {
      if (line.start === null && line.end === null) continue;
      const partial = !complete(line);
      // Dashed labels have one real edge. The display width never enters the draft.
      const room = span * (pixels < 500 ? .38 : .25);
      const start = (line.start ?? Math.max(line.end - room, lines[i - 1]?.end ?? 0)) + offsetMs;
      const end = (line.end ?? Math.min(line.start + room, lines[i + 1]?.start ?? duration - offsetMs)) + offsetMs;
      if (start >= origin + span || end <= origin) continue;
      const text = escape(label(line));
      const chosen = verse.index === line.index;
      const name = `Riga ${line.index + 1} · ${text}${partial ? ' · Da completare' : ''}`;
      const left = Math.max(origin, start), right = Math.min(end, origin + span);
      const width = Math.max(0, right - left) / span;
      blocks.push(`<button class="k-clip${partial ? ' partial' : ''}${width * pixels < 110 ? ' short' : ''}" data-clip="${i}" aria-current="${chosen}"
        aria-label="${name}" title="${name}" style="--left:${percent(left)};--scale:${width ? 1 / width : 1};width:${width * 100}%">
        <span data-handle="start" class="${line.start === null ? 'missing' : ''}" ${start < left ? 'hidden' : ''}></span>
        <b>${line.index + 1}</b><span>${text}</span>
        <span data-handle="end" class="${line.end === null ? 'missing' : ''}" ${end > right ? 'hidden' : ''}></span>
      </button>`);
    }
    clips.innerHTML = blocks.join('');
    const line = lines.find(item => item.index === verse.index);
    const empty = !line || line.start === null && line.end === null;
    lane.classList.toggle('empty', !blocks.length);
    find('.k-place').textContent = empty ? '+  ' + label(verse) : 'Nessun verso in questo intervallo';
    hint.textContent = !asset ? 'Tempi della registrazione storica'
      : !enabled() ? 'Scegli Con voce nel player per tornare alla timeline.'
      : empty ? 'Trascina sotto la traccia dall’inizio alla fine della riga ' + (verse.index + 1) + '.'
      : !complete(line) ? 'Il tratteggio indica un tempo mancante. Trascina il bordo tratteggiato per completare la riga.'
      : 'Trascina il verso per spostarlo o i bordi per regolare inizio e fine.';
    active = clips.querySelector('[aria-current="true"]');
  }

  function cursor() {
    const x = percent(position);
    axis.style.setProperty('--cursor', x);
    head.hidden = !asset || position < origin || position > origin + span;
    scrub.value = position;
    scrub.setAttribute('aria-valuetext', timestamp(position, true));
  }

  function show(ms) {
    origin = clamp(Math.round(ms), 0, duration - span);
    draw();
    cursor();
  }

  for (const [button, direction] of [['earlier', -1], ['later', 1]]) {
    find(`[data-${button}]`).onclick = () => {
      show(origin + direction * span * .8);
      go(origin + span * .2);
    };
  }
  for (const [button, direction] of [['zoom-in', -1], ['zoom-out', 1]]) {
    find(`[data-${button}]`).onclick = () => {
      const fraction = (position - origin) / span;
      span = scales[scales.indexOf(span) + direction];
      show(position - fraction * span);
    };
  }
  play.onclick = () => player.togglePlayback();
  scrub.oninput = () => go(scrub.valueAsNumber);
  scrub.onpointermove = event => {
    if (event.pointerType === 'touch') return;
    const box = axis.getBoundingClientRect();
    const x = event.clientX - box.left;
    pointer.hidden = false;
    pointer.style.left = clamp(x, 40, box.width - 40) + 'px';
    pointer.textContent = timestamp(origin + x / box.width * span, true);
  };
  scrub.onpointerleave = () => { pointer.hidden = true; };
  scrub.onkeydown = event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    go(position + (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 1000 : 50));
  };

  function finish() {
    drag = null;
    ghost.hidden = true;
    lane.classList.remove('dragging');
  }

  lane.onpointerdown = event => {
    if (event.button !== 0 || drag || !event.isPrimary) return;
    const button = event.target.closest('[data-clip]');
    const line = button ? draft.lines[button.dataset.clip] : verse;
    const edge = event.target.dataset.handle;
    const box = lane.getBoundingClientRect();
    const ms = bounds(origin + (event.clientX - box.left) * span / box.width);
    drag = { id: event.pointerId, x: event.clientX, width: box.width, line, ms,
      mode: button ? edge || 'move' : 'draw' };
    lane.setPointerCapture(event.pointerId);
  };
  lane.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return;
    const { x, width, mode, line, ms } = drag;
    if (!drag.edit && Math.abs(event.clientX - x) < 3) return;
    const delta = Math.round((event.clientX - x) * span / width);
    const { offsetMs } = draft;
    let start = line.start == null ? null : line.start + offsetMs;
    let end = line.end == null ? null : line.end + offsetMs;
    if (mode === 'draw') {
      start = bounds(Math.min(ms, ms + delta));
      end = bounds(Math.max(ms, ms + delta));
    } else if (mode === 'move') {
      if (start !== null) start += delta;
      if (end !== null) end += delta;
    } else if (mode === 'start') start = bounds(start === null ? ms + delta : start + delta);
    else end = bounds(end === null ? ms + delta : end + delta);
    drag.edit = { mode, delta, start: start === null ? null : start - offsetMs, end: end === null ? null : end - offsetMs };
    ghost.hidden = false;
    lane.classList.add('dragging');
    const left = start ?? end - span * .2;
    ghost.style.left = percent(left);
    ghost.style.width = Math.max(0, ((end ?? start + span * .2) - left) / span * 100) + '%';
    ghost.textContent = label(line);
    hint.textContent = [start, end].map(t => t === null ? '—' : timestamp(t, true)).join('  →  ');
  };
  lane.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const { edit, line, mode, ms } = drag;
    finish();
    if (edit) {
      if (!commit(line, edit)) drawClips();
    } else if (mode === 'draw') go(ms);
    else select(line.index);
  };
  lane.onlostpointercapture = () => {
    if (!drag) return;
    finish();
    drawClips();
  };
  lane.onkeydown = event => {
    const button = event.target.closest('[data-clip]');
    if (!button || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const delta = (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 500 : 50);
    commit(draft.lines[button.dataset.clip], { mode: 'move', delta });
    (button.isConnected ? button : active)?.focus({ preventScroll: true });
  };
  lane.onclick = event => {
    const button = event.target.closest('[data-clip]');
    if (button && !event.detail) {
      select(draft.lines[button.dataset.clip].index);
      active?.focus({ preventScroll: true });
    }
  };
  const observer = new ResizeObserver(() => draw());
  observer.observe(axis);
  signal.addEventListener('abort', () => observer.disconnect());
  return {
    update(content, selected) {
      finish();
      draft = content;
      verse = selected;
      drawClips();
    },
    reveal(ms) {
      if (ms < origin || ms > origin + span * .7) show(ms - span * .15);
    },
    tick(ms) {
      const original = Boolean(enabled());
      const role = player.select.value;
      if (lastRole !== role || lastEnabled !== original) {
        lastRole = role;
        lastEnabled = original;
        finish();
        track.hidden = zoom.hidden = !original && !!asset;
        play.disabled = !player.assetId;
        scrub.disabled = !original;
        total.textContent = player.assetId ? '/ ' + timestamp(player.trackDuration * 1000) : '';
        drawClips();
      }
      if (lastPlay !== player.playbackLabel) {
        lastPlay = player.playbackLabel;
        play.title = lastPlay;
        play.setAttribute('aria-label', lastPlay);
        play.innerHTML = icon(player.audio.paused ? 'play' : 'pause');
        refreshIcons(play);
      }
      clock.textContent = player.assetId ? timestamp(ms, true) : 'Senza audio';
      if (!original) {
        head.hidden = true;
        return;
      }
      position = bounds(ms);
      if (!drag && (position < origin || position > origin + span)) show(position - span * .2);
      else cursor();
    },
  };
}
