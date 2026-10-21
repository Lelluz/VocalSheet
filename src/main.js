import './style.css';
import { icon, refreshIcons } from './icons.js';
import { createInitialState } from './data.js';
import { STORAGE_KEY, isWorkspace, normalizeWorkspace, moveSong, parsePageRange, formatDuration } from './model.js';
import { PAPER, paginateSong } from './pagination.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = prefix => `${prefix}-${crypto.randomUUID()}`;
const safeCover = url => /^https:\/\//.test(url || '') || /^\/covers\/[a-z]+\.svg$/.test(url || '') ? url : '/covers/fallback.svg';
const API = (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '');
let startupError = '';
let state;
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  const parsed = saved ? JSON.parse(saved) : null;
  if (saved && !isWorkspace(parsed)) throw new Error('Dati locali non validi');
  state = parsed ? normalizeWorkspace(parsed) : createInitialState();
} catch {
  state = createInitialState();
  startupError = 'Non è stato possibile leggere i dati locali. I dati esistenti non verranno sovrascritti: esporta una copia prima di continuare.';
}
let persistenceBlocked = Boolean(startupError);
let view = 'setlist';
let currentPage = 0;
let pages = [];
let selectedTab = 'preview';
let stageMode = false;
let sidebarOpen = false;
let searchTerm = '';
let apiConfigured = false;
let toastTimer;
let dragFrom = null;
let isExporting = false;
let modalCleanup = null;
const measureCanvas = document.createElement('canvas');
const measureContext = measureCanvas.getContext('2d');
const setlist = () => state.setlists.find(s => s.id === state.activeSetId);
const songById = id => state.songs.find(s => s.id === id);
const setSongs = () => (setlist()?.songIds || []).map(songById).filter(Boolean);
const selectedSong = () => songById(state.selectedSongId);
const textFont = () => state.settings.font === 'serif' ? 'Georgia' : '"DM Sans", sans-serif';

function toast(message, type = 'success') {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.innerHTML = `${icon(type === 'error' ? 'info' : 'circle-check')}<span>${escape(message)}</span>`;
  el.className = `visible ${type}`;
  refreshIcons();
  toastTimer = setTimeout(() => { el.className = ''; }, 4200);
}

function persist() {
  if (persistenceBlocked) return toast('Salvataggio sospeso: esporta un backup dalle impostazioni e ripristina i dati.', 'error');
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const status = $('#save-status');
    if (status) status.innerHTML = `${icon('check-check')} Tutte le modifiche salvate`;
    refreshIcons();
  } catch { toast('Memoria locale non disponibile o piena. Esporta un backup dalle impostazioni.', 'error'); }
}

function recalculatePages() {
  pages = setSongs().flatMap(song => paginateSong(song, state.settings, (text, bold) => {
    measureContext.font = `${bold ? '700' : '400'} ${state.settings.fontSize}px ${textFont()}`;
    return measureContext.measureText(text).width;
  }));
  currentPage = Math.max(0, Math.min(currentPage, pages.length - 1));
  if (pages[currentPage]?.songId !== state.selectedSongId) {
    const selectedIndex = pages.findIndex(page => page.songId === state.selectedSongId);
    if (selectedIndex >= 0) currentPage = selectedIndex;
    else state.selectedSongId = pages[currentPage]?.songId || null;
  }
}

const cover = (song, cls = '') => `<img class="cover ${cls}" src="${escape(safeCover(song.cover))}" alt="Copertina di ${escape(song.album || song.title)}" loading="lazy" />`;

