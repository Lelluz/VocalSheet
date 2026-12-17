import { safeAudioArtwork, searchAudioCatalog } from './audio-artwork.js';
import { isDeezerTrack, isYouTubeMusicTrack, songDuration } from './model.js';
import { icon, refreshIcons } from './icons.js';
import { setStatus } from './loading.js';

const names = { deezer: 'Deezer', 'youtube-music': 'YouTube Music' };
const key = (value = '') => value.normalize('NFD').toLowerCase().replace(/[\p{M}'’ʼ]/gu, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const remaster = / (?:\d{4} )?remaster(?:ed)?(?: \d{4})?$/;

// Some lyrics records repeat the performer in the title or album. Strip a
// whole delimited label only for lookup, leaving the user's draft untouched.
function withoutArtist(value = '', artist) {
  const parts = value.split(/\s+[-–—/]\s+|:\s+/u);
  if (parts.length > 1 && key(parts[0]) === artist) return parts.slice(1).join(' ');
  if (parts.length > 1 && key(parts.at(-1)) === artist) return parts.slice(0, -1).join(' ');
  return value;
}

export const coverChoice = ({ provider, id }) => ({ provider, trackId: id });

export function rankCovers(tracks, provider, song) {
  const artist = key(song.artist);
  const title = key(withoutArtist(song.title, artist)), album = key(withoutArtist(song.album, artist));
  const duration = songDuration(song) || song.duration;
  const valid = provider === 'deezer' ? isDeezerTrack : isYouTubeMusicTrack;
  const candidates = tracks.filter(valid).map(track => {
    const artworkUrl = safeAudioArtwork(track.artworkUrl, provider);
    const trackTitle = key(withoutArtist(track.title, artist));
    const sameTitle = trackTitle === title, sameArtist = key(track.artist) === artist;
    const sameAlbum = Boolean(album && key(withoutArtist(track.album, artist)) === album);
    const distance = duration > 0 && track.duration > 0 ? Math.abs(duration - track.duration) : null;
    const close = distance !== null && distance <= 4;
    const version = key(track.version);
    // A remaster suffix can be absent from the lyrics catalog. Require two
    // independent confirmations before relaxing the exact edition check.
    const remastered = sameAlbum && close && trackTitle.replace(remaster, '') === title
      && (!version || (' ' + version).replace(remaster, '') === '');
    const matches = Boolean(title && artist && sameArtist && (remastered || sameTitle && (!version || title.includes(version)))
      && (!album || sameAlbum || !track.album && close) && (distance === null || close));
    const score = (sameTitle ? 8 : remastered ? 7 : 0) + (sameArtist ? 8 : 0) + (sameAlbum ? 4 : 0) + (close ? 2 : 0);
    return { ...track, provider, artworkUrl, matches, score };
  }).filter(item => item.artworkUrl).sort((a, b) => Number(b.matches) - Number(a.matches) || b.score - a.score);
  const unique = candidates.filter((item, index) => candidates.findIndex(other => other.artworkUrl === item.artworkUrl) === index);
  const best = unique[0];
  const suggested = best?.matches && !unique.slice(1).some(item => item.matches && item.score === best.score) ? best : null;
  return { candidates: unique, suggested };
}

export async function searchCovers(api, song, signal, progress, onlyProvider) {
  const query = [withoutArtist(song.title, key(song.artist)), song.artist].filter(Boolean).join(' ').trim().slice(0, 300);
  const candidates = [];
  let failed = 0;
  if (!query) return { candidates, failed };
  for (const provider of onlyProvider ? [onlyProvider] : ['deezer', 'youtube-music']) {
    signal.throwIfAborted();
    progress?.(names[provider], candidates);
    try {
      const result = await searchAudioCatalog(api, provider, query, signal);
      signal.throwIfAborted();
      const ranked = rankCovers(result.tracks, provider, song);
      candidates.push(...ranked.candidates);
      if (ranked.suggested) return { candidates, suggested: ranked.suggested, failed };
    } catch (error) {
      if (signal.aborted || error.status === 401 || error.code === 'ABORTED') throw error;
      failed++;
    }
  }
  return { candidates, failed };
}

export function coverPicker(root, { api, escape, readSong, automatic = false, initial, change = () => {} }) {
  root.className = 'cover-picker';
  root.innerHTML = `<div class="cover-summary">
    <div data-cover-preview hidden></div>
    <div class="cover-copy"><strong>Copertina</strong><span role="status" data-cover-status></span></div>
    <div class="cover-controls">
      <button type="button" class="text-button" data-cover-search>${icon('search')} Cerca cover online</button>
      <button type="button" class="text-button" data-cover-more hidden aria-expanded="false">Altre cover</button>
      <button type="button" class="text-button" data-cover-clear hidden>${automatic ? 'Senza cover' : 'Annulla scelta'}</button>
    </div></div>
    <div data-cover-options hidden><div class="cover-options"></div>
      <button type="button" class="text-button" data-cover-youtube>Cerca su YouTube Music</button>
    </div>`;
  refreshIcons(root);
  const $ = selector => root.querySelector(selector);
  const status = $('[data-cover-status]'), preview = $('[data-cover-preview]'), options = $('[data-cover-options]');
  const start = $('[data-cover-search]'), clear = $('[data-cover-clear]'), more = $('[data-cover-more]'), youtube = $('[data-cover-youtube]');
  let controller, pending, selected, candidates = [];
  function expand(show) {
    options.hidden = !show;
    more.setAttribute('aria-expanded', String(show));
    more.textContent = show ? 'Nascondi cover' : 'Altre cover';
  }
  function select(item, suggested = false) {
    const moveFocus = item && document.activeElement === start;
    selected = item;
    preview.hidden = !item;
    preview.innerHTML = item ? `<img alt="Anteprima cover" referrerpolicy="no-referrer" src="${escape(item.artworkUrl)}">` : '';
    start.hidden = Boolean(item);
    clear.hidden = !item;
    if (item) {
      status.textContent = `${names[item.provider]} · ${item.album || item.title} · ${item.artist}`;
      preview.querySelector('img').onerror = () => {
        if (selected !== item || !root.isConnected || root.closest('[inert]')) return;
        select(null);
        status.textContent = 'Anteprima non disponibile. Scegli un’altra cover.';
        expand(Boolean(candidates.length));
        if (suggested && item.provider === 'deezer' && !youtube.hidden) pending = search(true);
      };
      if (moveFocus) (more.hidden ? clear : more).focus();
      for (const [i, button] of $('.cover-options').querySelectorAll('button').entries()) {
        button.setAttribute('aria-pressed', String(candidates[i] === item));
      }
    }
    change(item ? { catalogCover: coverChoice(item) } : null);
  }
  function reset(message = '') {
    controller?.abort();
    pending = null;
    candidates = [];
    select(null);
    expand(false);
    more.hidden = true;
    start.removeAttribute('aria-disabled');
    status.textContent = message;
  }
  function showOptions() {
    more.hidden = !candidates.length;
    const grid = $('.cover-options');
    const focused = grid.contains(document.activeElement) ? document.activeElement.querySelector('img')?.src : null;
    grid.innerHTML = candidates.map(item => `<button type="button" aria-pressed="${selected === item}">
      <img src="${escape(item.artworkUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">
      <span><strong>${escape(item.album || item.title)}</strong><small>${escape(item.title)} · ${escape(item.artist)}</small><small>${names[item.provider]}</small></span>
    </button>`).join('');
    for (const [index, button] of grid.querySelectorAll('button').entries()) {
      button.onclick = () => {
        controller?.abort();
        start.removeAttribute('aria-disabled');
        select(candidates[index]);
        expand(false);
        more.focus();
      };
      button.querySelector('img').onerror = () => { button.disabled = true; button.querySelector('img').hidden = true; };
      if (candidates[index].artworkUrl === focused) button.focus();
    }
  }
  async function search(extra = false) {
    if (!extra) reset();
    controller = new AbortController();
    const { signal } = controller;
    const song = readSong();
    if (!song.title?.trim() || !song.artist?.trim()) return reset('Inserisci titolo e artista per cercare.');
    start.setAttribute('aria-disabled', 'true');
    clear.hidden = false;
    youtube.hidden = true;
    const progress = (source, partial) => {
      if (partial.length) {
        candidates = [...partial];
        showOptions();
        expand(true);
      }
      setStatus(status, `Ricerca su ${source}…`, true);
    };
    try {
      const result = await searchCovers(api, song, signal, progress, extra ? 'youtube-music' : undefined);
      if (signal.aborted) return;
      candidates = extra ? [...result.candidates, ...candidates] : result.candidates;
      youtube.hidden = extra || result.suggested?.provider !== 'deezer';
      showOptions();
      if (extra && selected) {
        status.textContent = result.candidates.length ? 'Scegli una cover tra i risultati.' : 'Nessun’altra cover disponibile.';
      } else if (result.suggested) {
        select(result.suggested, true);
      } else {
        status.textContent = candidates.length ? 'Nessuna corrispondenza sicura. Scegli una cover.'
          : result.failed ? 'Ricerca incompleta. Riprova o carica un file dalla libreria.' : 'Nessuna cover trovata.';
        expand(Boolean(candidates.length));
      }
    } catch {
      if (!signal.aborted) status.textContent = 'Ricerca non disponibile.';
    } finally {
      if (!signal.aborted) {
        start.removeAttribute('aria-disabled');
        clear.hidden = !selected && !candidates.length;
      }
    }
  }
  start.onclick = () => { if (!start.hasAttribute('aria-disabled')) pending = search(); };
  more.onclick = () => expand(options.hidden);
  youtube.onclick = () => { pending = search(true); };
  clear.onclick = () => { reset(automatic ? 'Il brano sarà salvato senza cover.' : ''); start.focus(); };
  if (initial) select(initial);
  else if (automatic) pending = search();
  return {
    reset,
    dispose: () => controller?.abort(),
    async choice() {
      // Give a lookup already in progress a short grace period on a quick save.
      if (pending && !selected) {
        let timer;
        await Promise.race([pending, new Promise(resolve => { timer = setTimeout(resolve, 4000); })]);
        clearTimeout(timer);
        if (start.hasAttribute('aria-disabled')) reset('Ricerca interrotta. Puoi riprovare dalla libreria.');
      }
      return selected ? coverChoice(selected) : null;
    },
  };
}
