import { lyricsSearch, timingNavigation, timingSources, timingSummary } from './lyrics-search.js';
import { savedVerses } from './karaoke-alignment.js';
import { timeline } from './karaoke-session.js';
import { wordPainter } from './karaoke-cues.js';
import { timingCredits } from './timing-origin.js';
import { exportLrc, timingProposal, validateDocument } from './karaoke.js';
import { formatDuration } from './model.js';
import { icon, refreshIcons } from './icons.js';
import { loadingButton } from './loading.js';

const labels = { manual: 'Manuale', ai: 'AI', ...timingSources };
const states = { verified: 'Verificata', unverified: 'Da verificare', absent: 'Assente' };
const time = ms => ms === null ? '—' : (ms / 1000).toFixed(3) + ' s';

export function timingLabel(summary) {
  if (!summary) return 'Sincronizzazione';
  if (summary.original === 'unverified') return 'Sincronizzazione · Da verificare';
  return 'Sincronizzazione · ' + (summary.coverage === 'complete' ? 'Completa' : 'Parziale');
}

function timingRows(lyrics, content, escape, listen = false, comparison, source) {
  const links = new Map(comparison?.lines.map(row => [row.index, row.sourceIndex]));
  const rows = new Map(content.lines.map(line => [line.index, line]));
  const ambiguous = new Set(content.ambiguous);
  return `<div class="timing-rows" tabindex="0" role="region" aria-label="Righe del testo salvato">
    ${savedVerses(lyrics).map(({ index, from, to }) => {
      const row = rows.get(index);
      const local = lyrics.slice(from, to);
      const remote = source?.lines[links.get(index)]?.text;
      const start = row?.start ?? null;
      const times = time(start) + ' – ' + time(row?.end ?? null);
      return `<div class="timing-row">
        ${listen && start !== null ? `<button type="button" class="text-button" data-jump="${start}" aria-label="Ascolta riga ${index + 1} a ${time(start)}">${times}</button>` : `<small>${times}</small>`}
        <div><span>${escape(local)}</span>${remote && remote !== local ? `<small>Fonte · ${escape(remote)}</small>` : ''}
        ${row?.corrected ? '<small>Corretta</small>' : ''}
        ${ambiguous.has(index) ? '<small>Ripetizione da verificare</small>' : ''}
        ${row?.words.length || row?.fragments.length ? `<details><summary>Parole e frammenti</summary>${[...row.words, ...row.fragments].sort((a, b) => a.from - b.from)
          .map(part => `<small>${escape(lyrics.slice(part.from, part.to))} · ${time(part.start)} – ${time(part.end)}</small>`).join('')}</details>` : ''}</div>
      </div>`;
    }).join('')}</div>`;
}

