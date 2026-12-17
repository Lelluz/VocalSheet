import { lyricsSearch, timingSources, timingSummary } from './lyrics-search.js';
import { savedVerses } from './karaoke-alignment.js';
import { timeline } from './karaoke-session.js';
import { wordPainter } from './karaoke-cues.js';
import { timingCredits } from './timing-origin.js';
import { exportLrc, timingProposal, validateDocument } from './karaoke.js';
import { formatDuration } from './model.js';
import { icon, refreshIcons } from './icons.js';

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
  if (!doc) return '<p>Nessuna sincronizzazione salvata.</p><div class="lyrics-text" tabindex="0">' + escape(lyrics) + '</div>';
  const original = !expected.original ? 'absent' : expected.original.hash === doc.recording.hash ? 'verified' : 'unverified';
  const base = !expected.instrumental ? 'Assente' : map?.status === 'verified' ? 'Personalizzata'
    : map?.status === 'incompatible' ? 'Incompatibile · Solo ascolto' : 'Tempi originali';
  return `<h3>Tempi salvati · revisione ${doc.revision}</h3>
    <p>${escape(labels[doc.origin.source])}${doc.origin.externalId ? ' · ' + escape(doc.origin.externalId) : ''} · Testo rev. ${doc.textRevision} · Ritardo ${doc.offsetMs} ms</p>
    ${timingCredits(doc.origin, escape)}
    <p>Traccia con voce · ${states[original]} &nbsp; Base · ${base}</p>
    ${original !== 'verified' ? '<p>I tempi restano riferiti alla registrazione storica.</p>' : ''}
    ${timingSummary(doc, lyrics, timeline(lyrics, doc))}
    ${timingRows(lyrics, doc, escape)}
    ${doc.pauses.length ? `<details><summary>Pause esplicite · ${doc.pauses.length}</summary>
      ${doc.pauses.map(pause => `<p>${time(pause.start)} – ${time(pause.end)}</p>`).join('')}</details>` : ''}
    ${map?.segments.length ? `<details><summary>Ancoraggi della base${map.status === 'verified' ? '' : ' non attivi'} · revisione ${map.revision}</summary>
      ${map.segments.map(segment => `<p>Originale ${time(segment[0][0])} – ${time(segment.at(-1)[0])}
        <br>Base ${time(segment[0][1])} – ${time(segment.at(-1)[1])} · ${segment.length} ancoraggi
        <br>${segment.map(([x, y]) => time(x) + ' → ' + time(y)).join(' · ')}</p>`).join('')}</details>` : ''}
    <p>Tempi in secondi, prima del ritardo. Il trattino indica un estremo sconosciuto.</p>`;
}

