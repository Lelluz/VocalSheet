import './style.css';
import { coverHTML, coverUrl, failCover } from './cover.js';
import { icon, refreshIcons } from './icons.js';
import { lyricsSearch, lyricsSources } from './lyrics-search.js';
import { createInitialState } from './data.js';
import { localSong } from './model.js';
import { isDatabaseBackup, COVER_LIMIT, BACKUP_LIMIT, newSongId, moveSong, parsePageRange, formatDuration, songDuration, musixmatchSongLocation, musixmatchSongUpdate, pitchOffset, isPitchSemitones, normalizeLayout, liveNote } from './model.js';
import { PAPER, paginateSong } from './pagination.js';
import { PaperViewport } from './paper-viewport.js';
import { extensionRequest } from './musixmatch-client.js';
import { ApiClient, WorkspaceSaver } from './api-client.js';
import { AudioPlayer } from './audio-player.js';
import { audioEditorHTML, bindAudioEditor } from './audio-editor.js';
import { RecoverableAudioCompanion } from './audio-jobs-client.js';
import { audioCompanionSettingsHTML, bindAudioCompanionSettings } from './audio-companion-settings.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = prefix => `${prefix}-${crypto.randomUUID()}`;
const api = new ApiClient();
const audioPlayer = new AudioPlayer(document);
const audioCompanion = new RecoverableAudioCompanion();
const paperViewport = new PaperViewport();
api.onUnauthorized = () => { audioPlayer.reset(); void audioCompanion.forget(); };
window.addEventListener('pagehide', () => { void audioCompanion.forget(); });
let activeAudioEditor = null;
let activeAudioSongId = null;
let activeAudioSetlistId = null;
let audioPanelTrigger = null;
const audioPanelRoot = document.createElement('div');
audioPanelRoot.id = 'audio-panel-root'; document.body.append(audioPanelRoot);
audioPlayer.onClose = id => $(`[data-action="play-song"][data-id="${id}"]`)?.focus();
let songDraft = null;
let disposeSearch = null;
let savingSong = false;
let setlistItemDraft = null;
let state = createInitialState();
const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
const isDarkTheme = () => state.settings.theme === 'dark' || state.settings.theme !== 'light' && Boolean(systemTheme?.matches);

function themeButton() {
  const dark = isDarkTheme();
  return `<button class="icon-button theme-toggle" data-action="toggle-theme" aria-label="Tema scuro" aria-pressed="${Boolean(dark)}" title="${dark ? 'Passa al tema chiaro' : 'Passa al tema scuro'}">${icon(dark ? 'sun' : 'moon')}</button>`;
}

function applyTheme() {
  document.documentElement.dataset.theme = isDarkTheme() ? 'dark' : 'light';
  const button = $('[data-action="toggle-theme"]');
  if (button) {
    const dark = isDarkTheme();
    button.setAttribute('aria-pressed', String(Boolean(dark)));
    button.title = dark ? 'Passa al tema chiaro' : 'Passa al tema scuro';
    button.innerHTML = icon(dark ? 'sun' : 'moon');
    refreshIcons();
  }
}

async function setTheme(theme) {
  state.settings.theme = theme;
  applyTheme();
  await persist();
}

systemTheme?.addEventListener('change', applyTheme);
let user = null;
let saver = null;
let pendingSaves = 0;
let saveError = null;
let saveSequence = 0;
let cachedAttachments = [];
const downloadUrls = new Set();
let sessionGeneration = 0;
let view = 'setlist';
let currentPage = 0;
let pages = [];
let selectedTab = 'preview';
let stageMode = false;
let sidebarOpen = false;
let audioNotificationsOpen = false;
let searchTerm = '';
let adminAccounts = [];
let adminQuery = '';
let adminStatus = 'all';
let adminRole = 'all';
let adminPage = 0;
let adminLoading = false;
let adminError = '';
let adminRequest = 0;
const ADMIN_PAGE_SIZE = 20;
let setlistsQuery = '';
let setlistsSort = 'name-asc';
let setlistsPage = 0;
const SETLISTS_PAGE_SIZE = 20;
let musixmatchConnection = { installed: false, tabOpen: false };
let connectionCheck;
let toastTimer;
let dragFrom = null;
let isExporting = false;
let modalCleanup = null;
let committingMusixmatch = false;
const measureCanvas = document.createElement('canvas');
const measureContext = measureCanvas.getContext('2d');
const setlist = () => state.setlists.find(s => s.id === state.activeSetId);
const songById = id => state.songs.find(s => s.id === id);
const setSongs = () => (setlist()?.songIds || []).map(songById).filter(Boolean);
const selectedSong = () => songById(state.selectedSongId);
const pageLayout = () => setlist()?.layout || normalizeLayout();
const textFont = () => pageLayout().font === 'serif' ? 'Georgia' : '"DM Sans", sans-serif';

function toast(message, type = 'success') {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.innerHTML = `${icon(type === 'error' ? 'info' : 'circle-check')}<span>${escape(message)}</span>`;
  el.className = `visible ${type}`;
  refreshIcons();
  toastTimer = setTimeout(() => { el.className = ''; }, 4200);
}

function saveLabel() {
  return saveError ? 'Salvataggio non riuscito' : pendingSaves ? 'Salvataggio in corso…' : '';
}

function paintSaveStatus() {
  const status = $('#save-status');
  if (status) { status.textContent = saveLabel(); status.hidden = !status.textContent; }
  const banner = $('#save-banner');
  if (banner) banner.innerHTML = saveError ? `<span role="alert">${escape(saveError.message)}</span><button data-action="retry-save">Riprova</button><button data-action="emergency">Copia di emergenza</button><button data-action="reload-workspace">Ricarica studio</button>${saveError.code?.startsWith('COVER_') ? '<button data-action="without-cover">Salva senza cover</button>' : ''}` : '';
  let feedback = $('#modal-save-feedback');
  if (saveError && $('.modal-content') && !feedback) {
    feedback = document.createElement('div'); feedback.id = 'modal-save-feedback'; feedback.className = 'save-banner';
    $('.modal-content').append(feedback);
  }
  if (feedback) { if (saveError) feedback.innerHTML = banner?.innerHTML || escape(saveError.message); else feedback.remove(); }
}

function paintAudioJobs() {
  const root = $('#audio-notifications-list');
  if (!root) return;
  const jobs = audioCompanion.jobs.filter(job => job.state === 'ready');
  const label = jobs.length === 1 ? '1 base pronta da salvare' : `${jobs.length} basi pronte da salvare`;
  const trigger = $('[data-action="toggle-audio-notifications"]');
  trigger.setAttribute('aria-label', `Notifiche audio: ${label}`);
  trigger.title = `Notifiche audio · ${label}`;
  const badge = $('.audio-notifications-badge', trigger);
  badge.textContent = jobs.length;
  badge.hidden = !jobs.length;
  $('#audio-notifications-summary').textContent = jobs.length ? label : 'Le basi pronte da salvare compariranno qui.';
  const html = jobs.length ? jobs.map(job => `<li><button class="audio-notification" data-action="open-audio-job" data-id="${escape(job.id)}">${cover(songById(job.source.songId) || { title: job.source.title }, 'audio-notification-cover')}<span class="audio-notification-copy"><strong>${escape(job.source.title)}</strong><span>${escape(job.source.artist)}</span><small>Base pronta · Apri per salvare</small></span>${icon('chevron-right')}</button></li>`).join('') : `<li class="audio-notifications-empty">${icon('circle-check')}<strong>Nessuna base da salvare</strong><span>Quando una base è pronta, la ritrovi qui.</span></li>`;
  // Polling must not replace the focused notification or reset the list's scroll.
  if (root.dataset.content !== html) {
    const focusedJob = root.contains(document.activeElement) ? document.activeElement.closest('[data-id]')?.dataset.id : null;
    const scrollTop = root.scrollTop;
    root.innerHTML = html;
    root.dataset.content = html;
    refreshIcons();
    root.scrollTop = scrollTop;
    if (focusedJob) (Array.from(root.querySelectorAll('button')).find(button => button.dataset.id === focusedJob) || $('#audio-notifications-title')).focus({ preventScroll: true });
  }
  audioCompanion.reconcileSongs(state.songs);
}

function audioNotificationsHTML() {
  return `<div class="audio-notifications"><button class="icon-button audio-notifications-toggle" data-action="toggle-audio-notifications" aria-label="Notifiche audio" aria-expanded="${audioNotificationsOpen}" aria-controls="audio-notifications-panel">${icon('bell')}<span class="audio-notifications-badge" hidden aria-hidden="true"></span></button><section id="audio-notifications-panel" class="audio-notifications-panel" aria-labelledby="audio-notifications-title" ${audioNotificationsOpen ? '' : 'hidden'}><header><div><h2 id="audio-notifications-title" tabindex="-1">Notifiche audio</h2><p id="audio-notifications-summary" role="status"></p></div><button class="icon-button" data-action="close-audio-notifications" aria-label="Chiudi notifiche">${icon('x')}</button></header><ul id="audio-notifications-list"></ul></section></div>`;
}

function closeAudioNotifications(restoreFocus = false) {
  audioNotificationsOpen = false;
  const panel = $('#audio-notifications-panel');
  if (panel) panel.hidden = true;
  const trigger = $('[data-action="toggle-audio-notifications"]');
  trigger?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger?.focus();
}

function toggleAudioNotifications() {
  if (audioNotificationsOpen) return closeAudioNotifications(true);
  audioNotificationsOpen = true;
  paintAudioJobs();
  $('#audio-notifications-panel').hidden = false;
  $('[data-action="toggle-audio-notifications"]').setAttribute('aria-expanded', 'true');
  ($('#audio-notifications-list button') || $('#audio-notifications-title')).focus();
}
audioCompanion.onJobs = paintAudioJobs;
audioCompanion.onReady = job => toast(`Base per «${job.source.title}» pronta da ascoltare e salvare.`);

async function persist() {
  if (!user || !saver) return false;
  if (saveError && [400, 413].includes(saveError.status)) { saver.error = null; saveError = null; }
  const generation = sessionGeneration;
  const sequence = ++saveSequence;
  pendingSaves++;
  paintSaveStatus();
  try {
    const saved = await saver.save(state);
    if (generation !== sessionGeneration) return false;
    if (sequence === saveSequence) state = saved;
    else for (const song of state.songs) {
      const confirmed = saved.songs.find(item => item.id === song.id);
      if (confirmed?.cover?.startsWith('/api/covers/')) song.cover = confirmed.cover;
    }
    saveError = null;
    // Cache image bytes for an emergency copy, including while the server is offline later.
    api.request('/backup?metadata=1').then(backup => { if (generation === sessionGeneration) cachedAttachments = backup.attachments; }).catch(() => {});
    return true;
  } catch (error) {
    if (generation !== sessionGeneration) return false;
    saveError = error;
    toast(error.message, 'error');
    return false;
  } finally {
    if (generation === sessionGeneration) { pendingSaves--; paintSaveStatus(); }
  }
}

function recalculatePages() {
  pages = setSongs().flatMap(song => paginateSong(song, pageLayout(), (text, bold) => {
    measureContext.font = `${bold ? '700' : '400'} ${pageLayout().fontSize}px ${textFont()}`;
    return measureContext.measureText(text).width;
  }));
  currentPage = Math.max(0, Math.min(currentPage, pages.length - 1));
  if (pages[currentPage]?.songId !== state.selectedSongId) {
    const selectedIndex = pages.findIndex(page => page.songId === state.selectedSongId);
    if (selectedIndex >= 0) currentPage = selectedIndex;
    else state.selectedSongId = pages[currentPage]?.songId || null;
  }
}

const cover = (song, cls = '') => coverHTML(song, cls, escape);

