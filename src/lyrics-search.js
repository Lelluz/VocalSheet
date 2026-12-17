import { formatDuration, isLyricsOrigin, songDuration } from './model.js';
import { icon, refreshIcons } from './icons.js';
import { bindSearchStatus } from './loading.js';
import { lrclibTerm, rankLrclib } from './lyrics-ranking.js';
import { timingCoverage } from './karaoke-alignment.js';

export const lyricsSources = { lrclib: 'LRCLIB', 'better-lyrics': 'Better Lyrics', qq: 'QQ Music', kugou: 'KuGou' };
export const timingSources = { ...lyricsSources, simpmusic: 'SimpMusic' };
const availability = { available: 'Testo disponibile', missing: 'Testo mancante', instrumental: 'Brano strumentale' };
const errors = {
  LYRICS_QUERY: 'Controlla titolo, artista e album.',
  LYRICS_NOT_FOUND: 'Versione non trovata.',
  LYRICS_RATE: 'Limite temporaneo del servizio.',
  LYRICS_AUTH: 'La fonte richiede una chiave per questa ricerca. Prova un’altra fonte.',
  LYRICS_FORBIDDEN: 'Accesso negato dalla fonte.',
  LYRICS_INVALID: 'Risposta non valida dalla fonte.',
  LYRICS_UNAVAILABLE: 'Servizio non raggiungibile. Controlla la rete o riprova più tardi.',
  LYRICS_TIMEOUT: 'Tempo scaduto. La fonte non ha risposto in tempo.',
};
const deadlines = new Map();
const service = source => ['lrclib', 'simpmusic'].includes(source) ? source : 'better-lyrics';

export function timingSummary(timing, lyrics, track) {
  const saved = Boolean(track);
  const { label, total, starts, intervals, lineStarts, lines, verses, fragments } = timingCoverage(timing, lyrics, saved);
  const scope = saved ? 'Testo salvato' : 'Catalogo';
  const detail = starts ? ` · ${starts - intervals} solo attacco · ${intervals === 1 ? '1 intervallo completo' : intervals + ' intervalli completi'}` : '';
  return `<div class="timing-summary">
    <b>${label}</b>
    <span>${scope} · ${lineStarts}/${verses} inizi di riga · ${lines === 1 ? '1 riga completa' : lines + ' righe complete'}</span>
    ${total ? `<span>${starts}/${total} parole con attacco${detail}</span>` : ''}
    ${track && starts ? `<span>${track.wordCount}/${total} parole evidenziabili</span>` : ''}
    ${fragments ? `<span>${fragments === 1 ? '1 frammento' : fragments + ' frammenti'} da verificare</span>` : ''}
  </div>`;
}

function simpMusicFields(song, escape) {
  const query = new URLSearchParams({ q: [song.title, song.artist].filter(Boolean).join(' ') });
  const site = 'https://lyrics.simpmusic.org/#/';
  const link = (path, label) => `<a class="text-button" href="${escape(site + path)}" target="_blank" rel="noopener noreferrer">${label} ${icon('external-link')}</a>`;
  return `<div data-simpmusic hidden>
    <div class="timing-controls">
      ${song.youtubeMusic ? link('video/' + encodeURIComponent(song.youtubeMusic.id), 'Apri il video associato su SimpMusic') : ''}
      ${link('search?' + query, 'Cerca titolo e artista su SimpMusic')}
    </div>
    <p>Apri SimpMusic in una nuova scheda. Scegli la versione e copia il testo con i tempi da <strong>Synced lyrics</strong>. Il confronto avviene in locale.</p>
    <label>Incolla il testo sincronizzato di SimpMusic
      <textarea name="lrc" spellcheck="false" placeholder="[00:12.50] Prima riga…" required disabled></textarea>
    </label>
    <button class="button primary" type="submit">${icon('eye')} Confronta tempi</button>
  </div>`;
}

