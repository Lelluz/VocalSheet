import { formatDuration } from './model.js';
import { rankDeezerTracks } from './deezer-client.js';

const roles = [['original', 'Traccia con voce'], ['instrumental', 'Base senza voce']];
const mib = bytes => `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
export const audioEditorHTML = () => `<section class="audio-editor" aria-label="Audio del brano"><h3>Audio</h3><p>MP3 o WAV PCM. I file vengono copiati nello studio e condivisi fra le scalette.</p><p data-audio-usage role="status"></p>${roles.map(([role, label]) => `<fieldset data-audio-role="${role}"><legend>${label}</legend><div data-audio-details></div><label>Carica dal computer<input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" data-audio-file="${role}" /></label><button type="button" class="text-button" data-audio-remove="${role}">Rimuovi audio</button><p data-audio-status role="status"></p></fieldset>`).join('')}<button type="button" class="button secondary" data-deezer-open>Cerca su Deezer</button><div data-deezer-panel hidden><label>Ricerca Deezer<input data-deezer-query maxlength="300" /></label><div class="settings-buttons"><button type="button" class="button secondary" data-deezer-search>Cerca</button><button type="button" class="text-button" data-deezer-broad>Ricerca più ampia</button><button type="button" class="text-button" data-deezer-remove>Rimuovi associazione</button></div><p>La scelta associa solo il catalogo. Il download completo non è ancora disponibile.</p><div data-deezer-selected></div><p data-deezer-status role="status"></p><div data-deezer-results></div></div><button type="button" class="text-button" data-audio-cancel hidden>Annulla caricamento</button></section>`;

export function bindAudioEditor(root, { api, song, escape, mutate, preview, previewFile, previewDeezer, associate }) {
  let pending = {}; let search; let upload; let disposed = false; let requestId = 0; let busy = false;
  const $ = selector => root.querySelector(selector);
  const paint = () => {
    for (const [role] of roles) {
      const asset = song()?.audio?.[role];
      const details = $(`[data-audio-role="${role}"] [data-audio-details]`);
      details.innerHTML = (asset ? `<p>${escape(asset.name)} · ${formatDuration(asset.duration)} · ${mib(asset.size)}</p><button type="button" class="text-button" data-audio-preview="${role}">Ascolta audio salvato</button>` : '<p>Nessun audio associato.</p>')
        + (pending[role] ? `<p>Selezionato: ${escape(pending[role].name)} · ${mib(pending[role].size)}</p><div class="settings-buttons"><button type="button" class="text-button" data-file-preview>Prova file selezionato</button><button type="button" class="text-button" data-file-retry ${busy ? 'disabled' : ''}>Riprova caricamento</button><button type="button" class="text-button" data-file-discard ${busy ? 'disabled' : ''}>Annulla selezione</button></div>` : '');
      details.querySelector('[data-audio-preview]')?.addEventListener('click', () => preview(song(), role));
      details.querySelector('[data-file-preview]')?.addEventListener('click', () => previewFile(pending[role], song()));
      details.querySelector('[data-file-retry]')?.addEventListener('click', async () => { try { await send(role, pending[role]); } catch {} });
      details.querySelector('[data-file-discard]')?.addEventListener('click', () => {
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = '';
        $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = 'Selezione annullata.'; paint();
      });
      $(`[data-audio-remove="${role}"]`).disabled = busy || !asset;
    }
    const deezer = song()?.deezer;
    $('[data-deezer-selected]').textContent = deezer ? `Associato: ${deezer.title} · ${deezer.artist} · ${deezer.album}` : 'Nessuna associazione Deezer.';
  };
  const refreshUsage = () => api.request('/audio/usage').then(({ used, limits }) => {
    if (!disposed) $('[data-audio-usage]').textContent = `Spazio usato: ${mib(used)} / ${mib(limits.quota)}. Massimo ${mib(limits.file)} e ${Math.floor(limits.duration / 60)} minuti per file.`;
  }).catch(() => {});
  const setBusy = value => {
    busy = value;
    for (const input of root.querySelectorAll('[data-audio-file], [data-audio-remove], [data-deezer-choose], [data-deezer-remove], [data-file-retry], [data-file-discard]')) {
      input.disabled = value || input.hasAttribute('data-audio-remove') && !song()?.audio?.[input.dataset.audioRemove];
    }
    $('[data-audio-cancel]').hidden = !value;
  };
  const send = async (role, file) => {
    if (busy) return;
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
      try { await send(role, file); } catch {}
    });
    $(`[data-audio-remove="${role}"]`).addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      try {
        if (song()?.audio?.[role]) await mutate(() => api.request(`/songs/${song().id}/audio/${role}`, { method: 'DELETE', revision: true }));
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = ''; paint(); refreshUsage();
      } catch (error) { $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = error.message; }
      finally { setBusy(false); }
    });
  }
  $('[data-audio-cancel]').addEventListener('click', () => upload?.abort());
  const saveAssociation = async track => {
    if (busy) return;
    setBusy(true);
    try {
      await associate(track);
      if (!disposed) { paint(); $('[data-deezer-status]').textContent = track ? 'Associazione salvata.' : 'Associazione rimossa.'; }
    } catch (error) { if (!disposed) $('[data-deezer-status]').textContent = error.message; }
    finally { setBusy(false); }
  };
  const find = async () => {
    search?.abort(); search = new AbortController(); const id = ++requestId;
    $('[data-deezer-results]').innerHTML = ''; $('[data-deezer-status]').textContent = 'Ricerca in corso…';
    try {
      const { tracks } = await api.request(`/deezer/search?q=${encodeURIComponent($('[data-deezer-query]').value)}`, { signal: search.signal });
      if (disposed || id !== requestId) return;
      const ranked = rankDeezerTracks(tracks, song());
      $('[data-deezer-status]').textContent = ranked.length ? 'Scegli esplicitamente una versione.' : 'Nessun risultato. Modifica la query o prova una ricerca più ampia.';
      $('[data-deezer-results]').innerHTML = ranked.map((track, index) => `<article class="deezer-result"><strong>${escape(track.title)}</strong><p>${escape(track.artist)} · ${escape(track.album)} · ${formatDuration(track.duration)}</p><p>${escape(track.version || track.title.match(/\b(live|remix|radio edit|remaster\w*)\b/i)?.[0] || 'Versione originale')}</p><a href="https://www.deezer.com/track/${track.id}" target="_blank" rel="noopener noreferrer">Apri su Deezer</a>${track.preview ? `<button type="button" class="text-button" data-deezer-preview="${index}">Ascolta anteprima Deezer</button>` : ''}<button type="button" class="button secondary" data-deezer-choose="${index}">Associa questa versione</button></article>`).join('');
      for (const button of root.querySelectorAll('[data-deezer-choose]')) {
        button.disabled = busy;
        button.addEventListener('click', () => saveAssociation(ranked[Number(button.dataset.deezerChoose)]));
      }
      for (const button of root.querySelectorAll('[data-deezer-preview]')) button.addEventListener('click', () => {
        const track = ranked[Number(button.dataset.deezerPreview)]; previewDeezer(track, song());
      });
    } catch (error) { if (!disposed && id === requestId && error.code !== 'ABORTED') $('[data-deezer-status]').textContent = error.message; }
  };
  $('[data-deezer-open]').addEventListener('click', () => {
    $('[data-deezer-panel]').hidden = false;
    const data = song(); $('[data-deezer-query]').value = `${data.title} ${data.artist}`.trim().slice(0, 300); find();
  });
  $('[data-deezer-search]').addEventListener('click', find);
  $('[data-deezer-query]').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); find(); } });
  $('[data-deezer-query]').addEventListener('input', () => {
    search?.abort(); requestId++; $('[data-deezer-status]').textContent = ''; $('[data-deezer-results]').innerHTML = '';
  });
  $('[data-deezer-broad]').addEventListener('click', () => { $('[data-deezer-query]').value = song().title.slice(0, 300); find(); });
  $('[data-deezer-remove]').addEventListener('click', () => saveAssociation(null));
  paint(); refreshUsage();
  return {
    get busy() { return busy; },
    dispose() { disposed = true; search?.abort(); upload?.abort(); pending = {}; },
    pendingFiles() { return Object.entries(pending).map(([role, file]) => ({ songId: song()?.id, role, name: file.name, size: file.size, state: 'temporary-not-included' })); },
  };
}