function render() {
  const scrollPositions = new Map($$('[data-scroll-region]').map(element => [element.dataset.scrollRegion, [element.scrollLeft, element.scrollTop]]));
  paperViewport.disconnect();
  const previousViewKey = $('.page-content')?.dataset.viewKey;
  const previousPageKey = $('#paper-holder')?.dataset.pageKey;
  resizeObserver?.disconnect();
  applyTheme();
  if (!user || user.mustChangePassword) return renderAccess();
  const current = setlist();
  if (view === 'setlist' && !current) view = 'setlists';
  if (view === 'setlist') recalculatePages();
  audioCompanion.reconcileSongs(state.songs);
  audioPlayer.refresh(state.songs, state.setlists, saver?.confirmed.setlists || state.setlists);
  paintSetlistItemSettings();
  if (activeAudioSongId && !songById(activeAudioSongId)) closeAudioPanel(false);
  if (activeAudioSongId) {
    $('#audio-panel-title').textContent = songById(activeAudioSongId).title;
    $('.audio-panel-header p').textContent = songById(activeAudioSongId).artist;
    activeAudioEditor?.refresh();
  }
  const shortcuts = state.setlists.slice(0, 5);
  if (current && !shortcuts.includes(current)) shortcuts[shortcuts.length - 1] = current;
  const songs = setSongs();
  const totalDuration = Math.round(songs.reduce((sum, song) => sum + songDuration(song), 0));
  document.body.classList.toggle('stage-mode', stageMode);
  $('#app').innerHTML = `
    <aside id="workspace-navigation" class="sidebar ${sidebarOpen ? 'is-open' : ''}" aria-label="Navigazione principale">
      <a class="brand" href="#" data-action="home" aria-label="VocalSheet, pagina iniziale"><span class="brand-mark">${icon('audio-lines')}</span><span>Vocal<span class="brand-light">Sheet</span><small>YOUR MUSIC. IN ORDER.</small></span></a>
      <div class="nav-section-label">WORKSPACE</div>
      <button class="nav-item ${['setlist', 'setlists'].includes(view) ? 'active' : ''}" data-action="view-setlist">${icon('list-music')}<span>Le mie scalette</span><span class="nav-count">${state.setlists.length}</span></button>
      <button class="nav-item ${view === 'library' ? 'active' : ''}" data-action="view-library">${icon('library')}<span>Libreria brani</span><span class="nav-count">${state.songs.length}</span></button>
      <div class="nav-section-label setlist-label"><span>LE TUE SCALETTE</span><button class="icon-button" data-action="new-setlist" title="Nuova scaletta">${icon('plus')}</button></div>
      <div class="setlist-navigation">${shortcuts.map(s => `<button class="setlist-nav ${s.id === state.activeSetId && view === 'setlist' ? 'selected' : ''}" data-action="select-setlist" data-id="${escape(s.id)}"><span class="setlist-dot"></span><span>${escape(s.name)}</span><small>${s.songIds.length}</small></button>`).join('')}</div>
      ${state.setlists.length > 5 ? '<button class="new-setlist-button" data-action="view-setlist">Tutte le scalette</button>' : ''}
      <button class="new-setlist-button" data-action="new-setlist">${icon('plus')} Nuova scaletta</button>
      <div class="sidebar-bottom">
      ${user.role === 'admin' ? `<button class="nav-item ${view === 'admin' ? 'active' : ''}" data-action="admin-users" ${view === 'admin' ? 'aria-current="page"' : ''}>${icon('settings-2')}<span>Amministrazione</span></button>` : ''}<button class="nav-item" data-action="logout">Esci</button><button class="nav-item settings-nav" data-action="settings">${icon('settings-2')}<span>Impostazioni</span></button>
      </div>
    </aside>
    <div class="sidebar-backdrop ${sidebarOpen ? 'visible' : ''}" data-action="toggle-sidebar"></div>
    <main class="main">
      <header class="topbar"><div class="topbar-context"><button class="icon-button mobile-menu" data-action="toggle-sidebar" title="Apri navigazione">${icon('menu')}</button><nav class="breadcrumbs" aria-label="Percorso di navigazione">${view === 'admin' ? '<span>Amministrazione</span>' + icon('chevron-right') + '<strong aria-current="page">Utenti</strong>' : view === 'library' ? '<strong aria-current="page">Libreria brani</strong>' : view === 'setlist' ? `<button data-action="view-setlist">Le mie scalette</button>${icon('chevron-right')}<strong aria-current="page" title="${escape(current.name)}">${escape(current.name)}</strong>` : '<strong aria-current="page">Le mie scalette</strong>'}</nav></div><div class="topbar-right">${audioNotificationsHTML()}${themeButton()}<button class="avatar" data-action="settings" aria-label="${escape(user.name)}, impostazioni personali" title="${escape(user.name)} · Impostazioni personali">${escape(user.name.trim().charAt(0).toLocaleUpperCase('it'))}</button></div></header>
      <div id="save-banner" class="save-banner"></div><div class="page-content" data-view="${view}">
      ${view === 'admin' ? renderAdmin() : view === 'library' ? renderLibrary() : view === 'setlists' ? renderSetlists() : `
        <div class="page-heading"><div><div class="title-row"><h1>${escape(current?.name || 'La tua prossima scaletta')}</h1>${current ? `<button class="icon-button title-menu" data-action="setlist-menu" title="Gestisci scaletta">${icon('more-horizontal')}</button>` : ''}</div>${current?.description?.trim() ? `<p class="setlist-description">${escape(current.description)}</p>` : ''}</div><div class="heading-actions"><button class="button secondary" data-action="print" ${!pages.length ? 'disabled' : ''}>${icon('printer')}<span>Stampa</span></button><button class="button primary" data-action="export" ${!pages.length ? 'disabled' : ''}>${icon('file-down')} Esporta PDF ${icon('chevron-down', 'small-icon')}</button></div></div>
        <div class="studio-layout ${selectedTab === 'reader' ? 'reader-layout' : ''}">
          <div class="setlist-meta"><span>${icon('music-2')}<strong>${songs.length}</strong> brani</span><span>${icon('clock-3')}<strong>${Math.floor(totalDuration / 60)}</strong> min ${totalDuration % 60 ? `${totalDuration % 60} sec` : ''}</span><span id="save-status" ${!pendingSaves && !saveError ? 'hidden' : ''}>${saveLabel()}</span></div>
          <div class="workspace-tabs"><div role="tablist" aria-label="Visualizzazione"><button class="workspace-tab ${selectedTab === 'preview' ? 'active' : ''}" role="tab" aria-selected="${selectedTab === 'preview'}" data-action="tab-preview">${icon('layout-template')} Scaletta e anteprima</button><button class="workspace-tab ${selectedTab === 'reader' ? 'active' : ''}" role="tab" aria-selected="${selectedTab === 'reader'}" data-action="tab-reader">${icon('book-open')} Solo lettura</button></div><button class="subtle-button" data-action="stage" title="Modalità palco">${icon('maximize-2')} Modalità palco</button></div>
          <section class="songs-panel" aria-label="Brani nella scaletta"><div class="panel-title"><h2>I tuoi brani <span>${songs.length}</span></h2><button class="button primary setlist-add-song" data-action="add-song" aria-label="Aggiungi un brano" title="Aggiungi un brano">${icon('plus')}</button></div><div class="song-search">${icon('search')}<input id="setlist-search" placeholder="Cerca nella scaletta…" aria-label="Cerca nella scaletta" value="${escape(searchTerm)}" /><kbd>⌘ K</kbd></div><div class="song-list" id="song-list" data-scroll-region="songs" tabindex="0" role="region" aria-label="Lista dei brani">${renderSongList()}</div><div class="setlist-summary"><div><span>LA TUA SCALETTA, IN NUMERI</span><strong>${String(songs.length).padStart(2, '0')} <small>brani</small><span class="summary-divider">/</span>${Math.floor(totalDuration / 60)}<small> min di musica</small></strong></div><div class="mini-wave">${[14, 23, 34, 20, 42, 29, 49, 33, 21, 37, 26, 14].map(h => `<i style="height:${h}px"></i>`).join('')}</div></div></section>
          <section class="preview-panel" aria-label="Anteprima del foglio A4"><div class="preview-toolbar"><div class="preview-toolbar-label">${icon('file-down')}<strong>Anteprima A4</strong><span class="live-dot"></span></div><div class="preview-toolbar-actions"><span>210 × 297 mm</span><button class="icon-button" data-action="layout" title="Impostazioni di impaginazione">${icon('sliders-horizontal')}</button><button class="icon-button" data-action="reader" title="Ingrandisci anteprima">${icon('maximize-2')}</button></div></div><div class="preview-scroll" data-scroll-region="paper" tabindex="0" role="region" aria-label="Documento A4 scorrevole"><div class="preview-canvas"><button class="preview-reset" data-action="reset-paper" title="Ripristina posizione e zoom" hidden>${icon('locate-fixed')}<span>Ricentra foglio</span></button><div class="paper-holder" id="paper-holder"></div></div></div><div class="preview-footer"><div class="page-navigation"><button class="icon-button" data-action="prev-page" title="Pagina precedente" ${currentPage <= 0 ? 'disabled' : ''}>${icon('chevron-left')}</button><span>Pagina <strong>${pages.length ? currentPage + 1 : 0}</strong> di ${pages.length}</span><button class="icon-button" data-action="next-page" title="Pagina successiva" ${currentPage >= pages.length - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button></div><button class="paper-size" data-action="layout">A4 verticale ${icon('chevron-down')}</button><div class="zoom-info">${icon('check')} Pronto per la stampa</div></div></section>
        </div>`}
      </div>
    </main>
    ${stageMode ? `<div class="stage-controls"><span>${icon('mic-2')} Modalità palco</span><button class="button secondary" data-action="prev-page" ${currentPage <= 0 ? 'disabled' : ''}>${icon('chevron-left')} Precedente</button><strong>${currentPage + 1} / ${pages.length}</strong><button class="button secondary" data-action="next-page" ${currentPage >= pages.length - 1 ? 'disabled' : ''}>Successiva ${icon('chevron-right')}</button><button class="button primary" data-action="stage">${icon('minimize-2')} Esci <kbd>Esc</kbd></button></div>` : ''}`;
  const viewKey = JSON.stringify([view, view === 'setlist' ? state.activeSetId : null, view === 'setlist' ? selectedTab : null, stageMode]);
  const content = $('.page-content');
  content.dataset.viewKey = viewKey;
  if (previousViewKey !== viewKey && !stageMode) content.classList.add('navigation-enter');
  if (view === 'setlist') {
    renderPaper();
    const holder = $('#paper-holder');
    holder.dataset.pageKey = JSON.stringify([state.activeSetId, currentPage]);
    if (previousViewKey === viewKey && previousPageKey !== holder.dataset.pageKey && !stageMode) holder.classList.add('page-enter');
  }
  const menu = $('[data-action="toggle-sidebar"].mobile-menu');
  menu.setAttribute('aria-controls', 'workspace-navigation');
  menu.setAttribute('aria-expanded', String(sidebarOpen));
  refreshIcons();
  attachDragAndDrop();
  paintSaveStatus();
  paintAudioJobs();
  if (view === 'admin') bindAdmin();
  if (previousViewKey === viewKey) {
    $$('[data-scroll-region]').forEach(element => {
      const position = scrollPositions.get(element.dataset.scrollRegion);
      if (position) { element.scrollLeft = position[0]; element.scrollTop = position[1]; }
    });
  }
}

function toggleSidebar() {
  sidebarOpen = !sidebarOpen;
  $('.sidebar').classList.toggle('is-open', sidebarOpen);
  $('.sidebar-backdrop').classList.toggle('visible', sidebarOpen);
  const trigger = $('.mobile-menu');
  trigger.setAttribute('aria-expanded', String(sidebarOpen));
  if (sidebarOpen) ($('.sidebar .nav-item.active') || $('.sidebar .nav-item'))?.focus({ preventScroll: true });
  else trigger.focus({ preventScroll: true });
}

function renderSetlists() {
  return `<div class="page-heading"><div><h1 tabindex="-1">Le mie scalette</h1><p>Ogni live, al posto giusto. Trova la scaletta da preparare.</p></div><button class="button primary" data-action="new-setlist">${icon('plus')} Nuova scaletta</button></div>
    <section class="setlists-browser" aria-label="Elenco delle scalette"><div class="setlists-toolbar"><div class="song-search">${icon('search')}<input id="setlists-search" type="search" placeholder="Cerca per nome o descrizione…" aria-label="Cerca scalette" value="${escape(setlistsQuery)}" /></div><label class="setlists-sort">Ordina per<select id="setlists-sort">${[['name-asc', 'Nome: A–Z'], ['name-desc', 'Nome: Z–A'], ['songs-desc', 'Più brani'], ['songs-asc', 'Meno brani']].map(([value, label]) => `<option value="${value}" ${setlistsSort === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div><div id="setlists-results">${renderSetlistsResults()}</div></section>`;
}

function renderSetlistsResults() {
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('it');
  const query = normalize(setlistsQuery.trim());
  const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
  const filtered = state.setlists.filter(item => normalize(`${item.name} ${item.description || ''}`).includes(query)).sort((a, b) => {
    const nameOrder = collator.compare(a.name, b.name);
    if (setlistsSort === 'songs-desc') return b.songIds.length - a.songIds.length || nameOrder;
    if (setlistsSort === 'songs-asc') return a.songIds.length - b.songIds.length || nameOrder;
    return setlistsSort === 'name-desc' ? -nameOrder : nameOrder;
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / SETLISTS_PAGE_SIZE));
  setlistsPage = Math.max(0, Math.min(setlistsPage, pageCount - 1));
  const start = setlistsPage * SETLISTS_PAGE_SIZE;
  return `<p class="setlists-count" role="status">${filtered.length ? `${start + 1}–${Math.min(start + SETLISTS_PAGE_SIZE, filtered.length)} di ${filtered.length} ${filtered.length === 1 ? 'scaletta' : 'scalette'}` : '0 scalette'}</p>${filtered.length ? `<ul class="setlists-list" data-scroll-region="setlists" tabindex="0" aria-label="Scalette">${filtered.slice(start, start + SETLISTS_PAGE_SIZE).map(item => `<li><button class="setlists-entry" data-action="select-setlist" data-id="${escape(item.id)}"><span class="setlists-entry-icon">${icon('list-music')}</span><span class="setlists-entry-copy"><strong>${escape(item.name)}</strong>${item.description ? `<span>${escape(item.description)}</span>` : ''}</span><span class="setlists-entry-count">${item.songIds.length} ${item.songIds.length === 1 ? 'brano' : 'brani'}</span>${icon('chevron-right')}</button></li>`).join('')}</ul>` : `<div class="empty-list">${icon('list-music')}<h3>${state.setlists.length ? 'Nessuna scaletta trovata' : 'Il tuo prossimo live parte da qui'}</h3><p>${state.setlists.length ? 'Prova con un altro nome o una descrizione.' : 'Crea la tua prima scaletta e scegli i brani.'}</p>${state.setlists.length ? '<button class="button secondary" data-action="clear-setlists-search">Cancella ricerca</button>' : '<button class="button primary" data-action="new-setlist">Crea una scaletta</button>'}</div>`}${pageCount > 1 ? `<nav class="setlists-pagination" aria-label="Pagine delle scalette"><button class="button secondary" data-action="setlists-prev" ${setlistsPage === 0 ? 'disabled' : ''}>${icon('chevron-left')} Precedente</button><span>Pagina ${setlistsPage + 1} di ${pageCount}</span><button class="button secondary" data-action="setlists-next" ${setlistsPage === pageCount - 1 ? 'disabled' : ''}>Successiva ${icon('chevron-right')}</button></nav>` : ''}`;
}

function paintSetlistsResults(focusResults = false) {
  $('#setlists-results').innerHTML = renderSetlistsResults();
  refreshIcons();
  if (focusResults) {
    const count = $('.setlists-count');
    count.tabIndex = -1; count.focus();
  }
}

function showSetlists() {
  view = 'setlists'; sidebarOpen = false; render();
  $('.page-heading h1')?.focus();
}

function songAudioIndicators(song) {
  return `<span class="song-audio-indicators">${[['original', 'audio-lines', 'Traccia audio'], ['instrumental', 'music-2', 'Base']].map(([role, symbol, label]) => {
    const available = Boolean(song.audio?.[role]);
    const description = `${label} ${available ? 'presente' : 'assente'}`;
    return `<span class="song-audio-indicator ${available ? 'available' : ''}" role="img" aria-label="${description}" title="${description}">${icon(symbol)}</span>`;
  }).join('')}</span>`;
}

function songAudioButtons(song) {
  const available = Boolean(song.audio?.original || song.audio?.instrumental);
  return `<button class="icon-button card-play" data-action="play-song" data-id="${escape(song.id)}" aria-label="Riproduci ${escape(song.title)}" title="${available ? 'Riproduci ' + escape(song.title) : 'Carica un audio dal pulsante Audio'}" ${available ? '' : 'disabled'}>${icon('play')}</button><button class="icon-button" data-action="song-audio" data-id="${escape(song.id)}" aria-label="Audio di ${escape(song.title)}" title="Audio di ${escape(song.title)}">${icon('audio-lines')}</button>`;
}

function renderSongList() {
  const songs = setSongs();
  const filtered = songs.filter(s => `${s.title} ${s.artist}`.toLowerCase().includes(searchTerm.toLowerCase()));
  if (!filtered.length) return `<div class="empty-list">${icon('music-2')}<h3>${songs.length ? 'Nessun brano trovato' : 'Il primo brano ti aspetta'}</h3><p>${songs.length ? 'Prova con un altro titolo o artista.' : 'Aggiungi dalla libreria o scrivi un brano tuo.'}</p></div>`;
  return filtered.map(song => {
    const index = songs.indexOf(song);
    const count = pages.filter(p => p.songId === song.id).length;
    return `<article class="song-card ${song.id === state.selectedSongId ? 'selected' : ''}" draggable="true" data-song-id="${escape(song.id)}"><button class="drag-handle" title="Riordina con i pulsanti nel menu brano" tabindex="-1">${icon('grip-vertical')}</button><span class="song-number">${String(index + 1).padStart(2, '0')}</span><button class="song-card-main" data-action="select-song" data-id="${escape(song.id)}">${cover(song)}<span class="song-info"><strong>${escape(song.title)}</strong><span>${escape(song.artist)}</span><small>${pitchOffset(setlist(), song.id) ? `<span class="song-pitch" aria-label="Pitch ${pitchOffset(setlist(), song.id)} semitoni">${pitchOffset(setlist(), song.id) > 0 ? '+' : ''}${pitchOffset(setlist(), song.id)}</span><span>·</span>` : ''}${songDuration(song) ? formatDuration(songDuration(song)) : '—'}<span>·</span>${count} ${count === 1 ? 'pagina' : 'pagine'}</small></span></button><div class="song-card-actions">${songAudioButtons(song)}<button class="icon-button setlist-item-settings" data-action="setlist-item-settings" data-id="${escape(song.id)}" data-setlist-id="${escape(state.activeSetId)}" aria-label="Impostazioni di ${escape(song.title)} nella scaletta" title="Impostazioni nella scaletta${pitchOffset(setlist(), song.id) ? ' · Pitch ' + pitchOffset(setlist(), song.id) : ''}">${icon('sliders-horizontal')}</button><button class="song-more icon-button" data-action="song-menu" data-id="${escape(song.id)}" title="Opzioni per ${escape(song.title)}">${song.id === state.selectedSongId ? icon('more-horizontal') : icon('more-horizontal')}</button></div>${songAudioIndicators(song)}</article>`;
  }).join('');
}

function renderLibrary() {
  const songs = state.songs.filter(s => `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(searchTerm.toLowerCase()));
  return `<div class="page-heading"><div><div class="eyebrow">LE CANZONI CHE TI ACCOMPAGNANO</div><h1>Libreria brani</h1><p>Tutte le tue canzoni, pronte per la prossima scaletta.</p></div><div class="heading-actions library-heading-actions"><button class="button secondary" data-action="new-song">${icon('pencil')} Scrivi un brano</button><button class="button primary" data-action="add-song">${icon('plus')} Aggiungi brano</button></div></div><div class="library-tools"><div class="song-search">${icon('search')}<input id="library-search" placeholder="Cerca per titolo, artista o album…" aria-label="Cerca nella libreria" value="${escape(searchTerm)}" /></div></div><div class="library-grid" data-scroll-region="library" tabindex="0" role="region" aria-label="Brani della libreria">${songs.map(song => `<article class="library-card">${cover(song)}<div class="library-song-info"><span class="eyebrow" title="${escape(song.album || (song.lyricsOrigin ? lyricsSources[song.lyricsOrigin.source] : 'BRANO PERSONALE'))}">${escape(song.album || (song.lyricsOrigin ? lyricsSources[song.lyricsOrigin.source] : 'BRANO PERSONALE'))}</span><h2 title="${escape(song.title)}">${escape(song.title)}</h2><p title="${escape(song.artist)}">${escape(song.artist)}</p><div class="library-card-meta"><span>${songDuration(song) ? formatDuration(songDuration(song)) : '—'}</span></div></div><div class="library-card-actions">${songAudioButtons(song)}<button class="icon-button" data-action="edit-cover" data-id="${escape(song.id)}" aria-label="Modifica cover di ${escape(song.title)}" title="Modifica cover">${icon('image')}</button>${musixmatchSongLocation(song) ? `<button class="icon-button" data-action="sync-musixmatch" data-id="${escape(song.id)}" title="Sincronizza con Musixmatch">${icon('refresh-cw')}</button>` : ''}<button class="button secondary" data-action="edit-song" data-id="${escape(song.id)}">${icon('pencil')} Modifica</button><button class="icon-button" data-action="add-library-song" data-id="${escape(song.id)}" title="Aggiungi ${escape(song.title)} alle scalette" aria-label="Aggiungi ${escape(song.title)} alle scalette">${icon('plus')}</button><button class="icon-button" data-action="delete-library-song" data-id="${escape(song.id)}" title="Elimina dalla libreria">${icon('trash-2')}</button></div>${songAudioIndicators(song)}</article>`).join('') || `<div class="empty-list">${icon('search')}<h3>Nessun brano trovato</h3><p>Cambia ricerca o crea il tuo primo brano.</p></div>`}</div><p class="library-footnote">${icon('info')} La tua musica è salvata nel database locale del tuo account. Puoi esportare un backup dalle impostazioni.</p>`;
}

function paperFootnotes(song) {
  const lines = [song.copyright || '',
    pageLayout().showNotes ? liveNote(setlist(), song.id) : ''].filter(Boolean);
  measureContext.font = 'italic 400 10px "DM Sans", sans-serif';
  return lines.map(value => {
    const line = value.replace(/\s+/g, ' ');
    if (measureContext.measureText(line).width <= 670) return line;
    const characters = [...line];
    let low = 0, high = characters.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (measureContext.measureText(characters.slice(0, middle).join('') + '…').width <= 670) low = middle;
      else high = middle - 1;
    }
    return characters.slice(0, low).join('') + '…';
  });
}