export async function compareSaved(root, api, id, escape) {
  root.textContent = 'Lettura della versione salvata…';
  try {
    const current = await api.timing(id);
    if (root.isConnected) root.innerHTML = savedView(current, escape);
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
  root.className = 'timing-panel';
  root.innerHTML = '<p role="status">Lettura dei tempi…</p>';
  api.timing(song.id, session.signal).then(result => {
    if (session.signal.aborted) return;
    snapshot = result;
    if (online && snapshot.etag === api.etag && snapshot.expected.original && song.lyrics === snapshot.lyrics) search();
    else overview();
  }).catch(error => { if (root.isConnected) root.textContent = error.message; });

  function overview() {
    disposeSearch?.();
    disposeSearch = null;
    const { document: doc, map, lyrics, expected } = snapshot;
    const stale = snapshot.etag !== api.etag || song.lyrics !== lyrics;
    root.innerHTML = `<button class="text-button" data-back>Torna ${karaoke ? 'al karaoke' : 'alla modifica'}</button>
      <p>Si usa il testo già salvato.${karaoke ? '' : ' La bozza resta nell’editor.'}</p>
      ${stale ? '<p role="alert">Lo studio è cambiato. Confronta i dati e conserva la bozza prima di ricaricare.</p>' : ''}
      ${!expected.original ? '<p>Per importare i tempi, collega la traccia con voce.</p>' : ''}
      ${!stale && expected.original && lyrics.trim() ? '<button class="button primary" data-online>Cerca sincronizzazione online</button>' : ''}
      ${savedView(snapshot, escape)}
      <div class="timing-controls"></div>
      ${doc && !stale ? `<details class="timing-delete"><summary>Elimina sincronizzazione</summary>
        <p>Perderai tempi, correzioni, adattamento della base e video dipendenti in tutte le scalette.</p>
        <button class="button secondary" data-cancel>Annulla</button>
        <button class="button primary" data-delete>Elimina tempi</button></details>` : ''}
      <p role="alert" data-save-error></p><div data-comparison></div>`;
    find('[data-back]').onclick = cancel;
    find('[data-back]').focus();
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
    if (!stale) {
      find('[data-cancel]').onclick = () => { find('details.timing-delete').open = false; find('.timing-delete summary').focus(); };
      find('[data-delete]').onclick = () => save(root, 'DELETE');
    }
  }

  async function save(view, method, content) {
    if (busy) return;
    busy = true;
    root.inert = true;
    const status = view.querySelector('[data-save-error]');
    status.textContent = 'Salvataggio in corso…';
    try {
      await commit(method, snapshot.expected, content);
    } catch (error) {
      if (!root.isConnected) return;
      status.textContent = error.message;
      await compareSaved(view.querySelector('[data-comparison]'), api, song.id, escape);
    } finally { root.inert = false; busy = false; }
  }

  function search() {
    disposeSearch = lyricsSearch(root, { api, escape, song, fields: song, back: overview, timingPreview, expected: snapshot.expected });
  }

  function timingPreview({ timing, lyrics: transcript, assessment }, preview, close, delay = '0', started = false) {
    const { document: previous, lyrics, expected } = snapshot;
    const original = expected.original;
    let proposal;
    try { proposal = timingProposal(lyrics, timing, original.durationMs); }
    catch {
      preview.insertAdjacentHTML('beforeend', '<p role="alert">Impossibile confrontare i tempi con questo testo.</p><button class="button secondary" data-close>Risultati</button>');
      preview.querySelector('[data-close]').onclick = close;
      preview.querySelector('[data-close]').focus();
      return;
    }
    const { content, comparison } = proposal;
    const track = timeline(lyrics, content, undefined, 'precise');
    const issues = comparison.issues;
    preview.insertAdjacentHTML('beforeend', `<p>Confronto con il testo salvato · La bozza non cambia.</p>
      ${assessment?.versionWarnings.length ? `<p><strong>${escape(assessment.versionWarnings.join(' · '))}</strong></p>` : ''}
      ${timingSummary(content, lyrics, track)}
      <p>${comparison.missing.length} righe senza riscontro integrale · ${comparison.extra.length} righe solo nella fonte</p>
      ${comparison.recovered.length ? `<p>Parole riconosciute in ${comparison.recovered.length} righe con testo o a capo diversi.</p>` : ''}
      ${issues.includes('ambiguous') ? '<p>Ripetizioni ambigue escluse.</p>' : ''}
      ${issues.includes('comparison-limit') ? '<p>Troppe righe diverse per il confronto.</p>' : ''}
      ${issues.includes('outside') ? '<p>Alcuni tempi superano la durata della traccia con voce. Verifica la versione e il ritardo.</p>' : ''}
      ${issues.some(issue => !['text', 'ambiguous', 'comparison-limit', 'outside'].includes(issue)) ? '<p>La fonte presenta anomalie. Verifica lacune, ordine e durata sulla registrazione.</p>' : ''}
      ${timingRows(lyrics, content, escape, true, comparison, timing)}
      <details><summary>Trascrizione della fonte</summary><div class="lyrics-text">${escape(timing.lines.map(line => line.text).join('\n') || transcript)}</div></details>
      <p>Premi un tempo per ascoltare il verso. Il trattino indica un tempo sconosciuto.</p>
      ${['lrclib', 'unison', 'paxsenix'].includes(content.origin.source) && content.lines.some(line => line.words.some(word => word.end === null))
        ? '<p>Per i soli attacchi, il colore può arrivare alla parola successiva o alla fine del verso entro 1,5 s. Questi limiti non vengono salvati.</p>' : ''}
      ${content.lines.length ? '<div data-preview-verse class="timing-verse" aria-label="Anteprima del canto" role="group"></div>' : ''}
      <div class="timing-playback">
        <div class="timing-player" role="group" aria-label="Traccia con voce">
          <button type="button" data-toggle-audio></button>
          <span data-elapsed></span>
          <input type="range" data-seek min="0" max="${original.durationMs / 1000}" value="0" step="0.1" aria-label="Posizione nella traccia con voce">
          <span>${formatDuration(original.durationMs / 1000)}</span>
        </div>
        <label>Ritardo del testo (ms)<input type="number" step="1" value="0" required data-offset></label>
      </div>
      <p role="alert" data-playback-error></p>
      ${timing.offsetMs !== null ? `<p>Offset della fonte non applicato · ${escape(timing.offsetMs)} ms</p>` : ''}
      ${previous ? '<p>La sostituzione elimina tempi e correzioni precedenti e invalida i video in tutte le scalette. Se cambia la registrazione perderai anche la mappa della base.</p>' : ''}
      <p role="alert" data-save-error></p>
      <div class="modal-actions"><button type="button" class="button secondary" data-close>Annulla</button>
      <button type="button" class="button primary" data-save>${previous ? 'Sostituisci sincronizzazione' : 'Salva sincronizzazione'}</button></div>
      <div data-comparison></div>`);
    const get = selector => preview.querySelector(selector);
    const offset = get('[data-offset]'), saveButton = get('[data-save]');
    offset.value = delay;
    const status = get('[data-save-error]');
    get('[data-close]').onclick = close;
    saveButton.disabled = !content.lines.length;
    saveButton.onclick = () => {
      const draft = { ...content, offsetMs: offset.valueAsNumber };
      try {
        validateDocument({ ...draft, recording: original, textRevision: expected.textRevision,
          textHash: expected.textHash, revision: expected.revision + 1 }, lyrics, expected.textHash);
      } catch (error) { status.textContent = error.message; return; }
      void save(preview, previous ? 'PUT' : 'POST', draft);
    };
    if (!content.lines.length) status.textContent = 'Nessun tempo utilizzabile per il testo salvato.';
    get('[data-close]').focus({ preventScroll: true });
    preview.closest('.modal-content').scrollTop = 0;
    return bindTimingPlayer(preview, player, song, original, offset, track, started);
  }
  return () => { session.abort(); disposeSearch?.(); };
}
