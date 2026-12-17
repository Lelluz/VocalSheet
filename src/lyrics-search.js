import { formatDuration, isLyricsOrigin, songDuration } from './model.js';
import { icon, refreshIcons } from './icons.js';
import { bindSearchStatus } from './loading.js';
import { lrclibTerm, rankLrclib, rankTimings } from './lyrics-ranking.js';
import { timingCoverage } from './karaoke-alignment.js';
import { catalogId, isCatalogOrigin, timingCredits } from './timing-origin.js';

export const lyricsSources = { lrclib: 'LRCLIB', 'better-lyrics': 'Better Lyrics', qq: 'QQ Music', kugou: 'KuGou' };
export const timingSources = { lrclib: 'LRCLIB', combined: 'Confronta fonti', unison: 'Unison', paxsenix: 'Paxsenix',
  ...lyricsSources, simpmusic: 'SimpMusic' };
const availability = { available: 'Testo disponibile', missing: 'Testo mancante', instrumental: 'Brano strumentale' };
const errors = {
  LYRICS_QUERY: 'Controlla titolo, artista e album.',
  LYRICS_NOT_FOUND: 'Versione non trovata.',
  LYRICS_RATE: 'Limite temporaneo del servizio.',
  LYRICS_BUSY: 'Fonte temporaneamente occupata. Riprova più tardi.',
  LYRICS_AUTH: 'La fonte richiede una chiave per questa ricerca. Prova un’altra fonte.',
  LYRICS_FORBIDDEN: 'Accesso negato dalla fonte.',
  LYRICS_INVALID: 'Risposta non valida dalla fonte.',
  LYRICS_UNAVAILABLE: 'Servizio non raggiungibile. Controlla la rete o riprova più tardi.',
  LYRICS_TIMEOUT: 'Tempo scaduto. La fonte non ha risposto in tempo.',
};
const deadlines = new Map();
const service = source => ['qq', 'kugou'].includes(source) ? 'better-lyrics' : source;

// Il link non viene mai inoltrato. In un album il parametro i identifica il
// singolo brano, mentre l'ultimo segmento del percorso identifica l'album.
export function appleTrackId(term) {
  if (catalogId(term)) return term;
  try {
    const url = new URL(term);
    if (url.origin !== 'https://music.apple.com' || url.username || url.password) return null;
    const id = url.searchParams.get('i') ?? (url.pathname.includes('/song/') ? url.pathname.split('/').pop() : null);
    return catalogId(id) ? id : null;
  } catch { return null; }
}

export function timingNavigation(step, backLabel) {
  const steps = ['Brano', 'Versione', 'Verifica'];
  return `<div class="timing-nav">
    <button class="text-button" type="button" ${step === 3 ? 'data-close' : 'data-back'}>${icon('arrow-left')} ${backLabel}</button>
    <ol aria-label="Passaggi della sincronizzazione">
      ${steps.map((label, index) => `<li${index + 1 === step ? ' aria-current="step"' : ''}>
        <span aria-hidden="true">${index + 1 < step ? icon('check') : index + 1}</span>${label}</li>`).join('')}
    </ol>
  </div>`;
}

function assessedSummary(item) {
  const { coverage, warnings, recommended } = item.assessment;
  const { label, total, starts, intervals, lineStarts, verses, fragments } = coverage ?? {};
  const share = total ? Math.floor(100 * starts / total) : 0;
  return `<div class="timing-summary">
    ${recommended ? `<strong class="timing-pick">${icon('check')} Consigliata · testo e durata compatibili</strong>` : ''}
    ${coverage ? `<b>${label === 'Solo testo' && item.timing.lines.length ? 'Nessuna corrispondenza temporizzata' : label}</b>
      <span>${lineStarts}/${verses} inizi di riga · ${starts}/${total} parole con attacco (${share}%)</span>
      ${starts || fragments ? `<span>${intervals === 1 ? '1 intervallo completo' : intervals + ' intervalli completi'}${fragments ? ' · ' + fragments + ' frammenti' : ''}</span>` : ''}` : ''}
    ${warnings.length ? `<span class="timing-warning">${warnings.join(' · ')}</span>` : ''}
    <details><summary>Catalogo e marcatori</summary>${timingSummary(item.timing, item.lyrics)}</details>
  </div>`;
}