function paperHTML(page, index, total) {
  const song = songById(page.songId);
  return `<article class="paper ${pageLayout().font === 'serif' ? 'serif-paper' : ''}" style="--lyric-size:${pageLayout().fontSize}px;--lyric-line:${page.lineHeight}px" aria-label="${escape(song.title)}, pagina ${index + 1}"><div class="paper-topline"><span>VOCALSHEET <span>/</span> ${escape(setlist()?.name)}</span><span>${String(setSongs().findIndex(s => s.id === song.id) + 1).padStart(2, '0')}</span></div><header class="paper-header"><div><h2>${escape(song.title)}</h2><p>${escape(song.artist)}${page.continuation ? `<span class="continuation"> · continua ${page.continuation + 1}</span>` : ''}</p></div>${cover(song, 'paper-cover')}</header><div class="paper-rule"></div><div class="paper-lyrics" style="grid-template-columns:repeat(${pageLayout().columns},1fr)">${page.columns.map(col => `<div class="lyric-column">${col.map(line => `<div class="lyric-line ${line.label ? 'section-heading' : ''}">${line.label ? escape(line.text.slice(1, -1)) : escape(line.text) || '&nbsp;'}</div>`).join('')}</div>`).join('')}</div>${!song.lyrics ? `<div class="missing-lyrics">Il testo è ancora da scrivere.<br><button data-action="edit-song" data-id="${escape(song.id)}">Aggiungi il testo ${icon('arrow-up-right')}</button></div>` : ''}<div class="paper-footnote">${paperFootnotes(song).map(note => `<div>${escape(note)}</div>`).join('')}</div><footer class="paper-footer"><span>${escape(setlist()?.name)} <span>·</span> ${escape(song.album || 'La tua musica')}</span><span>${String(index + 1).padStart(2, '0')} <span>/ ${String(total).padStart(2, '0')}</span></span></footer></article>`;
}

let resizeObserver;
function renderPaper() {
  paperViewport.disconnect();
  resizeObserver?.disconnect();
  const holder = $('#paper-holder');
  if (!holder) return;
  holder.innerHTML = pages.length ? paperHTML(pages[currentPage], currentPage, pages.length) + (stageMode ? '' : `<button class="icon-button preview-edit" data-action="edit-song" data-id="${escape(pages[currentPage].songId)}" aria-label="Modifica testo" title="Modifica testo">${icon('pencil')}</button>`) : `<div class="paper-empty">${icon('book-open')}<h3>La musica prende forma qui</h3><p>Aggiungi il primo brano per vedere<br>la tua anteprima A4.</p><button class="button primary" data-action="add-song">${icon('plus')} Aggiungi un brano</button></div>`;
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
    if (!stageMode) paperViewport.mount(holder, JSON.stringify([user.id, state.activeSetId, selectedTab]));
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
    el.addEventListener('drop', async event => {
      event.preventDefault();
      const ids = setlist().songIds;
      const from = ids.indexOf(dragFrom);
      const to = ids.indexOf(el.dataset.songId);
      if (from >= 0 && to >= 0 && from !== to) { setlist().songIds = moveSong(ids, from, to); if (!await persist()) return; render(); toast('Ordine dei brani aggiornato'); }
    });
  });
}

function selectSong(id) {
  if (audioPlayer.songId && audioPlayer.songId !== id) audioPlayer.reset();
  state.selectedSongId = id;
  const index = pages.findIndex(p => p.songId === id);
  currentPage = Math.max(0, index);
  persist(); render();
}

function changePage(direction) {
  currentPage = Math.max(0, Math.min(pages.length - 1, currentPage + direction));
  if (pages[currentPage]) {
    if (audioPlayer.songId && audioPlayer.songId !== pages[currentPage].songId) audioPlayer.reset();
    state.selectedSongId = pages[currentPage].songId;
  }
  persist(); render();
}

function openModal(title, subtitle, content, options = {}) {
  closeModal();
  const previousFocus = document.activeElement;
  $('#modal-root').innerHTML = `<div class="modal-backdrop"><section class="modal ${options.wide ? 'wide-modal' : ''} ${options.settings ? 'settings-modal' : ''} ${options.account ? 'admin-account-modal' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div><span class="eyebrow">VOCALSHEET STUDIO</span><h2 id="modal-title">${escape(title)}</h2>${subtitle ? `<p>${escape(subtitle)}</p>` : ''}</div><button class="icon-button close-modal" data-action="close-modal" title="Chiudi finestra">${icon('x')}</button></header><div class="modal-content">${content}</div></section></div>`;
  document.body.classList.add('modal-open');
  refreshIcons();
  const keydown = event => {
    if (event.key === 'Escape') closeModal();
    if (event.key === 'Tab') {
      const focusable = $$('button:not([disabled]), input:not([disabled]), textarea, select, a[href], [tabindex="0"]', $('#modal-root')).filter(el => el.offsetParent !== null && !el.closest('[inert]'));
      const first = focusable[0]; const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  };
  document.addEventListener('keydown', keydown);
  modalCleanup = () => { document.removeEventListener('keydown', keydown); previousFocus?.isConnected && previousFocus.focus(); };
  const modal = $('.modal', $('#modal-root'));
  requestAnimationFrame(() => {
    if (!modal.isConnected || modal.contains(document.activeElement)) return;
    const focusTarget = (options.initialFocus && $(options.initialFocus, modal)) || $('input, textarea, select', modal) || $('.close-modal', modal); focusTarget?.focus();
  });
}

function closeModal() {
  if (committingMusixmatch) return;
  if (savingSong && user) return;
  disposeSearch?.();
  disposeSearch = null;
  songDraft = null;
  setlistItemDraft = null;
  modalCleanup?.(); modalCleanup = null;
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
}

function setlistEditor(isNew = false) {
  const current = isNew ? {} : setlist();
  if (!current) return setlistEditor(true);
  const draftId = current.id || uid('set');
  openModal(isNew ? 'Una nuova scaletta' : 'Modifica scaletta', 'Dai un nome alla tua prossima performance.', `<form id="setlist-form"><label>Nome della scaletta<input name="name" required maxlength="90" placeholder="Ad esempio, Unplugged al tramonto" value="${escape(current.name || '')}" /></label><label>Una breve descrizione<input name="description" maxlength="180" placeholder="L’atmosfera, in poche parole" value="${escape(current.description || '')}" /></label><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button class="button primary" type="submit">${icon(isNew ? 'plus' : 'check')} ${isNew ? 'Crea scaletta' : 'Salva modifiche'}</button></div></form>`);
  $('#setlist-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.target));
    if (!form.name.trim()) return toast('Scegli un nome per la scaletta.', 'error');
    form.name = form.name.trim();
    const existing = state.setlists.find(set => set.id === draftId);
    if (existing) Object.assign(existing, form);
    else { const s = { id: draftId, ...form, songIds: [], layout: normalizeLayout() }; state.setlists.push(s); state.activeSetId = s.id; state.selectedSongId = null; }
    currentPage = 0; view = 'setlist'; searchTerm = ''; if (!await persist()) return; closeModal(); render(); toast(isNew ? 'La tua nuova scaletta è pronta' : 'Dettagli aggiornati');
  });
}

function confirmDialog(title, text, onConfirm, label = 'Elimina') {
  openModal(title, text, `<div class="confirm-illustration">${icon('trash-2')}</div><div class="modal-actions"><button class="button secondary" data-action="close-modal">Annulla</button><button class="button danger" id="confirm-action">${icon('trash-2')} ${escape(label)}</button></div>`);
  $('#confirm-action').addEventListener('click', () => { closeModal(); onConfirm(); });
}

function addLibrarySongModal(id) {
  const song = songById(id);
  if (!song) return;
  const choices = state.setlists.map(target => {
    const present = target.songIds.includes(id);
    return `<label class="setlist-destination"><input type="checkbox" name="setlistId" value="${escape(target.id)}" ${present ? 'checked disabled' : ''} /><span><strong>${escape(target.name)}</strong><small>${present ? 'Già presente' : `${target.songIds.length} ${target.songIds.length === 1 ? 'brano' : 'brani'}`}</small></span></label>`;
  }).join('');
  openModal('Aggiungi alle scalette', `Scegli una o più scalette per “${song.title}”.`, state.setlists.length ? `<form id="add-to-setlists-form"><fieldset class="setlist-destinations"><legend>Scalette di destinazione</legend>${choices}</fieldset><p class="field-hint">${state.setlists.every(target => target.songIds.includes(id)) ? 'Il brano è già presente in tutte le scalette.' : 'Seleziona le scalette a cui aggiungere il brano.'}</p><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button type="submit" class="button primary" disabled>Aggiungi alle scalette</button></div></form>` : `<p>Non hai ancora creato una scaletta. Creane una, poi aggiungi il brano dalla libreria.</p><div class="modal-actions"><button class="button secondary" data-action="close-modal">Chiudi</button><button class="button primary" data-action="new-setlist">${icon('plus')} Crea una scaletta</button></div>`, { initialFocus: 'input:not([disabled]), .modal-actions button' });
  const form = $('#add-to-setlists-form');
  if (!form) return;
  const inputs = $$('input:not([disabled])', form);
  const submit = $('button[type="submit"]', form);
  let saving = false;
  const update = () => {
    const count = inputs.filter(input => input.checked).length;
    inputs.forEach(input => { input.disabled = saving || Boolean(saveError); });
    submit.disabled = saving || Boolean(saveError) || !count;
    submit.textContent = saving ? 'Aggiunta in corso…' : saveError ? 'Aggiunta non riuscita' : count ? `Aggiungi a ${count} ${count === 1 ? 'scaletta' : 'scalette'}` : 'Aggiungi alle scalette';
  };
  update(); paintSaveStatus();
  form.addEventListener('change', update);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    const ids = new FormData(form).getAll('setlistId');
    const targets = state.setlists.filter(target => ids.includes(target.id));
    if (!targets.length || !songById(id)) return;
    for (const target of targets) if (!target.songIds.includes(id)) target.songIds.push(id);
    saving = true; update();
    const saved = await persist();
    saving = false; update();
    if (!saved || !form.isConnected) return;
    closeModal(); render();
    $$('[data-action="add-library-song"]').find(button => button.dataset.id === id)?.focus();
    toast(targets.length === 1 ? `Aggiunto a “${targets[0].name}”` : `${song.title}: aggiunto a ${targets.length} scalette`);
  });
}

function setlistMenu() {
  const current = setlist(); if (!current) return;
  openModal('La tua scaletta', current.name, `<div class="action-list"><button data-action="edit-setlist">${icon('pencil')}<span>Modifica dettagli<small>Nome e descrizione</small></span>${icon('chevron-right')}</button><button data-action="duplicate-setlist">${icon('copy')}<span>Duplica scaletta<small>Parti dalla stessa selezione di brani</small></span>${icon('chevron-right')}</button><button class="danger-text" data-action="delete-setlist">${icon('trash-2')}<span>Elimina scaletta<small>I brani resteranno nella tua libreria</small></span>${icon('chevron-right')}</button></div>`);
}

function songMenu(id) {
  const song = songById(id); if (!song) return;
  const index = setlist().songIds.indexOf(id);
  openModal(song.title, song.artist, `<div class="action-list"><button data-action="edit-cover" data-id="${escape(id)}">${icon('image')}<span>Modifica cover<small>Copertina condivisa in tutte le scalette</small></span>${icon('chevron-right')}</button><button data-action="edit-song" data-id="${escape(id)}">${icon('pencil')}<span>Modifica brano<small>Testo e metadati condivisi</small></span>${icon('chevron-right')}</button>${musixmatchSongLocation(song) ? `<button data-action="sync-musixmatch" data-id="${escape(id)}">${icon('refresh-cw')}<span>Sincronizza con Musixmatch<small>Controlla e aggiorna il brano originale</small></span></button>` : ''}<button data-action="move-up" data-id="${escape(id)}" ${index === 0 ? 'disabled' : ''}>${icon('arrow-up')}<span>Sposta verso l’alto</span></button><button data-action="move-down" data-id="${escape(id)}" ${index === setlist().songIds.length - 1 ? 'disabled' : ''}>${icon('arrow-down')}<span>Sposta verso il basso</span></button><button class="danger-text" data-action="remove-song" data-id="${escape(id)}">${icon('trash-2')}<span>Rimuovi dalla scaletta<small>Il brano rimarrà nella libreria</small></span></button></div>`);
}

function paintSetlistItemSettings() {
  const draft = setlistItemDraft, form = $('#setlist-item-form');
  if (!draft || !form) return;
  const target = state.setlists.find(set => set.id === draft.setlistId && set.songIds.includes(draft.songId));
  const saved = pitchOffset(saver?.confirmed.setlists.find(set => set.id === draft.setlistId), draft.songId);
  const input = $('#setlist-item-pitch');
  const valid = input.value !== '' && isPitchSemitones(Number(input.value));
  const notes = $('#setlist-item-notes');
  notes.disabled = draft.saving || !target;
  const changed = Number(input.value) !== saved || notes.value !== liveNote(saver?.confirmed.setlists.find(set => set.id === draft.setlistId), draft.songId);
  input.disabled = draft.saving || !target;
  $('#setlist-item-reset').disabled = draft.saving || !target || input.value === '0';
  $('#setlist-item-save').disabled = draft.saving || !target || !valid || !changed;
  $('#setlist-item-saved').textContent = `Salvato in ${target?.name || 'questa scaletta'}: ${saved > 0 ? '+' : ''}${saved} ${Math.abs(saved) === 1 ? 'semitono' : 'semitoni'}`;
  $('#setlist-item-status').textContent = !target ? 'Il brano non appartiene più a questa scaletta.'
    : draft.saving ? 'Salvataggio in corso…' : draft.error || (valid && changed ? 'Modifiche non salvate.' : '');
}