function savedView(snapshot, escape) {
  const { document: doc, lyrics, map, expected } = snapshot;
  if (!doc) {
    const count = savedVerses(lyrics).length;
    return `<h3>Nessuna sincronizzazione salvata</h3>
      <div class="timing-files">
        <div>${icon('audio-lines')} Traccia con voce <strong>${expected.original ? formatDuration(expected.original.durationMs / 1000) : 'Assente'}</strong></div>
        <details><summary>${icon('align-left')} Testo salvato <strong>${count === 1 ? '1 verso' : count + ' versi'}</strong>${icon('chevron-down')}</summary>
          <div class="lyrics-text" tabindex="0">${escape(lyrics) || 'Testo assente'}</div>
        </details>
      </div>`;
  }
  const original = !expected.original ? 'absent' : expected.original.hash === doc.recording.hash ? 'verified' : 'unverified';
  const base = !expected.instrumental ? 'Assente' : map?.status === 'verified' ? 'Personalizzata'
    : map?.status === 'incompatible' ? 'Incompatibile · Solo ascolto' : 'Tempi originali';
  return `<h3>Tempi salvati · ${escape(labels[doc.origin.source])}</h3>
    ${timingCredits(doc.origin, escape)}
    ${timingSummary(doc, lyrics, timeline(lyrics, doc), `<span>Revisione ${doc.revision} · Testo rev. ${doc.textRevision}${doc.origin.externalId ? ' · ID ' + escape(doc.origin.externalId) : ''}</span>`)}
    <p>Traccia con voce · ${states[original]} &nbsp; Base · ${base} &nbsp; Ritardo ${doc.offsetMs} ms</p>
    ${original !== 'verified' ? '<p class="timing-notice">I tempi restano riferiti alla registrazione storica.</p>' : ''}
    <details class="timing-inspect"><summary>Versi e tempi salvati</summary>
      <p>Tempi in secondi, prima del ritardo. Il trattino indica un estremo sconosciuto.</p>
      ${timingRows(lyrics, doc, escape)}
    </details>
    ${doc.pauses.length ? `<details><summary>Pause esplicite · ${doc.pauses.length}</summary>
      ${doc.pauses.map(pause => `<p>${time(pause.start)} – ${time(pause.end)}</p>`).join('')}</details>` : ''}
    ${map?.segments.length ? `<details><summary>Ancoraggi della base${map.status === 'verified' ? '' : ' non attivi'} · revisione ${map.revision}</summary>
      ${map.segments.map(segment => `<p>Originale ${time(segment[0][0])} – ${time(segment.at(-1)[0])}
        <br>Base ${time(segment[0][1])} – ${time(segment.at(-1)[1])} · ${segment.length} ancoraggi
        <br>${segment.map(([x, y]) => time(x) + ' → ' + time(y)).join(' · ')}</p>`).join('')}</details>` : ''}`;
}

export async function compareSaved(root, api, id, escape) {
  root.textContent = 'Lettura della versione salvata…';
  try {
    const current = await api.timing(id);
    if (root.isConnected) {
      root.innerHTML = savedView(current, escape);
      refreshIcons(root);
    }
  } catch (error) { root.textContent = error.message; }
}

function downloadLrc(result, base) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([result.text], { type: 'text/plain;charset=utf-8' }));
  link.download = base ? 'VocalSheet-base.lrc' : 'VocalSheet-originale.lrc';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function bindTimingPlayer(preview, player, song, original, offset, track, started) {
  const { audio } = player;
  const events = new AbortController();
  const toggle = preview.querySelector('[data-toggle-audio]');
  const seek = preview.querySelector('[data-seek]');
  const elapsed = preview.querySelector('[data-elapsed]');
  const error = preview.querySelector('[data-playback-error]');
  const duration = original.durationMs / 1000;
  const current = () => player.assetId === original.id;
  const playing = () => current() && (player.starting || !audio.paused);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const cue = preview.querySelector('[data-preview-verse]');
  let frame, last, painter;

  function highlight() {
    cancelAnimationFrame(frame);
    if (events.signal.aborted || !cue) return;
    const position = current() ? audio.currentTime : seek.valueAsNumber;
    const ms = position * 1000 - offset.valueAsNumber;
    const state = track.at(current() && (audio.ended || audio.error) ? null : ms);
    if (state.row !== last?.row) {
      const verse = track.verses[state.row];
      cue.textContent = song.lyrics.slice(verse.from, verse.to);
      cue.classList.remove('k-words');
      painter = wordPainter(cue, verse, song.lyrics, track.wordsAt(state.row), null, motion);
    }
    if (state.row !== last?.row || state.word !== last?.word || state.active !== last?.active || state.sung !== last?.sung) {
      painter.paint(state);
      last = state;
    } else painter.fill(state.progress);
    if (current() && !audio.paused && !audio.ended && !audio.error) frame = requestAnimationFrame(highlight);
  }

  function update() {
    const active = playing();
    const label = active ? 'Pausa' : 'Riproduci traccia con voce';
    if (toggle.title !== label) {
      toggle.title = label;
      toggle.setAttribute('aria-label', label);
      toggle.innerHTML = icon(active ? 'pause' : 'play');
      refreshIcons(toggle);
    }
    if (current()) seek.value = audio.ended ? duration : audio.currentTime;
    const position = seek.valueAsNumber;
    elapsed.textContent = formatDuration(position >= duration ? duration : Math.floor(position));
    seek.style.setProperty('--range-fill', position / duration * 100 + '%');
    seek.setAttribute('aria-valuetext', elapsed.textContent + ' di ' + formatDuration(duration));
    highlight();
  }

  async function play(position) {
    error.textContent = '';
    if (!current()) position ??= seek.valueAsNumber;
    player.sync(song, 'original');
    if (position !== undefined) audio.currentTime = position;
    started = true;
    const playback = player.play();
    update();
    await playback;
    if (events.signal.aborted) return;
    error.textContent = player.error.textContent;
    update();
  }
  function pause() {
    if (player.starting) player.togglePlayback();
    audio.pause();
    update();
  }
  toggle.onclick = () => playing() ? pause() : play();
  seek.oninput = () => {
    if (current()) audio.currentTime = seek.valueAsNumber;
    update();
  };
  for (const button of preview.querySelectorAll('[data-jump]')) {
    button.onclick = () => {
      const position = Number(button.dataset.jump) + offset.valueAsNumber;
      if (!Number.isSafeInteger(position) || position < 0 || position >= original.durationMs) {
        error.textContent = 'Punto di ascolto fuori durata.';
        return;
      }
      void play(position / 1000);
    };
  }
  offset.oninput = highlight;
  for (const event of ['timeupdate', 'play', 'pause', 'ended', 'seeked', 'emptied', 'error']) {
    audio.addEventListener(event, update, { signal: events.signal });
  }
  update();
  return keepPlaying => {
    events.abort();
    cancelAnimationFrame(frame);
    if (!keepPlaying && started && current()) pause();
    return started;
  };
}

