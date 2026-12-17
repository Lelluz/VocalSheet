import { icon, refreshIcons } from './icons.js';
import { pitchOffset } from './model.js';
import { mappedTime } from './karaoke.js';
import { timeline, originalTime, transferPosition } from './karaoke-session.js';
import { karaokeEditor } from './karaoke-editor.js';

const seconds = ms => (ms / 1000).toFixed(3) + ' s';
const states = { incompatible: 'Base incompatibile', unverified: 'Base da verificare', verified: 'Base verificata' };
const latencyLimit = 2000;
const latencyStep = 50;

// A temporary cursor in the setlist. The underlying page, layout and selection stay mounted.
export function openKaraoke({ songs, selected, setlist, player, api, escape, read, commit, recheck, panel, exit }) {
  const root = document.createElement('section');
  root.className = 'karaoke';
  root.setAttribute('aria-label', 'Karaoke');
  player.root.before(root);
  const closePlayer = player.root.querySelector('.audio-player-close');
  closePlayer.disabled = true;
  const { audio } = player;
  const events = new AbortController();
  const find = selector => root.querySelector(selector);
  let index = songs.findIndex(song => song.id === selected);
  let request, snapshot, editor, track, starts, frame, lastCue, latency = 0, suggestion;

  function stop() {
    if (player.starting) player.togglePlayback();
    audio.pause();
  }

  function seek(ms, play = false) {
    if (player.versionSwitch) player.versionSwitch.time = ms / 1000;
    else audio.currentTime = ms / 1000;
    if (play) void player.play();
    tick();
  }

  player.convertPosition = (target, ms) => {
    const source = editor ? editor.preview() : snapshot;
    const result = source ? transferPosition(source, target, ms) : { time: null };
    suggestion = result.time === null ? { target, ms: result.suggestion } : null;
    editor?.releaseLoop();
    return result.time;
  };

  function showMessage(message, point) {
    const notice = find('[data-gap]');
    const key = message + '/' + point;
    if (!notice || notice.dataset.message === key) return;
    notice.dataset.message = key;
    notice.textContent = message;
    if (Number.isFinite(point)) {
      const button = document.createElement('button');
      button.className = 'text-button';
      button.textContent = 'Vai a ' + seconds(point);
      button.onclick = () => { suggestion = null; seek(point); };
      notice.append(' ', button);
    }
  }

  function verseTime(ms) {
    const role = player.select.value;
    if (ms == null || !player.assetId || player.assetId !== snapshot.expected[role]?.id) return null;
    return role === 'instrumental' ? mappedTime(snapshot.map, ms) : originalTime(snapshot, role, ms);
  }

  function verseButton(text, ms) {
    return `<button type="button" data-verse-start="${ms}" title="Vai all’inizio del verso">${escape(text)}</button>`;
  }

  function paintCue({ row, active, word }) {
    const role = player.select.value;
    const sameRows = lastCue?.row === row && lastCue.role === role;
    if (sameRows && active === lastCue.active && word === lastCue.word) return;
    const verse = track.verses[row];
    const pane = find('[data-cues]');
    if (!verse || !pane) return;
    const { lyrics } = snapshot;
    // Durante l’evidenziazione delle parole mantieni i pulsanti e il focus.
    if (!sameRows) {
      const focused = pane.contains(document.activeElement) && document.activeElement.dataset.verseStart;
      pane.innerHTML = track.verses.slice(row, row + (editor ? 1 : 3)).map(({ index, from, to }) => {
        const text = lyrics.slice(from, to);
        const ms = starts.get(index);
        return `<p>${editor || verseTime(ms) === null ? escape(text) : verseButton(text, ms)}</p>`;
      }).join('');
      if (focused) (pane.querySelector(`[data-verse-start="${focused}"]`) || find('.k-stage')).focus({ preventScroll: true });
    }
    const first = pane.firstElementChild;
    first.classList.toggle('singing', Boolean(active));
    if (word || (sameRows && lastCue.word)) {
      const target = first.querySelector('button') || first;
      target.innerHTML = word ? escape(lyrics.slice(verse.from, word.from)) + '<mark>' + escape(lyrics.slice(word.from, word.to))
        + '</mark>' + escape(lyrics.slice(word.to, verse.to)) : escape(lyrics.slice(verse.from, verse.to));
    }
    lastCue = { row, role, active, word };
  }

  function tick() {
    cancelAnimationFrame(frame);
    if (!snapshot || events.signal.aborted || document.hidden) return;
    const live = !audio.paused && !audio.ended && !audio.error && !audio.seeking && audio.readyState >= 3;
    const role = player.select.value;
    const position = audio.currentTime * 1000;
    if (editor?.tick(position, live)) return;
    const source = editor ? editor.preview() : snapshot;
    const base = role === 'instrumental';
    const available = source && player.assetId && player.assetId === source.expected[role]?.id;
    const worklet = player.pitch.metrics?.startupFrames;
    const pitchMs = player.pitchValue && worklet ? Math.round(worklet * 1000 / player.pitch.context.sampleRate) : 0;
    const delay = live ? latency + pitchMs : 0;
    const time = available && !audio.ended && !audio.error && !player.versionSwitch
      ? originalTime(source, role, position - delay) : null;
    if (suggestion?.target === role && (position > 1 || live)) suggestion = null;
    if (editor) {
      showMessage(suggestion ? 'Cambio in pausa. Nessuna corrispondenza in questo punto.' : '', suggestion?.ms);
    } else {
      const label = find('[data-latency-label]');
      const text = pitchMs ? `Compensazione automatica del pitch · ${pitchMs} ms` : '';
      if (label.textContent !== text) label.textContent = text;
      let message = '';
      if (suggestion?.target === role) message = 'Cambio in pausa. Nessuna corrispondenza in questo punto.';
      else if (base && snapshot.map?.status !== 'verified') message = states[snapshot.map?.status || 'unverified'] + ' · Solo ascolto';
      else if (base && mappedTime(snapshot.map, position, true) === null) message = 'Tratto scoperto della base';
      else if (!base && snapshot.expected.original && snapshot.document && snapshot.expected.original.hash !== snapshot.document.recording.hash) {
        message = 'Originale diverso · Tempi storici sospesi';
      }
      showMessage(message, suggestion?.ms);
    }
    paintCue(track.at(time));
    if (live) frame = requestAnimationFrame(tick);
  }

  for (const name of ['loadedmetadata', 'seeking', 'seeked', 'timeupdate', 'pause', 'playing', 'waiting', 'canplay', 'ended', 'emptied', 'error']) {
    audio.addEventListener(name, tick, { signal: events.signal });
  }
  document.addEventListener('visibilitychange', tick, { signal: events.signal });
  player.select.addEventListener('change', () => {
    const full = find('[data-full-text]');
    if (snapshot && full && !full.hidden) renderText(full);
    tick();
  }, { signal: events.signal });

  function navigate(delta) {
    if (index + delta < 0 || index + delta >= songs.length) return;
    index += delta;
    void load();
  }

  async function load() {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    snapshot = suggestion = null;
    const song = songs[index];
    const current = setlist();
    const preferBase = player.songId !== song.id && song.timing?.base === 'verified' && song.timing.original !== 'verified';
    player.sync(song, preferBase ? 'instrumental' : undefined,
      { id: current.id, name: current.name, pitch: pitchOffset(current, song.id) });
    root.innerHTML = `<header class="k-bar">
      <div class="k-title"><small>${escape(current.name)} · ${index + 1} / ${songs.length}</small>
        <h2 tabindex="-1">${escape(song.title)} <span>${escape(song.artist)}</span></h2></div>
      <button class="button secondary square-button" data-prev aria-label="Brano precedente" ${index ? '' : 'disabled'}>${icon('chevron-left')}</button>
      <button class="button secondary square-button" data-next aria-label="Brano successivo" ${index + 1 < songs.length ? '' : 'disabled'}>${icon('chevron-right')}</button>
      <button class="button secondary" data-exit>${icon('x')} Esci</button>
    </header><div class="k-body" role="status">Lettura della sincronizzazione…</div>`;
    refreshIcons(root);
    find('h2').focus();
    find('[data-exit]').onclick = exit;
    find('[data-prev]').onclick = () => navigate(-1);
    find('[data-next]').onclick = () => navigate(1);
    try {
      const result = await read(song.id, signal);
      if (signal.aborted) return;
      if (result.etag !== api.etag || result.lyrics !== song.lyrics) throw new Error('Lo studio è cambiato. Ricarica per usare i nuovi dati.');
      snapshot = result;
      sing();
    } catch (error) {
      if (signal.aborted) return;
      snapshot = null;
      find('.k-body').innerHTML = `<p role="alert">${escape(error.message)}</p><button class="button secondary" data-retry>Rileggi</button>
        <pre>${escape(song.lyrics)}</pre>`;
      find('[data-retry]').onclick = load;
    }
  }

  function sing() {
    const song = songs[index];
    const { document: doc, map, lyrics, expected } = snapshot;
    const pane = find('.k-body');
    pane.removeAttribute('role');
    track = timeline(lyrics, doc);
    starts = new Map(doc?.lines.filter(line => line.start !== null).map(line => [line.index, line.start + doc.offsetMs]));
    lastCue = null;
    const missing = track.verses.length - (doc?.lines.filter(line => line.start !== null && line.end !== null).length ?? 0);
    const status = !track.verses.length ? 'Aggiungi il testo in Modifica brano.'
      : !doc ? 'Nessuna sincronizzazione' : missing ? 'Da completare · ' + missing + ' su ' + track.verses.length : 'Righe complete';
    const label = !expected.original && !expected.instrumental ? 'Nessun audio · Collega una traccia in Audio del brano.'
      : !expected.original && !doc ? 'Per iniziare collega la traccia con voce.' : status;
    pane.innerHTML = `<div class="k-summary">
      <span>${icon('mic-2')} ${label}</span>
      <button class="text-button" data-full aria-expanded="false">Testo integrale</button>
      <button class="text-button" data-info>Tempi e LRC</button>
    </div>
    <div class="k-stage" tabindex="0" role="region" aria-label="Testo karaoke">
      <div data-cues aria-live="off"></div>
      <div data-full-text hidden></div>
    </div>
    <div class="k-notice" role="status" data-gap></div>
    <div class="k-tools">
      ${expected.original && track.verses.length ? `<button class="button secondary" data-search>${icon('search')} Cerca sincronizzazione online</button>` : ''}
      ${(expected.original || doc) && track.verses.length ? `<button class="button primary" data-manual>${icon('pencil')} Crea o correggi manualmente</button>` : ''}
      ${doc && expected.instrumental ? `<button class="button secondary" data-adapt>${icon('audio-lines')} Adattamento della base · ${states[map?.status || 'unverified']}</button>` : ''}
      <button class="button secondary k-listening" aria-controls="k-latency" aria-expanded="false">
        ${icon('headphones')} Ascolto<span data-latency-summary></span>${icon('chevron-down')}
      </button>
    </div>
    <section id="k-latency" class="k-latency" aria-label="Ascolto" hidden>
      <div class="k-latency-heading">
        <label for="k-delay">Allineamento del testo</label>
        <div class="k-latency-value">
          <input id="k-delay" type="number" step="1" min="-${latencyLimit}" max="${latencyLimit}" required
            data-latency aria-describedby="k-unit k-latency-help" title="Da −${latencyLimit} a +${latencyLimit} ms">
          <span id="k-unit">ms</span>
        </div>
        <button class="text-button" data-latency-reset>${icon('rotate-ccw')} Azzera</button>
      </div>
      <div class="k-latency-adjust">
        <button data-earlier title="Anticipa il testo di ${latencyStep} ms">${icon('minus')} Anticipa</button>
        <input type="range" min="-${latencyLimit}" max="${latencyLimit}" step="1" data-latency-range
          aria-label="Anticipa o ritarda il testo" aria-describedby="k-latency-help">
        <button data-later title="Ritarda il testo di ${latencyStep} ms">Ritarda ${icon('plus')}</button>
      </div>
      <small id="k-latency-help"><span data-latency-feedback role="status"></span> Solo per questa sessione.</small>
      <small data-latency-label></small>
    </section>`;
    refreshIcons(pane);
    find('.k-stage').onclick = event => {
      const button = event.target.closest('[data-verse-start], [data-listen]');
      if (!button) return;
      const time = verseTime(Number(button.dataset.verseStart ?? button.dataset.listen));
      if (time === null) return;
      suggestion = null;
      seek(time, button.hasAttribute('data-listen'));
    };
    bindListening();
    find('[data-full]').onclick = () => {
      const full = find('[data-full-text]');
      const show = full.hidden;
      full.hidden = !show;
      find('[data-cues]').hidden = show;
      find('[data-full]').setAttribute('aria-expanded', String(show));
      find('[data-full]').textContent = show ? 'Segui il canto' : 'Testo integrale';
      if (show) renderText(full);
      find('.k-stage').scrollTop = 0;
    };
    find('[data-info]').onclick = () => panel(song, false, load);
    if (find('[data-search]')) find('[data-search]').onclick = () => panel(song, true, load);
    if (find('[data-manual]')) find('[data-manual]').onclick = () => edit(false);
    if (find('[data-adapt]')) find('[data-adapt]').onclick = () => edit(true);
    tick();
  }

  function bindListening() {
    const toggle = find('.k-listening'), panel = find('.k-latency');
    const field = find('[data-latency]'), slider = find('[data-latency-range]');
    const earlier = find('[data-earlier]'), later = find('[data-later]'), reset = find('[data-latency-reset]');
    function adjust(value, typing = false) {
      latency = Math.max(-latencyLimit, Math.min(latencyLimit, value));
      if (!typing) field.value = latency;
      slider.value = latency;
      slider.style.setProperty('--position', (50 + latency / latencyLimit * 50) + '%');
      const shift = `${Math.abs(latency)} ms ${latency < 0 ? 'prima' : 'dopo'}`;
      slider.setAttribute('aria-valuetext', latency ? shift : 'Nessuno spostamento');
      find('[data-latency-feedback]').textContent = latency ? `In riproduzione il testo appare ${shift}.`
        : 'Se il testo arriva prima della voce, scegli Ritarda.';
      find('[data-latency-summary]').textContent = latency ? `${latency > 0 ? '+' : ''}${latency} ms` : '';
      earlier.disabled = latency === -latencyLimit;
      later.disabled = latency === latencyLimit;
      reset.disabled = latency === 0;
    }
    toggle.onclick = () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) panel.scrollIntoView({ block: 'nearest' });
    };
    field.oninput = () => {
      if (field.validity.valid) adjust(field.valueAsNumber, true);
    };
    field.onblur = () => adjust(Number.isFinite(field.valueAsNumber) ? Math.round(field.valueAsNumber) : latency);
    slider.oninput = () => adjust(slider.valueAsNumber);
    earlier.onclick = () => adjust(latency - latencyStep);
    later.onclick = () => adjust(latency + latencyStep);
    reset.onclick = () => adjust(0);
    adjust(latency);
  }

  function renderText(full) {
    full.innerHTML = snapshot.lyrics.split(/\r\n?|\n/).map((text, i) => {
      const ms = starts.get(i);
      if (ms === undefined) return `<p>${escape(text)}</p>`;
      if (verseTime(ms) === null) return `<p><small>${seconds(ms)}</small> ${escape(text)}</p>`;
      return `<p><button class="text-button" data-listen="${ms}" aria-label="Ascolta riga ${i + 1}">${seconds(ms)}</button> ${verseButton(text, ms)}</p>`;
    }).join('');
  }

  function edit(mapping) {
    stop();
    suggestion = null;
    editor = karaokeEditor(root, { mapping, snapshot, api, escape, player, song: songs[index], stop, seek, recheck,
      save: (method, content) => commit(snapshot.songId, method, snapshot.expected, content, mapping),
      refresh(doc) {
        track = timeline(snapshot.lyrics, doc, track.verses);
        lastCue = null;
        if (editor) tick();
      },
      back() {
        editor.dispose();
        editor = null;
        void load();
      },
    });
    tick();
  }

  void load();
  return {
    get dirty() { return editor?.dirty; },
    keydown(event) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (editor) editor.close();
        else exit();
        return;
      }
      if (event.target.closest('input, textarea, select, summary, [contenteditable], .audio-player')) return;
      if (editor) { editor.keydown(event); return; }
      if (event.key === ' ' && !event.target.closest('button')) {
        event.preventDefault();
        if (player.assetId && !event.repeat) void player.togglePlayback();
      }
      if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        navigate(event.key === 'ArrowLeft' ? -1 : 1);
      }
    },
    dispose() {
      events.abort();
      request?.abort();
      cancelAnimationFrame(frame);
      editor?.dispose();
      player.convertPosition = null;
      closePlayer.disabled = false;
      root.remove();
    },
  };
}