function openSetlistItemSettings(songId, setlistId) {
  const target = state.setlists.find(set => set.id === setlistId && set.songIds.includes(songId)), song = songById(songId);
  if (!target || !song) return toast('Il brano non appartiene più a questa scaletta.', 'error');
  const listening = () => audioPlayer.songId === songId && audioPlayer.setlistId === setlistId;
  const value = listening() ? audioPlayer.pitchValue : pitchOffset(saver?.confirmed.setlists.find(set => set.id === setlistId), songId);
  const fromPlayer = document.activeElement === audioPlayer.pitchHeading;
  closeAudioPanel(false);
  openModal('Impostazioni nella scaletta', `${song.title} · ${target.name}`, `<form id="setlist-item-form"><label for="setlist-item-notes">Note per il live<textarea id="setlist-item-notes" maxlength="4000" rows="3" placeholder="Es. Intro chitarra · 4 battute">${escape(liveNote(target, songId))}</textarea><span class="field-hint">Solo per questa scaletta. Sul foglio compare una riga abbreviata; la nota completa resta salvata qui.</span></label><section class="setlist-item-section" aria-labelledby="setlist-item-audio-title"><h3 id="setlist-item-audio-title">Tonalità audio</h3><p>La variazione vale solo per questo brano in “${escape(target.name)}”, sia con voce sia con base. Due semitoni equivalgono a un tono.</p><label for="setlist-item-pitch">Variazione in semitoni</label><div class="setlist-item-pitch-row"><input id="setlist-item-pitch" type="number" min="-12" max="12" step="1" required value="${value}" aria-describedby="setlist-item-hint setlist-item-saved" /><button type="button" class="text-button" id="setlist-item-reset">Ripristina originale</button></div><p id="setlist-item-hint">Da −12 a +12 · 0 = originale. Se il brano è nel player con questa scaletta, la prova cambia subito.</p><p id="setlist-item-saved"></p><p id="setlist-item-status" role="status" aria-live="polite"></p></section><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Chiudi</button><button type="submit" class="button primary" id="setlist-item-save">${icon('check')} Salva nella scaletta</button></div></form>`, { initialFocus: '#setlist-item-pitch' });
  const draft = { songId, setlistId, pitch: value, saving: false, error: '' }; setlistItemDraft = draft;
  const input = $('#setlist-item-pitch'), form = $('#setlist-item-form');
  const change = () => {
    draft.error = '';
    if (input.value !== '' && isPitchSemitones(Number(input.value))) {
      draft.pitch = Number(input.value);
      if (listening()) void audioPlayer.changePitch(draft.pitch);
    }
    paintSetlistItemSettings();
  };
  input.addEventListener('input', change);
  $('#setlist-item-notes').addEventListener('input', () => { draft.error = ''; paintSetlistItemSettings(); });
  $('#setlist-item-reset').addEventListener('click', () => { input.value = '0'; change(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (draft.saving || !form.reportValidity()) return;
    const destination = state.setlists.find(set => set.id === setlistId && set.songIds.includes(songId));
    if (!destination) return paintSetlistItemSettings();
    const pitch = Number(input.value); if (!isPitchSemitones(pitch)) return;
    const generation = sessionGeneration;
    draft.saving = true; draft.error = ''; paintSetlistItemSettings();
    destination.pitchOffsets = { ...destination.pitchOffsets, [songId]: pitch };
    if (!pitch) delete destination.pitchOffsets[songId];
    destination.liveNotes = { ...destination.liveNotes, [songId]: $('#setlist-item-notes').value };
    if (!destination.liveNotes[songId]) delete destination.liveNotes[songId];
    const saved = await persist();
    if (generation !== sessionGeneration) return;
    draft.saving = false;
    if (saved) {
      const current = setlistItemDraft === draft;
      if (current) closeModal();
      render(); toast('Impostazioni salvate nella scaletta');
      if (current) (fromPlayer ? audioPlayer.pitchHeading : $(`[data-action="setlist-item-settings"][data-id="${songId}"][data-setlist-id="${setlistId}"]`))?.focus();
    } else { draft.error = saveError?.message || 'Salvataggio non riuscito.'; paintSetlistItemSettings(); }
  });
  paintSetlistItemSettings();
}

function coverEditor(id) {
  const song = songById(id); if (!song) return;
  const generation = sessionGeneration;
  openModal('Modifica cover', 'La cover del brano si aggiorna in tutte le scalette.', `<div class="cover-editor-preview">${cover(song)}</div><label>Nuova cover<input id="cover-file" type="file" accept="image/jpeg,image/png,image/webp" /><span class="field-hint">JPEG, PNG o WebP, massimo 5 MiB.</span></label><p id="cover-feedback" role="status" aria-live="polite"></p><div class="modal-actions"><button class="button secondary" data-action="close-modal">Annulla</button><button class="button secondary" id="remove-cover" ${coverUrl(song.cover) ? '' : 'disabled'}>Rimuovi cover</button><button class="button primary" id="save-cover" disabled>Salva cover</button></div>`);
  const input = $('#cover-file'), save = $('#save-cover'), remove = $('#remove-cover'), feedback = $('#cover-feedback');
  let selected = null;
  input.addEventListener('change', () => {
    const file = input.files[0]; selected = null; save.disabled = true; feedback.textContent = '';
    if (!file) return;
    if (!file.size || file.size > COVER_LIMIT || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      feedback.textContent = 'Scegli un’immagine JPEG, PNG o WebP non vuota, fino a 5 MiB.'; return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (!input.isConnected || input.files[0] !== file) return;
      selected = { mime: file.type, base64: reader.result.split(',')[1] };
      const image = document.createElement('img'); image.className = 'cover'; image.alt = 'Anteprima nuova cover'; image.src = reader.result;
      $('.cover-editor-preview').replaceChildren(image); save.disabled = false;
    };
    reader.onerror = () => { feedback.textContent = 'Impossibile leggere il file. Selezionalo di nuovo.'; };
    reader.readAsDataURL(file);
  });
  const commit = async deleting => {
    if (!deleting && !selected) return;
    input.disabled = save.disabled = remove.disabled = true; feedback.textContent = 'Salvataggio della cover…';
    try {
      await mutateAttachments(() => api.request(`/songs/${id}/cover`, { method: deleting ? 'DELETE' : 'PUT', ...(deleting ? {} : { body: selected }), revision: true }));
      if (generation !== sessionGeneration) return;
      api.request('/backup?metadata=1').then(backup => { if (generation === sessionGeneration) cachedAttachments = backup.attachments; }).catch(() => {});
      if (feedback.isConnected) closeModal();
      toast(deleting ? 'Cover rimossa' : 'Cover aggiornata in tutte le scalette');
    } catch (error) {
      if (generation !== sessionGeneration) return;
      feedback.textContent = error.message;
      input.disabled = false; save.disabled = !selected; remove.disabled = !coverUrl(song.cover);
    }
  };
  save.addEventListener('click', () => commit(false)); remove.addEventListener('click', () => commit(true));
}

function songEditor(id, addToSet = false, initial = null) {
  const song = songById(id);
  const draftId = song?.id || newSongId();
  const destination = setlist();
  const online = Boolean(initial && !song);
  const subtitle = online ? 'Controlla i dati proposti e conserva le attribuzioni dovute.'
    : song ? 'Le modifiche si applicano al brano in tutte le scalette.' : 'Aggiungi un testo tuo o che hai il diritto di utilizzare.';
  openModal(online ? 'Conferma i dati del brano' : song ? 'Ogni parola, al posto giusto.' : 'La tua prossima canzone', subtitle, `<form id="song-form">
    <div class="lyrics-editor-tools">
      <span data-origin></span>
      ${song ? `<button type="button" class="button secondary" data-action="search-lyrics">${icon('search')} Cerca testo</button>` : ''}
    </div>
    <div class="form-row"><label>Titolo<input name="title" required maxlength="300" value="${escape(song?.title || '')}" placeholder="Il titolo del brano" /></label><label>Artista<input name="artist" required maxlength="300" value="${escape(song?.artist || '')}" placeholder="Nome dell’artista" /></label></div><label>Album<input name="album" maxlength="2000" value="${escape(song?.album || '')}" placeholder="Nome dell’album (facoltativo)" /></label><label>Crediti / copyright<span class="field-hint">Autori e attribuzione riportati sul foglio A4. Verifica le attribuzioni prima di salvare.</span><input name="copyright" maxlength="4000" value="${escape(song?.copyright || '')}" placeholder="Autori o dicitura di copyright (facoltativo)" /></label>${song?.source === 'musixmatch' ? `<div class="info-box" data-historical>${icon('info')}<span>Origine: Musixmatch${song.trackId ? ` · ID ${escape(song.trackId)}` : ''}. ${musixmatchSongLocation(song) ? `<a href="https://www.musixmatch.com${escape(musixmatchSongLocation(song))}" target="_blank" rel="noopener noreferrer">Apri il brano originale</a>.` : 'Collegamento originale non disponibile.'} Il testo può essere parziale. Per recuperarlo di nuovo usa “Sincronizza con Musixmatch” dalla libreria o dal menu del brano.</span></div>` : ''}<label>Testo del brano <span class="field-hint">Usa [STROFA], [RITORNELLO] o [BRIDGE] per indicare le sezioni.</span><textarea name="lyrics" rows="12" maxlength="200000" placeholder="[STROFA 1]&#10;La prima riga della tua canzone…"></textarea></label>
    ${online && destination ? `<label class="checkbox-label"><input type="checkbox" data-include> Aggiungi anche a «${escape(destination.name)}»</label>` : ''}
    <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button type="submit" class="button primary">${icon('check')} ${online ? 'Salva in libreria' : song ? 'Salva modifiche' : 'Crea brano'}</button></div></form>`, { wide: true });
  const form = $('#song-form');
  const controls = form.elements;
  controls.lyrics.value = song?.lyrics || '';
  if (online) {
    for (const key of ['title', 'artist', 'album', 'lyrics', 'copyright']) controls[key].value = initial[key] || '';
  }
  songDraft = { id: draftId, origin: initial?.lyricsOrigin || song?.lyricsOrigin, destination: destination?.id, addToSet };
  paintLyricsOrigin();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (savingSong || form.hidden) return;
    if (!applySongDraft(state)) return toast('Inserisci titolo e artista.', 'error');
    savingSong = true;
    form.inert = true;
    const generation = sessionGeneration;
    const saved = await persist();
    if (sessionGeneration !== generation) return;
    savingSong = false;
    form.inert = false;
    if (!saved) { $('#modal-save-feedback button')?.focus(); return; }
    closeModal(); render();
    const focus = song ? `[data-action="edit-song"][data-id="${draftId}"], [data-action="song-menu"][data-id="${draftId}"]` : '[data-action="add-song"]';
    $(focus)?.focus();
    toast(song ? 'Brano aggiornato. Sei pronto a cantare.' : 'Il tuo brano è nella libreria');
  });
}

function paintLyricsOrigin() {
  const origin = songDraft.origin;
  const label = $('#song-form [data-origin]');
  label.textContent = origin ? 'Testo importato da ' + lyricsSources[origin.source] + (origin.externalId ? ' · ' + origin.externalId : '') : '';
  const historical = $('#song-form [data-historical]');
  if (historical) historical.hidden = Boolean(origin);
}

function applySongDraft(workspace) {
  const form = $('#song-form');
  if (!form || !songDraft) return true;
  const fields = Object.fromEntries(new FormData(form));
  const { id, origin, destination, addToSet } = songDraft;
  const existing = workspace.songs.find(item => item.id === id);
  for (const key of ['title', 'artist']) {
    if (!fields[key].trim()) return false;
    if (fields[key] !== existing?.[key]) fields[key] = fields[key].trim();
  }
  if (origin) fields.lyricsOrigin = origin;
  if (existing) {
    for (const key of ['album', 'copyright']) {
      if (!fields[key] && existing[key] === undefined) delete fields[key];
    }
    if (origin && existing.partial) fields.partial = false;
    Object.assign(existing, fields);
  } else workspace.songs.push({ id, cover: '/covers/fallback.svg', source: 'custom', ...fields });
  const target = workspace.setlists.find(item => item.id === destination);
  const include = $('[data-include]', form);
  if (!target || (!include && !addToSet)) return true;
  if (include && !include.checked) {
    target.songIds = target.songIds.filter(item => item !== id);
  } else if (!target.songIds.includes(id)) {
    target.songIds.push(id);
    if (addToSet) workspace.selectedSongId = id;
  }
  return true;
}

function searchSongLyrics(button) {
  const form = $('#song-form'), song = songById(songDraft.id);
  if (!song || form.hidden || savingSong) return;
  const root = document.createElement('div');
  form.after(root);
  form.hidden = true;
  const title = $('#modal-title'), original = title.textContent;
  title.textContent = 'Cerca testo';
  function back() {
    disposeSearch();
    disposeSearch = null;
    root.remove();
    title.textContent = original;
    form.hidden = false;
    button.focus();
  }
  disposeSearch = lyricsSearch(root, { api, escape, song, fields: Object.fromEntries(new FormData(form)), back,
    choose: ({ lyrics, copyright, lyricsOrigin }) => {
      back();
      form.elements.lyrics.value = lyrics;
      form.elements.copyright.value = copyright;
      songDraft.origin = lyricsOrigin;
      paintLyricsOrigin();
      form.elements.lyrics.focus();
      form.elements.lyrics.scrollTop = 0;
    },
  });
}

function closeAudioPanel(restoreFocus = true) {
  const id = activeAudioSongId;
  activeAudioEditor?.dispose(); activeAudioEditor = null; activeAudioSongId = null;
  activeAudioSetlistId = null;
  audioPanelRoot.replaceChildren();
  const trigger = audioPanelTrigger?.dataset.action === 'toggle-audio-notifications' ? $('[data-action="toggle-audio-notifications"]') : audioPanelTrigger?.isConnected ? audioPanelTrigger : $(`[data-action="song-audio"][data-id="${id}"]`) || $(`[data-action="song-menu"][data-id="${id}"]`);
  if (restoreFocus) trigger?.focus();
  audioPanelTrigger = null;
}

function openAudioPanel(id, trigger) {
  const song = songById(id); if (!song) return;
  audioCompanion.selectSong(id);
  audioCompanion.reconcileSongs(state.songs);
  const setlistId = view === 'setlist' && setlist()?.songIds.includes(id) ? state.activeSetId : null;
  if (activeAudioSongId === id && activeAudioSetlistId === setlistId) { audioPanelTrigger = trigger; $('#audio-panel-title').focus(); return; }
  closeAudioPanel(false); closeModal();
  activeAudioSongId = id; activeAudioSetlistId = setlistId; audioPanelTrigger = trigger;
  audioPanelRoot.innerHTML = `<aside class="audio-panel" aria-labelledby="audio-panel-title"><header class="audio-panel-header"><div><span class="eyebrow">AUDIO DEL BRANO</span><h2 id="audio-panel-title" tabindex="-1">${escape(song.title)}</h2><p>${escape(song.artist)}</p></div><button class="icon-button" data-action="close-audio-panel" aria-label="Chiudi pannello audio">${icon('x')}</button></header><div class="audio-panel-content">${audioEditorHTML()}</div></aside>`;
  activeAudioEditor = bindAudioEditor($('.audio-editor', audioPanelRoot), { api, escape, song: () => songById(id), mutate: mutateAttachments,
    companion: audioCompanion, songs: () => state.songs, previewGenerated: (resource, item) => audioPlayer.previewGenerated(resource, item),
    preview: (item, role) => playSongAudio(item, role, setlistId),
    previewFile: (file, item) => { audioPlayer.previewFile(file, item); return audioPlayer.play(); },
    previewDeezer: (track, item) => { audioPlayer.preview(track, item); return audioPlayer.play(); },
    associate: (track, provider) => mutateAttachments(() => api.request(`/songs/${id}`, { method: 'PATCH', body: { [provider === 'youtube-music' ? 'youtubeMusic' : 'deezer']: track }, revision: true })) });
  refreshIcons(); $('#audio-panel-title').focus();
}

function playSongAudio(song, role, setlistId = view === 'setlist' ? state.activeSetId : null) {
  if (!song?.audio || !Object.keys(song.audio).length) return;
  const target = setlistId ? state.setlists.find(set => set.id === setlistId && set.songIds.includes(song.id)) : null;
  if (setlistId && !target) return toast('Il brano non appartiene più alla scaletta di ascolto.', 'error');
  if (target?.id === state.activeSetId && view === 'setlist' && state.selectedSongId !== song.id) selectSong(song.id);
  const confirmed = saver?.confirmed.setlists.find(set => set.id === setlistId);
  return audioPlayer.playSong(song, role, target ? { id: target.id, name: target.name, pitch: pitchOffset(confirmed, song.id) } : null);
}

audioPlayer.onOpenSetlistSettings = (songId, setlistId) => openSetlistItemSettings(songId, setlistId);
audioPlayer.onPitchChange = value => {
  if (!setlistItemDraft || setlistItemDraft.saving || audioPlayer.songId !== setlistItemDraft.songId || audioPlayer.setlistId !== setlistItemDraft.setlistId) return;
  setlistItemDraft.pitch = value;
  const input = $('#setlist-item-pitch'); if (input) input.value = value;
  paintSetlistItemSettings();
};