function validResult(item, source) {
  return item?.source === source && (source === 'simpmusic'
    ? item.externalId === null && item.timing?.origin?.source === source && item.timing.origin.externalId === null
      && Array.isArray(item.timing.lines) && item.status === 'available'
    : isLyricsOrigin({ source, externalId: item.externalId }))
    && item.metadata && typeof item.metadata === 'object' && !Array.isArray(item.metadata)
    && ['title', 'artist', 'album'].every(key => item.metadata[key] === undefined || typeof item.metadata[key] === 'string')
    && (item.metadata.duration === undefined || Number.isFinite(item.metadata.duration))
    && Object.hasOwn(availability, item.status) && typeof item.lyrics === 'string'
    && Boolean(item.lyrics.trim()) === (item.status === 'available')
    && (item.credits === null || typeof item.credits === 'string');
}

// Una sola richiesta e al massimo l'ultima risposta riuscita per fonte nella modale.
export function lyricsSearch(root, { api, escape, song, fields = {}, choose, back, timingPreview }) {
  const sources = timingPreview ? timingSources : lyricsSources;
  const history = new Map();
  const catalogs = [song?.youtubeMusic, song?.deezer];
  if (song?.audio?.original?.source === 'deezer') catalogs.reverse();
  const duration = song && (songDuration(song) || catalogs.find(track => track?.duration)?.duration);
  const albumHint = fields.album || catalogs.find(track => track?.album)?.album;
  const initial = lrclibTerm(fields);
  const structured = [fields.title, fields.artist, albumHint].filter(Boolean).join(' - ').trim();
  const originId = fields.lyricsOrigin?.source === 'lrclib' ? fields.lyricsOrigin.externalId : null;
  let edited = false;
  let request, timer, previewButton, disposePreview;
  const find = selector => root.querySelector(selector);
  root.innerHTML = `<div class="lyrics-search">
    ${back ? `<button class="text-button" type="button" data-back>${icon('arrow-left')} ${timingPreview ? 'Sincronizzazione' : 'Torna alla modifica'}</button>` : ''}
    <form id="lyrics-search" autocomplete="off">
      <div class="lyrics-search-row">
        <input type="search" name="q" required maxlength="2606" value="${escape(initial)}"
          aria-label="Titolo, artista o album" aria-describedby="lyrics-format" placeholder="Titolo, artista o album…">
        <select name="source" aria-label="${timingPreview ? 'Fonte dei tempi' : 'Fonte del testo'}">${Object.entries(sources).map(([id, name]) =>
          `<option value="${id}">${name}</option>`).join('')}</select>
        <button type="submit" class="button primary">${icon('search')} <span></span></button>
      </div>
      <p id="lyrics-format"></p>
      ${originId ? `<button type="button" class="text-button" data-origin-search>${icon('search')} Cerca la versione importata · ID ${escape(originId)}</button>` : ''}
      ${timingPreview ? simpMusicFields(song, escape) : ''}
      <div class="search-feedback">
        <div class="lyrics-message" role="status"></div>
        <button type="button" class="text-button" data-stop aria-label="Annulla ricerca" hidden>${icon('x')} Annulla</button>
        <span class="lyrics-limit" role="status"></span>
      </div>
    </form>
    <div class="lyrics-history" role="group" aria-label="Ricerche precedenti"></div>
    <div class="lyrics-results"></div>
    <p class="lyrics-hint">Verifica versione e crediti. Usa solo testi che puoi conservare, modificare e stampare. Mantieni le attribuzioni dovute.</p>
  </div><div class="lyrics-preview" hidden></div>`;
  const form = find('form'), field = form.elements.q, select = form.elements.source, submit = find('[type="submit"]');
  const paste = find('[data-simpmusic]'), lrc = form.elements.lrc, compare = paste?.querySelector('button');
  const stop = find('[data-stop]'), message = find('.lyrics-message');
  const byId = find('[data-origin-search]');
  const list = find('.lyrics-results'), preview = find('.lyrics-preview'), panel = find('.lyrics-search');
  const setSearchStatus = bindSearchStatus({ status: message, results: list, cancel: stop, field, submit });
  const wait = () => Math.ceil(((deadlines.get(service(select.value)) || 0) - Date.now()) / 1000);

  function query(term) {
    const source = select.value;
    if (source === 'lrclib') return { source, q: term };
    // I dati dell’editor possono già contenere trattini nel titolo o nell’artista.
    const [title, artist, ...rest] = term === structured && fields.title && fields.artist
      ? [fields.title, fields.artist, albumHint] : term.split(/\s+[-–—]\s+/);
    const album = rest.join(' - ');
    return { source, title, ...(artist ? { artist } : {}), ...(album ? { album } : {}),
      ...(duration > 0 && duration <= 86400 ? { duration } : {}) };
  }

  function controls() {
    clearTimeout(timer);
    const seconds = wait();
    const local = select.value === 'simpmusic';
    if (paste) {
      paste.hidden = lrc.disabled = !local;
      field.hidden = field.disabled = submit.hidden = local;
      compare.disabled = !local || Boolean(request);
    }
    submit.disabled = local || seconds > 0;
    if (byId) {
      const entry = history.get('lrclib');
      byId.hidden = select.value !== 'lrclib' || (entry?.term === field.value.trim()
        && entry.results.some(item => item.externalId === originId));
      byId.disabled = Boolean(request) || seconds > 0;
    }
    submit.querySelector('span').textContent = 'Cerca';
    const free = local || select.value === 'lrclib';
    field.placeholder = free ? 'Titolo, artista o album…' : 'Titolo - Artista - Album';
    find('#lyrics-format').textContent = free ? '' : 'Scrivi il titolo oppure usa il formato «Titolo - Artista - Album». L’album è facoltativo.';
    find('.lyrics-limit').textContent = seconds > 0 ? `Riprova tra ${seconds} s` : '';
    if (seconds > 0) timer = setTimeout(controls, 1000);
  }

  function cancel() {
    request?.abort();
    request = null;
    clearTimeout(timer);
  }

  function details({ source, metadata, status, credits, externalId, timing, lyrics }, summary = true) {
    return `<div class="lyrics-info">
      <span class="eyebrow">${lyricsSources[source]}${externalId ? ' · ' + escape(externalId) : ''}${originId && source === 'lrclib' && externalId === originId ? ' · Versione importata' : ''} · ${availability[status]}</span>
      <strong>${escape(metadata.title || 'Titolo non confermato')}</strong>
      <span>${escape(metadata.artist || 'Artista non confermato')}</span>
      <small>${escape(metadata.album || 'Album non confermato')} · ${metadata.duration === undefined ? 'Durata non confermata' : formatDuration(metadata.duration)}</small>
      ${credits ? `<small>Crediti della fonte · ${escape(credits)}</small>` : ''}
      ${summary && timingPreview && status === 'available' ? timingSummary(timing, lyrics) : ''}
    </div>`;
  }

  function showResults(notice = '') {
    controls();
    const source = select.value, entry = history.get(source);
    const current = entry?.term === field.value.trim();
    const count = entry?.results.length;
    const summary = !current ? '' : count ? `${count} ${count === 1 ? 'risultato' : 'risultati'} su ${lyricsSources[source]}` : 'Nessun risultato su ' + lyricsSources[source];
    find('.lyrics-history').innerHTML = [...history].filter(([key]) => key !== source || !current).map(([key, saved]) =>
      `<button class="text-button" type="button" data-history="${key}">${icon('history')} Rivedi ${lyricsSources[key]} (${saved.results.length})</button>`).join('');
    list.innerHTML = !current || request ? '' : entry.results.map((item, index) =>
      `<article>${details(item)}${item.status === 'available' ?
        `<button type="button" class="button secondary square-button" title="${timingPreview ? 'Confronta tempi' : 'Anteprima del testo'}" data-preview="${index}" aria-label="${timingPreview ? 'Confronta tempi' : 'Anteprima'} ${index + 1} · ${escape(item.metadata.title || lyricsSources[source])}">${icon('eye')}</button>` : ''}</article>`).join('');
    refreshIcons(panel);
    if (source === 'simpmusic') setSearchStatus(false, request ? 'Lettura dei tempi…' : notice);
    else setSearchStatus(request && sources[source], notice || summary);
  }

  async function search(event) {
    event.preventDefault();
    if (request || wait() > 0) return;
    const local = select.value === 'simpmusic';
    const lookup = event.currentTarget === byId;
    const term = field.value.trim();
    if (!lookup && !local && !term) return showResults('Inserisci un titolo, un artista o un album.');
    const input = lookup ? { source: 'lrclib', externalId: originId }
      : local ? { source: 'simpmusic', lrc: lrc.value } : query(term);
    const { source } = input;
    const controller = new AbortController();
    request = controller;
    showResults();
    try {
      const data = await api.request(timingPreview ? '/lyrics/timing' : '/lyrics/search', { method: 'POST', body: input, signal: controller.signal });
      if (request !== controller) return;
      if (data?.source !== source || !Array.isArray(data.results) || data.results.length > 20 || (local && data.results.length !== 1)
        || (lookup && (data.results.length !== 1 || data.results[0]?.externalId !== originId))
        || !data.results.every(item => validResult(item, source))) {
        throw new SyntaxError();
      }
      if (!local) {
        const results = source === 'lrclib' && song ? rankLrclib(data.results, {
          ...fields, album: albumHint, duration, originId, timing: Boolean(timingPreview),
        }) : data.results;
        history.set(source, { term, query: input, results });
      }
      request = null;
      showResults();
      if (lookup) (list.querySelector('button') || field).focus();
      if (local) openPreview(compare, data.results[0]);
    } catch (error) {
      if (request !== controller) return;
      request = null;
      if (local && ['LYRICS_QUERY', 'BODY_SIZE'].includes(error.code)) {
        showResults(error.code === 'BODY_SIZE' ? 'Testo troppo lungo. La richiesta supera 16 KiB.'
          : 'Controlla il formato LRC. Ogni verso deve iniziare con un tempo come [00:12.50].');
        lrc.focus();
        return;
      }
      if (error.code === 'LYRICS_RATE') deadlines.set(service(source), Date.now() + (error.retryAfter || 1) * 1000);
      const reason = error.status === 401 ? 'Sessione scaduta. Accedi di nuovo.' :
        errors[error.code] || (error instanceof SyntaxError ? errors.LYRICS_INVALID : errors.LYRICS_UNAVAILABLE);
      showResults(reason + (history.has(source) ? ' Restano disponibili i risultati precedenti.' : ''));
      if (local) lrc.focus();
      else if (lookup) field.focus();
      else if (wait() <= 0) submit.querySelector('span').textContent = 'Riprova';
    }
  }

  function closePreview() {
    disposePreview?.();
    disposePreview = null;
    preview.hidden = true;
    preview.replaceChildren();
    panel.hidden = false;
    previewButton?.focus();
    previewButton = null;
  }

  function openPreview(button, item, lrc = false, offsets = {}) {
    const entry = history.get(select.value);
    previewButton = button;
    panel.hidden = true;
    preview.hidden = false;
    if (timingPreview) {
      preview.innerHTML = item.source === 'simpmusic'
        ? '<h3>SimpMusic · Tempi incollati</h3><p>Gli inizi di riga permettono di saltare al verso. Per evidenziarlo durante il canto, aggiungi anche la fine nell’editor manuale.</p>'
        : details(item, false);
      if (item.timing?.lrc) {
        preview.insertAdjacentHTML('beforeend', `<p>Tempi LRCLIB · ${lrc ? 'LRC' : 'Lyricsfile'}</p>
          <button type="button" class="text-button" data-alternate>${lrc ? 'Torna a Lyricsfile' : 'Confronta anche i tempi LRC'}</button>`);
        preview.querySelector('[data-alternate]').onclick = () => {
          offsets[lrc] = preview.querySelector('[data-offset]')?.value;
          disposePreview?.();
          openPreview(button, item, !lrc, offsets);
          preview.querySelector('[data-alternate]').focus();
        };
      }
      disposePreview = timingPreview(lrc ? { ...item, timing: item.timing.lrc } : item, preview, closePreview, offsets[lrc]);
      return;
    }
    const combined = [fields.copyright, item.credits].filter(Boolean).join(' · ');
    preview.innerHTML = `<button type="button" class="text-button" data-return>${icon('arrow-left')} Risultati</button>
      ${details(item)}
      <div class="lyrics-text" tabindex="0" role="region" aria-label="Testo completo">${escape(item.lyrics)}</div>
      ${song ? `<p>Crediti attuali · ${escape(fields.copyright || 'Nessuno')}</p>
        ${item.credits ? `<label>Crediti da riportare<select>
          <option value="keep">Mantieni i crediti attuali</option>
          <option value="use">Usa i crediti della fonte</option>
          ${fields.copyright && combined.length <= 4000 ? '<option value="both">Conserva entrambi</option>' : ''}
        </select></label>` : ''}
        <p>Il testo nell’editor sarà sostituito. Le modifiche varranno per tutte le scalette dopo il salvataggio.</p>`
        : '<p>Nel prossimo passaggio verifica titolo, artista e album e completa i dati mancanti.</p>'}
      <div class="modal-actions"><button type="button" class="button secondary" data-return>Annulla</button>
        <button type="button" class="button primary" data-choose>${icon(song ? 'check' : 'pencil')} ${song ? 'Sostituisci nell’editor' : 'Verifica e modifica'}</button></div>`;
    refreshIcons(preview);
    preview.querySelector('[data-return]').focus();
    preview.querySelectorAll('[data-return]').forEach(el => el.onclick = closePreview);
    preview.querySelector('[data-choose]').onclick = () => {
      if (!button.isConnected || button !== previewButton || field.value.trim() !== entry.term || select.value !== item.source) return;
      const choice = preview.querySelector('select')?.value;
      choose({ lyrics: item.lyrics, lyricsOrigin: { source: item.source, externalId: item.externalId },
        copyright: choice === 'both' ? combined : !song || choice === 'use' ? item.credits || '' : fields.copyright },
      { ...entry.query, ...item.metadata });
    };
  }

  form.onsubmit = search;
  if (byId) byId.onclick = search;
  form.oninput = event => {
    if (event.target === field) edited = true;
    if (event.target === select && !edited) field.value = select.value === 'lrclib' ? initial : structured;
    cancel();
    showResults();
  };
  stop.onclick = () => { cancel(); showResults('Ricerca annullata.'); (select.value === 'simpmusic' ? compare : submit).focus(); };
  if (back) find('[data-back]').onclick = back;
  panel.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.preview) {
      const entry = history.get(select.value);
      const item = entry?.results[button.dataset.preview];
      if (!request && item?.status === 'available' && field.value.trim() === entry.term) openPreview(button, item);
    }
    if (button.dataset.history) {
      cancel();
      select.value = button.dataset.history;
      field.value = history.get(select.value).term;
      edited = field.value !== (select.value === 'lrclib' ? initial : structured);
      showResults();
      select.focus();
    }
  };
  root.onkeydown = event => {
    if (event.key !== 'Escape' || (!previewButton && !request && !back)) return;
    event.preventDefault();
    event.stopPropagation();
    if (previewButton) closePreview();
    else if (request) stop.click();
    else back();
  };
  showResults();
  field.focus();
  return () => { cancel(); disposePreview?.(); history.clear(); root.onkeydown = null; root.replaceChildren(); };
}
