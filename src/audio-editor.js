import { formatDuration } from './model.js';
import { rankDeezerTracks } from './deezer-client.js';

const roles = [['original', 'Traccia con voce'], ['instrumental', 'Base senza voce']];
const mib = bytes => `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
export const audioEditorHTML = () => `<section class="audio-editor" aria-label="Audio del brano"><h3>Audio</h3><p>MP3 o WAV PCM. I file vengono copiati nello studio e condivisi fra le scalette.</p><p data-audio-usage role="status"></p>${roles.map(([role, label]) => `<fieldset data-audio-role="${role}"><legend>${label}</legend><div data-audio-details></div><label>Carica dal computer<input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" data-audio-file="${role}" /></label><button type="button" class="text-button" data-audio-remove="${role}">Rimuovi audio</button><p data-audio-status role="status"></p></fieldset>`).join('')}<button type="button" class="button secondary" data-deezer-open>Cerca su Deezer</button><div data-deezer-panel hidden><label>Ricerca Deezer<input data-deezer-query maxlength="300" /></label><div class="settings-buttons"><button type="button" class="button secondary" data-deezer-search>Cerca</button><button type="button" class="text-button" data-deezer-broad>Ricerca più ampia</button><button type="button" class="text-button" data-deezer-remove>Rimuovi associazione</button></div><p>La scelta associa solo il catalogo. Il download completo non è ancora disponibile.</p><div data-deezer-selected></div><p data-deezer-status role="status"></p><div data-deezer-results></div></div><button type="button" class="text-button" data-audio-cancel hidden>Annulla caricamento</button></section>`;

export function bindAudioEditor(root, { api, song, escape, mutate, preview, previewFile, previewDeezer, player, stopPreview }) {
  let pending = {}; let deezer = song()?.deezer; let search; let upload; let disposed = false; let requestId = 0; let busy = false;
  const $ = selector => root.querySelector(selector);
  root.insertAdjacentHTML('afterbegin', `<div class="audio-audition" data-audio-audition hidden><strong data-audition-title></strong><div class="settings-buttons"><button type="button" class="button secondary" data-audition-play>Riproduci</button><label>Posizione audio<input type="range" min="0" max="0" step="0.1" value="0" data-audition-seek /></label><label>Volume<input type="range" min="0" max="1" step="0.05" value="1" data-audition-volume /></label></div><span data-audition-time></span><p data-audition-error role="alert"></p></div>`);
  const audio = player.audio;
  const updateAudition = () => {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    $('[data-audition-play]').textContent = audio.paused ? 'Riproduci' : 'Pausa';
    $('[data-audition-seek]').max = duration;
    if (document.activeElement !== $('[data-audition-seek]')) $('[data-audition-seek]').value = audio.currentTime || 0;
    $('[data-audition-time]').textContent = `${formatDuration(audio.currentTime || 0)} / ${formatDuration(duration)}`;
    if (audio.error) $('[data-audition-error]').textContent = 'Audio non disponibile: controlla formato, connessione e accesso.';
  };
  const events = ['timeupdate', 'loadedmetadata', 'durationchange', 'play', 'pause', 'ended', 'error'];
  for (const event of events) audio.addEventListener(event, updateAudition);
  const audition = (title, select) => {
    select(); player.root.hidden = true; document.body.classList.remove('has-audio-player');
    $('[data-audio-audition]').hidden = false; $('[data-audition-title]').textContent = title;
    $('[data-audition-error]').textContent = ''; updateAudition();
  };
  $('[data-audition-play]').addEventListener('click', async () => {
    try { if (audio.paused) await audio.play(); else audio.pause(); }
    catch { $('[data-audition-error]').textContent = 'Impossibile riprodurre questo audio. Verifica formato e accesso allo studio.'; }
  });
  $('[data-audition-seek]').addEventListener('input', event => { if (Number.isFinite(audio.duration)) audio.currentTime = Number(event.target.value); });
  $('[data-audition-volume]').value = audio.volume;
  $('[data-audition-volume]').addEventListener('input', event => { audio.volume = Number(event.target.value); });
  const paint = () => {
    for (const [role] of roles) {
      const asset = song()?.audio?.[role];
      const details = $(`[data-audio-role="${role}"] [data-audio-details]`);
      details.innerHTML = (asset ? `<p>${escape(asset.name)} · ${formatDuration(asset.duration)} · ${mib(asset.size)}</p><button type="button" class="text-button" data-audio-preview="${role}">Ascolta audio salvato</button>` : '<p>Nessun audio associato.</p>')
        + (pending[role] ? `<p>Selezionato: ${escape(pending[role].name)} · ${mib(pending[role].size)}</p><button type="button" class="text-button" data-file-preview>Prova file selezionato</button>` : '');
      details.querySelector('[data-audio-preview]')?.addEventListener('click', () => audition(asset.name, () => preview(song(), role)));
      details.querySelector('[data-file-preview]')?.addEventListener('click', () => audition(pending[role].name, () => previewFile(pending[role])));
      $(`[data-audio-remove="${role}"]`).disabled = !asset && !pending[role];
    }
    $('[data-deezer-selected]').textContent = deezer ? `Associato: ${deezer.title} · ${deezer.artist} · ${deezer.album}` : 'Nessuna associazione Deezer.';
  };
  const refreshUsage = () => api.request('/audio/usage').then(({ used, limits }) => {
    if (!disposed) $('[data-audio-usage]').textContent = `Spazio usato: ${mib(used)} / ${mib(limits.quota)}. Massimo ${mib(limits.file)} e ${Math.floor(limits.duration / 60)} minuti per file.`;
  }).catch(() => {});
  const setBusy = value => {
    busy = value;
    for (const input of root.querySelectorAll('[data-audio-file], [data-audio-remove], [data-audio-preview]')) input.disabled = value;
    $('[data-audio-cancel]').hidden = !value;
  };
  const send = async (role, file) => {
    const status = $(`[data-audio-role="${role}"] [data-audio-status]`);
    upload = new AbortController(); setBusy(true);
    try {
      const mime = /\.wav$/i.test(file.name) ? 'audio/wav' : 'audio/mpeg';
      await mutate(() => api.upload(`/songs/${song().id}/audio/${role}`, file, { mime, signal: upload.signal,
        onProgress: percentage => { if (!disposed) status.textContent = percentage === 100 ? 'Verifica e salvataggio…' : `Caricamento: ${percentage ?? 0}%`; } }));
      delete pending[role]; $(`[data-audio-file="${role}"]`).value = '';
      status.textContent = 'Audio salvato.'; refreshUsage(); paint();
    } catch (error) { status.textContent = error.message; throw error; }
    finally { upload = null; setBusy(false); }
  };
  for (const [role] of roles) {
    $(`[data-audio-file="${role}"]`).addEventListener('change', async event => {
      const file = event.target.files[0];
      if (!file) { delete pending[role]; $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = ''; paint(); return; }
      pending[role] = file; paint();
      if (song()) { try { await send(role, file); } catch {} }
      else $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = `${file.name}: sarà caricato dopo il salvataggio del brano.`;
    });
    $(`[data-audio-remove="${role}"]`).addEventListener('click', async () => {
      try {
        if (song()?.audio?.[role]) await mutate(() => api.request(`/songs/${song().id}/audio/${role}`, { method: 'DELETE', revision: true }));
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = ''; paint(); refreshUsage();
      } catch (error) { $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = error.message; }
    });
  }
  $('[data-audio-cancel]').addEventListener('click', () => upload?.abort());
  const currentData = () => {
    const form = root.closest('form');
    return { ...song(), title: form.elements.title.value, artist: form.elements.artist.value, album: form.elements.album.value };
  };
  const find = async () => {
    search?.abort(); search = new AbortController(); const id = ++requestId;
    $('[data-deezer-results]').innerHTML = ''; $('[data-deezer-status]').textContent = 'Ricerca in corso…';
    try {
      const { tracks } = await api.request(`/deezer/search?q=${encodeURIComponent($('[data-deezer-query]').value)}`, { signal: search.signal });
      if (disposed || id !== requestId) return;
      const ranked = rankDeezerTracks(tracks, currentData());
      $('[data-deezer-status]').textContent = ranked.length ? 'Scegli esplicitamente una versione.' : 'Nessun risultato. Modifica la query o prova una ricerca più ampia.';
      $('[data-deezer-results]').innerHTML = ranked.map((track, index) => `<article class="deezer-result"><strong>${escape(track.title)}</strong><p>${escape(track.artist)} · ${escape(track.album)} · ${formatDuration(track.duration)}</p><p>${escape(track.version || track.title.match(/\b(live|remix|radio edit|remaster\w*)\b/i)?.[0] || 'Versione originale')}</p><a href="https://www.deezer.com/track/${track.id}" target="_blank" rel="noopener noreferrer">Apri su Deezer</a>${track.preview ? `<button type="button" class="text-button" data-deezer-preview="${index}">Ascolta anteprima Deezer</button>` : ''}<button type="button" class="button secondary" data-deezer-choose="${index}">Associa questa versione</button></article>`).join('');
      for (const button of root.querySelectorAll('[data-deezer-choose]')) button.addEventListener('click', () => { deezer = ranked[Number(button.dataset.deezerChoose)]; paint(); });
      for (const button of root.querySelectorAll('[data-deezer-preview]')) button.addEventListener('click', () => {
        const track = ranked[Number(button.dataset.deezerPreview)]; audition(`Anteprima Deezer: ${track.title}`, () => previewDeezer(track));
      });
    } catch (error) { if (!disposed && id === requestId && error.code !== 'ABORTED') $('[data-deezer-status]').textContent = error.message; }
  };
  $('[data-deezer-open]').addEventListener('click', () => {
    $('[data-deezer-panel]').hidden = false;
    const data = currentData(); $('[data-deezer-query]').value = `${data.title} ${data.artist}`.trim().slice(0, 300); find();
  });
  $('[data-deezer-search]').addEventListener('click', find);
  $('[data-deezer-query]').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); find(); } });
  $('[data-deezer-query]').addEventListener('input', () => {
    search?.abort(); requestId++; $('[data-deezer-status]').textContent = ''; $('[data-deezer-results]').innerHTML = '';
    if (player.assetId?.startsWith('preview-')) { stopPreview(); $('[data-audio-audition]').hidden = true; }
  });
  $('[data-deezer-broad]').addEventListener('click', () => { $('[data-deezer-query]').value = currentData().title.slice(0, 300); find(); });
  $('[data-deezer-remove]').addEventListener('click', () => { deezer = null; paint(); });
  paint(); refreshUsage();
  return {
    get deezer() { return deezer; }, get busy() { return busy; },
    async flush() { for (const [role, file] of Object.entries(pending)) await send(role, file); },
    dispose() { disposed = true; search?.abort(); upload?.abort(); pending = {}; for (const event of events) audio.removeEventListener(event, updateAudition); stopPreview(); },
    pendingFiles() { return Object.entries(pending).map(([role, file]) => ({ role, name: file.name, size: file.size, state: 'temporary-not-included' })); },
  };
}
