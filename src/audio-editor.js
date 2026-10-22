import { formatDuration, isDeezerTrack, isYouTubeMusicTrack } from './model.js';
import { rankDeezerTracks as rankAudioTracks } from './deezer-client.js';

const roles = [['original', 'Traccia con voce'], ['instrumental', 'Base senza voce']];
const mib = bytes => `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
export const audioEditorHTML = () => `<section class="audio-editor" aria-label="Audio del brano"><h3>Audio</h3><p>MP3 o WAV PCM. I file vengono copiati nello studio e condivisi fra le scalette.</p><p data-audio-usage role="status"></p>${roles.map(([role, label]) => `<fieldset data-audio-role="${role}"><legend>${label}</legend><div data-audio-details></div><label>Carica dal computer<input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" data-audio-file="${role}" /></label><button type="button" class="text-button" data-audio-remove="${role}">Rimuovi audio</button><p data-audio-status role="status"></p></fieldset>`).join('')}<label>Servizio audio<select data-audio-provider><option value="deezer">Deezer</option><option value="youtube-music">YouTube Music</option></select></label><button type="button" class="button secondary" data-deezer-open>Cerca su Deezer</button><div data-deezer-panel hidden><label><span data-catalog-label>Ricerca Deezer</span><input data-deezer-query maxlength="300" /></label><div class="settings-buttons"><button type="button" class="button secondary" data-deezer-search>Cerca</button><button type="button" class="text-button" data-deezer-broad>Ricerca più ampia</button><button type="button" class="text-button" data-deezer-remove>Rimuovi associazione</button></div><p data-deezer-capability role="status">Verifica disponibilità download…</p><div data-deezer-selected></div><p data-deezer-status role="status"></p><div data-deezer-results></div></div><button type="button" class="text-button" data-audio-cancel hidden>Annulla operazione</button></section>`;

export function bindAudioEditor(root, { api, song, escape, mutate, preview, previewFile, previewDeezer, associate }) {
  let pending = {}; let search; let upload; let disposed = false; let requestId = 0; let busy = false; let canDownload = false;
  const $ = selector => root.querySelector(selector);
  const names = { deezer: 'Deezer', 'youtube-music': 'YouTube Music', upload: 'Caricamento locale' };
  let provider = song()?.audio?.original?.source === 'youtube-music' || song()?.youtubeMusic && !song()?.deezer ? 'youtube-music' : 'deezer';
  let providerGeneration = 0;
  const associationField = () => provider === 'deezer' ? 'deezer' : 'youtubeMusic';
  const paint = () => {
    for (const [role] of roles) {
      const asset = song()?.audio?.[role];
      const details = $(`[data-audio-role="${role}"] [data-audio-details]`);
      details.innerHTML = (asset ? `<p>${escape(asset.name)} · ${formatDuration(asset.duration)} · ${mib(asset.size)}</p><p>Origine: ${escape(names[asset.source] || '')}</p><button type="button" class="text-button" data-audio-preview="${role}">Ascolta audio salvato</button>` : '<p>Nessun audio associato.</p>')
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
    $('[data-audio-provider]').value = provider;
    $('[data-deezer-open]').textContent = `Cerca su ${names[provider]}`;
    $('[data-catalog-label]').textContent = `Ricerca ${names[provider]}`;
    const deezer = song()?.[associationField()];
    $('[data-deezer-selected]').innerHTML = deezer ? `<p>Associato: ${escape(deezer.title)} · ${escape(deezer.artist)} · ${escape(deezer.album)}</p><button type="button" class="button secondary" data-deezer-current ${busy || !canDownload ? 'disabled' : ''}>Scarica versione associata</button>` : `Nessuna associazione ${names[provider]}.`;
    $('[data-deezer-current]')?.addEventListener('click', () => download(deezer));
  };
  const refreshUsage = () => api.request('/audio/usage').then(({ used, limits }) => {
    if (!disposed) $('[data-audio-usage]').textContent = `Spazio usato: ${mib(used)} / ${mib(limits.quota)}. Massimo ${mib(limits.file)} e ${Math.floor(limits.duration / 60)} minuti per file.`;
  }).catch(() => {});
  const setBusy = value => {
    busy = value;
    for (const input of root.querySelectorAll('[data-audio-provider], [data-audio-file], [data-audio-remove], [data-deezer-choose], [data-deezer-remove], [data-file-retry], [data-file-discard], [data-deezer-download], [data-deezer-current], [data-deezer-open], [data-deezer-query], [data-deezer-search], [data-deezer-broad]')) {
      input.disabled = value || input.hasAttribute('data-audio-remove') && !song()?.audio?.[input.dataset.audioRemove]
        || (input.hasAttribute('data-deezer-download') || input.hasAttribute('data-deezer-current')) && !canDownload;
    }
    $('[data-audio-cancel]').hidden = !value;
  };
  const capability = data => {
    canDownload = data.acquisitionAvailable === true;
    $('[data-deezer-capability]').textContent = data.message || 'Download non disponibile. Puoi associare il catalogo o caricare un file dal computer.';
    paint(); setBusy(busy);
  };
  const download = async track => {
    if (busy || !canDownload) return;
    const status = $('[data-deezer-status]');
    const selectedProvider = provider, name = names[provider];
    upload = new AbortController(); setBusy(true); status.textContent = `Preparazione del download ${name}…`;
    try {
      await mutate(() => api.downloadAudio(selectedProvider, song().id, track.id, { signal: upload.signal, onProgress: progress => {
        if (disposed) return;
        status.textContent = progress.phase === 'prepare' ? `Preparazione della traccia ${name}…`
          : progress.phase === 'verify' ? 'Verifica e salvataggio della traccia completa…'
            : `Download ${name}: ${progress.total ? Math.min(99, Math.floor(progress.received / progress.total * 100)) + '%' : mib(progress.received || 0)}`;
      } }));
      if (!disposed) {
        delete pending.original; $('[data-audio-file="original"]').value = '';
        status.textContent = `Audio ${name} salvato nella traccia con voce.`; paint(); refreshUsage();
      }
    } catch (error) { if (!disposed) status.textContent = error.message; }
    finally { upload = null; if (!disposed) setBusy(false); }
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
      await associate(track, provider);
      if (!disposed) { paint(); $('[data-deezer-status]').textContent = track ? 'Associazione salvata.' : 'Associazione rimossa.'; }
    } catch (error) { if (!disposed) $('[data-deezer-status]').textContent = error.message; }
    finally { setBusy(false); }
  };
  const find = async () => {
    search?.abort(); search = new AbortController(); const id = ++requestId;
    $('[data-deezer-results]').innerHTML = ''; $('[data-deezer-status]').textContent = 'Ricerca in corso…';
    try {
      const result = await api.request(`/${provider}/search?q=${encodeURIComponent($('[data-deezer-query]').value)}`, { signal: search.signal });
      if (disposed || id !== requestId) return;
      capability(result);
      const ranked = rankAudioTracks(result.tracks.filter(provider === 'deezer' ? isDeezerTrack : isYouTubeMusicTrack), song());
      $('[data-deezer-status]').textContent = ranked.length ? 'Scegli esplicitamente una versione.' : 'Nessun risultato. Modifica la query o prova una ricerca più ampia.';
      $('[data-deezer-results]').innerHTML = ranked.map((track, index) => `<article class="deezer-result"><strong>${escape(track.title)}</strong><p>${escape(track.artist)} · ${escape(track.album)} · ${formatDuration(track.duration)}</p><p>${escape(track.version || track.title.match(/\b(live|remix|radio edit|remaster\w*)\b/i)?.[0] || (provider === 'deezer' ? 'Versione originale' : 'Versione da verificare'))}</p><a href="${provider === 'deezer' ? `https://www.deezer.com/track/${track.id}` : `https://music.youtube.com/watch?v=${track.id}`}" target="_blank" rel="noopener noreferrer">Apri su ${names[provider]}</a>${provider === 'deezer' && track.preview ? `<button type="button" class="text-button" data-deezer-preview="${index}">Ascolta anteprima Deezer</button>` : ''}<button type="button" class="button secondary" data-deezer-choose="${index}">Associa questa versione</button><button type="button" class="button secondary" data-deezer-download="${index}" ${busy || !canDownload ? 'disabled' : ''}>Scarica e associa</button></article>`).join('');
      for (const button of root.querySelectorAll('[data-deezer-download]')) button.addEventListener('click', () => download(ranked[Number(button.dataset.deezerDownload)]));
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
  const loadCapability = () => {
    const generation = providerGeneration;
    api.request(`/${provider}/status`).then(data => { if (!disposed && generation === providerGeneration) capability(data); }).catch(() => {
      if (!disposed && generation === providerGeneration) $('[data-deezer-capability]').textContent = `Impossibile verificare il download ${names[provider]}. Puoi continuare con il caricamento dal computer.`;
    });
  };
  $('[data-audio-provider]').addEventListener('change', event => {
    if (busy) { event.target.value = provider; return; }
    search?.abort(); requestId++; providerGeneration++;
    provider = event.target.value === 'youtube-music' ? 'youtube-music' : 'deezer'; canDownload = false;
    $('[data-deezer-results]').innerHTML = ''; $('[data-deezer-status]').textContent = '';
    $('[data-deezer-capability]').textContent = 'Verifica disponibilità download…';
    paint(); setBusy(false); loadCapability();
    if (!$('[data-deezer-panel]').hidden) find();
  });
  paint(); refreshUsage(); loadCapability();
  return {
    get busy() { return busy; },
    dispose() { disposed = true; search?.abort(); upload?.abort(); pending = {}; },
    pendingFiles() { return Object.entries(pending).map(([role, file]) => ({ songId: song()?.id, role, name: file.name, size: file.size, state: 'temporary-not-included' })); },
  };
}
