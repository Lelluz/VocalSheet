import { formatDuration, isDeezerTrack, isYouTubeMusicTrack } from './model.js';
import { rankDeezerTracks as rankAudioTracks } from './deezer-client.js';
import { safeAudioArtwork } from './audio-artwork.js';
import { audioCompanionSettingsHTML, bindAudioCompanionSettings } from './audio-companion-settings.js';

const roles = [['original', 'Traccia con voce'], ['instrumental', 'Base senza voce']];
const mib = bytes => `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
const sections = [['files', 'File salvati'], ['catalog', 'Cerca e scarica'], ['generation', 'Crea una base']];
export const audioEditorHTML = () => `<section class="audio-editor" aria-label="Audio del brano">
  <div class="audio-tabs" role="tablist" aria-label="Gestisci audio">${sections.map(([id, label], index) => `<button type="button" role="tab" id="audio-tab-${id}" aria-controls="audio-section-${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-audio-tab="${id}">${label}</button>`).join('')}</div>
  <div class="audio-operation" hidden><p data-audio-operation-status role="status"></p><button type="button" class="text-button" data-audio-operation-open>Mostra operazione</button></div>
  <section class="audio-catalog" id="audio-section-catalog" role="tabpanel" aria-labelledby="audio-tab-catalog" tabindex="0" hidden>
    <div class="audio-section-heading"><h3 id="audio-catalog-title">Cerca e scarica un MP3</h3><p>Scegli la versione da usare come traccia con voce.</p></div>
    <div data-deezer-panel>
      <div class="audio-search-controls"><label class="audio-provider-label">Servizio audio<select data-audio-provider><option value="youtube-music">YouTube Music</option><option value="deezer">Deezer</option></select></label>
      <div class="audio-search-row"><label><span data-catalog-label>Titolo o artista</span><input data-deezer-query maxlength="300" placeholder="Titolo del brano o artista" /></label><button type="button" class="button primary" data-deezer-search>Cerca</button></div></div>
      <div class="audio-search-tools"><button type="button" class="text-button" data-deezer-broad>Cerca solo il titolo</button><span data-deezer-count></span></div>
      <p data-deezer-capability role="status">Verifica disponibilità download…</p>
      <p data-deezer-status role="status" aria-live="polite"></p><button type="button" class="text-button" data-audio-cancel hidden>Annulla operazione</button>
      <div data-deezer-results><div class="audio-search-empty"><span aria-hidden="true">♫</span><strong>Trova la versione giusta</strong><p>La ricerca è già pronta con titolo e artista.<br>Premi Cerca per vedere i risultati.</p></div></div>
      <details class="audio-association" data-deezer-association><summary>Collegamento al catalogo <span data-association-badge></span></summary><div data-deezer-selected></div><button type="button" class="text-button" data-deezer-remove>Rimuovi associazione</button></details>
    </div>
  </section>
  <section class="audio-files" id="audio-section-files" role="tabpanel" aria-labelledby="audio-tab-files" tabindex="0"><div class="audio-section-heading"><h3>File salvati nel brano</h3><p>Ascolta le due versioni o carica un file dal computer. Ogni modifica vale in tutte le scalette.</p></div>
    ${roles.map(([role, label]) => `<fieldset data-audio-role="${role}"><legend>${label}</legend><div data-audio-details></div><label class="audio-file-label"><span data-audio-upload-label>Carica dal computer</span><input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" data-audio-file="${role}" aria-label="Carica ${label.toLowerCase()} dal computer" /></label><button type="button" class="text-button audio-remove" data-audio-remove="${role}" hidden>Rimuovi audio</button><p data-audio-status role="status"></p><button type="button" class="text-button audio-file-shortcut" data-audio-go="${role === 'original' ? 'catalog' : 'generation'}">${role === 'original' ? 'Cerca e scarica un MP3' : 'Crea una base dalla traccia con voce'} →</button></fieldset>`).join('')}
    <button type="button" class="text-button" data-audio-file-cancel hidden>Annulla caricamento</button>
  </section>
  <section id="audio-section-generation" role="tabpanel" aria-labelledby="audio-tab-generation" tabindex="0" hidden>${audioCompanionSettingsHTML(true)}</section>
  <details class="audio-storage"><summary>Formati e spazio disponibile</summary><p>MP3 o WAV PCM. I file sono condivisi fra le scalette.</p><p data-audio-usage role="status"></p></details>