async function mutateAttachments(operation) {
  if (pendingSaves || saveError) throw new Error('Completa il salvataggio o conserva la copia di emergenza e ricarica prima di modificare gli allegati.');
  const generation = sessionGeneration; pendingSaves++; paintSaveStatus();
  try {
    const workspace = await saver.run(operation);
    if (generation !== sessionGeneration) return;
    state = workspace;
    render();
    return workspace;
  } catch (error) {
    if (generation === sessionGeneration) {
      saveError = error;
      if (error.status === 401) audioPlayer.reset();
      if ([400, 413, 415, 429, 507].includes(error.status) || error.rejected && ![401, 412].includes(error.status)) { saver.error = null; saveError = null; }
    }
    throw error;
  } finally { if (generation === sessionGeneration) { pendingSaves--; paintSaveStatus(); } }
}

function musixmatchControls() {
  return `<div class="musixmatch-connection"><span class="connection-badge" data-musixmatch-status role="status">Verifica estensione…</span><div class="settings-buttons"><button class="button secondary" data-action="connect-musixmatch">${icon('external-link')} Collega Musixmatch</button><button class="text-button" data-action="check-musixmatch">Verifica collegamento</button><button class="text-button" data-action="install-musixmatch">Come installare l’estensione</button><button class="text-button" data-action="disconnect-musixmatch">Scollega</button></div><p>Accedi nella scheda Musixmatch, poi torna qui e cerca il brano. La sessione rimane nel browser.</p></div>`;
}

function paintMusixmatchStatus() {
  const status = musixmatchConnection;
  const label = !status.installed ? 'Estensione da installare o abilitare' : !status.tabOpen ? 'Estensione pronta · collega Musixmatch' : status.needsLogin ? 'Completa il login nella scheda Musixmatch' : 'Scheda Musixmatch collegata';
  $$('[data-musixmatch-status]').forEach(el => {
    el.classList.toggle('connected', Boolean(status.tabOpen));
    el.textContent = label;
  });
  $$('[data-musixmatch-alert]').forEach(el => {
    el.hidden = Boolean(status.installed && status.tabOpen && !status.needsLogin);
    if (el.dataset.label === label) return;
    el.dataset.label = label;
    el.innerHTML = el.hidden ? '' : `<button type="button" data-action="show-musixmatch-connection">${icon('info')}<span>${escape(label)}. <strong>Gestisci collegamento</strong></span>${icon('chevron-right')}</button>`;
  });
  refreshIcons();
}

async function refreshMusixmatchStatus() {
  if (connectionCheck) return connectionCheck;
  const generation = sessionGeneration;
  connectionCheck = extensionRequest('STATUS').then(data => { if (generation === sessionGeneration) musixmatchConnection = data; })
    .catch(() => { if (generation === sessionGeneration) musixmatchConnection = { installed: false, tabOpen: false }; })
    .finally(() => { if (generation === sessionGeneration) { paintMusixmatchStatus(); connectionCheck = null; } });
  return connectionCheck;
}

async function connectMusixmatch(button) {
  button.disabled = true;
  try {
    musixmatchConnection = await extensionRequest('CONNECT', {}, 5000);
    paintMusixmatchStatus();
    toast('Accedi su Musixmatch, poi torna a VocalSheet e cerca il brano.');
  } catch (error) {
    if (error.code === 'EXTENSION_UNAVAILABLE' || error.code === 'EXTENSION_RELOADED') installMusixmatchModal();
    else toast(error.message, 'error');
  } finally { if (button.isConnected) button.disabled = false; }
}

async function disconnectMusixmatch() {
  try {
    musixmatchConnection = await extensionRequest('DISCONNECT', {}, 2000);
    paintMusixmatchStatus();
    toast('Collegamento rimosso. La sessione sul sito Musixmatch resta nel browser.');
  } catch (error) { toast(error.message, 'error'); }
}

function musixmatchInstallGuide() {
  return `<div class="extension-install"><p><a class="button secondary" href="/api/extensions/musixmatch/download">Scarica estensione ZIP</a></p><ol><li>Scarica lo ZIP ed estrailo in una cartella stabile sul tuo computer. Conserva la cartella anche dopo l’installazione.</li><li>Apri la gestione estensioni del browser che usi per Musixmatch: <code>brave://extensions</code>, <code>chrome://extensions</code> oppure <code>edge://extensions</code>.</li><li>Attiva <strong>Modalità sviluppatore</strong>, premi <strong>Carica estensione non pacchettizzata</strong> e seleziona la cartella estratta <code>vocalsheet-musixmatch</code>, quella che contiene <code>manifest.json</code>.</li><li>Ricarica questa pagina e premi <strong>Collega Musixmatch</strong>. Completa il login nella scheda del sito, poi torna qui per cercare.</li></ol><p>L’estensione legge soltanto risultati e testi dalle pagine Musixmatch. Cookie e credenziali restano nel browser. Se il sito richiede un nuovo accesso, lo completi nella stessa scheda.</p><p>Dopo un aggiornamento dell’estensione premi “Ricarica” nella gestione estensioni e ricarica anche VocalSheet.</p></div>`;
}

function installMusixmatchModal() {
  const guide = $('#connection-install-guide');
  if (guide) {
    guide.innerHTML = musixmatchInstallGuide();
    guide.hidden = false;
    guide.scrollIntoView?.({ block: 'nearest' });
    return;
  }
  openModal('Collega il tuo browser.', 'Installa una volta l’estensione locale VocalSheet · Musixmatch.', `${musixmatchInstallGuide()}<div class="modal-actions"><button class="button primary" data-action="close-modal">Ho capito</button></div>`, { wide: true });
}

async function musixmatchRequest(action, payload) {
  const generation = sessionGeneration;
  const status = await extensionRequest('STATUS');
  if (generation !== sessionGeneration) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
  musixmatchConnection = status;
  paintMusixmatchStatus();
  let result;
  try { result = await extensionRequest(action, payload); }
  catch (error) { if (generation === sessionGeneration) refreshMusixmatchStatus(); throw error; }
  if (generation !== sessionGeneration) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
  return result;
}

function syncMusixmatchModal(id) {
  const song = songById(id);
  const path = musixmatchSongLocation(song);
  if (!path) return toast('Questo brano non ha un collegamento Musixmatch valido.', 'error');
  if (pendingSaves || saveError) return toast('Completa il salvataggio o conserva la copia di emergenza e ricarica prima di sincronizzare.', 'error');
  const original = JSON.stringify(song);
  const generation = sessionGeneration;
  openModal('Sincronizzare con Musixmatch?', `Vuoi controllare gli aggiornamenti di “${song.title}”?`, `${musixmatchControls()}<div class="info-box">${icon('info')}<span>Il testo, il titolo, l’artista, l’album e la cover disponibili su Musixmatch sostituiranno quelli attuali, anche se modificati a mano. Gli audio e le impostazioni dei brani nelle scalette saranno conservati. L’aggiornamento vale in tutte le scalette.</span></div><p id="sync-feedback" role="status" aria-live="polite"></p><div class="modal-actions"><button class="button secondary" data-action="close-modal">Annulla</button><button class="button primary" id="confirm-sync">${icon('refresh-cw')} Controlla e aggiorna</button></div>`);
  refreshMusixmatchStatus();
  const button = $('#confirm-sync');
  const feedback = $('#sync-feedback');
  button.addEventListener('click', async () => {
    button.disabled = true; feedback.textContent = 'Recupero del brano da Musixmatch…';
    let saving = false;
    try {
      const result = await musixmatchRequest('LYRICS', { path, ...(song.trackId ? { trackId: song.trackId } : {}) });
      if (generation !== sessionGeneration || !button.isConnected) return;
      if (pendingSaves || saveError || JSON.stringify(songById(id)) !== original) throw new Error('Il brano è cambiato durante il controllo. Riapri la sincronizzazione per riprovare.');
      musixmatchSongUpdate(song, result);
      committingMusixmatch = true; saving = true; pendingSaves++; paintSaveStatus();
      $$('.modal button').forEach(el => { el.disabled = true; });
      feedback.textContent = 'Verifica e salvataggio degli aggiornamenti…';
      const updated = await api.request(`/songs/${id}/musixmatch`, { method: 'POST', body: result, revision: true });
      if (generation !== sessionGeneration) return;
      state = updated.workspace; saver = new WorkspaceSaver(api, state);
      api.request('/backup?metadata=1').then(backup => { if (generation === sessionGeneration) cachedAttachments = backup.attachments; }).catch(() => {});
      committingMusixmatch = false; closeModal(); render();
      toast(updated.changed ? 'Brano aggiornato da Musixmatch' : 'Il brano è già aggiornato');
    } catch (error) {
      if (generation !== sessionGeneration || error.code === 'ABORTED') return;
      if (feedback.isConnected) feedback.textContent = error.message;
      if ([401, 412].includes(error.status)) { saveError = error; paintSaveStatus(); }
    } finally {
      committingMusixmatch = false;
      if (saving && generation === sessionGeneration) { pendingSaves--; paintSaveStatus(); }
      if (button.isConnected) $$('.modal button').forEach(el => { el.disabled = false; });
    }
  });
}