export function timingPanel(root, { api, song, player, escape, back, commit, karaoke = false, online = false }) {
  const session = new AbortController();
  const find = selector => root.querySelector(selector);
  let snapshot, disposeSearch, busy = false;
  const cancel = () => { if (!busy) back(); };
  root.className = 'timing-panel timing-wizard';
  const overviewPanel = document.createElement('div'), lookup = document.createElement('div');
  overviewPanel.innerHTML = `${timingNavigation(1, karaoke ? 'Torna al karaoke' : 'Torna alla modifica')}
    <div data-overview><p role="status">Lettura dei tempi…</p></div>`;
  root.replaceChildren(overviewPanel);
  const home = find('[data-overview]');
  find('[data-back]').onclick = cancel;
  refreshIcons(overviewPanel);
  find('[data-back]').focus();
  api.timing(song.id, session.signal).then(result => {
    if (session.signal.aborted) return;
    snapshot = result;
    if (online && canSearch()) search();
    else overview();
  }).catch(error => { if (!session.signal.aborted) home.textContent = error.message; });

  function stale() {
    return snapshot.etag !== api.etag || song.lyrics !== snapshot.lyrics;
  }

  function canSearch() {
    return !stale() && Boolean(snapshot.expected.original && snapshot.lyrics.trim());
  }

  function overview() {
    const { document: doc, map, lyrics, expected } = snapshot;
    const changed = stale();
    home.innerHTML = `${savedView(snapshot, escape)}
      ${changed ? '<p role="alert">Lo studio è cambiato. Confronta i dati e conserva la bozza prima di ricaricare.</p>' : ''}
      ${!expected.original ? '<p class="timing-notice">Per importare i tempi, collega la traccia con voce da «Audio del brano».</p>' : ''}
      ${!lyrics.trim() ? '<p>Salva prima il testo del brano.</p>' : ''}
      ${canSearch() ? `<p>Confronta le versioni con il testo salvato.${karaoke ? '' : ' La bozza resta nell’editor.'}</p>
        <button type="button" class="button primary" data-online>${icon('search')} Cerca sincronizzazione online ${icon('chevron-right')}</button>` : ''}
      ${doc ? '<div class="timing-controls"></div>' : ''}
      ${doc && !changed ? `<details class="timing-delete"><summary>Elimina sincronizzazione</summary>
        <p>Perderai tempi, correzioni, adattamento della base e video dipendenti in tutte le scalette.</p>
        <button class="button secondary" data-cancel>Annulla</button>
        <button class="button danger" data-delete>Elimina tempi</button></details>` : ''}
      <p role="alert" data-save-error></p><div data-comparison></div>`;
    refreshIcons(home);
    if (find('[data-online]')) find('[data-online]').onclick = search;
    if (!doc) return;
    for (const base of [false, true]) {
      if (base && map?.status !== 'verified') continue;
      const result = exportLrc(lyrics, doc, base ? map : null);
      const button = document.createElement('button');
      button.className = 'button secondary';
      button.disabled = !result.text;
      button.textContent = 'Esporta LRC · ' + (base ? 'Base' : 'Originale')
        + (result.missing ? ' · Parziale (' + result.missing + ' senza inizio)' : '');
      button.onclick = () => downloadLrc(result, base);
      find('.timing-controls').append(button);
    }
    if (!changed) {
      find('[data-cancel]').onclick = () => { find('details.timing-delete').open = false; find('.timing-delete summary').focus(); };
      find('[data-delete]').onclick = () => save(home, 'DELETE');
    }
  }

  async function save(view, method, content) {
    if (busy) return;
    busy = true;
    root.inert = true;
    const status = view.querySelector('[data-save-error]');
    const action = view.querySelector('[data-delete], [data-save]');
    const restore = loadingButton(action, method === 'DELETE' ? 'Eliminazione…' : 'Salvataggio…');
    status.textContent = '';
    try {
      await commit(method, snapshot.expected, content);
    } catch (error) {
      if (!root.isConnected) return;
      status.textContent = error.message;
      await compareSaved(view.querySelector('[data-comparison]'), api, song.id, escape);
    } finally {
      restore();
      root.inert = false;
      busy = false;
      if (root.isConnected) action.focus({ preventScroll: true });
    }
  }

  function search() {
    overviewPanel.replaceWith(lookup);
    root.closest('.modal-content').scrollTop = 0;
    if (disposeSearch) {
      lookup.querySelector('input:not([disabled]), select').focus();
      return;
    }
    disposeSearch = lyricsSearch(lookup, { api, escape, song, fields: song, timingPreview, expected: snapshot.expected,
      back() {
        lookup.replaceWith(overviewPanel);
        if (!find('[data-online]') || stale()) overview();
        root.closest('.modal-content').scrollTop = 0;
        (find('[data-online]') || find('[data-back]')).focus();
      },
    });
  }

  function timingPreview({ timing, lyrics: transcript, assessment }, preview, close, delay = '0', started = false) {
    const { document: previous, lyrics, expected } = snapshot;
    const original = expected.original;
    const get = selector => preview.querySelector(selector);
    get('[data-close]').onclick = close;
    get('[data-close]').focus({ preventScroll: true });
    preview.closest('.modal-content').scrollTop = 0;
    let proposal;
    try { proposal = timingProposal(lyrics, timing, original.durationMs); }
    catch {
      preview.insertAdjacentHTML('beforeend', '<p role="alert">Impossibile confrontare i tempi con questo testo.</p>');
      return;
    }
    const { content, comparison } = proposal;
    const track = timeline(lyrics, content, undefined, 'precise');
    const issues = comparison.issues;
    const details = `<span>${comparison.missing.length} righe senza riscontro integrale · ${comparison.extra.length} righe solo nella fonte</span>
      ${comparison.recovered.length ? `<span>Parole riconosciute in ${comparison.recovered.length} righe con testo o a capo diversi.</span>` : ''}
      ${['lrclib', 'unison', 'paxsenix'].includes(content.origin.source) && content.lines.some(line => line.words.some(word => word.end === null))
        ? '<span>Per i soli attacchi, il colore può arrivare alla parola successiva o alla fine del verso entro 1,5 s. Questi limiti non vengono salvati.</span>' : ''}`;
    const warnings = [...(assessment?.versionWarnings || [])];
    if (issues.includes('ambiguous')) warnings.push('Ripetizioni ambigue escluse.');
    if (issues.includes('comparison-limit')) warnings.push('Troppe righe diverse per il confronto.');
    if (issues.includes('outside')) warnings.push('Alcuni tempi superano la durata della traccia. Verifica la versione e il ritardo.');
    if (issues.some(issue => !['text', 'ambiguous', 'comparison-limit', 'outside'].includes(issue))) {
      warnings.push('La fonte presenta anomalie. Controlla lacune, ordine e durata.');
    }
    preview.insertAdjacentHTML('beforeend', `${timingSummary(content, lyrics, track, details)}
      ${warnings.length ? `<p class="timing-notice">${icon('info')} ${escape(warnings.join(' '))}</p>` : ''}
      ${content.lines.length ? '<div data-preview-verse class="timing-verse" aria-label="Anteprima del canto" role="group"></div>' : ''}
      <div class="timing-playback">
        <div class="timing-player" role="group" aria-label="Traccia con voce">
          <button type="button" data-toggle-audio></button>
          <span data-elapsed></span>
          <input type="range" data-seek min="0" max="${original.durationMs / 1000}" value="0" step="0.1" aria-label="Posizione nella traccia con voce">
          <span>${formatDuration(original.durationMs / 1000)}</span>
        </div>
        <label>Ritardo del testo (ms)<input type="number" step="1" value="0" required data-offset aria-describedby="timing-delay-hint"></label>
      </div>
      <p id="timing-delay-hint">Un valore positivo ritarda il testo, uno negativo lo anticipa.</p>
      <p role="alert" data-playback-error></p>
      ${timing.offsetMs !== null ? `<p>Offset della fonte non applicato · ${escape(timing.offsetMs)} ms</p>` : ''}
      ${content.origin.source === 'simpmusic' ? '<p>Gli inizi di riga permettono di saltare al verso. Per evidenziarlo, aggiungi anche la fine nell’editor manuale.</p>' : ''}
      <details class="timing-inspect">
        <summary>Confronta verso per verso</summary>
        <p>Premi un tempo per ascoltare il verso. Il trattino indica un tempo sconosciuto.</p>
        ${timingRows(lyrics, content, escape, true, comparison, timing)}
      </details>
      <details><summary>Trascrizione della fonte</summary><div class="lyrics-text" tabindex="0">${escape(timing.lines.map(line => line.text).join('\n') || transcript)}</div></details>
      ${previous ? '<p class="timing-notice">La sostituzione elimina tempi e correzioni precedenti e invalida i video in tutte le scalette. Se cambia la registrazione perderai anche la mappa della base.</p>'
        : '<p>La sincronizzazione si applica al brano in tutte le scalette.</p>'}
      <p role="alert" data-save-error></p>
      <div class="modal-actions"><button type="button" class="button secondary" data-cancel>Annulla</button>
      <button type="button" class="button primary" data-save>${icon('check')} ${previous ? 'Sostituisci sincronizzazione' : 'Salva sincronizzazione'}</button></div>
      <div data-comparison></div>`);
    const offset = get('[data-offset]'), saveButton = get('[data-save]');
    offset.value = delay;
    const status = get('[data-save-error]');
    get('[data-cancel]').onclick = close;
    saveButton.disabled = !content.lines.length;
    offset.addEventListener('input', () => {
      if (offset.hasAttribute('aria-invalid')) {
        offset.removeAttribute('aria-invalid');
        status.textContent = '';
      }
    });
    saveButton.onclick = () => {
      const draft = { ...content, offsetMs: offset.valueAsNumber };
      try {
        validateDocument({ ...draft, recording: original, textRevision: expected.textRevision,
          textHash: expected.textHash, revision: expected.revision + 1 }, lyrics, expected.textHash);
      } catch (error) {
        status.textContent = error.message;
        offset.setAttribute('aria-invalid', 'true');
        return;
      }
      void save(preview, previous ? 'PUT' : 'POST', draft);
    };
    if (!content.lines.length) status.textContent = 'Nessun tempo utilizzabile per il testo salvato.';
    return bindTimingPlayer(preview, player, song, original, offset, track, started);
  }
  return () => { session.abort(); disposeSearch?.(); };
}