</section>`;

export function bindAudioEditor(root, { api, song, escape, mutate, preview, previewFile, previewDeezer, associate, companion, songs, previewGenerated }) {
  let pending = {}; let search; let upload; let disposed = false; let requestId = 0; let busy = false; let canDownload = false;
  let companionBinding;
  const $ = selector => root.querySelector(selector);
  let activeSection = 'files';
  let operationSection = 'catalog';
  const showSection = (id, focus = false) => {
    activeSection = id;
    for (const [section] of sections) {
      const tab = $(`[data-audio-tab="${section}"]`);
      tab.setAttribute('aria-selected', String(section === id));
      tab.tabIndex = section === id ? 0 : -1;
      $(`#audio-section-${section}`).hidden = section !== id;
    }
    $('.audio-operation').hidden = !busy || activeSection === operationSection;
    if (focus) $(`[data-audio-tab="${id}"]`).focus();
  };
  for (const tab of root.querySelectorAll('[data-audio-tab]')) {
    tab.addEventListener('click', () => showSection(tab.dataset.audioTab));
    tab.addEventListener('keydown', event => {
      const index = sections.findIndex(([id]) => id === tab.dataset.audioTab);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? sections.length - 1
        : event.key === 'ArrowRight' ? (index + 1) % sections.length
          : event.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length : -1;
      if (next < 0) return;
      event.preventDefault(); showSection(sections[next][0], true);
    });
  }
  for (const button of root.querySelectorAll('[data-audio-go]')) button.addEventListener('click', () => showSection(button.dataset.audioGo, true));
  $('[data-audio-operation-open]').addEventListener('click', () => showSection(operationSection, true));
  const names = { deezer: 'Deezer', 'youtube-music': 'YouTube Music', upload: 'Caricamento locale', generated: 'Generazione locale MDX' };
  let provider = 'youtube-music';
  let providerGeneration = 0;
  const associationField = () => provider === 'deezer' ? 'deezer' : 'youtubeMusic';
  const paint = () => {
    for (const [role] of roles) {
      const asset = song()?.audio?.[role];
      const details = $(`[data-audio-role="${role}"] [data-audio-details]`);
      details.innerHTML = (asset ? `<strong class="audio-file-name">${escape(asset.name)}</strong><p class="audio-file-meta">${formatDuration(asset.duration)} · ${mib(asset.size)}<br>Origine: ${escape(names[asset.source] || '')}</p><button type="button" class="button secondary audio-listen" data-audio-preview="${role}">Ascolta audio salvato</button>` : `<p class="audio-file-empty">Nessun audio salvato.<br>${role === 'original' ? 'Scarica dal catalogo o carica un file.' : 'Carica la tua base strumentale.'}</p>`)
        + (pending[role] ? `<p>Selezionato: ${escape(pending[role].name)} · ${mib(pending[role].size)}</p><div class="settings-buttons"><button type="button" class="text-button" data-file-preview>Prova file selezionato</button><button type="button" class="text-button" data-file-retry ${busy ? 'disabled' : ''}>Riprova caricamento</button><button type="button" class="text-button" data-file-discard ${busy ? 'disabled' : ''}>Annulla selezione</button></div>` : '');
      details.querySelector('[data-audio-preview]')?.addEventListener('click', () => preview(song(), role));
      details.querySelector('[data-file-preview]')?.addEventListener('click', () => previewFile(pending[role], song()));
      details.querySelector('[data-file-retry]')?.addEventListener('click', async () => { try { await send(role, pending[role]); } catch {} });
      details.querySelector('[data-file-discard]')?.addEventListener('click', () => {
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = '';
        $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = 'Selezione annullata.'; paint();
      });
      $(`[data-audio-remove="${role}"]`).disabled = busy || !asset;
      $(`[data-audio-remove="${role}"]`).hidden = !asset;
      $(`[data-audio-role="${role}"] [data-audio-upload-label]`).textContent = asset ? 'Sostituisci dal computer' : 'Carica dal computer';
    }
    $('[data-audio-provider]').value = provider;
    $('[data-deezer-search]').setAttribute('aria-label', `Cerca su ${names[provider]}`);
    const deezer = song()?.[associationField()];
    $('[data-deezer-selected]').innerHTML = deezer ? `<p>Associato: <strong>${escape(deezer.title)}</strong><br>${escape(deezer.artist)}${deezer.album ? ` · ${escape(deezer.album)}` : ''}</p><button type="button" class="button secondary" data-deezer-current ${busy || !canDownload ? 'disabled' : ''}>Scarica versione associata</button>` : `<p>Nessuna associazione ${names[provider]}.</p>`;
    $('[data-association-badge]').textContent = deezer ? 'Associato' : 'Facoltativo';
    $('[data-deezer-remove]').hidden = !deezer;
    $('[data-deezer-current]')?.addEventListener('click', () => download(deezer));
    companionBinding?.refresh();
  };
  const refreshUsage = () => api.request('/audio/usage').then(({ used, limits }) => {
    if (!disposed) $('[data-audio-usage]').textContent = `Spazio usato: ${mib(used)} / ${mib(limits.quota)}. Massimo ${mib(limits.file)} e ${Math.floor(limits.duration / 60)} minuti per file.`;
  }).catch(() => {});
  const setBusy = value => {
    busy = value;
    $('.audio-operation').hidden = !value || activeSection === operationSection;
    $('[data-audio-operation-status]').textContent = value ? `Operazione in corso in ${operationSection === 'files' ? 'File salvati' : 'Cerca e scarica'}.` : '';
    for (const input of root.querySelectorAll('[data-audio-provider], [data-audio-file], [data-audio-remove], [data-deezer-choose], [data-deezer-remove], [data-file-retry], [data-file-discard], [data-deezer-download], [data-deezer-current], [data-deezer-query], [data-deezer-search], [data-deezer-broad]')) {
      input.disabled = value || input.hasAttribute('data-audio-remove') && !song()?.audio?.[input.dataset.audioRemove]
        || (input.hasAttribute('data-deezer-download') || input.hasAttribute('data-deezer-current')) && !canDownload;
    }
    $('[data-audio-cancel]').hidden = !value;
    $('[data-audio-file-cancel]').hidden = !value || operationSection !== 'files';
    companionBinding?.refresh();
  };
  const capability = data => {
    canDownload = data.acquisitionAvailable === true;
    $('[data-deezer-capability]').textContent = canDownload
      ? 'Il MP3 verrà salvato nella traccia con voce. Un file presente sarà sostituito al termine.'
      : data.message || 'Download non disponibile. Puoi associare il catalogo o caricare un file dal computer.';
    $('[data-deezer-capability]').classList.toggle('audio-download-unavailable', !canDownload);
    paint(); setBusy(busy);
  };
  const download = async track => {
    if (busy || !canDownload) return;
    const status = $('[data-deezer-status]');
    const selectedProvider = provider, name = names[provider];
    operationSection = 'catalog'; upload = new AbortController(); setBusy(true); status.textContent = `Preparazione del download ${name}…`;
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
    operationSection = 'files'; upload = new AbortController(); setBusy(true);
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
      operationSection = 'files'; setBusy(true);
      try {
        if (song()?.audio?.[role]) await mutate(() => api.request(`/songs/${song().id}/audio/${role}`, { method: 'DELETE', revision: true }));
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = ''; paint(); refreshUsage();
      } catch (error) { $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = error.message; }
      finally { setBusy(false); }
    });
  }
  $('[data-audio-cancel]').addEventListener('click', () => upload?.abort());
  $('[data-audio-file-cancel]').addEventListener('click', () => upload?.abort());
  const saveAssociation = async track => {
    if (busy) return;
    operationSection = 'catalog'; setBusy(true);
    try {
      const { artworkUrl, ...metadata } = track || {};
      await associate(track ? metadata : null, provider);
      if (!disposed) { paint(); $('[data-deezer-status]').textContent = track ? 'Associazione salvata.' : 'Associazione rimossa.'; }
    } catch (error) { if (!disposed) $('[data-deezer-status]').textContent = error.message; }
    finally { setBusy(false); }
  };
  const find = async () => {
    if (busy) return;
    const query = $('[data-deezer-query]');
    if (!query.value.trim()) { $('[data-deezer-status]').textContent = 'Inserisci un titolo o un artista.'; query.focus(); return; }
    search?.abort(); search = new AbortController(); const id = ++requestId;
    $('[data-deezer-results]').setAttribute('aria-busy', 'true'); $('[data-deezer-count]').textContent = '';
    $('[data-deezer-results]').innerHTML = ''; $('[data-deezer-status]').textContent = 'Ricerca in corso…';
    try {
      const result = await api.request(`/${provider}/search?q=${encodeURIComponent($('[data-deezer-query]').value)}`, { signal: search.signal });
      if (disposed || id !== requestId) return;
      capability(result);
      const ranked = rankAudioTracks(result.tracks.filter(provider === 'deezer' ? isDeezerTrack : isYouTubeMusicTrack), song());
      $('[data-deezer-count]').textContent = `${ranked.length} ${ranked.length === 1 ? 'risultato' : 'risultati'}`;
      $('[data-deezer-status]').textContent = ranked.length ? '' : 'Nessun risultato. Modifica la ricerca o prova con il solo titolo.';
      $('[data-deezer-results]').innerHTML = ranked.map((track, index) => {
        const artwork = safeAudioArtwork(track.artworkUrl, provider);
        const version = track.version || track.title.match(/\b(live|remix|radio edit|remaster\w*)\b/i)?.[0] || (provider === 'deezer' ? 'Versione originale' : 'Versione da verificare');
        return `<article class="deezer-result" aria-label="${escape(track.title)} — ${escape(track.artist)}">
          <div class="audio-result-cover"><span aria-hidden="true">♪</span>${artwork ? `<img src="${escape(artwork)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : ''}</div>
          <div class="audio-result-info"><strong>${escape(track.title)}</strong><p>${escape(track.artist)}</p>${track.album ? `<p class="audio-result-album">${escape(track.album)}</p>` : ''}<span class="audio-version">${escape(version)}</span></div><span class="audio-result-duration">${formatDuration(track.duration)}</span>
          <div class="audio-result-actions"><button type="button" class="button primary" data-deezer-download="${index}" aria-label="Scarica MP3: ${escape(track.title)} — ${escape(track.artist)}" ${busy || !canDownload ? 'disabled' : ''}>Scarica MP3</button><details class="audio-result-options"><summary>Altre opzioni</summary><div><button type="button" class="text-button" data-deezer-choose="${index}">Associa senza scaricare</button>${provider === 'deezer' && track.preview ? `<button type="button" class="text-button" data-deezer-preview="${index}">Ascolta anteprima Deezer</button>` : ''}<a href="${provider === 'deezer' ? `https://www.deezer.com/track/${track.id}` : `https://music.youtube.com/watch?v=${track.id}`}" target="_blank" rel="noopener noreferrer">Apri su ${names[provider]} ↗</a></div></details></div>
        </article>`;
      }).join('');
      for (const image of root.querySelectorAll('.audio-result-cover img')) image.addEventListener('error', () => image.remove(), { once: true });
      for (const button of root.querySelectorAll('[data-deezer-download]')) button.addEventListener('click', () => download(ranked[Number(button.dataset.deezerDownload)]));
      for (const button of root.querySelectorAll('[data-deezer-choose]')) {
        button.disabled = busy;
        button.addEventListener('click', () => saveAssociation(ranked[Number(button.dataset.deezerChoose)]));
      }
      for (const button of root.querySelectorAll('[data-deezer-preview]')) button.addEventListener('click', () => {
        const track = ranked[Number(button.dataset.deezerPreview)]; previewDeezer(track, song());
      });
    } catch (error) { if (!disposed && id === requestId && error.code !== 'ABORTED') $('[data-deezer-status]').textContent = error.message; }
    finally { if (!disposed && id === requestId) $('[data-deezer-results]').setAttribute('aria-busy', 'false'); }
  };
  $('[data-deezer-search]').addEventListener('click', find);
  $('[data-deezer-query]').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); find(); } });
  $('[data-deezer-query]').addEventListener('input', () => {
    search?.abort(); requestId++; $('[data-deezer-status]').textContent = ''; $('[data-deezer-results]').innerHTML = '';
    $('[data-deezer-count]').textContent = ''; $('[data-deezer-results]').setAttribute('aria-busy', 'false');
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
    $('[data-deezer-results]').innerHTML = ''; $('[data-deezer-status]').textContent = ''; $('[data-deezer-count]').textContent = '';
    $('[data-deezer-capability]').textContent = 'Verifica disponibilità download…';
    paint(); setBusy(false); loadCapability();
    $('[data-deezer-results]').setAttribute('aria-busy', 'false');
  });
  $('[data-deezer-query]').value = `${song().title} ${song().artist}`.trim().slice(0, 300);
  if (companion) companionBinding = bindAudioCompanionSettings($('[data-companion-settings]'), companion, {
    api, songs, mutate, songId: song().id, preview: previewGenerated, busy: () => busy,
  });
  paint(); refreshUsage(); loadCapability();
  return {
    get busy() { return busy; },
    showSection,
    refresh() { if (!disposed) { paint(); refreshUsage(); } },
    dispose() { disposed = true; companionBinding?.(); search?.abort(); upload?.abort(); pending = {}; },
    pendingFiles() { return Object.entries(pending).map(([role, file]) => ({ songId: song()?.id, role, name: file.name, size: file.size, state: 'temporary-not-included' })); },
  };
}