function addSongModal() {
  if (!setlist() && view === 'setlist') return setlistEditor(true);
  openModal('Aggiungi brano', '', `<div id="add-song-search"><div class="modal-tabs" role="tablist" aria-label="Origine del brano"><button class="active" data-source="library" role="tab" aria-selected="true">${icon('library')} La tua libreria</button><button data-source="online" role="tab" aria-selected="false">${icon('search')} Cerca online</button><button data-source="musixmatch" role="tab" aria-selected="false">${icon('search')} Musixmatch</button></div><div id="add-song-content"></div><div class="create-song-prompt"><span>La tua canzone non c’è ancora?</span><button class="text-button" data-action="new-song-for-set">Scrivila tu ${icon('arrow-up-right')}</button></div></div><div id="add-song-connection" hidden></div>`, { wide: true });
  const searchPanel = $('#add-song-search');
  const connectionPanel = $('#add-song-connection');
  let connectionTrigger;
  function returnToSearch() {
    connectionPanel.hidden = true;
    connectionPanel.innerHTML = '';
    searchPanel.hidden = false;
    refreshMusixmatchStatus();
    (connectionTrigger?.isConnected && !connectionTrigger.closest('[hidden]') ? connectionTrigger : $('#musixmatch-search [name="title"]'))?.focus();
  }
  $('.modal-content').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.action === 'show-musixmatch-connection') {
      connectionTrigger = button;
      searchPanel.hidden = true;
      connectionPanel.hidden = false;
      connectionPanel.innerHTML = `<h3>Collegamento Musixmatch</h3>${musixmatchControls()}<div id="connection-install-guide" hidden></div><button type="button" class="button secondary" data-action="return-to-search">${icon('arrow-left')} Torna alla ricerca</button>`;
      refreshIcons();
      refreshMusixmatchStatus();
      $('[data-action="connect-musixmatch"]', connectionPanel).focus();
    } else if (button?.dataset.action === 'return-to-search') {
      returnToSearch();
    }
  });
  $('.modal').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !connectionPanel.hidden) {
      event.stopPropagation();
      returnToSearch();
    }
  });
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
    $('#add-song-content').innerHTML = `<div class="musixmatch-alert" data-musixmatch-alert role="alert" hidden></div><form id="musixmatch-search"><div class="form-row"><label>Titolo del brano<input name="title" placeholder="Cerca un titolo…" maxlength="200" /></label><label>Artista<input name="artist" placeholder="Cerca un artista…" maxlength="200" /></label></div><button type="submit" class="button primary">${icon('search')} Cerca brani</button></form><div class="api-notice">${icon('info')}<span>Ricerca e testi vengono letti nella scheda Musixmatch collegata, usando la sessione del tuo browser.</span></div><div class="add-results" id="add-results"><div class="search-empty">${icon('audio-lines')}<p>La prossima canzone è a una ricerca di distanza.</p><small>Lyrics powered by Musixmatch</small></div></div>`;
    refreshIcons();
    refreshMusixmatchStatus();
    $('#musixmatch-search').addEventListener('submit', async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.target));
      if (!data.title.trim() && !data.artist.trim()) return toast('Inserisci almeno un titolo o un artista.', 'error');
      const button = $('button[type="submit"]', event.target);
      button.disabled = true; button.innerHTML = `${icon('loader-circle', 'spinning')} Ricerca in corso…`; refreshIcons();
      const resultEl = $('#add-results');
      try {
        const result = await musixmatchRequest('SEARCH', data);
        if (!resultEl.isConnected) return;
        const unique = [...new Map(result.tracks.map(s => [s.id, s])).values()];
        musixmatchResults = unique;
        resultEl.innerHTML = unique.map(resultHTML).join('') || '<div class="empty-list"><p>Nessun risultato. Prova con un altro titolo o artista.</p></div>';
      } catch (error) {
        if (resultEl.isConnected) {
          resultEl.innerHTML = `<div class="inline-error" role="alert">${icon('info')}<span>${escape(error.message)} <button type="button" class="text-button" data-action="show-musixmatch-connection">Gestisci collegamento</button></span></div>`;
          refreshMusixmatchStatus();
        }
      }
      finally { if (button.isConnected) { button.disabled = false; button.innerHTML = `${icon('search')} Cerca brani`; refreshIcons(); } }
    });
  }
  const tabs = $$('.modal-tabs button');
  $('.modal-tabs').addEventListener('keydown', event => {
    const index = tabs.indexOf(event.target);
    if (index < 0 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    tabs[(index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length].focus();
  });
  tabs.forEach(button => button.addEventListener('click', () => {
    if (button.classList.contains('active')) return;
    tabs.forEach(b => { b.classList.toggle('active', b === button); b.setAttribute('aria-selected', b === button); });
    disposeSearch?.();
    disposeSearch = null;
    if (button.dataset.source === 'online') {
      disposeSearch = lyricsSearch($('#add-song-content'), { api, escape,
        choose: (version, { title, artist, album }) => songEditor(null, false, { title, artist, album, ...version }),
      });
    } else if (button.dataset.source === 'library') {
      showLocal();
      $('#add-local-search').focus();
    } else showMusixmatch();
  }));
  showLocal();
}

let musixmatchResults = [];
function resultHTML(song) {
  const added = setlist()?.songIds.includes(song.id);
  return `<article class="search-result">${cover(song)}<div><strong>${escape(song.title)}</strong><span>${escape(song.artist)}</span><small>${escape(song.album || 'Album non disponibile')}</small></div><button class="button ${added ? 'added-button' : 'secondary'}" data-action="add-result" data-id="${escape(song.id)}" ${added ? 'disabled' : ''}>${icon(added ? 'check' : 'plus')}<span>${added ? 'Aggiunto' : setlist() ? 'Aggiungi' : 'Salva in libreria'}</span></button></article>`;
}

async function addResult(id, button, withoutLyrics = false) {
  if (button.disabled) return;
  const generation = sessionGeneration;
  let song = songById(id);
  if (setlist()?.songIds.includes(id)) return;
  let lyricError = '';
  if (!song) {
    const result = musixmatchResults.find(s => s.id === id); if (!result) return;
    button.disabled = true; button.innerHTML = `${icon('loader-circle', 'spinning')} Aggiungo…`; refreshIcons();
    song = { ...result };
    try { if (!withoutLyrics) song = musixmatchSongUpdate(song, await musixmatchRequest('LYRICS', { path: song.lyricsPath, trackId: song.trackId })); }
    catch (error) {
      if (error.code === 'ABORTED' || generation !== sessionGeneration || !button.isConnected) return;
      button.disabled = false; button.innerHTML = `${icon('plus')} Riprova`; refreshIcons();
      let feedback = $('.lyrics-import-error', button.closest('.search-result'));
      if (!feedback) {
        feedback = document.createElement('div'); feedback.className = 'lyrics-import-error';
        $('div', button.closest('.search-result')).append(feedback);
      }
      feedback.innerHTML = `<p role="alert">${escape(error.message)}</p><button class="text-button" data-action="add-without-lyrics" data-id="${escape(id)}">Aggiungi senza testo</button>`;
      return;
    }
    if (withoutLyrics) lyricError = 'Potrai aggiungere il testo dall’editor.';
    if (generation !== sessionGeneration || !button.isConnected) return;
    id = song.id = newSongId();
    state.songs.push(song);
  }
  if (setlist()) { setlist().songIds.push(id); state.selectedSongId = id; }
  if (!await persist()) { if (button.isConnected) button.disabled = false; return; }
  render();
  if (button.isConnected) { button.disabled = true; button.className = 'button added-button'; button.innerHTML = `${icon('check')} Aggiunto`; refreshIcons(); }
  toast(lyricError ? `Brano aggiunto senza testo. ${lyricError}` : `${song.title}: ${setlist() ? 'aggiunto alla scaletta' : 'salvato nella libreria'}`, lyricError ? 'error' : 'success');
}

function layoutModal() {
  const target = setlist();
  if (!target) return toast('Crea o seleziona una scaletta per personalizzare i fogli.', 'error');
  openModal('Una pagina fatta per te.', `Impaginazione di “${target.name}”. Le modifiche valgono solo per questa scaletta.`, `<form id="layout-form"><div class="form-row"><label>Dimensione del testo<select name="fontSize">${[12,14,15,16,17,18,20,22,24].map(n => `<option value="${n}" ${pageLayout().fontSize === n ? 'selected' : ''}>${n} px${n === 17 ? ' · Consigliata' : ''}</option>`).join('')}</select></label><label>Carattere<select name="font"><option value="sans" ${pageLayout().font === 'sans' ? 'selected' : ''}>DM Sans · Essenziale</option><option value="serif" ${pageLayout().font === 'serif' ? 'selected' : ''}>Georgia · Classico</option></select></label></div><label>Colonne<div class="column-options"><label><input type="radio" name="columns" value="1" ${pageLayout().columns === 1 ? 'checked' : ''} />${icon('align-left')} Una colonna</label><label><input type="radio" name="columns" value="2" ${pageLayout().columns === 2 ? 'checked' : ''} />${icon('columns-2')} Due colonne</label></div></label><label class="checkbox-label"><input type="checkbox" name="showNotes" ${pageLayout().showNotes ? 'checked' : ''} /> Mostra le note per il live sul foglio</label><div class="info-box">${icon('info')}<span>Formato A4 verticale, con margini ampi. I brani lunghi continuano automaticamente sul foglio successivo.</span></div><div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Annulla</button><button type="submit" class="button primary">${icon('check')} Applica impaginazione</button></div></form>`);
  $('#layout-form').addEventListener('submit', async event => {
    event.preventDefault(); const data = new FormData(event.target);
    const destination = state.setlists.find(set => set.id === target.id);
    if (!destination) return toast('La scaletta non è più disponibile.', 'error');
    destination.layout = { fontSize: Number(data.get('fontSize')), font: data.get('font'), columns: Number(data.get('columns')), showNotes: data.has('showNotes') };
    if (!await persist()) return; closeModal(); render(); toast('Impaginazione aggiornata');
  });
}

function exportModal(print = false) {
  if (!pages.length) return;
  openModal(print ? 'La tua musica, su carta.' : 'Pronta per salire sul palco.', `${pages.length} ${pages.length === 1 ? 'pagina A4' : 'pagine A4'} · ${setlist().name}`, `<form id="export-form"><div class="export-preview">${icon(print ? 'printer' : 'file-down')}<div><strong>${escape(setlist().name)}.pdf</strong><span>Formato A4 · impaginazione ottimizzata</span></div><span class="file-badge">PDF</span></div><div class="export-options"><label><input type="radio" name="scope" value="all" checked /><span><strong>Intera scaletta</strong><small>Tutti i brani, nell’ordine che hai scelto · ${pages.length} pagine</small></span></label><label><input type="radio" name="scope" value="current" /><span><strong>Pagina corrente</strong><small>La pagina ${currentPage + 1} visibile nell’anteprima</small></span></label><label><input type="radio" name="scope" value="range" /><span><strong>Un intervallo di pagine</strong><small>Solo quelle che ti servono</small></span></label></div><label id="range-label" hidden>Pagine da ${print ? 'stampare' : 'esportare'}<input name="range" placeholder="Ad esempio: 1-3, 5" /><small>Puoi combinare intervalli e pagine singole.</small></label><div id="export-error" class="form-error" role="alert"></div><div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annulla</button><button class="button primary" id="export-submit" type="submit">${icon(print ? 'printer' : 'download')} ${print ? 'Apri stampa' : 'Scarica PDF'}</button></div></form>`);
  $$('input[name="scope"]').forEach(input => input.addEventListener('change', () => { const range = $('input[name="scope"]:checked').value === 'range'; $('#range-label').hidden = !range; $('input[name="range"]').required = range; }));
  $('#export-form').addEventListener('submit', async event => {
    event.preventDefault();
    const generation = sessionGeneration;
    const data = new FormData(event.target);
    let indices;
    try { indices = data.get('scope') === 'all' ? pages.map((_, i) => i) : data.get('scope') === 'current' ? [currentPage] : parsePageRange(data.get('range'), pages.length); }
    catch (error) { $('#export-error').textContent = error.message; return; }
    if (print) {
      $('#print-root').innerHTML = indices.map(index => paperHTML(pages[index], index, pages.length)).join('');
      closeModal();
      await Promise.all($$('#print-root img').map(img => img.decode().catch(() => {})));
      if (generation !== sessionGeneration) return;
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
  const generation = sessionGeneration;
  isExporting = true;
  try {
    await document.fonts.ready;
    const { jsPDF } = await import('jspdf');
    if (generation !== sessionGeneration) throw new Error('Esportazione annullata.');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    doc.setProperties({ title: setlist().name, subject: 'Scaletta musicale', creator: 'VocalSheet' });
    for (let offset = 0; offset < indices.length; offset++) {
      if (offset) doc.addPage('a4', 'portrait');
      const pageIndex = indices[offset];
      const canvas = await drawPage(pages[pageIndex], pageIndex, pages.length);
      if (generation !== sessionGeneration) throw new Error('Esportazione annullata.');
      doc.addImage(canvas.toDataURL('image/jpeg', .96), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    if (generation !== sessionGeneration) throw new Error('Esportazione annullata.');
    doc.save(`${setlist().name.replace(/[<>:"/\\|?*]/g, '-')}.pdf`);
  } finally { isExporting = false; }
}

async function drawPage(page, index, total) {
  const canvas = document.createElement('canvas');
  canvas.width = PAPER.width * 2; canvas.height = PAPER.height * 2;
  const ctx = canvas.getContext('2d'); ctx.scale(2, 2);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PAPER.width, PAPER.height);
  const song = songById(page.songId);
  const text = (value, x, y, size, color = '#352b25', weight = 400, family = '"DM Sans", sans-serif') => { ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${family}`; ctx.fillText(value, x, y); };
  text(`VOCALSHEET  /  ${setlist().name.toUpperCase()}`, 62, 48, 10, '#7f7065', 600);
  text(String(setSongs().findIndex(s => s.id === song.id) + 1).padStart(2, '0'), 713, 48, 11, '#7f7065');
  // Fit unusually long titles without clipping into the album cover.
  let size = 34;
  do { ctx.font = `700 ${size}px Manrope, sans-serif`; if (ctx.measureText(song.title).width <= 530 || size <= 16) break; size--; } while (size > 16);
  text(song.title, 62, 115, size, '#3e2b21', 700, 'Manrope, sans-serif');
  text(`${song.artist}${page.continuation ? ` · continua ${page.continuation + 1}` : ''}`, 63, 147, 17, '#796b60');
  try {
    const img = new Image(); img.crossOrigin = 'anonymous';
    if (!coverUrl(song.cover)) throw new Error('no cover');
    img.src = coverUrl(song.cover);
    await Promise.race([img.decode(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000))]);
    // Validate CORS on a scratch canvas before touching the PDF canvas.
    const scratch = document.createElement('canvas'); scratch.width = 2; scratch.height = 2;
    scratch.getContext('2d').drawImage(img, 0, 0, 2, 2); scratch.toDataURL();
    ctx.save(); ctx.beginPath(); ctx.roundRect(644, 85, 88, 88, 3); ctx.clip(); ctx.drawImage(img, 644, 85, 88, 88); ctx.restore();
  } catch {
    ctx.fillStyle = '#efe8e4'; ctx.fillRect(644, 85, 88, 88);
    ctx.save(); ctx.translate(670.4, 111.4); ctx.scale(35.2 / 24, 35.2 / 24);
    ctx.strokeStyle = '#877468'; ctx.globalAlpha = .7; ctx.lineWidth = 1.5; ctx.lineCap = ctx.lineJoin = 'round';
    ctx.stroke(new Path2D('M9 18V5l12-2v13M9 9l12-2'));
    for (const [x, y] of [[6, 18], [18, 16]]) { ctx.beginPath(); ctx.ellipse(x, y, 3, 3, 0, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  ctx.strokeStyle = '#e9dfd4'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(62, 214); ctx.lineTo(732, 214); ctx.stroke();
  const colWidth = (670 - PAPER.gap * (pageLayout().columns - 1)) / pageLayout().columns;
  page.columns.forEach((column, col) => column.forEach((line, row) => {
    text(line.label ? line.text.slice(1, -1) : line.text, 62 + col * (colWidth + PAPER.gap), PAPER.bodyTop + row * page.lineHeight + pageLayout().fontSize,
      line.label ? pageLayout().fontSize * .68 : pageLayout().fontSize, line.label ? '#8b4d2b' : '#3e342d', line.label ? 700 : 400, textFont());
  }));
  paperFootnotes(song).forEach((note, row) => text(note, 62, 1035 + row * 14, 10, '#7c6e62', 'italic 400'));
  ctx.beginPath(); ctx.moveTo(62, 1060); ctx.lineTo(732, 1060); ctx.stroke();
  text(`${setlist().name}  ·  ${song.album || 'La tua musica'}`.slice(0, 100), 62, 1084, 10, '#7c6e62');
  text(`${String(index + 1).padStart(2, '0')}  / ${String(total).padStart(2, '0')}`, 694, 1084, 10, '#776354');
  return canvas;
}

async function loadWorkspace() {
  const generation = sessionGeneration;
  const result = await api.request('/workspace');
  const backup = await api.request('/backup?metadata=1');
  if (generation !== sessionGeneration) return;
  audioPlayer.reset();
  state = result.workspace; cachedAttachments = backup.attachments;
  saver = new WorkspaceSaver(api, state); saveError = null;
  pendingSaves = 0; saveSequence = 0; currentPage = 0;
  closeModal(); render();
  void audioCompanion.recover(api);
}

function clearAccount() {
  closeAudioNotifications();
  void audioCompanion.forget();
  closeAudioPanel(false);
  audioPlayer.reset();
  savingSong = false;
  sessionGeneration++; api.reset(); user = null; saver = null;
  state = createInitialState(); pendingSaves = 0; saveError = null; cachedAttachments = [];
  musixmatchResults = []; musixmatchConnection = { installed: false, tabOpen: false };
  connectionCheck = null; currentPage = 0; pages = []; searchTerm = ''; view = 'setlist';
  adminAccounts = []; adminQuery = ''; adminStatus = 'all'; adminRole = 'all'; adminPage = 0; adminLoading = false; adminError = ''; adminRequest++;
  setlistsQuery = ''; setlistsSort = 'name-asc'; setlistsPage = 0;
  selectedTab = 'preview'; stageMode = false; sidebarOpen = false; dragFrom = null;
  for (const url of downloadUrls) URL.revokeObjectURL(url);
  downloadUrls.clear();
  closeModal(); $('#print-root').innerHTML = ''; document.body.classList.remove('stage-mode'); render();
}

async function logout() {
  if (pendingSaves || saveError) return confirmDialog('Uscire dallo studio?', 'Ci sono modifiche non confermate. Scarica prima una copia di emergenza.', () => performLogout(), 'Esci');
  return performLogout();
}

async function performLogout() {
  const csrf = api.csrf;
  clearAccount(); api.csrf = csrf;
  try { await api.request('/auth/logout', { method: 'POST', body: {} }); api.reset(); }
  catch (error) { toast(`Uscita non confermata dal server. ${error.message}`, 'error'); }
}

function renderAccess(changePassword = false) {
  paperViewport.disconnect();
  closeAudioPanel(false);
  audioPlayer.reset();
  resizeObserver?.disconnect();
  applyTheme();
  const change = Boolean(user?.mustChangePassword || changePassword);
  $('#app').innerHTML = `<main class="access-page"><section class="access-card"><div class="brand">VocalSheet</div><h1>${change ? 'Scegli la tua password' : 'Accedi al tuo studio'}</h1><p>${change ? `Usa da 12 a 1024 caratteri. ${user?.mustChangePassword ? 'La password temporanea va cambiata prima di aprire lo studio.' : 'Puoi tornare alle impostazioni senza modificarla.'}` : 'Libreria e scalette private, nel database locale.'}</p><form id="access-form">${change ? '' : '<label>Email<input name="email" type="email" autocomplete="username" required maxlength="254" /></label>'}<label>${change ? 'Password attuale o temporanea' : 'Password'}<input name="password" type="password" autocomplete="current-password" required maxlength="1024" /></label>${change ? '<label>Nuova password<input name="newPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="1024" /></label><label>Ripeti la nuova password<input name="confirmation" type="password" autocomplete="new-password" required minlength="12" maxlength="1024" /></label>' : ''}<p id="access-error" class="inline-error" role="alert"></p><button class="button primary" type="submit">${change ? 'Cambia password' : 'Accedi'}</button>${change && !user?.mustChangePassword ? '<button class="button secondary" type="button" data-action="cancel-password-change">Torna alle impostazioni</button>' : ''}${user ? '<button class="button secondary" type="button" data-action="logout">Esci</button>' : ''}</form>${change ? '' : '<p class="muted">Gli account sono creati dall’amministratore. Primo avvio: esegui <code>npm run admin:init</code> nel terminale del progetto.</p>'}</section></main>`;
  $('#access-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.target));
    const button = $('button[type="submit"]', event.target); const errorEl = $('#access-error');
    const cancelButton = $('[data-action="cancel-password-change"]', event.target);
    button.disabled = true; if (cancelButton) cancelButton.disabled = true; errorEl.textContent = '';
    try {
      if (change && form.newPassword !== form.confirmation) throw new Error('Le nuove password non coincidono.');
      const result = await api.request(change ? '/auth/change-password' : '/auth/login', {
        method: 'POST', body: change ? { currentPassword: form.password, password: form.newPassword } : form,
      });
      user = result.user;
      if (user.mustChangePassword) renderAccess(); else await loadWorkspace();
    } catch (error) { if (errorEl.isConnected) { errorEl.textContent = error.message; button.disabled = false; if (cancelButton) cancelButton.disabled = false; } }
  });
  refreshIcons(); requestAnimationFrame(() => $('#access-form input')?.focus());
}

function showTemporaryPassword(password) {
  openModal('Password temporanea', 'Mostrata una sola volta. Consegnala all’utente tramite un canale esterno.', `<label>Password temporanea<input readonly value="${escape(password)}" autocomplete="off" /></label><p>Al primo accesso sarà obbligatorio cambiarla.</p><div class="modal-actions"><button class="button primary" data-action="close-modal">Torna agli utenti</button></div>`);
}

function adminDate(value) {
  return value ? new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium' }).format(new Date(value)) : 'Mai effettuato';
}

function renderAdmin() {
  const active = adminAccounts.filter(account => account.active).length;
  return `<section class="admin-page" aria-labelledby="admin-title">
    <div class="page-heading"><div><span class="eyebrow">AMMINISTRAZIONE LOCALE</span><h1 id="admin-title" tabindex="-1">Gestione utenti</h1><p>Un posto per ogni persona. Gestisci gli accessi al tuo studio.</p></div><button class="button primary" data-action="admin-create">${icon('plus')} Nuovo utente</button></div>
    <div class="admin-overview" aria-label="Riepilogo account"><div><span>Account totali</span><strong>${adminLoading ? '—' : adminAccounts.length}</strong></div><div><span>Attivi</span><strong>${adminLoading ? '—' : active}</strong></div><div><span>Disabilitati</span><strong>${adminLoading ? '—' : adminAccounts.length - active}</strong></div></div>
    <section class="admin-directory" aria-label="Elenco utenti"><div class="admin-toolbar"><div class="song-search">${icon('search')}<input id="admin-search" type="search" aria-label="Cerca utenti per nome o email" placeholder="Cerca per nome o email…" value="${escape(adminQuery)}" /></div><label>Stato<select id="admin-status"><option value="all">Tutti gli stati</option><option value="active" ${adminStatus === 'active' ? 'selected' : ''}>Attivi</option><option value="disabled" ${adminStatus === 'disabled' ? 'selected' : ''}>Disabilitati</option></select></label><label>Ruolo<select id="admin-role"><option value="all">Tutti i ruoli</option><option value="admin" ${adminRole === 'admin' ? 'selected' : ''}>Amministratori</option><option value="user" ${adminRole === 'user' ? 'selected' : ''}>Utenti</option></select></label><button class="text-button" data-action="admin-clear">Azzera filtri</button><button class="icon-button" data-action="admin-refresh" aria-label="Aggiorna elenco utenti" ${adminLoading ? 'disabled' : ''}>${icon('refresh-cw')}</button></div><div id="admin-results" aria-busy="${adminLoading}">${renderAdminResults()}</div></section>
    <p class="admin-privacy">${icon('info')} Ogni libreria resta privata. L’amministrazione gestisce gli account, senza accedere ai contenuti degli altri utenti.</p></section>`;
}

function renderAdminResults() {
  if (adminLoading) return '<p class="admin-empty" role="status">Caricamento degli utenti…</p>';
  if (adminError) return `<div class="admin-empty"><p role="alert">${escape(adminError)}</p><button class="button secondary" data-action="admin-refresh">Riprova</button></div>`;
  const query = adminQuery.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('it');
  const accounts = adminAccounts.filter(account => `${account.name} ${account.email}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('it').includes(query) && (adminStatus === 'all' || account.active === (adminStatus === 'active')) && (adminRole === 'all' || account.role === adminRole)).sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }) || a.email.localeCompare(b.email));
  adminPage = Math.max(0, Math.min(adminPage, Math.ceil(accounts.length / ADMIN_PAGE_SIZE) - 1));
  if (!accounts.length) return '<div class="admin-empty"><h2>Nessun utente trovato</h2><p>Prova un altro nome oppure modifica i filtri.</p></div>';
  return `<div class="admin-table-scroll" data-scroll-region="users" tabindex="0" role="region" aria-label="Account dello studio"><table class="admin-table"><caption class="sr-only">Account dello studio</caption><thead><tr><th scope="col">Utente</th><th scope="col">Ruolo</th><th scope="col">Stato</th><th scope="col">Ultimo accesso</th><th scope="col"><span class="sr-only">Azioni</span></th></tr></thead><tbody>${accounts.slice(adminPage * ADMIN_PAGE_SIZE, (adminPage + 1) * ADMIN_PAGE_SIZE).map(account => `<tr><td><div class="admin-identity"><span class="admin-initial" aria-hidden="true">${escape(account.name.trim().charAt(0).toLocaleUpperCase('it'))}</span><div><strong>${escape(account.name)}${account.id === user.id ? '<small class="admin-self">Tu</small>' : ''}</strong><span>${escape(account.email)}</span></div></div></td><td data-label="Ruolo">${account.role === 'admin' ? 'Amministratore' : 'Utente'}</td><td data-label="Stato"><span class="admin-badge ${account.active ? 'is-active' : ''}">${account.active ? 'Attivo' : 'Disabilitato'}</span></td><td data-label="Ultimo accesso">${escape(adminDate(account.lastLogin))}</td><td><button class="button secondary" data-action="admin-account" data-id="${escape(account.id)}" aria-label="Gestisci ${escape(account.name)}">Gestisci ${icon('chevron-right')}</button></td></tr>`).join('')}</tbody></table></div><div class="admin-pagination"><span role="status">${adminPage * ADMIN_PAGE_SIZE + 1}–${Math.min((adminPage + 1) * ADMIN_PAGE_SIZE, accounts.length)} di ${accounts.length} utenti</span><div><button class="icon-button" data-action="admin-prev" aria-label="Pagina utenti precedente" ${adminPage === 0 ? 'disabled' : ''}>${icon('chevron-left')}</button><span>Pagina ${adminPage + 1} di ${Math.ceil(accounts.length / ADMIN_PAGE_SIZE)}</span><button class="icon-button" data-action="admin-next" aria-label="Pagina utenti successiva" ${(adminPage + 1) * ADMIN_PAGE_SIZE >= accounts.length ? 'disabled' : ''}>${icon('chevron-right')}</button></div></div>`;
}

function paintAdminResults() {
  const root = $('#admin-results');
  if (!root) return;
  root.innerHTML = renderAdminResults();
  refreshIcons();
}

function bindAdmin() {
  $('#admin-search').addEventListener('input', event => { adminQuery = event.target.value; adminPage = 0; paintAdminResults(); });
  $('#admin-status').addEventListener('change', event => { adminStatus = event.target.value; adminPage = 0; paintAdminResults(); });
  $('#admin-role').addEventListener('change', event => { adminRole = event.target.value; adminPage = 0; paintAdminResults(); });
}

function renderAdminPreservingFocus() {
  const focused = document.activeElement;
  const id = focused?.id;
  const action = focused?.dataset.action;
  const start = focused?.selectionStart;
  const end = focused?.selectionEnd;
  render();
  const target = id ? document.getElementById(id) : action ? $(`[data-action="${action}"]`) : null;
  if (target && !target.disabled) {
    target.focus({ preventScroll: true });
    if (typeof start === 'number') target.setSelectionRange(start, end);
  }
}

async function refreshAdmin() {
  if (user?.role !== 'admin') return;
  const generation = sessionGeneration;
  const request = ++adminRequest;
  adminLoading = true; adminError = '';
  if (view === 'admin') renderAdminPreservingFocus();
  try {
    const result = await api.request('/admin/users');
    if (generation !== sessionGeneration || request !== adminRequest) return;
    adminAccounts = result.users;
  } catch (error) {
    if (generation !== sessionGeneration || request !== adminRequest) return;
    adminError = error.message;
  } finally {
    if (generation === sessionGeneration && request === adminRequest) {
      adminLoading = false;
      if (view === 'admin') renderAdminPreservingFocus();
    }
  }
}

async function adminUsers() {
  if (user?.role !== 'admin') return;
  closeModal(); sidebarOpen = false; stageMode = false; view = 'admin';
  const loading = refreshAdmin();
  $('#admin-title')?.focus();
  await loading;
}

function createAdminUser() {
  openModal('Nuovo utente', 'Crea un account ordinario con libreria e scalette private.', `<form id="create-user-form"><label>Nome<input name="name" autocomplete="name" required maxlength="100" /></label><label>Email<input name="email" type="email" autocomplete="email" required maxlength="254" /></label><p class="field-hint">La password temporanea sarà mostrata una sola volta. L’utente dovrà cambiarla al primo accesso.</p><p class="inline-error" role="alert" id="admin-error"></p><div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annulla</button><button class="button primary" type="submit">Crea utente</button></div></form>`);
  $('#create-user-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target; const button = $('[type="submit"]', form); button.disabled = true;
    const generation = sessionGeneration;
    try {
      const result = await api.request('/admin/users', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      if (generation !== sessionGeneration) return;
      await refreshAdmin();
      if (generation !== sessionGeneration) return;
      $('[data-action="admin-create"]')?.focus();
      showTemporaryPassword(result.temporaryPassword);
    } catch (error) { if (form.isConnected) { $('#admin-error').textContent = error.message; button.disabled = false; } }
  });
}

function manageAdminAccount(id) {
  const account = adminAccounts.find(account => account.id === id);
  if (!account) return;
  const accountAction = (operation, symbol, title, description, extraClass = '') => `<button class="admin-account-action ${extraClass}" data-user-op="${operation}"><span class="admin-action-icon">${icon(symbol)}</span><span class="admin-action-copy"><strong>${title}</strong><small>${description}</small></span>${icon('chevron-right', 'admin-action-chevron')}</button>`;
  openModal('Gestisci account', '', `<div class="admin-account-panel">
    <div class="admin-account-profile"><span class="admin-profile-avatar" aria-hidden="true">${escape(account.name.trim().charAt(0).toLocaleUpperCase('it'))}</span><div><h3>${escape(account.name)}${account.id === user.id ? '<span class="admin-self">Tu</span>' : ''}</h3><p>${escape(account.email)}</p><div class="admin-profile-badges"><span>${account.role === 'admin' ? 'Amministratore' : 'Utente'}</span><span class="admin-badge ${account.active ? 'is-active' : ''}">${account.active ? 'Attivo' : 'Disabilitato'}</span></div></div></div>
    <p class="admin-profile-created">Account creato il ${escape(adminDate(account.createdAt))}</p>
    <div class="admin-account-actions" role="group" aria-label="Profilo e sicurezza">
      ${accountAction('rename', 'pencil', 'Modifica nome', 'Aggiorna il nome visualizzato nello studio.')}
      ${accountAction('reset-password', 'refresh-cw', 'Reset password', 'Genera una nuova password temporanea.')}
      ${accountAction('revoke-sessions', 'monitor', 'Revoca sessioni', 'Richiedi un nuovo accesso su tutti i dispositivi.')}
    </div>
    <div class="admin-account-access">${account.active ? accountAction('disable', 'x', 'Disabilita account', 'Sospendi l’accesso e termina le sessioni attive.', 'admin-account-disable') : accountAction('enable', 'check', 'Riattiva account', 'Consenti di nuovo l’accesso allo studio.')}</div>
    ${account.id === user.id ? `<div class="admin-account-notice">${icon('info')}<p>Stai gestendo il tuo account. Le operazioni di sicurezza interrompono anche questa sessione.</p></div>` : ''}
    <p class="admin-account-footnote">Brani, audio e scalette vengono conservati.</p>
  </div>`, { account: true, initialFocus: '[data-user-op="rename"]' });
  $$('[data-user-op]').forEach(button => button.addEventListener('click', () => {
    const operation = button.dataset.userOp;
    if (operation === 'rename') {
      openModal('Modifica nome', account.email, `<form id="rename-user"><label>Nome<input name="name" required maxlength="100" value="${escape(account.name)}" /></label><button class="button primary" type="submit">Salva nome</button><p id="rename-error" role="alert"></p></form>`);
      $('#rename-user').addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.target; const submit = $('[type="submit"]', form); submit.disabled = true;
        const generation = sessionGeneration;
        try {
          const name = new FormData(form).get('name');
          await api.request(`/admin/users/${account.id}`, { method: 'PATCH', body: { name } });
          if (generation !== sessionGeneration) return;
          if (account.id === user.id) user.name = name;
          closeModal(); await refreshAdmin();
          if (generation !== sessionGeneration) return;
          $(`[data-action="admin-account"][data-id="${account.id}"]`)?.focus();
          toast('Nome aggiornato');
        } catch (error) { if (form.isConnected) { $('#rename-error').textContent = error.message; submit.disabled = false; } }
      });
    } else confirmDialog($('strong', button).textContent + '?', `${account.email}. I dati musicali saranno conservati.${['reset-password', 'revoke-sessions', 'disable'].includes(operation) ? ' Le sessioni attive saranno terminate.' : ''}`, async () => {
      const generation = sessionGeneration;
      try {
        const result = await api.request(`/admin/users/${account.id}${['reset-password', 'revoke-sessions'].includes(operation) ? '/' + operation : ''}`, { method: ['disable', 'enable'].includes(operation) ? 'PATCH' : 'POST', body: ['disable', 'enable'].includes(operation) ? { active: operation === 'enable' } : {} });
        if (generation !== sessionGeneration) return;
        if (account.id === user.id && ['reset-password', 'revoke-sessions', 'disable'].includes(operation)) clearAccount();
        else {
          await refreshAdmin();
          if (generation !== sessionGeneration) return;
          $(`[data-action="admin-account"][data-id="${account.id}"]`)?.focus();
        }
        if (result.temporaryPassword) showTemporaryPassword(result.temporaryPassword);
        else if (user) toast('Account aggiornato');
      } catch (error) { toast(error.message, 'error'); }
    }, 'Conferma');
  }));
}