function render() {
  resizeObserver?.disconnect();
  recalculatePages();
  const current = setlist();
  const songs = setSongs();
  const totalDuration = songs.reduce((sum, song) => sum + (Number(song.duration) || 0), 0);
  document.body.classList.toggle('stage-mode', stageMode);
  $('#app').innerHTML = `
    <aside class="sidebar ${sidebarOpen ? 'is-open' : ''}" aria-label="Navigazione principale">
      <a class="brand" href="#" data-action="home" aria-label="VocalSheet, pagina iniziale"><span class="brand-mark">${icon('audio-lines')}</span><span>Vocal<span class="brand-light">Sheet</span><small>YOUR MUSIC. IN ORDER.</small></span></a>
      <div class="workspace-label"><span class="workspace-avatar">A</span><span>Il mio spazio<small>Workspace personale</small></span><span class="local-pill">LOCALE</span></div>
      <div class="nav-section-label">WORKSPACE</div>
      <button class="nav-item ${view === 'setlist' ? 'active' : ''}" data-action="view-setlist">${icon('list-music')}<span>Le mie scalette</span><span class="nav-count">${state.setlists.length}</span></button>
      <button class="nav-item ${view === 'library' ? 'active' : ''}" data-action="view-library">${icon('library')}<span>Libreria brani</span><span class="nav-count">${state.songs.length}</span></button>
      <div class="nav-section-label setlist-label"><span>LE TUE SCALETTE</span><button class="icon-button" data-action="new-setlist" title="Nuova scaletta">${icon('plus')}</button></div>
      <div class="setlist-navigation">${state.setlists.map(s => `<button class="setlist-nav ${s.id === state.activeSetId && view === 'setlist' ? 'selected' : ''}" data-action="select-setlist" data-id="${escape(s.id)}"><span class="setlist-dot"></span><span>${escape(s.name)}</span><small>${s.songIds.length}</small></button>`).join('')}</div>
      <button class="new-setlist-button" data-action="new-setlist">${icon('plus')} Nuova scaletta</button>
      <div class="sidebar-bottom"><div class="stage-promo"><div class="stage-promo-icon">${icon('mic-2')}<span>PRONTO PER IL LIVE?</span></div><strong>La tua musica.<br>Il tuo momento.</strong><p>Ogni brano al posto giusto,<br>prima di salire sul palco.</p><button data-action="stage">Apri modalità palco ${icon('arrow-up-right')}</button></div>
      <button class="nav-item settings-nav" data-action="settings">${icon('settings-2')}<span>Impostazioni</span></button>
      <div class="local-status"><span></span> Salvato su questo dispositivo</div></div>
    </aside>
    <div class="sidebar-backdrop ${sidebarOpen ? 'visible' : ''}" data-action="toggle-sidebar"></div>
    <main class="main">
      <header class="topbar"><div class="breadcrumb"><button class="icon-button mobile-menu" data-action="toggle-sidebar" title="Apri navigazione">${icon('menu')}</button><span>Il mio spazio</span>${icon('chevron-right')}<strong>${view === 'library' ? 'Libreria brani' : 'Le mie scalette'}</strong></div><div class="topbar-right"><span class="private-label">${icon('monitor')} Il tuo studio, ovunque</span><button class="help-button" data-action="help" title="Guida a VocalSheet">${icon('circle-help')}</button><button class="avatar" data-action="settings" title="Impostazioni personali">A</button></div></header>
      <div class="page-content">
      ${view === 'library' ? renderLibrary() : `
        <div class="page-heading"><div><div class="eyebrow">LA TUA PROSSIMA BELLA SERATA</div><div class="title-row"><h1>${escape(current?.name || 'La tua prossima scaletta')}</h1>${current ? `<button class="icon-button title-menu" data-action="setlist-menu" title="Gestisci scaletta">${icon('more-horizontal')}</button>` : ''}</div><p>${escape(current?.description || 'Un palco, una voce. Tutto comincia dal primo brano.')}</p></div><div class="heading-actions"><button class="button secondary" data-action="print" ${!pages.length ? 'disabled' : ''}>${icon('printer')}<span>Stampa</span></button><button class="button primary" data-action="export" ${!pages.length ? 'disabled' : ''}>${icon('file-down')} Esporta PDF ${icon('chevron-down', 'small-icon')}</button></div></div>
        <div class="setlist-meta"><span>${icon('music-2')}<strong>${songs.length}</strong> brani</span><span>${icon('clock-3')}<strong>${Math.floor(totalDuration / 60)}</strong> min ${totalDuration % 60 ? `${totalDuration % 60} sec` : ''}</span><span class="meta-divider"></span><button data-action="edit-setlist">${icon('calendar-days')} ${current?.date ? escape(new Intl.DateTimeFormat('it', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(current.date + 'T12:00:00'))) : 'Aggiungi data'}</button><button class="venue" data-action="edit-setlist">${icon('map-pin')} ${escape(current?.venue || 'Aggiungi luogo')}</button><span id="save-status">${icon('check-check')} ${persistenceBlocked ? 'Salvataggio sospeso' : 'Tutte le modifiche salvate'}</span></div>
        <div class="workspace-tabs"><div role="tablist" aria-label="Visualizzazione"><button class="workspace-tab ${selectedTab === 'preview' ? 'active' : ''}" role="tab" aria-selected="${selectedTab === 'preview'}" data-action="tab-preview">${icon('layout-template')} Scaletta e anteprima</button><button class="workspace-tab ${selectedTab === 'reader' ? 'active' : ''}" role="tab" aria-selected="${selectedTab === 'reader'}" data-action="tab-reader">${icon('book-open')} Solo lettura</button></div><button class="subtle-button" data-action="stage">${icon('maximize-2')} Modalità palco</button></div>
        <div class="studio-layout ${selectedTab === 'reader' ? 'reader-layout' : ''}">
          <section class="songs-panel" aria-label="Brani nella scaletta"><div class="panel-title"><h2>I tuoi brani <span>${songs.length}</span></h2><button class="icon-button" data-action="add-song" title="Aggiungi un brano">${icon('plus')}</button></div><div class="song-search">${icon('search')}<input id="setlist-search" placeholder="Cerca nella scaletta…" aria-label="Cerca nella scaletta" value="${escape(searchTerm)}" /><kbd>⌘ K</kbd></div><div class="song-list" id="song-list">${renderSongList()}</div><button class="add-song-button" data-action="add-song">${icon('plus')} Aggiungi un brano</button><div class="reorder-hint">${icon('grip-vertical')} Trascina i brani per cambiare l’ordine</div><div class="setlist-summary"><div><span>LA TUA SCALETTA, IN NUMERI</span><strong>${String(songs.length).padStart(2, '0')} <small>brani</small><span class="summary-divider">/</span>${Math.floor(totalDuration / 60)}<small> min di musica</small></strong></div><div class="mini-wave">${[14, 23, 34, 20, 42, 29, 49, 33, 21, 37, 26, 14].map(h => `<i style="height:${h}px"></i>`).join('')}</div></div></section>
          <section class="preview-panel" aria-label="Anteprima del foglio A4"><div class="preview-toolbar"><div class="preview-toolbar-label">${icon('file-down')}<strong>Anteprima A4</strong><span class="live-dot"></span></div><div class="preview-toolbar-actions"><span>210 × 297 mm</span><button class="icon-button" data-action="layout" title="Impostazioni di impaginazione">${icon('sliders-horizontal')}</button><button class="icon-button" data-action="reader" title="Ingrandisci anteprima">${icon('maximize-2')}</button></div></div>${selectedSong()?.source === 'musixmatch' ? `<div class="lyrics-attribution"><span>${icon('info')} ${selectedSong().partial ? 'Testo parziale' : 'Testo fornito'} da Musixmatch</span><button data-action="edit-song" data-id="${escape(state.selectedSongId)}">Modifica testo ${icon('pencil')}</button></div>` : ''}<div class="preview-canvas"><div class="paper-holder" id="paper-holder"></div></div><div class="preview-footer"><div class="page-navigation"><button class="icon-button" data-action="prev-page" title="Pagina precedente" ${currentPage <= 0 ? 'disabled' : ''}>${icon('chevron-left')}</button><span>Pagina <strong>${pages.length ? currentPage + 1 : 0}</strong> di ${pages.length}</span><button class="icon-button" data-action="next-page" title="Pagina successiva" ${currentPage >= pages.length - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button></div><button class="paper-size" data-action="layout">A4 verticale ${icon('chevron-down')}</button><div class="zoom-info">${icon('check')} Pronto per la stampa</div></div></section>
        </div><div class="workspace-footer"><span>${icon('info')} Più spazio alla musica. Al resto pensiamo noi.</span><span>Creato con cura, per chi canta. <span class="footer-note">♪</span></span></div>`}
      </div>
    </main>
    ${stageMode ? `<div class="stage-controls"><span>${icon('mic-2')} Modalità palco</span><button class="button secondary" data-action="prev-page" ${currentPage <= 0 ? 'disabled' : ''}>${icon('chevron-left')} Precedente</button><strong>${currentPage + 1} / ${pages.length}</strong><button class="button secondary" data-action="next-page" ${currentPage >= pages.length - 1 ? 'disabled' : ''}>Successiva ${icon('chevron-right')}</button><button class="button primary" data-action="stage">${icon('minimize-2')} Esci <kbd>Esc</kbd></button></div>` : ''}`;
  if (view === 'setlist') renderPaper();
  refreshIcons();
  attachDragAndDrop();
  $$('.cover').forEach(img => img.addEventListener('error', () => { img.src = '/covers/fallback.svg'; }, { once: true }));
}

function renderSongList() {
  const songs = setSongs();
  const filtered = songs.filter(s => `${s.title} ${s.artist}`.toLowerCase().includes(searchTerm.toLowerCase()));
  if (!filtered.length) return `<div class="empty-list">${icon('music-2')}<h3>${songs.length ? 'Nessun brano trovato' : 'Il primo brano ti aspetta'}</h3><p>${songs.length ? 'Prova con un altro titolo o artista.' : 'Aggiungi dalla libreria o scrivi un brano tuo.'}</p></div>`;
  return filtered.map(song => {
    const index = songs.indexOf(song);
    const count = pages.filter(p => p.songId === song.id).length;
    return `<article class="song-card ${song.id === state.selectedSongId ? 'selected' : ''}" draggable="true" data-song-id="${escape(song.id)}"><button class="drag-handle" title="Riordina con i pulsanti nel menu brano" tabindex="-1">${icon('grip-vertical')}</button><span class="song-number">${String(index + 1).padStart(2, '0')}</span><button class="song-card-main" data-action="select-song" data-id="${escape(song.id)}">${cover(song)}<span class="song-info"><strong>${escape(song.title)}</strong><span>${escape(song.artist)}</span><small><span>${escape(song.key || '—')}</span><span>·</span>${song.duration ? formatDuration(song.duration) : '—'}<span>·</span>${count} ${count === 1 ? 'pagina' : 'pagine'}</small></span></button><button class="song-more icon-button" data-action="song-menu" data-id="${escape(song.id)}" title="Opzioni per ${escape(song.title)}">${song.id === state.selectedSongId ? icon('more-horizontal') : icon('more-horizontal')}</button></article>`;
  }).join('');
}

function renderLibrary() {
  const songs = state.songs.filter(s => `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(searchTerm.toLowerCase()));
  return `<div class="page-heading"><div><div class="eyebrow">LE CANZONI CHE TI ACCOMPAGNANO</div><h1>Libreria brani</h1><p>Tutte le tue canzoni, pronte per la prossima scaletta.</p></div><button class="button primary" data-action="new-song">${icon('plus')} Crea un brano</button></div><div class="library-tools"><div class="song-search">${icon('search')}<input id="library-search" placeholder="Cerca per titolo, artista o album…" aria-label="Cerca nella libreria" value="${escape(searchTerm)}" /></div><button class="button secondary" data-action="add-song">${icon('search')} Cerca su Musixmatch</button></div><div class="library-grid">${songs.map(song => `<article class="library-card">${cover(song)}<div class="library-song-info"><span class="eyebrow">${escape(song.album || 'BRANO PERSONALE')}</span><h2>${escape(song.title)}</h2><p>${escape(song.artist)}</p><div class="library-card-meta"><span>${escape(song.key || '—')}</span><span>${song.duration ? formatDuration(song.duration) : 'Durata libera'}</span></div></div><div class="library-card-actions"><button class="button secondary" data-action="edit-song" data-id="${escape(song.id)}">${icon('pencil')} Modifica</button><button class="icon-button" data-action="add-library-song" data-id="${escape(song.id)}" title="Aggiungi ${escape(song.title)} alla scaletta">${icon('plus')}</button><button class="icon-button" data-action="delete-library-song" data-id="${escape(song.id)}" title="Elimina dalla libreria">${icon('trash-2')}</button></div></article>`).join('') || `<div class="empty-list">${icon('search')}<h3>Nessun brano trovato</h3><p>Cambia ricerca o crea il tuo primo brano.</p></div>`}</div><p class="library-footnote">${icon('info')} I brani dimostrativi e i loro testi sono originali. Puoi modificarli o aggiungere la tua musica.</p>`;
}

function paperHTML(page, index, total) {
  const song = songById(page.songId);
  return `<article class="paper ${state.settings.font === 'serif' ? 'serif-paper' : ''}" style="--lyric-size:${state.settings.fontSize}px;--lyric-line:${page.lineHeight}px" aria-label="${escape(song.title)}, pagina ${index + 1}"><div class="paper-topline"><span>VOCALSHEET <span>/</span> ${escape(setlist()?.name)}</span><span>${String(setSongs().findIndex(s => s.id === song.id) + 1).padStart(2, '0')}</span></div><header class="paper-header"><div><h2>${escape(song.title)}</h2><p>${escape(song.artist)}${page.continuation ? `<span class="continuation"> · continua ${page.continuation + 1}</span>` : ''}</p><div class="paper-tags"><span>TONALITÀ <strong>${escape(song.key || '—')}</strong></span>${song.bpm ? `<span>BPM <strong>${escape(song.bpm)}</strong></span>` : ''}${song.duration ? `<span>${escape(formatDuration(song.duration))}</span>` : ''}</div></div>${cover(song, 'paper-cover')}</header><div class="paper-rule"></div><div class="paper-lyrics" style="grid-template-columns:repeat(${state.settings.columns},1fr)">${page.columns.map(col => `<div class="lyric-column">${col.map(line => `<div class="lyric-line ${line.label ? 'section-heading' : ''}">${line.label ? escape(line.text.slice(1, -1)) : escape(line.text) || '&nbsp;'}</div>`).join('')}</div>`).join('')}</div>${!song.lyrics ? `<div class="missing-lyrics">Il testo è ancora da scrivere.<br><button data-action="edit-song" data-id="${escape(song.id)}">Aggiungi il testo ${icon('arrow-up-right')}</button></div>` : ''}<div class="paper-footnote">${song.source === 'musixmatch' ? escape(song.copyright || 'Lyrics powered by Musixmatch') : state.settings.showNotes ? escape(song.notes || '') : ''}</div><footer class="paper-footer"><span>${escape(setlist()?.name)} <span>·</span> ${escape(song.album || 'La tua musica')}</span><span>${String(index + 1).padStart(2, '0')} <span>/ ${String(total).padStart(2, '0')}</span></span></footer></article>`;
}

let resizeObserver;
function renderPaper() {
  resizeObserver?.disconnect();
  const holder = $('#paper-holder');
  if (!holder) return;
  holder.innerHTML = pages.length ? paperHTML(pages[currentPage], currentPage, pages.length) : `<div class="paper-empty">${icon('book-open')}<h3>La musica prende forma qui</h3><p>Aggiungi il primo brano per vedere<br>la tua anteprima A4.</p><button class="button primary" data-action="add-song">${icon('plus')} Aggiungi un brano</button></div>`;
  if (pages.length) {
    const title = $('.paper-header h2', holder);
    let titleSize = 34;
    measureContext.font = `700 ${titleSize}px Manrope, sans-serif`;
    while (measureContext.measureText(title.textContent).width > 530 && titleSize > 16) {
      titleSize--; measureContext.font = `700 ${titleSize}px Manrope, sans-serif`;
    }
    title.style.fontSize = `${titleSize}px`;
    const resize = () => {
      const available = holder.parentElement.clientWidth - (window.innerWidth < 600 ? 24 : 64);
      const scale = Math.min(available / PAPER.width, stageMode ? 1.2 : selectedTab === 'reader' ? .86 : .69);
      holder.style.width = `${PAPER.width * scale}px`;
      holder.style.height = `${PAPER.height * scale}px`;
      $('.paper', holder).style.transform = `scale(${scale})`;
    };
    resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(holder.parentElement);
    resize();
  } else { holder.style.width = '100%'; holder.style.height = '570px'; }
}

function attachDragAndDrop() {
  $$('.song-card').forEach(el => {
    el.addEventListener('dragstart', event => {
      dragFrom = el.dataset.songId;
      event.dataTransfer.setData('text/plain', dragFrom);
      event.dataTransfer.effectAllowed = 'move';
      requestAnimationFrame(() => el.classList.add('dragging'));
    });
    el.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('dragend', () => { dragFrom = null; $$('.song-card').forEach(card => card.classList.remove('dragging', 'drag-over')); });
    el.addEventListener('drop', event => {
      event.preventDefault();
      const ids = setlist().songIds;
      const from = ids.indexOf(dragFrom);
      const to = ids.indexOf(el.dataset.songId);
      if (from >= 0 && to >= 0 && from !== to) { setlist().songIds = moveSong(ids, from, to); persist(); render(); toast('Ordine dei brani aggiornato'); }
    });
  });
}

function selectSong(id) {
  state.selectedSongId = id;
  const index = pages.findIndex(p => p.songId === id);
  currentPage = Math.max(0, index);
  persist(); render();
}

function changePage(direction) {
  currentPage = Math.max(0, Math.min(pages.length - 1, currentPage + direction));
  if (pages[currentPage]) state.selectedSongId = pages[currentPage].songId;
  persist(); render();
}

function openModal(title, subtitle, content, options = {}) {
  closeModal();
  const previousFocus = document.activeElement;
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><section class="modal ${options.wide ? 'wide-modal' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><span class="eyebrow">VOCALSHEET STUDIO</span><h2 id="modal-title">${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div><button class="icon-button close-modal" data-action="close-modal" title="Chiudi finestra">${icon('x')}</button></header><div class="modal-content">${content}</div></section></div>`;
  document.body.classList.add('modal-open');
  refreshIcons();
  const keydown = event => {
    if (event.key === 'Escape') closeModal();
    if (event.key === 'Tab') {
      const focusable = $$('button:not([disabled]), input:not([disabled]), textarea, select, a[href]', $('#modal-root')).filter(el => el.offsetParent !== null);
      const first = focusable[0]; const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  };
  document.addEventListener('keydown', keydown);
  modalCleanup = () => { document.removeEventListener('keydown', keydown); previousFocus?.isConnected && previousFocus.focus(); };
  requestAnimationFrame(() => { const focusTarget = $('input, textarea, select', $('#modal-root')) || $('.close-modal'); focusTarget?.focus(); });
}

function closeModal() {
  modalCleanup?.(); modalCleanup = null;
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
}

function setlistEditor(isNew = false) {
  const current = isNew ? {} : setlist();
  if (!current) return setlistEditor(true);
  openModal(isNew ? 'Una nuova scaletta' : 'I dettagli della serata', 'Dai un nome alla tua prossima performance.', `<form id="setlist-form"><label>Nome della scaletta<input name="name" required maxlength="90" placeholder="Ad esempio, Unplugged al tramonto" value="${escape(current.name || '')}" /></label><label>Una breve descrizione<input name="description" maxlength="180" placeholder="L’atmosfera, in poche parole" value="${escape(current.description || '')}" /></label><div class="form-row"><label>Data del live<input type="date" name="date" value="${escape(current.date || '')}" /></label><label>Luogo<input name="venue" maxlength="100" placeholder="Dove suonerai?" value="${escape(current.venue || '')}" /></label></div><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button class="button primary" type="submit">${icon(isNew ? 'plus' : 'check')} ${isNew ? 'Crea scaletta' : 'Salva modifiche'}</button></div></form>`);
  $('#setlist-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.target));
    if (!form.name.trim()) return toast('Scegli un nome per la scaletta.', 'error');
    form.name = form.name.trim();
    if (isNew) { const s = { id: uid('set'), ...form, songIds: [] }; state.setlists.push(s); state.activeSetId = s.id; state.selectedSongId = null; }
    else Object.assign(current, form);
    currentPage = 0; view = 'setlist'; searchTerm = ''; persist(); closeModal(); render(); toast(isNew ? 'La tua nuova scaletta è pronta' : 'Dettagli aggiornati');
  });
}

function confirmDialog(title, text, onConfirm, label = 'Elimina') {
  openModal(title, text, `<div class="confirm-illustration">${icon('trash-2')}</div><div class="modal-actions"><button class="button secondary" data-action="close-modal">Annulla</button><button class="button danger" id="confirm-action">${icon('trash-2')} ${escape(label)}</button></div>`);
  $('#confirm-action').addEventListener('click', () => { closeModal(); onConfirm(); });
}

function setlistMenu() {
  const current = setlist(); if (!current) return;
  openModal('La tua scaletta', current.name, `<div class="action-list"><button data-action="edit-setlist">${icon('pencil')}<span>Modifica dettagli<small>Nome, descrizione, data e luogo</small></span>${icon('chevron-right')}</button><button data-action="duplicate-setlist">${icon('copy')}<span>Duplica scaletta<small>Parti dalla stessa selezione di brani</small></span>${icon('chevron-right')}</button><button class="danger-text" data-action="delete-setlist">${icon('trash-2')}<span>Elimina scaletta<small>I brani resteranno nella tua libreria</small></span>${icon('chevron-right')}</button></div>`);
}

function songMenu(id) {
  const song = songById(id); if (!song) return;
  const index = setlist().songIds.indexOf(id);
  openModal(song.title, song.artist, `<div class="action-list"><button data-action="edit-song" data-id="${escape(id)}">${icon('pencil')}<span>Modifica brano<small>Testo, tonalità e note per il live</small></span>${icon('chevron-right')}</button><button data-action="move-up" data-id="${escape(id)}" ${index === 0 ? 'disabled' : ''}>${icon('arrow-up')}<span>Sposta verso l’alto</span></button><button data-action="move-down" data-id="${escape(id)}" ${index === setlist().songIds.length - 1 ? 'disabled' : ''}>${icon('arrow-down')}<span>Sposta verso il basso</span></button><button class="danger-text" data-action="remove-song" data-id="${escape(id)}">${icon('trash-2')}<span>Rimuovi dalla scaletta<small>Il brano rimarrà nella libreria</small></span></button></div>`);
}

function songEditor(id, addToSet = false) {
  const song = songById(id);
  openModal(song ? 'Ogni parola, al posto giusto.' : 'La tua prossima canzone', song ? 'Le modifiche si applicano al brano in tutte le scalette.' : 'Aggiungi un testo tuo o che hai il diritto di utilizzare.', `<form id="song-form"><div class="form-row"><label>Titolo<input name="title" required maxlength="140" value="${escape(song?.title || '')}" placeholder="Il titolo del brano" /></label><label>Artista<input name="artist" required maxlength="100" value="${escape(song?.artist || '')}" placeholder="Nome dell’artista" /></label></div><div class="form-row three-fields"><label>Tonalità<input name="key" maxlength="20" value="${escape(song?.key || '')}" placeholder="Es. Re min" /></label><label>BPM<input type="number" name="bpm" min="20" max="400" value="${escape(song?.bpm || '')}" placeholder="92" /></label><label>Durata (min:sec)<input name="duration" pattern="[0-9]{1,3}:[0-5][0-9]" value="${song?.duration ? formatDuration(song.duration) : ''}" placeholder="3:45" /></label></div><label>Album<input name="album" maxlength="140" value="${escape(song?.album || '')}" placeholder="Nome dell’album (facoltativo)" /></label>${song?.source === 'musixmatch' ? `<div class="info-box">${icon('info')}<span>Musixmatch può fornire solo una parte del testo. La disponibilità dipende dalla licenza e dal piano API. L’attribuzione viene mantenuta.</span></div>` : ''}<label>Testo del brano <span class="field-hint">Usa [STROFA], [RITORNELLO] o [BRIDGE] per indicare le sezioni.</span><textarea name="lyrics" rows="12" maxlength="200000" placeholder="[STROFA 1]&#10;La prima riga della tua canzone…">${escape(song?.lyrics || '')}</textarea></label><label>Note per il live<input name="notes" maxlength="130" value="${escape(song?.notes || '')}" placeholder="Es. Intro chitarra · 4 battute" /></label><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button type="submit" class="button primary">${icon('check')} ${song ? 'Salva modifiche' : 'Crea brano'}</button></div></form>`, { wide: true });
  $('#song-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.target));
    if (!form.title.trim() || !form.artist.trim()) return toast('Inserisci titolo e artista.', 'error');
    form.title = form.title.trim(); form.artist = form.artist.trim();
    const parts = form.duration.split(':').map(Number);
    form.duration = form.duration ? parts[0] * 60 + parts[1] : 0;
    if (song) Object.assign(song, form);
    else {
      const newSong = { id: uid('song'), cover: '/covers/fallback.svg', source: 'custom', ...form };
      state.songs.push(newSong);
      if (addToSet && setlist()) { setlist().songIds.push(newSong.id); state.selectedSongId = newSong.id; }
    }
    persist(); closeModal(); render(); toast(song ? 'Brano aggiornato. Sei pronto a cantare.' : 'Il tuo brano è nella libreria');
  });
}

async function apiFetch(path) {
  const response = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(15000) });
  const type = response.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new Error('Musixmatch non è configurato su questa versione. Puoi usare la libreria o creare un brano.');
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Richiesta non riuscita. Riprova.');
  return data;
}