export function timingSummary(timing, lyrics, track, details = '') {
  const saved = Boolean(track);
  const { label, total, starts, intervals, lineStarts, lines, verses, fragments } = timingCoverage(timing, lyrics, saved);
  const stats = `<div class="timing-summary">
    <span>${saved ? 'Testo salvato' : 'Catalogo'} · ${lineStarts}/${verses} inizi di riga · ${lines === 1 ? '1 riga completa' : lines + ' righe complete'}</span>
    ${total ? `<span>${starts}/${total} parole con attacco${starts ? ' · ' + (starts - intervals) + ' solo attacco' : ''}</span>` : ''}
    ${starts ? `<span>${intervals === 1 ? '1 intervallo completo' : intervals + ' intervalli completi'}</span>` : ''}
    ${track && starts ? `<span>${track.wordCount}/${total} parole evidenziabili</span>` : ''}
    ${fragments ? `<span>${fragments === 1 ? '1 frammento' : fragments + ' frammenti'} da verificare</span>` : ''}
    ${details}
  </div>`;
  if (!saved) return `<b>${label}</b>${stats}`;
  return `<div class="timing-coverage">
    <strong>${label}</strong>
    <span>${lineStarts}/${verses} inizi di riga${starts ? ' · ' + starts + '/' + total + ' parole con attacco' : ''}</span>
    <details><summary>Dettagli dei tempi</summary>${stats}</details>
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
  if (['paxsenix', 'unison'].includes(source)) {
    const { format, ...origin } = item?.timing?.origin ?? {};
    if (!isCatalogOrigin(origin) || origin.source !== source || origin.externalId !== item.externalId) return false;
  }
  return item?.source === source && (source === 'simpmusic'
    ? item.externalId === null && item.timing?.origin?.source === source && item.timing.origin.externalId === null
      && Array.isArray(item.timing.lines) && item.status === 'available'
    : ['unison', 'paxsenix'].includes(source) || isLyricsOrigin({ source, externalId: item.externalId }))
    && item.metadata && typeof item.metadata === 'object' && !Array.isArray(item.metadata)
    && ['title', 'artist', 'album'].every(key => item.metadata[key] === undefined || typeof item.metadata[key] === 'string')
    && (item.metadata.duration === undefined || Number.isFinite(item.metadata.duration))
    && Object.hasOwn(availability, item.status) && typeof item.lyrics === 'string'
    && Boolean(item.lyrics.trim()) === (item.status === 'available')
    && (item.credits === null || typeof item.credits === 'string');
}

// Una sola ricerca attiva e al massimo l'ultima risposta per fonte nella modale.
export function lyricsSearch(root, { api, escape, song, fields = {}, choose, back, timingPreview, expected }) {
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
    ${timingPreview ? timingNavigation(2, 'Torna al brano') : back ? `<button class="text-button" type="button" data-back>${icon('arrow-left')} Torna alla modifica</button>` : ''}
    ${timingPreview ? '<h3>Scegli una versione</h3>' : ''}
    <form id="lyrics-search" autocomplete="off">
      <div class="lyrics-search-row">
        ${timingPreview ? '<label for="timing-query">Titolo, artista o album</label><label for="timing-source">Fonte dei tempi</label>' : ''}
        <input type="search" name="q" ${timingPreview ? 'id="timing-query"' : ''} required maxlength="2606" value="${escape(initial)}"
          aria-label="Titolo, artista o album" aria-describedby="lyrics-format" placeholder="Titolo, artista o album…">
        <select name="source" ${timingPreview ? 'id="timing-source"' : ''} aria-label="${timingPreview ? 'Fonte dei tempi' : 'Fonte del testo'}">${Object.entries(sources).map(([id, name]) =>
          `<option value="${id}">${name}</option>`).join('')}</select>
        <button type="submit" class="button primary">${icon('search')} <span></span></button>
      </div>
      <p id="lyrics-format"></p>
      ${timingPreview ? `<div data-extra></div>
        <p data-license hidden>Unison è disponibile per uso personale e altri usi ammessi dalla
          <a target="_blank" rel="noopener noreferrer" href="https://github.com/better-lyrics/unison/blob/master/LICENSE-DATA.md">licenza della comunità</a>.</p>` : ''}
      ${originId ? `<button type="button" class="text-button" data-origin-search>${icon('search')} Cerca la versione importata · ID ${escape(originId)}</button>` : ''}
      ${timingPreview && song.youtubeMusic ? `<button type="button" class="text-button" data-video-search hidden>${icon('search')} Cerca su Unison con l’ID del video associato</button>` : ''}
      ${timingPreview ? simpMusicFields(song, escape) : ''}
      <div class="search-feedback">
        <div class="lyrics-message" role="status"></div>
        <button type="button" class="text-button" data-stop aria-label="Annulla ricerca" hidden>${icon('x')} Annulla</button>
        <span class="lyrics-limit" role="status"></span>
      </div>
    </form>
    <div class="lyrics-history" role="group" aria-label="Ricerche precedenti"></div>
    ${timingPreview ? '<button type="button" class="text-button" data-words-only aria-pressed="false" hidden></button>' : ''}
    <div class="lyrics-results"></div>
    <p class="lyrics-hint">${timingPreview ? 'Il confronto usa il testo salvato. Testo e audio restano sul dispositivo.' : 'Verifica versione e crediti. Usa solo testi che puoi conservare, modificare e stampare. Mantieni le attribuzioni dovute.'}</p>
  </div><div class="lyrics-preview" hidden></div>`;
  const form = find('form'), field = form.elements.q, select = form.elements.source, submit = find('[type="submit"]');
  const paste = find('[data-simpmusic]'), lrc = form.elements.lrc, compare = paste?.querySelector('button');
  const stop = find('[data-stop]'), message = find('.lyrics-message');
  const byId = find('[data-origin-search]'), byVideo = find('[data-video-search]');
  const wordsOnly = find('[data-words-only]');
  const list = find('.lyrics-results'), preview = find('.lyrics-preview'), panel = find('.lyrics-search');
  const setSearchStatus = bindSearchStatus({ status: message, results: list, cancel: stop, field, submit });
  const wait = (source = select.value) => Math.ceil(((deadlines.get(service(source)) || 0) - Date.now()) / 1000);
  const extra = find('[data-extra]');
  let pax = '', additional = '', previousSource = select.value;
  const currentTerm = () => select.value === 'combined' ? JSON.stringify([field.value.trim(), pax, additional]) : field.value.trim();

  function extraFields() {
    if (!extra) return;
    find('[data-license]').hidden = !['combined', 'unison'].includes(select.value);
    extra.innerHTML = select.value === 'combined' ? `<details${pax || additional ? ' open' : ''}>
      <summary>Includi altre fonti</summary>
      <label>Paxsenix · ID o link del brano Apple Music
        <input name="pax" maxlength="2048" placeholder="Facoltativo" value="${escape(pax)}">
      </label>
      <label>Altro catalogo facoltativo<select name="additional">
        <option value="">Nessuno</option><option value="better-lyrics">Better Lyrics</option>
        <option value="qq">QQ Music</option><option value="kugou">KuGou</option>
      </select></label></details>` : '';
    if (form.elements.additional) form.elements.additional.value = additional;
  }

  function query(term) {
    const source = select.value;
    if (source === 'lrclib') return { source, q: term };
    // I dati dell’editor possono già contenere trattini nel titolo o nell’artista.
    const [title, artist, ...rest] = (term === structured || timingPreview && term === initial) && fields.title && fields.artist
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
    if (byVideo) {
      byVideo.hidden = select.value !== 'unison';
      byVideo.disabled = Boolean(request) || seconds > 0;
    }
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
    field.setAttribute('aria-label', select.value === 'paxsenix' ? 'ID o link del brano Apple Music' : 'Titolo, artista o album');
    if (timingPreview) {
      const label = find('[for="timing-query"]');
      label.hidden = local;
      label.textContent = field.getAttribute('aria-label');
    }
    if (select.value === 'combined') find('#lyrics-format').textContent = 'Titolo e artista su LRCLIB e Unison. Confronto locale.';
    if (select.value === 'unison') find('#lyrics-format').textContent = 'Usa «Titolo - Artista» per cercare fino a cinque versioni.';
    if (select.value === 'paxsenix') {
      field.placeholder = 'ID o link del brano Apple Music';
      find('#lyrics-format').textContent = 'Incolla il link di un brano da Apple Music o il suo ID numerico. A Paxsenix arriva solo l’ID.';
    }
    find('.lyrics-limit').textContent = seconds > 0 ? `Riprova tra ${seconds} s` : '';
    if (seconds > 0) timer = setTimeout(controls, 1000);
  }

  function cancel() {
    request?.abort();
    request = null;
    clearTimeout(timer);
  }

  function details(item, summary = true) {
    const { source, metadata, status, credits, externalId, timing } = item;
    const origin = sources[source] + (externalId ? ' · ' + escape(externalId) : '')
      + (originId && source === 'lrclib' && externalId === originId ? ' · Versione importata' : '');
    const sameSong = !summary && metadata.title === song.title && metadata.artist === song.artist;
    const title = escape(metadata.title || 'Titolo non confermato');
    const artist = escape(metadata.artist || 'Artista non confermato');
    return `<div class="lyrics-info">
      <span class="eyebrow">${origin}${timingPreview && status === 'available' ? '' : ' · ' + availability[status]}</span>
      ${sameSong ? '' : `<strong>${title}${timingPreview ? ' · ' + artist : ''}</strong>`}
      ${source === 'unison' && timing.origin.videoId === song.youtubeMusic?.id ? '<span>Video YouTube Music associato</span>' : ''}
      ${timingPreview ? '' : `<span>${artist}</span>`}
      <small>${escape(metadata.album || 'Album non confermato')} · ${metadata.duration === undefined ? 'Durata non confermata' : formatDuration(metadata.duration)}</small>
      ${timingCredits(timing?.origin, escape) || (credits ? `<small>Crediti della fonte · ${escape(credits)}</small>` : '')}
      ${summary && timingPreview && status === 'available' ? assessedSummary(item) : ''}
    </div>`;
  }

  function showResults(notice = '') {
    controls();
    const source = select.value, entry = history.get(source);
    const current = entry?.term === currentTerm();
    const count = entry?.results.length;
    const summary = !current ? '' : (count ? `${count} ${count === 1 ? 'risultato' : 'risultati'}` : 'Nessun risultato')
      + (source === 'combined' ? '' : ' su ' + sources[source]) + (entry.notice || '');
    find('.lyrics-history').innerHTML = [...history].filter(([key]) => key !== source || !current).map(([key, saved]) =>
      `<button class="text-button" type="button" data-history="${key}">${icon('history')} Rivedi ${sources[key]} (${saved.results.length})</button>`).join('');
    const withWords = item => Boolean(item.assessment?.coverage?.starts || item.assessment?.coverage?.fragments);
    if (wordsOnly) {
      const timed = current ? entry.results.filter(withWords).length : 0;
      wordsOnly.hidden = Boolean(request) || !timed || timed === count;
      wordsOnly.setAttribute('aria-pressed', String(Boolean(entry?.wordsOnly)));
      wordsOnly.textContent = entry?.wordsOnly ? 'Mostra tutte le versioni' : `Solo parole e frammenti (${timed})`;
    }
    list.innerHTML = !current || request ? '' : entry.results.map((item, index) =>
      `<article${entry.wordsOnly && !withWords(item) ? ' hidden' : ''}>${details(item)}${item.status === 'available' ?
        `<button type="button" class="button secondary${timingPreview ? '' : ' square-button'}" title="${timingPreview ? 'Confronta tempi' : 'Anteprima del testo'}" data-preview="${index}" aria-label="${timingPreview ? 'Confronta tempi' : 'Anteprima'} ${index + 1} · ${escape(item.metadata.title || sources[item.source])}">${timingPreview ? 'Confronta tempi ' + icon('chevron-right') : icon('eye')}</button>` : ''}</article>`).join('');
    refreshIcons(panel);
    list.scrollTop = 0;
    if (source === 'simpmusic') setSearchStatus(false, request ? 'Lettura dei tempi…' : notice);
    else setSearchStatus(request && sources[source], notice || summary);
  }

  function inputs(term) {
    const source = select.value;
    if (source === 'paxsenix') return [{ source, externalId: appleTrackId(term) }];
    const input = query(term);
    if (source !== 'combined' && source !== 'unison') return [input];
    const { title, artist } = input;
    const unison = { source: 'unison', title, artist };
    if (source === 'unison') return [unison];
    const requests = [{ source: 'lrclib', title, artist }, unison];
    if (pax) requests.push({ source: 'paxsenix', externalId: appleTrackId(pax) });
    if (additional) requests.push({ ...input, source: additional });
    return requests;
  }

  function reason(error) {
    return error.status === 401 ? 'Sessione scaduta. Accedi di nuovo.' :
      errors[error.code] || (error instanceof SyntaxError ? errors.LYRICS_INVALID : errors.LYRICS_UNAVAILABLE);
  }

  async function fetchSource(input, controller) {
    const { source } = input;
    if (wait(source) > 0) throw Object.assign(new Error(), { code: 'LYRICS_RATE' });
    try {
      const data = await api.request(timingPreview ? '/lyrics/timing' : '/lyrics/search', { method: 'POST', body: input, signal: controller.signal });
      if (data?.source !== source || !Array.isArray(data.results) || data.results.length > 20
        || (source === 'simpmusic' && data.results.length !== 1)
        || (input.externalId && (data.results.length !== 1 || data.results[0]?.externalId !== input.externalId))
        || (input.videoId && (data.results.length !== 1 || data.results[0]?.timing?.origin?.videoId !== input.videoId))
        || !data.results.every(item => validResult(item, source) && (!timingPreview || Array.isArray(item.timing?.lines)))) {
        throw new SyntaxError();
      }
      return data;
    } catch (error) {
      if (['LYRICS_RATE', 'LYRICS_BUSY'].includes(error.code)) deadlines.set(service(source), Date.now() + (error.retryAfter || 1) * 1000);
      throw error;
    }
  }

  async function search(event) {
    event.preventDefault();
    if (request || wait() > 0) return;
    const local = select.value === 'simpmusic';
    const lookup = event.currentTarget === byId || event.currentTarget === byVideo;
    const term = field.value.trim();
    if (!lookup && !local && !term) return showResults('Inserisci un titolo, un artista o un album.');
    const queries = event.currentTarget === byVideo ? [{ source: 'unison', videoId: song.youtubeMusic.id }]
      : lookup ? [{ source: 'lrclib', externalId: originId }]
      : local ? [{ source: 'simpmusic', lrc: lrc.value }] : inputs(term);
    if (queries.some(input => input.source === 'unison' && !input.artist && !input.videoId)) return showResults('Indica titolo e artista separati da un trattino con spazi.');
    if (queries.some(input => input.source === 'paxsenix' && !input.externalId)) return showResults('Controlla l’ID o il link del brano Apple Music.');
    const source = select.value;
    const controller = new AbortController();
    request = controller;
    showResults();
    try {
      const replies = await Promise.allSettled(queries.map(input => fetchSource(input, controller)));
      if (request !== controller) return;
      if (replies.length === 1 && replies[0].status === 'rejected') throw replies[0].reason;
      const items = [], notices = [];
      for (const [i, reply] of replies.entries()) {
        const label = sources[queries[i].source];
        if (reply.status === 'rejected') notices.push(label + ' · ' + reason(reply.reason));
        else {
          const { results, rejected } = reply.value;
          if (source === 'combined') notices.push(label + ' ' + results.length);
          if (rejected) notices.push(label + ' · versioni non valide escluse');
          items.push(...results);
        }
      }
      if (!local) {
        if (replies.every(reply => reply.status === 'rejected')) {
          request = null;
          showResults(notices.join(' · ') + (history.has(source) ? ' Restano disponibili i risultati precedenti.' : ''));
          return;
        }
        const context = { ...fields, album: albumHint, duration, originId, expected };
        const results = timingPreview ? rankTimings(items, context)
          : source === 'lrclib' && song ? rankLrclib(items, context) : items;
        if (results.length < items.length) notices.push('Duplicati esclusi · ' + (items.length - results.length));
        history.set(source, { term: currentTerm(), field: term, pax, additional, query: queries[0], results,
          notice: notices.length ? ' · ' + notices.join(' · ') : '' });
      }
      request = null;
      showResults();
      if (source === 'combined') {
        extra.querySelector('details').open = false;
        (list.querySelector('[data-preview]') || field).focus({ preventScroll: true });
        list.scrollIntoView({ block: 'nearest' });
      }
      if (lookup) (list.querySelector('button') || field).focus();
      if (local) openPreview(compare, items[0]);
    } catch (error) {
      if (request !== controller) return;
      request = null;
      if (local && ['LYRICS_QUERY', 'BODY_SIZE'].includes(error.code)) {
        showResults(error.code === 'BODY_SIZE' ? 'Testo troppo lungo. La richiesta supera 16 KiB.'
          : 'Controlla il formato LRC. Ogni verso deve iniziare con un tempo come [00:12.50].');
        lrc.focus();
        return;
      }
      showResults(reason(error) + (history.has(source) ? ' Restano disponibili i risultati precedenti.' : ''));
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
    if (timingPreview) root.closest('.modal-content').scrollTop = searchScroll;
    previewButton?.focus();
    previewButton = null;
  }

  let searchScroll = 0;
  const offsets = new WeakMap();
  function openPreview(button, item, lrc = false, started = false) {
    const entry = history.get(select.value);
    if (timingPreview && !panel.hidden) searchScroll = root.closest('.modal-content').scrollTop;
    previewButton = button;
    panel.hidden = true;
    preview.hidden = false;
    if (timingPreview) {
      const local = item.source === 'simpmusic';
      preview.innerHTML = timingNavigation(3, local ? 'Torna alla ricerca' : 'Torna ai risultati')
        + (local ? '<h3>SimpMusic · Tempi incollati</h3>' : details(item, false));
      function switchTo(next, alternate, selector) {
        const keep = disposePreview?.(true);
        openPreview(next.button, next.item, alternate, keep);
        preview.querySelector(selector)?.focus();
      }
      if (list.querySelectorAll('article:not([hidden]) [data-preview]').length > 1) {
        preview.insertAdjacentHTML('beforeend', `<label>Versione in ascolto<select data-version>
          ${entry.results.map((result, index) => result.status !== 'available' || list.children[index].hidden ? '' :
            `<option value="${index}" ${result === item ? 'selected' : ''}>${index + 1} · ${sources[result.source]} · ${escape(result.metadata.album || result.metadata.title || 'Versione')} ${escape(result.externalId || '')}</option>`).join('')}
        </select></label>`);
        preview.querySelector('[data-version]').onchange = event => {
          const index = event.target.value;
          switchTo({ item: entry.results[index], button: list.querySelector(`[data-preview="${index}"]`) }, false, '[data-version]');
        };
      }
      if (item.timing?.lrc) {
        preview.insertAdjacentHTML('beforeend', `<div class="timing-format">Tempi LRCLIB · ${lrc ? 'LRC' : 'Lyricsfile'}
          <button type="button" class="text-button" data-alternate>${icon('refresh-cw')} ${lrc ? 'Torna a Lyricsfile' : 'Confronta anche i tempi LRC'}</button></div>`);
        preview.querySelector('[data-alternate]').onclick = () => switchTo({ button, item }, !lrc, '[data-alternate]');
      }
      const selected = lrc ? { ...item, timing: item.timing.lrc } : item;
      disposePreview = timingPreview(selected, preview, closePreview, offsets.get(selected.timing), started);
      const offset = preview.querySelector('[data-offset]');
      offset?.addEventListener('input', () => offsets.set(selected.timing, offset.value));
      refreshIcons(preview);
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
        : '<p>Nel prossimo passaggio puoi correggere i dati. Per la cover cercheremo titolo e artista su Deezer e, se serve, su YouTube Music.</p>'}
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
  if (wordsOnly) wordsOnly.onclick = () => {
    const entry = history.get(select.value);
    entry.wordsOnly = !entry.wordsOnly;
    showResults();
  };
  if (byId) byId.onclick = search;
  if (byVideo) byVideo.onclick = search;
  form.oninput = event => {
    if (event.target === field) edited = true;
    if (event.target === select) {
      if (select.value === 'paxsenix') { field.value = pax; edited = false; }
      else if (!edited || previousSource === 'paxsenix') {
        field.value = ['lrclib', 'combined', 'unison'].includes(select.value) ? initial : structured;
        edited = false;
      }
      extraFields();
      previousSource = select.value;
    }
    if (event.target.name === 'pax' || event.target === field && select.value === 'paxsenix') pax = event.target.value.trim();
    if (event.target.name === 'additional') additional = event.target.value;
    cancel();
    showResults();
  };
  stop.onclick = () => { cancel(); showResults('Ricerca annullata.'); (select.value === 'simpmusic' ? compare : submit).focus(); };
  if (back) find('[data-back]').onclick = () => {
    if (request) { cancel(); showResults(); }
    back();
  };
  panel.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.preview) {
      const entry = history.get(select.value);
      const item = entry?.results[button.dataset.preview];
      if (!request && item?.status === 'available' && currentTerm() === entry.term) openPreview(button, item);
    }
    if (button.dataset.history) {
      cancel();
      select.value = button.dataset.history;
      previousSource = select.value;
      const saved = history.get(select.value);
      field.value = saved.field;
      pax = saved.pax;
      additional = saved.additional;
      extraFields();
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