function downloadJSON(value, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value)], { type: 'application/json' }));
  downloadUrls.add(url);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => { URL.revokeObjectURL(url); downloadUrls.delete(url); }, 1000);
}

async function backup() {
  try {
    const link = document.createElement('a'); link.href = '/api/backup/archive'; link.click();
    toast('Download del backup completo avviato');
  }
  catch (error) { toast(error.message, 'error'); }
}

function emergencyCopy() {
  const copy = structuredClone(state);
  applySongDraft(copy);
  copy.songs = copy.songs.map(localSong);
  const missing = [];
  for (const song of copy.songs) if (song.cover && song.cover !== '/covers/fallback.svg'
    && !cachedAttachments.some(image => song.cover === `/api/covers/${image.id}`)) {
    missing.push(song.title); song.cover = '/covers/fallback.svg';
  }
  const excludedAudio = copy.songs.flatMap(song => Object.entries(song.audio || {}).map(([role, asset]) => ({ songId: song.id, role, ...asset, state: 'confirmed-not-included' })));
  for (const song of copy.songs) delete song.audio;
  const pendingAudio = activeAudioEditor?.pendingFiles() || [];
  const covers = new Set(copy.songs.map(song => song.cover));
  downloadJSON({ format: 'vocalsheet-database-backup', version: 1, workspace: copy,
    attachments: cachedAttachments.filter(image => covers.has('/api/covers/' + image.id)),
    incomplete: Boolean(excludedAudio.length || pendingAudio.length || missing.length), excludedAudio, pendingAudio }, 'VocalSheet-emergenza.json');
  toast(excludedAudio.length || pendingAudio.length ? 'Copia dei testi scaricata. Gli audio non sono inclusi; usa il backup completo per conservarli.' : missing.length ? `Copia dei testi scaricata. Cover non disponibili: ${missing.join(', ')}.` : 'Copia di emergenza scaricata', excludedAudio.length || pendingAudio.length || missing.length ? 'error' : 'success');
}