function addSongModal() {
  if (!setlist() && view === 'setlist') return setlistEditor(true);
  openModal('Aggiungi la prossima emozione.', 'Cerca nella tua libreria o scopri un brano su Musixmatch.', `<div class="modal-tabs" role="tablist" aria-label="Origine del brano"><button class="active" data-source="library" role="tab" aria-selected="true">${icon('library')} La tua libreria</button><button data-source="musixmatch" role="tab" aria-selected="false">${icon('search')} Musixmatch</button></div><div id="add-song-content"></div><div class="create-song-prompt"><span>La tua canzone non c’è ancora?</span><button class="text-button" data-action="new-song-for-set">Scrivila tu ${icon('arrow-up-right')}</button></div>`, { wide: true });
  function showLocal() {
    $('#add-song-content').innerHTML = `<div class="song-search modal-search">${icon('search')}<input id="add-local-search" placeholder="Titolo, artista o album…" aria-label="Cerca brani da aggiungere" /></div><div class="add-results" id="add-results"></div>`;
    const renderResults = () => {
      const query = $('#add-local-search').value.toLowerCase();
      $('#add-results').innerHTML = state.songs.filter(s => `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(query)).map(song => resultHTML(song)).join('') || '<div class="empty-list"><p>Nessun risultato. Prova un’altra ricerca o crea un brano.</p></div>';
      refreshIcons();
    };
    $('#add-local-search').addEventListener('input', renderResults); renderResults(); refreshIcons();
  }
  function showMusixmatch() {
    $('#add-song-content').innerHTML = `<form id="musixmatch-search"><div class="form-row"><label>Titolo del brano<input name="title" placeholder="Cerca un titolo…" maxlength="200" /></label><label>Artista<input name="artist" placeholder="Cerca un artista…" maxlength="200" /></label></div><button type="submit" class="button primary">${icon('search')} Cerca brani</button></form><div class="api-notice">${icon('info')}<span>${apiConfigured ? 'Ricerca collegata a Musixmatch. I testi disponibili possono essere parziali.' : 'Per la ricerca online, configura MUSIXMATCH_API_KEY sul server. La tua libreria funziona anche offline.'}</span></div><div class="add-results" id="add-results"><div class="search-empty">${icon('audio-lines')}<p>La prossima canzone è a una ricerca di distanza.</p><small>Lyrics powered by Musixmatch</small></div></div>`;
    refreshIcons();
    $('#musixmatch-search').addEventListener('submit', async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.target));
      if (!data.title.trim() && !data.artist.trim()) return toast('Inserisci almeno un titolo o un artista.', 'error');
      const button = $('button[type="submit"]', event.target);
      button.disabled = true; button.innerHTML = `${icon('loader-circle', 'spinning')} Ricerca in corso…`; refreshIcons();
      const resultEl = $('#add-results');
      try {
        const result = await apiFetch('/search?' + new URLSearchParams(data));
        if (!resultEl.isConnected) return;
        const unique = [...new Map(result.tracks.map(s => [s.id, s])).values()];
        musixmatchResults = unique;
        resultEl.innerHTML = unique.map(resultHTML).join('') || '<div class="empty-list"><p>Nessun risultato. Prova con un altro titolo o artista.</p></div>';
      } catch (error) { if (resultEl.isConnected) resultEl.innerHTML = `<div class="inline-error" role="alert">${icon('info')}${escape(error.message)}</div>`; }
      finally { if (button.isConnected) { button.disabled = false; button.innerHTML = `${icon('search')} Cerca brani`; refreshIcons(); } }
    });
  }
  $$('.modal-tabs button').forEach(button => button.addEventListener('click', () => {
    $$('.modal-tabs button').forEach(b => { b.classList.toggle('active', b === button); b.setAttribute('aria-selected', b === button); });
    button.dataset.source === 'library' ? showLocal() : showMusixmatch();
  }));
  showLocal();
}

let musixmatchResults = [];
function resultHTML(song) {
  const added = setlist()?.songIds.includes(song.id);
  return `<article class="search-result">${cover(song)}<div><strong>${escape(song.title)}</strong><span>${escape(song.artist)}</span><small>${escape(song.album || 'Album non disponibile')}</small></div><button class="button ${added ? 'added-button' : 'secondary'}" data-action="add-result" data-id="${escape(song.id)}" ${added ? 'disabled' : ''}>${icon(added ? 'check' : 'plus')}<span>${added ? 'Aggiunto' : setlist() ? 'Aggiungi' : 'Salva in libreria'}</span></button></article>`;
}

async function addResult(id, button) {
  let song = songById(id);
  if (setlist()?.songIds.includes(id)) return;
  let lyricError = '';
  if (!song) {
    const result = musixmatchResults.find(s => s.id === id); if (!result) return;
    button.disabled = true; button.innerHTML = `${icon('loader-circle', 'spinning')} Aggiungo…`; refreshIcons();
    song = { ...result };
    try { Object.assign(song, await apiFetch(`/lyrics/${song.trackId}`)); }
    catch (error) { lyricError = error.message; }
    state.songs.push(song);
  }
  if (setlist()) { setlist().songIds.push(id); state.selectedSongId = id; }
  persist(); render();
  if (button.isConnected) { button.disabled = true; button.className = 'button added-button'; button.innerHTML = `${icon('check')} Aggiunto`; refreshIcons(); }
  toast(lyricError ? `Brano aggiunto senza testo. ${lyricError}` : `${song.title}: ${setlist() ? 'aggiunto alla scaletta' : 'salvato nella libreria'}`, lyricError ? 'error' : 'success');
}

function layoutModal() {
  openModal('Una pagina fatta per te.', 'Regola la leggibilità. La paginazione si aggiorna automaticamente.', `<form id="layout-form"><div class="form-row"><label>Dimensione del testo<select name="fontSize">${[12,14,15,16,17,18,20,22,24].map(n => `<option value="${n}" ${state.settings.fontSize === n ? 'selected' : ''}>${n} px${n === 17 ? ' · Consigliata' : ''}</option>`).join('')}</select></label><label>Carattere<select name="font"><option value="sans" ${state.settings.font === 'sans' ? 'selected' : ''}>DM Sans · Essenziale</option><option value="serif" ${state.settings.font === 'serif' ? 'selected' : ''}>Georgia · Classico</option></select></label></div><label>Colonne<div class="column-options"><label><input type="radio" name="columns" value="1" ${state.settings.columns === 1 ? 'checked' : ''} />${icon('align-left')} Una colonna</label><label><input type="radio" name="columns" value="2" ${state.settings.columns === 2 ? 'checked' : ''} />${icon('columns-2')} Due colonne</label></div></label><label class="checkbox-label"><input type="checkbox" name="showNotes" ${state.settings.showNotes ? 'checked' : ''} /> Mostra le note per il live sul foglio</label><div class="info-box">${icon('info')}<span>Formato A4 verticale, con margini ampi. I brani lunghi continuano automaticamente sul foglio successivo.</span></div><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button type="submit" class="button primary">${icon('check')} Applica impaginazione</button></div></form>`);
  $('#layout-form').addEventListener('submit', event => {
    event.preventDefault(); const data = new FormData(event.target);
    state.settings = { fontSize: Number(data.get('fontSize')), font: data.get('font'), columns: Number(data.get('columns')), showNotes: data.has('showNotes') };
    persist(); closeModal(); render(); toast('Impaginazione aggiornata');
  });
}

function exportModal(print = false) {
  if (!pages.length) return;
  openModal(print ? 'La tua musica, su carta.' : 'Pronta per salire sul palco.', `${pages.length} ${pages.length === 1 ? 'pagina A4' : 'pagine A4'} · ${setlist().name}`, `<form id="export-form"><div class="export-preview">${icon(print ? 'printer' : 'file-down')}<div><strong>${escape(setlist().name)}.pdf</strong><span>Formato A4 · impaginazione ottimizzata</span></div><span class="file-badge">PDF</span></div><div class="export-options"><label><input type="radio" name="scope" value="all" checked /><span><strong>Intera scaletta</strong><small>Tutti i brani, nell’ordine che hai scelto · ${pages.length} pagine</small></span></label><label><input type="radio" name="scope" value="current" /><span><strong>Pagina corrente</strong><small>La pagina ${currentPage + 1} visibile nell’anteprima</small></span></label><label><input type="radio" name="scope" value="range" /><span><strong>Un intervallo di pagine</strong><small>Solo quelle che ti servono</small></span></label></div><label id="range-label" hidden>Pagine da ${print ? 'stampare' : 'esportare'}<input name="range" placeholder="Ad esempio: 1-3, 5" /><small>Puoi combinare intervalli e pagine singole.</small></label><div id="export-error" class="form-error" role="alert"></div><div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annulla</button><button class="button primary" id="export-submit" type="submit">${icon(print ? 'printer' : 'download')} ${print ? 'Apri stampa' : 'Scarica PDF'}</button></div></form>`);
  $$('input[name="scope"]').forEach(input => input.addEventListener('change', () => { const range = $('input[name="scope"]:checked').value === 'range'; $('#range-label').hidden = !range; $('input[name="range"]').required = range; }));
  $('#export-form').addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.target);
    let indices;
    try { indices = data.get('scope') === 'all' ? pages.map((_, i) => i) : data.get('scope') === 'current' ? [currentPage] : parsePageRange(data.get('range'), pages.length); }
    catch (error) { $('#export-error').textContent = error.message; return; }
    if (print) {
      $('#print-root').innerHTML = indices.map(index => paperHTML(pages[index], index, pages.length)).join('');
      closeModal();
      await Promise.all($$('#print-root img').map(img => img.decode().catch(() => {})));
      window.print();
    } else {
      const button = $('#export-submit'); button.disabled = true; button.innerHTML = `${icon('loader-circle', 'spinning')} Preparazione PDF…`; refreshIcons();
      try { await exportPDF(indices); closeModal(); toast('PDF scaricato. Buona musica!'); }
      catch { if ($('#export-error')) $('#export-error').textContent = 'Non è stato possibile generare il PDF. Riprova o usa Stampa → Salva come PDF.'; }
      finally { if (button.isConnected) { button.disabled = false; button.innerHTML = `${icon('download')} Scarica PDF`; refreshIcons(); } }
    }
  });
}

async function exportPDF(indices) {
  if (isExporting) return;
  isExporting = true;
  try {
    await document.fonts.ready;
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    doc.setProperties({ title: setlist().name, subject: 'Scaletta musicale', creator: 'VocalSheet' });
    for (let offset = 0; offset < indices.length; offset++) {
      if (offset) doc.addPage('a4', 'portrait');
      const pageIndex = indices[offset];
      const canvas = await drawPage(pages[pageIndex], pageIndex, pages.length);
      doc.addImage(canvas.toDataURL('image/jpeg', .96), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    doc.save(`${setlist().name.replace(/[<>:"/\\|?*]/g, '-')}.pdf`);
  } finally { isExporting = false; }
}

async function drawPage(page, index, total) {
  const canvas = document.createElement('canvas');
  canvas.width = PAPER.width * 2; canvas.height = PAPER.height * 2;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PAPER.width, PAPER.height);
  const song = songById(page.songId);
  const text = (value, x, y, size, color = '#25352f', weight = 400, family = '"DM Sans", sans-serif') => { ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${family}`; ctx.fillText(value, x, y); };
  text(`VOCALSHEET  /  ${setlist().name.toUpperCase()}`, 62, 48, 10, '#8d958e', 600);
  text(String(setSongs().findIndex(s => s.id === song.id) + 1).padStart(2, '0'), 713, 48, 11, '#8d958e');
  // Fit unusually long titles without clipping into the album cover.
  let size = 34;
  do { ctx.font = `700 ${size}px Manrope, sans-serif`; if (ctx.measureText(song.title).width <= 530 || size <= 16) break; size--; } while (size > 16);
  text(song.title, 62, 115, size, '#233c33', 700, 'Manrope, sans-serif');
  text(`${song.artist}${page.continuation ? ` · continua ${page.continuation + 1}` : ''}`, 63, 147, 17, '#788078');
  text(`TONALITÀ  ${song.key || '—'}${song.bpm ? `     BPM  ${song.bpm}` : ''}${song.duration ? `     ${formatDuration(song.duration)}` : ''}`, 63, 184, 11, '#62736a', 500);
  try {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.src = safeCover(song.cover);
    await Promise.race([img.decode(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))]);
    // Validate CORS on a scratch canvas before touching the PDF canvas.
    const scratch = document.createElement('canvas'); scratch.width = 2; scratch.height = 2;
    scratch.getContext('2d').drawImage(img, 0, 0, 2, 2); scratch.toDataURL();
    ctx.save(); ctx.beginPath(); ctx.roundRect(644, 85, 88, 88, 3); ctx.clip(); ctx.drawImage(img, 644, 85, 88, 88); ctx.restore();
  } catch { ctx.fillStyle = '#e5eee8'; ctx.fillRect(644, 85, 88, 88); text('♪', 672, 140, 36, '#73897b'); }
  ctx.strokeStyle = '#e3e6df'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(62, 214); ctx.lineTo(732, 214); ctx.stroke();
  const colWidth = (670 - PAPER.gap * (state.settings.columns - 1)) / state.settings.columns;
  page.columns.forEach((column, col) => column.forEach((line, row) => {
    text(line.label ? line.text.slice(1, -1) : line.text, 62 + col * (colWidth + PAPER.gap), PAPER.bodyTop + row * page.lineHeight + state.settings.fontSize,
      line.label ? state.settings.fontSize * .68 : state.settings.fontSize, line.label ? '#496e5b' : '#39433d', line.label ? 700 : 400, textFont());
  }));
  const note = song.source === 'musixmatch' ? song.copyright || 'Lyrics powered by Musixmatch' : state.settings.showNotes ? song.notes : '';
  if (note) text(note.slice(0, 130), 62, 1045, 10, '#8c938c');
  ctx.beginPath(); ctx.moveTo(62, 1060); ctx.lineTo(732, 1060); ctx.stroke();
  text(`${setlist().name}  ·  ${song.album || 'La tua musica'}`.slice(0, 100), 62, 1084, 10, '#8c938c');
  text(`${String(index + 1).padStart(2, '0')}  / ${String(total).padStart(2, '0')}`, 694, 1084, 10, '#62736a');
  return canvas;
}

function backup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = `VocalSheet-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Backup esportato');
}

function settingsModal() {
  openModal('Il tuo piccolo studio.', 'Musica e scalette restano sul tuo dispositivo.', `<div class="settings-section"><h3>${icon('monitor')} Dati e salvataggio</h3><p>Le modifiche vengono salvate automaticamente in questo browser. Esporta un backup per trasferirle su un altro dispositivo.</p><div class="settings-buttons"><button class="button secondary" data-action="backup">${icon('download')} Esporta backup</button><button class="button secondary" data-action="import">${icon('upload')} Importa backup</button></div></div><div class="settings-section"><h3>${icon('audio-lines')} Musixmatch</h3><span class="connection-badge ${apiConfigured ? 'connected' : ''}"><span></span>${apiConfigured ? 'Server configurato' : 'Configurazione richiesta'}</span><p>Configura <code>MUSIXMATCH_API_KEY</code> nel file <code>.env</code> sul server, quindi riavvialo. La chiave non viene salvata nel browser.</p><p class="muted">I testi possono essere parziali in base alla licenza Musixmatch. Puoi sempre aggiungere i tuoi testi manualmente.</p><a class="text-button" href="https://developer.musixmatch.com/" target="_blank" rel="noopener noreferrer">Portale sviluppatori ${icon('external-link')}</a></div><div class="settings-section"><h3>${icon('sliders-horizontal')} Leggibilità e impaginazione</h3><p>Scegli carattere, dimensione e numero di colonne per tutti i tuoi fogli.</p><button class="button secondary" data-action="layout">Personalizza i fogli A4 ${icon('arrow-up-right')}</button></div><input type="file" id="import-file" accept="application/json,.json" hidden />`);
  $('#import-file').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    if (file.size > 20 * 1024 * 1024) return toast('Il backup supera il limite di 20 MB.', 'error');
    try {
      const imported = JSON.parse(await file.text());
      if (!isWorkspace(imported)) throw new Error('Formato non valido');
      openModal('Ripristina il tuo studio', `Il backup contiene ${imported.setlists.length} scalette e ${imported.songs.length} brani. Sostituirà i dati attuali di questo browser.`, `<div class="info-box">${icon('info')}<span>Prima di procedere puoi esportare una copia dei dati attuali.</span></div><div class="modal-actions"><button class="button secondary" data-action="backup">${icon('download')} Backup attuale</button><button class="button primary" id="confirm-import">${icon('upload')} Ripristina dati</button></div>`);
      $('#confirm-import').addEventListener('click', () => { state = normalizeWorkspace(imported); persistenceBlocked = false; state.selectedSongId = setlist()?.songIds[0] || null; currentPage = 0; searchTerm = ''; view = 'setlist'; persist(); closeModal(); render(); toast('Il tuo studio è stato ripristinato'); });
    } catch { toast('Questo file non è un backup VocalSheet valido. I tuoi dati sono al sicuro.', 'error'); }
  });
}

const actions = {
  home: () => { view = 'setlist'; searchTerm = ''; render(); },
  'view-setlist': () => { view = 'setlist'; searchTerm = ''; sidebarOpen = false; render(); },
  'view-library': () => { view = 'library'; searchTerm = ''; sidebarOpen = false; render(); },
  'toggle-sidebar': () => { sidebarOpen = !sidebarOpen; render(); },
  'select-setlist': el => { state.activeSetId = el.dataset.id; state.selectedSongId = setlist()?.songIds[0] || null; currentPage = 0; view = 'setlist'; sidebarOpen = false; searchTerm = ''; persist(); render(); },
  'new-setlist': () => setlistEditor(true),
  'edit-setlist': () => setlistEditor(),
  'setlist-menu': setlistMenu,
  'duplicate-setlist': () => { const original = setlist(); const copy = { ...structuredClone(original), id: uid('set'), name: `${original.name} (copia)` }; state.setlists.push(copy); state.activeSetId = copy.id; currentPage = 0; persist(); closeModal(); render(); toast('Scaletta duplicata'); },
  'delete-setlist': () => { const current = setlist(); confirmDialog('Eliminare questa scaletta?', `“${current.name}” verrà eliminata. I suoi brani resteranno nella libreria.`, () => { state.setlists = state.setlists.filter(s => s.id !== current.id); state.activeSetId = state.setlists[0]?.id || null; state.selectedSongId = setlist()?.songIds[0] || null; currentPage = 0; persist(); render(); toast('Scaletta eliminata'); }); },
  'select-song': el => selectSong(el.dataset.id),
  'song-menu': el => songMenu(el.dataset.id),
  'edit-song': el => songEditor(el.dataset.id),
  'remove-song': el => { const current = setlist(); current.songIds = current.songIds.filter(id => id !== el.dataset.id); if (state.selectedSongId === el.dataset.id) state.selectedSongId = current.songIds[0] || null; currentPage = Math.max(0, pages.findIndex(p => p.songId === state.selectedSongId)); persist(); closeModal(); render(); toast('Brano rimosso dalla scaletta'); },
  'move-up': el => reorder(el.dataset.id, -1),
  'move-down': el => reorder(el.dataset.id, 1),
  'add-song': addSongModal,
  'new-song': () => songEditor(),
  'new-song-for-set': () => songEditor(null, true),
  'add-result': el => addResult(el.dataset.id, el),
  'add-library-song': el => { if (!setlist()) return setlistEditor(true); if (setlist().songIds.includes(el.dataset.id)) return toast('Questo brano è già nella scaletta'); setlist().songIds.push(el.dataset.id); persist(); render(); toast(`Aggiunto a “${setlist().name}”`); },
  'delete-library-song': el => { const song = songById(el.dataset.id); confirmDialog('Eliminare il brano dalla libreria?', `“${song.title}” verrà rimosso anche da tutte le scalette che lo contengono.`, () => { state.songs = state.songs.filter(s => s.id !== song.id); state.setlists.forEach(s => { s.songIds = s.songIds.filter(id => id !== song.id); }); persist(); render(); toast('Brano eliminato dalla libreria'); }); },
  'prev-page': () => changePage(-1),
  'next-page': () => changePage(1),
  'tab-preview': () => { selectedTab = 'preview'; render(); },
  'tab-reader': () => { selectedTab = 'reader'; render(); },
  reader: () => { selectedTab = selectedTab === 'reader' ? 'preview' : 'reader'; render(); },
  layout: layoutModal,
  stage: () => { if (!pages.length) return toast('Aggiungi un brano alla scaletta per aprire il palco.', 'error'); stageMode = !stageMode; selectedTab = stageMode ? 'reader' : 'preview'; view = 'setlist'; render(); },
  export: () => exportModal(),
  print: () => exportModal(true),
  settings: settingsModal,
  backup,
  import: () => $('#import-file')?.click(),
  'close-modal': closeModal,
  help: () => openModal('Più musica, meno pensieri.', 'Un piccolo studio per preparare grandi serate.', `<div class="help-steps"><div><span>01</span><section><h3>Crea la tua scaletta</h3><p>Una per ogni live. Aggiungi data, luogo e tutti i brani che vuoi.</p></section></div><div><span>02</span><section><h3>Trova il tuo ordine</h3><p>Aggiungi i brani dalla libreria, da Musixmatch o scrivili tu. Trascinali per riordinarli.</p></section></div><div><span>03</span><section><h3>Porta le parole sul palco</h3><p>Personalizza i fogli A4, esporta un PDF o apri la modalità palco. Usa le frecce per cambiare pagina.</p></section></div></div><div class="info-box">${icon('info')}<span>Le tue scalette sono salvate solo in questo browser. Nelle impostazioni puoi esportare e ripristinare un backup.</span></div>`),
};

function reorder(id, delta) {
  const index = setlist().songIds.indexOf(id); setlist().songIds = moveSong(setlist().songIds, index, index + delta); persist(); closeModal(); render(); toast('Ordine aggiornato');
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (target && !target.disabled) { event.preventDefault(); actions[target.dataset.action]?.(target); }
  if (event.target.classList.contains('modal-backdrop')) closeModal();
});
document.addEventListener('input', event => {
  if (event.target.id === 'setlist-search') { searchTerm = event.target.value; $('#song-list').innerHTML = renderSongList(); refreshIcons(); attachDragAndDrop(); }
  if (event.target.id === 'library-search') {
    const start = event.target.selectionStart; searchTerm = event.target.value; render(); const input = $('#library-search'); input.focus(); input.setSelectionRange(start, start);
  }
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('#setlist-search, #library-search')?.focus(); }
  if (document.body.classList.contains('modal-open') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if (event.key === 'Escape' && stageMode) { stageMode = false; selectedTab = 'preview'; render(); }
  if ((stageMode || selectedTab === 'reader') && ['ArrowRight', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); changePage(1); }
  if ((stageMode || selectedTab === 'reader') && ['ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); changePage(-1); }
});
window.addEventListener('afterprint', () => { $('#print-root').innerHTML = ''; });
document.addEventListener('error', event => { if (event.target instanceof HTMLImageElement && !event.target.src.endsWith('/covers/fallback.svg')) event.target.src = '/covers/fallback.svg'; }, true);
window.addEventListener('storage', event => { if (event.key === STORAGE_KEY) toast('I dati sono cambiati in un’altra scheda. Ricarica per visualizzare l’ultima versione.', 'error'); });

render();
if (startupError) toast(startupError, 'error');
else { try { if (!localStorage.getItem(STORAGE_KEY)) persist(); } catch { toast('Salvataggio locale non disponibile. Usa un backup per conservare i dati.', 'error'); } }
document.fonts.ready.then(() => render());
apiFetch('/status').then(data => { apiConfigured = data.configured; }).catch(() => {});
