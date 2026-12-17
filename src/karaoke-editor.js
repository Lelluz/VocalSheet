import { icon, refreshIcons } from './icons.js';
import { savedVerses, complete } from './karaoke-alignment.js';
import { mappedTime } from './karaoke.js';
import { compareSaved } from './karaoke-panel.js';
import { timingCredits } from './timing-origin.js';
import { lyricTimeline, timelineHTML, timestamp } from './karaoke-timeline.js';
import { backingTime, timingDraft, mapDraft, checkDraft, emptyLine, putLine, editPart, moveSelection } from './karaoke-session.js';

const number = (label, attr, value, min = 0) => `<label>${label}<input type="number" step="1" min="${min}" value="${value ?? ''}" ${attr}></label>`;
const edgeName = { start: 'Inizio', end: 'Fine' };
const time = ms => ms == null ? '—' : (ms / 1000).toFixed(3);
const roles = ['original', 'instrumental'];
const labels = ['Con voce', 'Base'];

export function karaokeEditor(root, { mapping, snapshot, api, escape, player, song, seek, stop, refresh, save, recheck, back }) {
  const { expected, document: doc, map, lyrics } = snapshot;
  const matches = expected.original && (!doc || expected.original.hash === doc.recording.hash);
  const replacing = !mapping && doc && expected.original && !matches;
  const initial = mapping ? mapDraft(map) : timingDraft(replacing ? null : doc);
  const verses = savedVerses(lyrics);
  const undo = [], redo = [];
  let draft = initial, preview = null, loop, busy = false, heard = false, marking = false;
  let row = 0, grouped, markedRow, selected = new Map();
  const events = new AbortController();
  const { signal } = events;
  const find = selector => root.querySelector(selector);
  const verse = () => verses[row];
  const current = () => selected.get(verse().index) ?? emptyLine(verse());
  const position = () => Math.round(player.audio.currentTime * 1000);
  const updateLine = line => {
    const next = putLine(draft, line);
    if (initial.ambiguous?.includes(line.index) && !next.lines.some(item => item.index === line.index)) {
      const assigned = new Set(next.lines.map(item => item.index));
      next.ambiguous = initial.ambiguous.filter(index => !assigned.has(index));
    }
    return next;
  };
  const title = mapping ? 'Regola sincronizzazione base' : 'Tempi sull’originale';
  const dirty = () => draft !== initial || Boolean(find('input:invalid[data-edit]'));
  if (!mapping && expected.original && player.select.value !== 'original') player.sync(song, 'original');
  if (!mapping && matches && doc) {
    const now = position() - draft.offsetMs;
    const playing = draft.lines.findLast(line => line.start !== null && line.start <= now);
    if (playing && (playing.end === null || now < playing.end)) row = verses.findIndex(item => item.index === playing.index);
  }
  root.innerHTML = `<header class="k-bar">
    <button class="button secondary" data-back>${icon('arrow-left')} Karaoke</button>
    <div class="k-title"><small>${escape(song.title)}</small><h2 tabindex="-1">${title}</h2></div>
    <button class="button primary" data-save>${icon('check')} Salva correzioni</button>
  </header>
  <div class="k-body k-editor ${mapping ? '' : 'k-studio'}">
    <div class="k-history">
      <button class="text-button" data-undo>${icon('rotate-ccw')} Annulla</button>
      <button class="text-button" data-redo>${icon('rotate-ccw')} Ripeti</button>
      <button class="text-button" data-reset title="Ripristina ultima versione salvata">${mapping ? 'Scarta modifiche' : 'Ripristina'}</button>
      <span data-state></span>
      ${timingCredits(doc?.origin, escape)}
    </div>
    ${mapping ? `<div class="k-monitor">
      <strong data-clock></strong><div data-cues aria-live="off"></div>
    </div>` : ''}
    <div class="k-notice" role="status" data-gap></div>
    <p role="alert" data-problem></p>
    <div data-comparison class="timing-panel"></div>
    ${mapping ? mapControls() + loopControls() : lineControls()}
  </div>`;
  const problem = find('[data-problem]');
  const container = find('.k-editor');
  const status = find('[data-state]');
  const clock = find('[data-clock]');
  const saveButton = find('[data-save]');
  const say = message => {
    problem.textContent = message;
    if (message) problem.scrollIntoView({ block: 'nearest' });
  };
  const track = !mapping && lyricTimeline(find('.k-track'), {
    api, player, escape, signal, lyrics, asset: song.audio?.original,
    duration: (expected.original ?? doc.recording).durationMs,
    seek(ms) { releaseLoop(); seek(ms); },
    select(index) { choose(verses.findIndex(item => item.index === index)); },
    commit(line, edit) {
      if (busy) return;
      try {
        const next = edit.mode === 'move' ? moveSelection(draft, line.index, line.index, edit.delta)
          : updateLine({ ...(selected.get(line.index) ?? emptyLine(line)), start: edit.start, end: edit.end });
        checkDraft(snapshot, next, replacing);
        row = verses.findIndex(item => item.index === line.index);
        markedRow = undefined;
        apply(next);
        return true;
      } catch (error) { say(error.message); return false; }
    },
  });

  function choose(i) {
    row = i;
    markedRow = undefined;
    update();
    const ms = current().start ?? current().end;
    const point = ms + draft.offsetMs;
    if (ms !== null && point >= 0 && point <= expected.original?.durationMs && player.select.value === 'original' && !player.versionSwitch) {
      releaseLoop();
      track.reveal(point);
      seek(point);
    }
  }

  function loopControls() {
    return `<details class="k-section k-loop"><summary>Salta o ripeti una sezione</summary>
      <div class="k-inline">
        ${number('Da (ms)', 'data-from', 0)}${number('A (ms)', 'data-to', '')}
        <button class="button secondary" data-seek>Vai al punto</button>
        <button class="button secondary" aria-pressed="false" data-loop>Avvia ciclo</button>
      </div>
      <small>Posizioni del file in ascolto, senza compensazione.</small>
    </details>`;
  }

  function lineControls() {
    return `${replacing ? '<p role="alert">Questa registrazione è diversa. Parti da zero. Salvando sostituirai i tempi storici, le correzioni e la mappa in tutte le scalette.</p>' : ''}
      ${timelineHTML()}
      <div class="k-workbench">
        <section class="k-section k-verses" aria-label="Testo del brano">
          <div><h3>Testo</h3><small data-count></small></div>
          <progress max="${verses.length}" aria-label="Righe completate"></progress>
          <div data-list></div>
        </section>
        <div class="k-settings">${inspector()}${loopControls()}</div>
      </div>
      <small>Le correzioni valgono per tutte le scalette. Per cambiare le parole usa Modifica brano.</small>`;
  }

  function inspector() {
    return `<section class="k-section k-inspector">
        <div class="k-row-nav">
          <button class="icon-button" data-row-prev aria-label="Riga precedente">${icon('chevron-left')}</button>
          <div class="k-picker"><strong data-number></strong>${icon('chevron-down')}<select aria-label="Riga da correggere" data-row></select></div>
          <button class="icon-button" data-row-next aria-label="Riga successiva">${icon('chevron-right')}</button>
          <button class="text-button" data-hear>${icon('play')} Ascolta la riga</button>
          <button class="text-button" data-repeat>${icon('refresh-cw')} Ripeti la riga</button>
        </div>
        <h3 data-lyric></h3>
        <div class="k-markers" ${expected.original ? '' : 'hidden'}>
          <button class="button primary" data-start>Segna inizio</button>
          <button class="button secondary" data-end>Segna fine</button>
          <button class="text-button" aria-pressed="false" data-marking>Attiva marcatura</button>
          <span tabindex="-1" data-target hidden>Premi Spazio all’inizio di ogni riga. Segna fine chiude la riga e passa alla successiva.</span>
        </div>
        <div role="group" aria-label="Intervallo di riga" class="k-times">
          ${number('Inizio (ms)', 'data-edit data-edge="start" data-verse placeholder="—"')}
          ${number('Fine (ms)', 'data-edit data-edge="end" data-verse placeholder="—"')}
          <button class="icon-button" aria-label="Cancella marcatori della riga" title="Cancella marcatori della riga" data-remove data-verse>${icon('x')}</button>
        </div>
        <small data-delay></small>
        <div data-line></div>
      </section>
      <details class="k-section"><summary>Ritardo e spostamento delle righe</summary>
        <div class="k-inline">${number('Ritardo del testo (ms)', 'data-edit data-offset required', draft.offsetMs, -86400000)}
          <small>Positivo per ritardare, negativo per anticipare. I campi delle righe mostrano i tempi prima del ritardo.</small></div>
        <div class="k-inline">
          ${number('Dalla riga', 'data-first', verses[0].index + 1, 1)}
          ${number('Alla riga', 'data-last', verses.at(-1).index + 1, 1)}
          ${number('Sposta di (ms)', 'data-delta', 0, -86400000)}
          <button class="button secondary" data-shift>Sposta selezione</button>
        </div>
        <small>Usa i numeri del testo. Si spostano anche parole, frammenti e pause interne.</small>
      </details>
      <details class="k-section"><summary>Pause esplicite</summary>
        <div data-pauses></div><button class="button secondary" data-pause-add>Aggiungi pausa qui</button>
      </details>`;
  }

  function pair(part, description, attr) {
    return `<div class="k-pair" role="group" aria-label="${description}"><strong>${description}</strong>
      ${Object.entries(edgeName).map(([edge, label]) => number(label + ' (ms)', `data-edit data-edge="${edge}" ${attr}`, part?.[edge])).join('')}
      <button class="icon-button" aria-label="Cancella marcatori · ${description}" title="Cancella marcatori" data-remove ${attr}>${icon('x')}</button>
    </div>`;
  }

  function paintLine() {
    const line = current();
    const text = part => escape(lyrics.slice(part.from, part.to));
    const show = find('[data-words]')?.open;
    const words = new Map(line.words.map(part => [part.from, part]));
    const pieces = (group, part) => pair(part, text(part), `data-group="${group}" data-from-char="${part.from}" data-until="${part.to}"`);
    find('[data-lyric]').textContent = lyrics.slice(line.from, line.to);
    find('[data-number]').textContent = 'Riga ' + (line.index + 1);
    for (const edge of ['start', 'end']) find(`[data-verse][data-edge="${edge}"]`).value = line[edge] ?? '';
    find('[data-line]').innerHTML = `
      <details data-words ${show ? 'open' : ''}><summary>Parole e frammenti</summary>
        ${verse().tokens.map(token => {
          const from = line.from + token.from;
          return pieces('words', words.get(from) || { from, to: line.from + token.to });
        }).join('')}
        ${line.fragments.length ? '<h3>Frammenti della fonte</h3>' + line.fragments.map(part => pieces('fragments', part)).join('') : ''}
        <button class="text-button" data-clear>Rimuovi tutti i tempi della riga</button>
      </details>`;
    refreshIcons(find('[data-line]'));
  }

  function mapControls() {
    return `<p>Di norma la base segue i tempi dell’originale. Se l’attacco o il ritmo cambiano, abbina gli stessi punti musicali sulle due tracce. Usa almeno due coppie per tratto. Per tagli o ripetizioni, inizia un nuovo tratto dopo la lacuna.</p>
      ${map ? `<button class="text-button" data-restore-original>${icon('rotate-ccw')} Ripristina sincronizzazione originale</button>` : ''}
      <div class="k-inline">
        <span>Originale · ${time(doc.recording.durationMs)} s${matches ? '' : ' (storico)'} &nbsp; Base · ${time(expected.instrumental.durationMs)} s</span>
        <button class="button secondary" data-identity>Precompila ancoraggi</button>
        <button class="button secondary" data-segment>Aggiungi tratto</button>
      </div>
      <div data-segments></div>
      <section class="k-section">
        <label>Sincronizzazione della base
          <select data-status>
            <option value="unverified">Tempi originali</option><option value="verified">Verificata</option>
            <option value="incompatible">Incompatibile · Solo ascolto</option>
          </select>
        </label>
        <p>Per applicare gli ancoraggi, ascolta la prova, scegli Verificata e salva. Con Tempi originali puoi salvare gli ancoraggi senza applicarli.</p>
        <button class="button secondary" data-audition>${icon('play')} Prova sulla base</button>
      </section>`;
  }

  function paintMap() {
    find('[data-segments]').innerHTML = draft.segments.map((segment, i) => `<section class="k-section" data-segment-id="${i}">
      ${i ? '<p>Lacuna · Nessuna corrispondenza dal tratto precedente</p>' : ''}
      <div class="k-inline"><strong>Tratto ${i + 1}</strong>
        <button class="text-button" data-add>Aggiungi ancoraggio</button>
        <button class="text-button" data-delete>Rimuovi tratto</button></div>
      ${segment.map((point, j) => `<div class="k-anchor" role="group" aria-label="Tratto ${i + 1}, ancoraggio ${j + 1}" data-point="${j}">
        ${labels.map((label, axis) => `<div class="k-inline">
          ${number(label + ' (ms)', `required data-edit data-axis="${axis}"`, point[axis])}
          <button class="icon-button" data-sample="${axis}" aria-label="Ascolta ${label} · Punto ${j + 1}" title="Ascolta ${label}" ${!axis && !matches ? 'disabled' : ''}>${icon('play')}</button>
          <button class="text-button" data-capture="${axis}" aria-label="Usa posizione · ${label} · Punto ${j + 1}" ${!axis && !matches ? 'disabled' : ''}>Usa posizione</button>
        </div>`).join('')}
        <div class="k-inline"><button class="text-button" data-insert>Inserisci dopo</button>
          <button class="icon-button" title="Rimuovi ancoraggio" aria-label="Rimuovi ancoraggio ${j + 1}" data-drop>${icon('trash-2')}</button></div>
      </div>`).join('')}
    </section>`).join('');
    refreshIcons(find('[data-segments]'));
  }

  function updateList() {
    const list = find('[data-list]');
    const picker = find('[data-row]');
    const missing = new Set(draft.ambiguous);
    if (!list.childElementCount) {
      list.innerHTML = verses.map(({ index, from, to }, i) => `<button data-choose="${i}" tabindex="-1">
        <b>${index + 1}</b><span>${escape(lyrics.slice(from, to))}</span><small></small></button>`).join('');
      picker.innerHTML = verses.map((_, i) => `<option value="${i}"></option>`).join('');
    }
    const previous = list.querySelector('[aria-current="true"]');
    const chosen = list.children[row];
    if (previous !== chosen) {
      previous?.removeAttribute('aria-current');
      if (previous) previous.tabIndex = -1;
      chosen.setAttribute('aria-current', 'true');
      chosen.tabIndex = 0;
      const top = chosen.offsetTop - list.scrollTop;
      if (top < 0 || top + chosen.offsetHeight > list.clientHeight) {
        list.scrollTop = chosen.offsetTop - list.clientHeight / 2;
      }
    }
    verses.forEach(({ index, from, to }, i) => {
      const line = selected.get(index);
      const done = line && complete(line);
      const description = missing.has(index) ? 'Ripetizione ambigua' : done ? 'Completa' : 'Da completare';
      const item = list.children[i];
      const value = line?.start == null || !Number.isFinite(draft.offsetMs) ? '—' : timestamp(line.start + draft.offsetMs, true).slice(0, -1);
      const key = description + value;
      if (item.dataset.stateKey === key) return;
      item.dataset.stateKey = key;
      const name = `${index + 1} · ${description} · ${lyrics.slice(from, to)}`;
      picker.options[i].textContent = name;
      item.title = name;
      item.setAttribute('aria-label', name);
      item.lastElementChild.textContent = missing.has(index) ? '?' : (done ? '✓ ' : '') + value;
      item.classList.toggle('done', !!done);
    });
    picker.value = row;
    const count = draft.lines.filter(complete).length;
    find('progress').value = count;
    find('[data-count]').textContent = `${count} di ${verses.length} complete`;
  }

  function update(redraw = true) {
    if (mapping) {
      if (redraw) paintMap();
      find('[data-status]').value = draft.status;
      find('[value="verified"]').disabled = !heard && draft.status !== 'verified';
    } else {
      selected = new Map(draft.lines.map(line => [line.index, line]));
      if (redraw) {
        find('[data-offset]').value = draft.offsetMs;
        find('[data-pauses]').innerHTML = draft.pauses.map((pause, i) => pair(pause, 'Pausa ' + (i + 1), `data-pause="${i}"`)).join('');
        refreshIcons(find('[data-pauses]'));
        paintLine();
      }
      updateList();
      find('[data-delay]').textContent = draft.offsetMs ? `La timeline include il ritardo di ${draft.offsetMs} ms. I campi mostrano i tempi originali.` : '';
      track.update(draft, verse());
      find('[data-row-prev]').disabled = !row;
      find('[data-row-next]').disabled = row === verses.length - 1;
      find('[data-marking]').setAttribute('aria-pressed', String(marking));
      find('[data-marking]').textContent = marking ? 'Ferma marcatura' : 'Attiva marcatura';
      find('[data-target]').hidden = !marking;
      const needsEnd = current().start !== null && current().end === null;
      find('[data-start]').className = needsEnd ? 'button secondary' : 'button primary';
      find('[data-end]').className = needsEnd ? 'button primary' : 'button secondary';
      find('[data-hear]').disabled = current().start === null;
      find('[data-repeat]').disabled = !complete(current());
    }
    const changed = dirty();
    find('[data-undo]').disabled = !undo.length;
    find('[data-redo]').disabled = !redo.length;
    find('[data-reset]').disabled = !changed;
    saveButton.disabled = !changed;
    const count = mapping ? (draft.segments.length === 1 ? '1 tratto' : draft.segments.length + ' tratti')
      : `${draft.lines.filter(complete).length}/${verses.length} righe`;
    status.textContent = count + (changed ? ' · Bozza' : '');
    preview = null;
    problem.textContent = '';
    try {
      checkDraft(snapshot, draft, replacing);
      if (mapping) {
        // Only this editor previews the proposed segments before the user certifies them.
        preview = { ...snapshot, map: draft.segments.length && draft.status !== 'incompatible'
          ? { ...draft, status: 'verified' } : draft };
      } else {
        preview = { ...snapshot, document: { ...draft, recording: replacing || !doc ? expected.original : doc.recording },
          map: replacing ? null : map };
      }
    } catch (error) {
      if (changed) problem.textContent = error.message;
    }
    refresh(preview?.document);
  }

  function apply(next, field) {
    if (next === draft) return;
    if (!field || grouped !== field) {
      undo.push(draft);
      if (undo.length > 60) undo.shift();
    }
    grouped = field;
    draft = next;
    redo.length = 0;
    update(!field);
  }

  function changeMap(segments, field) {
    heard = false;
    apply({ ...draft, segments, status: 'unverified' }, field);
  }

  function changeSegment(el, edit, field) {
    const section = el.closest('[data-segment-id]');
    if (!section) return;
    const index = Number(section.dataset.segmentId);
    const j = Number(el.closest('[data-point]')?.dataset.point);
    const segments = draft.segments.slice();
    const segment = segments[index].map(point => point.slice());
    edit(segment, j);
    if (segment.length) segments[index] = segment;
    else segments.splice(index, 1);
    changeMap(segments, field);
  }

  function changeEdge(el, remove) {
    const { edge, group, fromChar, until, pause } = el.dataset;
    const ms = el.value === '' ? null : el.valueAsNumber;
    const field = remove ? null : el;
    if (pause !== undefined) {
      const pauses = draft.pauses.slice();
      const next = { ...pauses[pause], [edge]: ms, corrected: true };
      if (remove) pauses.splice(Number(pause), 1);
      else pauses[pause] = next;
      apply({ ...draft, pauses }, field);
      return;
    }
    const line = current();
    if (!group) {
      apply(updateLine({ ...line, ...(remove ? { start: null, end: null } : { [edge]: ms }) }), field);
    } else {
      const range = { from: Number(fromChar), to: Number(until) };
      const next = remove ? { ...line, [group]: line[group].filter(part => part.from !== range.from) }
        : editPart(line, group, range, edge, ms);
      apply(updateLine(next), field);
    }
  }

  function numbers(...selectors) {
    return selectors.map(selector => {
      const input = find(selector);
      if (!Number.isSafeInteger(input.valueAsNumber) || !input.validity.valid) throw new Error('Inserisci millisecondi o numeri di riga interi validi.');
      return input.valueAsNumber;
    });
  }

  function releaseLoop() {
    loop = null;
    find('[data-loop]').textContent = 'Avvia ciclo';
    find('[data-loop]').setAttribute('aria-pressed', 'false');
  }

  function playRange(from, to) {
    const duration = expected[player.select.value]?.durationMs;
    if (!duration || !Number.isFinite(from) || from < 0 || from >= duration || to !== undefined && (to <= from || to > duration)) {
      throw new Error('Controlla inizio, fine e durata della versione in ascolto.');
    }
    releaseLoop();
    if (to !== undefined) {
      loop = { from, to };
      find('[data-loop]').textContent = 'Ferma ciclo';
      find('[data-loop]').setAttribute('aria-pressed', 'true');
    }
    seek(from, true);
  }

  function hearLine(repeat) {
    const line = current();
    const convert = ms => {
      const t = ms + draft.offsetMs;
      if (player.select.value === 'instrumental') return preview ? backingTime(preview.map, t) : null;
      return replacing || matches ? t : null;
    };
    const from = convert(line.start);
    const to = repeat ? convert(line.end) : undefined;
    if (from === null || to === null) throw new Error('La riga non è coperta sulla traccia scelta.');
    playRange(from, to);
  }

  function mark(edge) {
    if (player.select.value !== 'original' || !expected.original || player.versionSwitch) {
      say('Per segnare un punto scegli la registrazione con voce.');
      return;
    }
    const ms = position() - draft.offsetMs;
    if (edge === 'start' && marking && markedRow === row && row + 1 < verses.length) {
      row++;
    }
    markedRow = edge === 'start' ? row : undefined;
    const next = updateLine({ ...current(), [edge]: ms });
    if (edge === 'end' && row + 1 < verses.length) row++;
    apply(next);
    if (marking) find('[data-target]').focus({ preventScroll: true });
  }

  function action(button) {
    const data = button.dataset;
    if ('back' in data) return close();
    if ('save' in data) return void submit();
    if ('recheck' in data) {
      button.disabled = true;
      void compareSaved(find('[data-comparison] div'), api, song.id, escape);
      recheck().then(() => say('Revisione invariata. Puoi salvare di nuovo.'), error => say(error.message))
        .finally(() => { button.disabled = false; });
      return;
    }
    if (!('start' in data)) markedRow = undefined;
    if ('undo' in data || 'redo' in data) {
      const previous = 'undo' in data;
      (previous ? redo : undo).push(draft);
      draft = (previous ? undo : redo).pop();
      heard = false;
      return update();
    }
    if ('reset' in data) { heard = false; apply(initial); return; }
    if ('seek' in data) {
      const [from] = numbers('[data-from]');
      if (from > expected[player.select.value]?.durationMs || !player.assetId) throw new Error('Punto fuori durata.');
      releaseLoop();
      seek(from);
      return;
    }
    if ('loop' in data) return loop ? releaseLoop() : playRange(...numbers('[data-from]', '[data-to]'));
    if (mapping) return mapAction(button);
    if ('choose' in data) return choose(Number(data.choose));
    if ('rowPrev' in data || 'rowNext' in data) {
      return choose(row + ('rowPrev' in data ? -1 : 1));
    }
    if ('marking' in data) {
      marking = !marking;
      update();
      if (marking) find('[data-target]').focus();
    }
    if ('start' in data) mark('start');
    if ('end' in data) mark('end');
    if ('remove' in data) changeEdge(button, true);
    if ('clear' in data) apply(updateLine(emptyLine(verse())));
    if ('hear' in data || 'repeat' in data) hearLine('repeat' in data);
    if ('pauseAdd' in data) {
      if (player.select.value !== 'original') throw new Error('Scegli la registrazione con voce per aggiungere una pausa.');
      const pause = { start: position() - draft.offsetMs, end: null, corrected: true };
      const pauses = [...draft.pauses, pause].sort((a, b) => (a.start ?? a.end) - (b.start ?? b.end));
      apply({ ...draft, pauses });
    }
    if ('shift' in data) {
      const [first, last, delta] = numbers('[data-first]', '[data-last]', '[data-delta]');
      if (last > verses.at(-1).index + 1) throw new Error('Selezione fuori dal testo.');
      const shifted = moveSelection(draft, first - 1, last - 1, delta);
      checkDraft(snapshot, shifted, replacing);
      apply(shifted);
    }
  }

  function mapAction(button) {
    const data = button.dataset;
    if ('restoreOriginal' in data) {
      if (window.confirm('Eliminare le regolazioni della base e le eventuali modifiche in bozza? La base seguirà i tempi originali in tutte le scalette.')) {
        void submit(true);
      }
      return;
    }
    if ('identity' in data) {
      const end = Math.min(doc.recording.durationMs, expected.instrumental.durationMs);
      return changeMap([[[0, 0], [end, end]]]);
    }
    if ('segment' in data) {
      changeMap([...draft.segments, [[null, null], [null, null]]]);
      find('[data-segment-id]:last-child input').focus();
      return;
    }
    if ('audition' in data || 'sample' in data) {
      const axis = Number(data.sample ?? 1);
      const ms = 'sample' in data ? button.parentElement.querySelector('input').valueAsNumber : draft.segments[0]?.[0][1] ?? 0;
      if (!Number.isSafeInteger(ms) || ms < 0 || ms >= expected[roles[axis]].durationMs) throw new Error('Il punto di ascolto deve precedere la fine del file.');
      stop();
      releaseLoop();
      player.sync(song, roles[axis]);
      seek(ms, true);
      return;
    }
    changeSegment(button, (segment, j) => {
      if ('delete' in data) segment.length = 0;
      if ('add' in data) segment.push([null, null]);
      if ('insert' in data) segment.splice(j + 1, 0, [null, null]);
      if ('drop' in data) segment.splice(j, 1);
      if ('capture' in data) {
        if (roles[data.capture] !== player.select.value || player.versionSwitch) throw new Error('Scegli prima la versione corrispondente nel player.');
        segment[j][data.capture] = position();
      }
    });
  }

  async function submit(restoreOriginal = false) {
    if (busy) return;
    try {
      if (!restoreOriginal) {
        const invalid = find('input[data-edit]:invalid');
        if (invalid) {
          invalid.closest('details')?.setAttribute('open', '');
          invalid.focus();
          throw new Error('Controlla i valori numerici. Usa millisecondi interi.');
        }
        checkDraft(snapshot, draft, replacing);
        if (replacing && !window.confirm('Sostituire tempi e correzioni storiche ed eliminare la mappa della base in tutte le scalette?')) return;
      }
      busy = true;
      root.inert = true;
      say('Salvataggio in corso…');
      if (restoreOriginal) await save('DELETE');
      else await save(mapping || replacing ? 'PUT' : doc ? 'PATCH' : 'POST', draft);
      if (signal.aborted) return;
      busy = false;
      root.inert = false;
      back();
    } catch (error) {
      if (signal.aborted) return;
      root.inert = false;
      say(error.message);
      if (busy) {
        busy = false;
        const comparison = find('[data-comparison]');
        comparison.innerHTML = '<p>La bozza resta qui. Confronta la versione salvata prima di riprovare. Ricaricando perderai la bozza.</p><button class="button secondary" data-recheck>Ricontrolla revisione</button><div></div>';
        comparison.querySelector('button').focus();
        await compareSaved(comparison.querySelector('div'), api, song.id, escape);
      }
    }
  }

  function close() {
    if (!busy && (!dirty() || window.confirm('Uscire senza salvare le modifiche della bozza?'))) back();
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    // Il clic che ha montato l'editor può ancora propagarsi dalla vista precedente.
    if (!button || !root.contains(button) || button.disabled || busy || button.closest('[data-gap]')) return;
    grouped = null;
    try { action(button); } catch (error) { say(error.message); }
  }, { signal });
  root.addEventListener('input', ({ target }) => {
    if (!target.matches('input[data-edit]') || busy) return;
    try {
      if (target.validity.badInput) { say('Inserisci un numero valido.'); return; }
      const value = target.valueAsNumber;
      if (mapping) changeSegment(target, (segment, j) => { segment[j][target.dataset.axis] = Number.isFinite(value) ? value : null; }, target);
      else if ('offset' in target.dataset) apply({ ...draft, offsetMs: value }, target);
      else changeEdge(target, false);
    } catch (error) { update(); say(error.message); }
  }, { signal });
  root.addEventListener('change', ({ target }) => {
    grouped = null;
    if (target.matches('[data-row]')) choose(Number(target.value));
    if (target.matches('[data-status]')) {
      if (target.value === 'verified' && !heard) {
        target.value = draft.status;
        return say('Prima ascolta un tratto coperto sulla base.');
      }
      apply({ ...draft, status: target.value });
    }
  }, { signal });
  refreshIcons(root);
  update();
  find('h2').focus();
  container.scrollTop = 0;
  let lastTime;
  return {
    preview: () => preview,
    get dirty() { return dirty() || busy; },
    close,
    releaseLoop,
    dispose() {
      events.abort();
      releaseLoop();
      stop();
    },
    keydown(event) {
      if (event.target.matches('[data-choose]') && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        const next = row + (event.key === 'ArrowDown' ? 1 : -1);
        if (verses[next]) {
          choose(next);
          find(`[data-choose="${row}"]`).focus({ preventScroll: true });
        }
        return;
      }
      if (marking && event.key === ' ' && !event.target.closest('button, a')) {
        event.preventDefault();
        if (!event.repeat && !busy) mark('start');
      }
    },
    tick(ms, live) {
      if (loop && (live || player.audio.ended) && ms >= loop.to) {
        seek(loop.from, player.audio.ended);
        return true;
      }
      const axis = roles.indexOf(player.select.value);
      if (!mapping) {
        track.tick(ms);
        return false;
      }
      const label = (labels[axis] ?? 'Senza audio') + ' · ' + time(ms) + ' s';
      if (clock.textContent !== label) clock.textContent = label;
      if (mapping && axis === 1 && live && preview && !heard && lastTime < ms && mappedTime(preview.map, ms, true) !== null) {
        heard = true;
        find('[value="verified"]').disabled = false;
      }
      lastTime = ms;
      return false;
    },
  };
}