function settingsModal(category = 'appearance') {
  const categories = [
    { id: 'appearance', title: 'Aspetto', icon: 'sun', group: 'Preferenze', description: 'Scegli come visualizzare il tuo studio.',
      content: `<div class="settings-section"><h3>Tema dell’interfaccia</h3><label class="theme-setting" for="theme-select">Tema<select id="theme-select" name="theme">${[['system', 'Sistema'], ['light', 'Chiaro'], ['dark', 'Scuro']].map(([value, label]) => `<option value="${value}" ${state.settings.theme === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label><p>Con Sistema il tema segue le preferenze del dispositivo. I fogli A4 restano bianchi anche con il tema scuro.</p></div>` },
    { id: 'musixmatch', title: 'Musixmatch', icon: 'audio-lines', group: 'Collegamenti', description: 'Gestisci il collegamento per cercare e importare i testi.',
      content: `<div class="settings-section"><h3>Estensione del browser</h3>${musixmatchControls()}<p>La ricerca usa la tua scheda Musixmatch. Non serve una chiave API e non devi copiare cookie.</p><p class="muted">La disponibilità dei testi dipende dal sito. Se il testo non è disponibile, puoi inserirlo manualmente.</p></div>` },
    { id: 'audio', title: 'Audio locale', icon: 'mic-2', group: 'Collegamenti', description: 'Collega il componente locale e gestisci la generazione delle basi.',
      content: audioCompanionSettingsHTML() },
    { id: 'backup', title: 'Dati e backup', icon: 'folder-open', group: 'Il tuo studio', description: 'Conserva una copia della tua musica e delle tue scalette.',
      content: `<div class="settings-section"><h3>Backup del tuo account</h3><p>Le modifiche vengono salvate nel database locale dopo conferma del server. Esporta un backup per trasferirle su un altro dispositivo.</p><div class="settings-buttons"><button class="button secondary" data-action="backup">${icon('download')} Esporta backup</button><button class="button secondary" data-action="import">${icon('upload')} Importa backup</button></div></div>` },
    { id: 'account', title: 'Account', icon: 'settings-2', group: 'Il tuo studio', description: 'Gestisci l’accesso al tuo studio personale.',
      content: `<div class="settings-section"><h3>Il tuo profilo</h3><dl class="settings-profile"><div><dt>Nome</dt><dd>${escape(user.name)}</dd></div><div><dt>Email</dt><dd>${escape(user.email)}</dd></div></dl><button class="button secondary" data-action="change-password">Cambia password</button></div>` },
  ];
  const selected = categories.some(item => item.id === category) ? category : 'appearance';
  openModal('Impostazioni', 'Personalizza il tuo studio, una sezione alla volta.', `<div class="settings-layout"><nav class="settings-sidebar" aria-label="Categorie delle impostazioni">${categories.map((item, index) => `${item.group !== categories[index - 1]?.group ? `<p class="settings-group">${escape(item.group)}</p>` : ''}<button type="button" class="settings-category" data-action="settings-category" data-category="${item.id}" aria-controls="settings-panel-${item.id}" ${item.id === selected ? 'aria-current="page"' : ''}>${icon(item.icon)}<span>${escape(item.title)}</span>${icon('chevron-right')}</button>`).join('')}</nav><div class="settings-panels">${categories.map(item => `<section class="settings-panel" id="settings-panel-${item.id}" aria-labelledby="settings-heading-${item.id}" ${item.id === selected ? '' : 'hidden'}><header class="settings-panel-heading"><h3 id="settings-heading-${item.id}">${escape(item.title)}</h3><p>${escape(item.description)}</p></header>${item.content}</section>`).join('')}</div></div><input type="file" id="import-file" accept=".vsb,application/vnd.vocalsheet.backup,application/json,.json" hidden />`, { settings: true, initialFocus: '.settings-category[aria-current="page"]' });
  const unbindCompanion = bindAudioCompanionSettings($('[data-companion-settings]', $('#modal-root')), audioCompanion, { api, songs: () => state.songs, mutate: mutateAttachments,
    preview: (resource, song) => audioPlayer.previewGenerated(resource, song) });
  const cleanup = modalCleanup;
  modalCleanup = () => { unbindCompanion(); cleanup?.(); };
  refreshMusixmatchStatus();
  $('#theme-select').addEventListener('change', event => setTheme(event.target.value));
  $('#import-file').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    const archive = /\.vsb$/i.test(file.name);
    if (!archive && file.size > BACKUP_LIMIT) return toast('Il backup JSON supera il limite di 100 MiB.', 'error');
    try {
      let imported;
      if (archive) {
        const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (header.length !== 12 || new TextDecoder().decode(header.slice(0, 4)) !== 'VSB2') throw new Error('Formato non valido');
        const size = new DataView(header.buffer).getUint32(8);
        if (size > BACKUP_LIMIT) throw new Error('Manifest troppo grande');
        imported = JSON.parse(await file.slice(12, 12 + size).text());
        if (imported?.format !== 'vocalsheet-database-backup' || imported.version !== 2 || !Array.isArray(imported.workspace?.songs) || !Array.isArray(imported.workspace?.setlists)) throw new Error('Formato non valido');
      } else {
        imported = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
        if (!isDatabaseBackup(imported)) throw new Error('Formato non valido');
      }
      openModal('Ripristina il tuo studio', `Il backup contiene ${imported.workspace.setlists.length} scalette e ${imported.workspace.songs.length} brani. Sostituirà i dati del tuo account, incluse cover e associazioni audio. Il server controllerà tutti gli allegati prima di sostituire i dati.${imported.incomplete ? ' Questa copia è incompleta: gli audio esclusi non verranno ripristinati.' : ''}`, `<div class="info-box">${icon('info')}<span>Prima di procedere puoi esportare una copia dei dati attuali.</span></div><div class="modal-actions"><button class="button secondary" data-action="backup">${icon('download')} Backup attuale</button><button class="button primary" id="confirm-import">${icon('upload')} Ripristina dati</button></div>`);
      $('#confirm-import').addEventListener('click', async event => {
        event.target.disabled = true;
        try {
          if (pendingSaves || saveError) throw new Error('Completa i salvataggi o scarica una copia di emergenza e ricarica prima del ripristino.');
          const generation = sessionGeneration;
          const restored = await mutateAttachments(() => archive ? api.upload('/restore/archive', file, { method: 'POST' }) : api.request('/restore', { method: 'POST', body: imported, revision: true }));
          if (generation !== sessionGeneration) return;
          state = restored; saver = new WorkspaceSaver(api, state);
          cachedAttachments = (await api.request('/backup?metadata=1')).attachments;
          currentPage = 0; searchTerm = ''; view = 'setlist'; closeModal(); render(); toast('Il tuo studio è stato ripristinato');
        } catch (error) { toast(error.message, 'error'); if (event.target.isConnected) event.target.disabled = false; }
      });
    } catch { toast('Questo file non è un backup VocalSheet valido. I tuoi dati sono al sicuro.', 'error'); }
  });
}

const actions = {
  'reset-paper': () => paperViewport.reset(),
  'toggle-audio-notifications': toggleAudioNotifications,
  'close-audio-notifications': () => closeAudioNotifications(true),
  'open-audio-job': el => {
    if (!audioCompanion.jobs.some(job => job.id === el.dataset.id)) return;
    closeAudioNotifications();
    audioCompanion.selectJob(el.dataset.id);
    const songId = audioCompanion.state.jobSource?.songId;
    if (songById(songId)) { openAudioPanel(songId, $('[data-action="toggle-audio-notifications"]')); activeAudioEditor?.showSection('generation', true); }
    else settingsModal('audio');
  },
  'song-audio': el => openAudioPanel(el.dataset.id, el),
  'setlist-item-settings': el => openSetlistItemSettings(el.dataset.id, el.dataset.setlistId),
  'close-audio-panel': () => closeAudioPanel(),
  'play-song': el => playSongAudio(songById(el.dataset.id)),
  'toggle-theme': () => setTheme(isDarkTheme() ? 'light' : 'dark'),
  logout: logout,
  'admin-users': adminUsers,
  'admin-refresh': refreshAdmin,
  'admin-create': createAdminUser,
  'admin-account': el => manageAdminAccount(el.dataset.id),
  'admin-clear': () => { adminQuery = ''; adminStatus = 'all'; adminRole = 'all'; adminPage = 0; render(); $('#admin-search').focus(); },
  'admin-prev': () => { adminPage--; paintAdminResults(); $(`[data-action="${adminPage === 0 ? 'admin-next' : 'admin-prev'}"]`)?.focus(); },
  'admin-next': () => { adminPage++; paintAdminResults(); const next = $('[data-action="admin-next"]'); (next?.disabled ? $('[data-action="admin-prev"]') : next)?.focus(); },
  'cancel-password-change': () => {
    if (!user || user.mustChangePassword) return;
    render(); $('.avatar')?.focus(); settingsModal('account');
    $('[data-action="change-password"]', $('#modal-root'))?.focus();
  },
  'change-password': () => {
    if (pendingSaves || saveError) return toast('Completa il salvataggio o conserva la copia di emergenza e ricarica prima di cambiare password.', 'error');
    closeModal(); renderAccess(true);
  },
  emergency: emergencyCopy,
  'retry-save': async () => {
    const generation = sessionGeneration;
    try {
      if (!applySongDraft(state)) return toast('Inserisci titolo e artista.', 'error');
      await saver.retry();
      if (generation === sessionGeneration && await persist()) { closeModal(); render(); }
    } catch (error) {
      if (generation !== sessionGeneration) return;
      saveError = error; paintSaveStatus(); toast(error.message, 'error');
    }
  },
  'reload-workspace': () => confirmDialog('Ricaricare lo studio?', 'Scarica prima la copia di emergenza: ricaricare scarta le modifiche non confermate.', () => loadWorkspace().catch(error => toast(error.message, 'error')), 'Ricarica'),
  'without-cover': async () => {
    for (const song of state.songs) if (song.id === saveError?.songId) song.cover = '/covers/fallback.svg';
    saver.error = null; saveError = null;
    if (await persist()) { closeModal(); render(); toast('Brano salvato senza cover'); }
  },
  home: showSetlists,
  'view-setlist': showSetlists,
  'clear-setlists-search': () => { setlistsQuery = ''; setlistsPage = 0; $('#setlists-search').value = ''; paintSetlistsResults(); $('#setlists-search').focus(); },
  'setlists-prev': () => { setlistsPage--; paintSetlistsResults(true); },
  'setlists-next': () => { setlistsPage++; paintSetlistsResults(true); },
  'view-library': () => { view = 'library'; searchTerm = ''; sidebarOpen = false; render(); },
  'toggle-sidebar': toggleSidebar,
  'select-setlist': el => { state.activeSetId = el.dataset.id; state.selectedSongId = setlist()?.songIds[0] || null; if (audioPlayer.songId && audioPlayer.songId !== state.selectedSongId) audioPlayer.reset(); currentPage = 0; view = 'setlist'; sidebarOpen = false; searchTerm = ''; persist(); render(); $('.page-heading h1')?.setAttribute('tabindex', '-1'); $('.page-heading h1')?.focus(); },
  'new-setlist': () => setlistEditor(true),
  'edit-setlist': () => setlistEditor(),
  'setlist-menu': setlistMenu,
  'duplicate-setlist': async () => { const original = setlist(); const copy = { ...structuredClone(original), id: uid('set'), name: `${original.name} (copia)` }; state.setlists.push(copy); state.activeSetId = copy.id; currentPage = 0; if (!await persist()) return; closeModal(); render(); toast('Scaletta duplicata'); },
  'delete-setlist': () => { const current = setlist(); confirmDialog('Eliminare questa scaletta?', `“${current.name}” verrà eliminata. I suoi brani resteranno nella libreria.`, async () => { state.setlists = state.setlists.filter(s => s.id !== current.id); audioPlayer.refresh(state.songs, state.setlists, saver.confirmed.setlists); state.activeSetId = state.setlists[0]?.id || null; state.selectedSongId = setlist()?.songIds[0] || null; currentPage = 0; if (!await persist()) return; showSetlists(); toast('Scaletta eliminata'); }); },
  'select-song': el => selectSong(el.dataset.id),
  'song-menu': el => songMenu(el.dataset.id),
  'edit-cover': el => coverEditor(el.dataset.id),
  'search-lyrics': searchSongLyrics,
  'edit-song': el => songEditor(el.dataset.id),
  'remove-song': async el => { const current = setlist(); current.songIds = current.songIds.filter(id => id !== el.dataset.id); if (current.pitchOffsets) delete current.pitchOffsets[el.dataset.id]; if (current.liveNotes) delete current.liveNotes[el.dataset.id]; audioPlayer.refresh(state.songs, state.setlists, saver.confirmed.setlists); if (state.selectedSongId === el.dataset.id) state.selectedSongId = current.songIds[0] || null; currentPage = Math.max(0, pages.findIndex(p => p.songId === state.selectedSongId)); if (!await persist()) return; closeModal(); render(); toast('Brano rimosso dalla scaletta'); },
  'move-up': el => reorder(el.dataset.id, -1),
  'move-down': el => reorder(el.dataset.id, 1),
  'add-song': addSongModal,
  'new-song': () => songEditor(),
  'new-song-for-set': () => songEditor(null, true),
  'add-result': el => addResult(el.dataset.id, el),
  'add-without-lyrics': el => addResult(el.dataset.id, el.closest('.search-result').querySelector('[data-action="add-result"]'), true),
  'sync-musixmatch': el => syncMusixmatchModal(el.dataset.id),
  'add-library-song': el => addLibrarySongModal(el.dataset.id),
  'delete-library-song': el => {
    const song = songById(el.dataset.id);
    confirmDialog('Eliminare il brano dalla libreria?', `“${song.title}” verrà rimosso anche da tutte le scalette che lo contengono.`, async () => {
      state.songs = state.songs.filter(s => s.id !== song.id);
      state.setlists.forEach(s => { s.songIds = s.songIds.filter(id => id !== song.id); if (s.pitchOffsets) delete s.pitchOffsets[song.id]; if (s.liveNotes) delete s.liveNotes[song.id]; });
      if (state.selectedSongId === song.id) { state.selectedSongId = setlist()?.songIds[0] || null; currentPage = 0; }
      audioPlayer.refresh(state.songs, state.setlists, saver.confirmed.setlists);
      if (!await persist()) return;
      render(); toast('Brano eliminato dalla libreria');
    });
  },
  'prev-page': () => changePage(-1),
  'next-page': () => changePage(1),
  'tab-preview': () => { selectedTab = 'preview'; render(); },
  'tab-reader': () => { selectedTab = 'reader'; render(); },
  reader: () => { selectedTab = selectedTab === 'reader' ? 'preview' : 'reader'; render(); },
  layout: layoutModal,
  stage: () => { if (!pages.length) return toast('Aggiungi un brano alla scaletta per aprire il palco.', 'error'); stageMode = !stageMode; selectedTab = stageMode ? 'reader' : 'preview'; view = 'setlist'; render(); },
  export: () => exportModal(),
  print: () => exportModal(true),
  settings: () => settingsModal(),
  'settings-category': el => {
    for (const button of $$('.settings-category', $('#modal-root'))) {
      if (button === el) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    for (const panel of $$('.settings-panel', $('#modal-root'))) panel.hidden = panel.id !== `settings-panel-${el.dataset.category}`;
    $('.settings-panels', $('#modal-root')).scrollTop = 0;
  },
  'connect-musixmatch': connectMusixmatch,
  'check-musixmatch': refreshMusixmatchStatus,
  'install-musixmatch': installMusixmatchModal,
  'disconnect-musixmatch': disconnectMusixmatch,
  backup,
  import: () => $('#import-file')?.click(),
  'close-modal': closeModal,
};

async function reorder(id, delta) {
  const index = setlist().songIds.indexOf(id); setlist().songIds = moveSong(setlist().songIds, index, index + delta); if (!await persist()) return; closeModal(); render(); toast('Ordine aggiornato');
}

document.addEventListener('click', event => {
  if (audioNotificationsOpen && !event.target.closest('.audio-notifications')) closeAudioNotifications($('#audio-notifications-panel')?.contains(document.activeElement));
  const target = event.target.closest('[data-action]');
  if (target && !target.disabled) { event.preventDefault(); actions[target.dataset.action]?.(target); }
  if (event.target.classList.contains('modal-backdrop')) closeModal();
});
document.addEventListener('input', event => {
  if (event.target.id === 'setlists-search') { setlistsQuery = event.target.value; setlistsPage = 0; paintSetlistsResults(); }
  if (event.target.id === 'setlist-search') { searchTerm = event.target.value; $('#song-list').innerHTML = renderSongList(); refreshIcons(); attachDragAndDrop(); }
  if (event.target.id === 'library-search') {
    const start = event.target.selectionStart; searchTerm = event.target.value; render(); const input = $('#library-search'); input.focus(); input.setSelectionRange(start, start);
  }
});
document.addEventListener('change', event => {
  if (event.target.id === 'setlists-sort') { setlistsSort = event.target.value; setlistsPage = 0; paintSetlistsResults(); }
});
document.addEventListener('keydown', event => {
  if (event.defaultPrevented) return;
  if (event.key === 'Escape' && audioNotificationsOpen) { event.preventDefault(); closeAudioNotifications(true); return; }
  if (event.key === 'Escape' && sidebarOpen && !document.body.classList.contains('modal-open')) { event.preventDefault(); toggleSidebar(); return; }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.body.classList.contains('modal-open')) { event.preventDefault(); $('#setlists-search, #setlist-search, #library-search, #admin-search')?.focus(); }
  if (!document.body.classList.contains('modal-open') && event.key === 'Escape' && activeAudioEditor) { event.preventDefault(); closeAudioPanel(); return; }
  if (document.body.classList.contains('modal-open') || document.activeElement?.closest('.audio-player, .audio-panel') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if (event.key === 'Escape' && stageMode) { stageMode = false; selectedTab = 'preview'; render(); }
  if (view === 'setlist' && (stageMode || selectedTab === 'reader') && ['ArrowRight', 'PageDown', ' '].includes(event.key)) { event.preventDefault(); changePage(1); }
  if (view === 'setlist' && (stageMode || selectedTab === 'reader') && ['ArrowLeft', 'PageUp'].includes(event.key)) { event.preventDefault(); changePage(-1); }
});
window.addEventListener('afterprint', () => { $('#print-root').innerHTML = ''; });
document.addEventListener('error', event => { if (event.target instanceof HTMLImageElement) failCover(event.target); }, true);
window.addEventListener('beforeunload', event => { if (pendingSaves || saveError) { event.preventDefault(); event.returnValue = ''; } });

render();
api.request('/auth/me').then(async result => {
  user = result.user;
  if (user.mustChangePassword) render(); else await loadWorkspace();
}).catch(error => { renderAccess(); if (error.status !== 401) toast(error.message, 'error'); });
document.fonts.ready.then(() => { if (saver) render(); });
window.addEventListener('focus', () => { if (user && $('[data-musixmatch-status], [data-musixmatch-alert]')) refreshMusixmatchStatus(); });
