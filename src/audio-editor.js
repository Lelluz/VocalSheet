import { formatDuration, isDeezerTrack, isYouTubeMusicTrack } from './model.js';
import { rankDeezerTracks as rankAudioTracks } from './deezer-client.js';
import { icon, refreshIcons } from './icons.js';
import { bindSearchStatus, loadingWave, setStatus } from './loading.js';
import { safeAudioArtwork, searchAudioCatalog } from './audio-artwork.js';
import { audioCompanionSettingsHTML, bindAudioCompanionSettings } from './audio-companion-settings.js';

const roles = [['original', 'Traccia con voce'], ['instrumental', 'Base senza voce']];
const mib = bytes => `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
const sections = [['files', 'File salvati', 'folder-open'], ['catalog', 'Cerca e scarica', 'search'], ['generation', 'Crea una base', 'wand-sparkles']];

function audioFileHTML([role, label]) {
  const original = role === 'original';
  const shortcut = original ? 'Cerca MP3 nel catalogo' : 'Crea base dalla traccia con voce';
  return `<fieldset data-audio-role="${role}">
    <legend>${icon(original ? 'mic-2' : 'music-2')} ${label}</legend>
    <div class="audio-file-row">
      <button type="button" class="audio-listen" data-audio-preview="${role}" data-play-target="${label.toLowerCase()}" hidden></button>
      <div data-audio-details></div>
    </div>
    <div data-audio-pending></div>
    <div class="audio-file-actions">
      <label class="audio-file-label">${icon('upload')}<span data-audio-upload-label></span><input type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" data-audio-file="${role}" /></label>
      <button type="button" class="text-button audio-file-shortcut" data-audio-go="${original ? 'catalog' : 'generation'}" title="${shortcut}" aria-label="${shortcut}">${icon(original ? 'search' : 'wand-sparkles')} ${original ? 'Cerca MP3' : 'Crea base'}</button>
      <button type="button" class="text-button audio-remove" data-audio-remove="${role}" title="Rimuovi audio · ${label}" aria-label="Rimuovi audio · ${label}" hidden>${icon('trash-2')}<span>Rimuovi</span></button>
    </div>
    <p data-audio-status role="status"></p>
  </fieldset>`;
}

export const audioEditorHTML = () => `<section class="audio-editor" aria-label="Audio del brano">
  <div class="audio-tabs" role="tablist" aria-label="Gestisci audio">${sections.map(([id, label, symbol], index) => `<button type="button" role="tab" id="audio-tab-${id}" aria-controls="audio-section-${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-audio-tab="${id}">${icon(symbol)} ${label}</button>`).join('')}</div>
  <div class="audio-operation" hidden><p data-audio-operation-status role="status"></p><button type="button" class="text-button" data-audio-operation-open>Mostra operazione</button></div>
  <section class="audio-catalog" id="audio-section-catalog" role="tabpanel" aria-labelledby="audio-tab-catalog" tabindex="0" hidden>
    <div class="audio-section-heading"><h3 id="audio-catalog-title">Cerca e scarica un MP3</h3><p>Scegli la versione da usare come traccia con voce.</p></div>
    <div data-deezer-panel>
      <div class="audio-search-controls"><label class="audio-provider-label">Servizio audio<select data-audio-provider><option value="youtube-music">YouTube Music</option><option value="deezer">Deezer</option></select></label>
      <div class="audio-search-row"><label><span data-catalog-label>Titolo o artista</span><input data-deezer-query maxlength="300" placeholder="Titolo del brano o artista" /></label><button type="button" class="button primary" data-deezer-search>${icon('search')}</button></div></div>
      <div class="audio-search-tools"><button type="button" class="text-button" data-deezer-broad>${icon('search')} Cerca solo il titolo</button><span data-deezer-count role="status"></span></div>
      <p data-deezer-capability role="status"></p>
      <div class="search-feedback">
        <p data-deezer-status role="status"></p>
        <button type="button" class="text-button" data-search-cancel aria-label="Annulla ricerca" hidden>${icon('x')} Annulla</button>
        <button type="button" class="text-button" data-audio-cancel hidden>${icon('x')} Annulla operazione</button>
      </div>
      <div data-deezer-results><div class="audio-search-empty"><span aria-hidden="true">♫</span><strong>Trova la versione giusta</strong><p>La ricerca è già pronta con titolo e artista.<br>Premi Invio o la lente per cercare.</p></div></div>
      <details class="audio-association" data-deezer-association><summary>Collegamento al catalogo <span data-association-badge></span></summary><div data-deezer-selected></div><button type="button" class="text-button" data-deezer-remove>${icon('unlink')} Rimuovi associazione</button></details>
    </div>
  </section>
  <section class="audio-files" id="audio-section-files" role="tabpanel" aria-labelledby="audio-tab-files" tabindex="0">
    <p class="audio-files-note">${icon('info')} Le modifiche audio valgono per tutte le scalette.</p>
    ${roles.map(audioFileHTML).join('')}
    <button type="button" class="text-button" data-audio-file-cancel hidden>${icon('x')} Annulla caricamento</button>
  </section>
  <section id="audio-section-generation" role="tabpanel" aria-labelledby="audio-tab-generation" tabindex="0" hidden>${audioCompanionSettingsHTML(true)}</section>
  <details class="audio-storage"><summary>Formati e spazio disponibile</summary><p>MP3 o WAV PCM. I file sono condivisi fra le scalette.</p><p data-audio-usage role="status">${loadingWave}Verifica dello spazio disponibile…</p></details>
</section>`;

export function bindAudioEditor(root, { api, song, escape, mutate, preview, previewFile, previewDeezer, associate, useCover, companion, songs, previewGenerated }) {
  let pending = {}; let search; let upload; let disposed = false; let busy = false; let canDownload = false;
  let companionBinding;
  const $ = selector => root.querySelector(selector);
  const query = $('[data-deezer-query]'), results = $('[data-deezer-results]');
  const status = $('[data-deezer-status]'), cancel = $('[data-search-cancel]');
  const setSearchStatus = bindSearchStatus({ status, results, cancel, field: query, submit: $('[data-deezer-search]') });
  const resetSearch = (message = '') => {
    search?.abort();
    search = null;
    results.replaceChildren();
    $('[data-deezer-count]').textContent = '';
    setSearchStatus(null, message);
  };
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
    for (const [role, label] of roles) {
      const asset = song()?.audio?.[role];
      const field = $(`[data-audio-role="${role}"]`);
      field.querySelector('[data-audio-preview]').hidden = !asset;
      field.querySelector('[data-audio-details]').innerHTML = asset
        ? `<strong class="audio-file-name">${escape(asset.name)}</strong><p class="audio-file-meta">${formatDuration(asset.duration)} · ${mib(asset.size)}<br>Origine: ${escape(names[asset.source] || '')}</p>`
        : '<p class="audio-file-empty">Nessun audio salvato.</p>';
      const timing = song()?.timing;
      if (timing) {
        const info = document.createElement('p');
        info.className = 'audio-file-meta';
        const label = { verified: 'Verificata', unverified: 'Da verificare', absent: 'Tempi conservati' }[timing.original];
        info.textContent = role === 'original' ? 'Sincronizzazione · ' + label
          : timing.base === 'verified' ? 'Sincronizzazione personalizzata. Rimuovere o cambiare la base elimina le regolazioni.'
          : timing.base === 'incompatible' ? 'Base incompatibile · Solo ascolto' : '';
        if (info.textContent) field.querySelector('[data-audio-details]').append(info);
      }
      const selection = field.querySelector('[data-audio-pending]');
      selection.innerHTML = pending[role] ? `<p>Selezionato: ${escape(pending[role].name)} · ${mib(pending[role].size)}</p>
        <div class="audio-pending-actions">
          <button type="button" class="audio-listen" data-file-preview aria-label="Prova file selezionato · ${label}" title="Prova file selezionato">${icon('play')}</button>
          <button type="button" class="icon-button" data-file-retry aria-label="Riprova caricamento · ${label}" title="Riprova caricamento" ${busy ? 'disabled' : ''}>${icon('refresh-cw')}</button>
          <button type="button" class="icon-button" data-file-discard aria-label="Annulla selezione · ${label}" title="Annulla selezione" ${busy ? 'disabled' : ''}>${icon('x')}</button>
        </div>` : '';
      selection.querySelector('[data-file-preview]')?.addEventListener('click', () => previewFile(pending[role], song()));
      selection.querySelector('[data-file-retry]')?.addEventListener('click', async () => { try { await send(role, pending[role]); } catch {} });
      selection.querySelector('[data-file-discard]')?.addEventListener('click', () => {
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = '';
        $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = 'Selezione annullata.'; paint();
        field.querySelector('[data-audio-file]').focus();
      });
      $(`[data-audio-remove="${role}"]`).disabled = busy || !asset;
      $(`[data-audio-remove="${role}"]`).hidden = !asset;
      field.querySelector('[data-audio-upload-label]').textContent = asset ? 'Sostituisci' : 'Carica file';
      const input = field.querySelector('[data-audio-file]');
      input.title = `${asset ? 'Sostituisci' : 'Carica'} ${label.toLowerCase()} dal computer`;
      input.setAttribute('aria-label', input.title);
    }
    $('[data-audio-provider]').value = provider;
    $('[data-deezer-search]').title = `Cerca su ${names[provider]}`;
    $('[data-deezer-search]').setAttribute('aria-label', $('[data-deezer-search]').title);
    const deezer = song()?.[associationField()];
    $('[data-deezer-selected]').innerHTML = deezer ? `<p>Associato: <strong>${escape(deezer.title)}</strong><br>${escape(deezer.artist)}${deezer.album ? ` · ${escape(deezer.album)}` : ''}</p><button type="button" class="button secondary" data-deezer-current ${busy || !canDownload ? 'disabled' : ''}>${icon('download')} Scarica versione associata</button>` : `<p>Nessuna associazione ${names[provider]}.</p>`;
    $('[data-association-badge]').textContent = deezer ? 'Associato' : 'Facoltativo';
    $('[data-deezer-remove]').hidden = !deezer;
    $('[data-deezer-current]')?.addEventListener('click', () => download(deezer));
    refreshIcons(root);
    companionBinding?.refresh();
  };
  const refreshUsage = () => api.request('/audio/usage').then(({ used, limits }) => {
    if (!disposed) $('[data-audio-usage]').textContent = `Spazio usato: ${mib(used)} / ${mib(limits.quota)}. Massimo ${mib(limits.file)} e ${Math.floor(limits.duration / 60)} minuti per file.`;
  }).catch(() => {
    if (!disposed) $('[data-audio-usage]').textContent = 'Spazio disponibile non verificato.';
  });
  const setBusy = value => {
    busy = value;
    $('.audio-operation').hidden = !value || activeSection === operationSection;
    setStatus($('[data-audio-operation-status]'), value ? `Operazione in corso in ${operationSection === 'files' ? 'File salvati' : 'Cerca e scarica'}.` : '', value);
    for (const input of root.querySelectorAll('[data-audio-provider], [data-audio-file], [data-audio-remove], [data-use-cover], [data-deezer-choose], [data-deezer-remove], [data-file-retry], [data-file-discard], [data-deezer-download], [data-deezer-current], [data-deezer-query], [data-deezer-search], [data-deezer-broad]')) {
      input.disabled = value || input.hasAttribute('data-audio-remove') && !song()?.audio?.[input.dataset.audioRemove]
        || (input.hasAttribute('data-deezer-download') || input.hasAttribute('data-deezer-current')) && !canDownload;
    }
    $('[data-audio-cancel]').hidden = !upload || operationSection !== 'catalog';
    $('[data-audio-file-cancel]').hidden = !upload || operationSection !== 'files';
    companionBinding?.refresh();
  };
  const capability = data => {
    canDownload = data.acquisitionAvailable === true;
    $('[data-deezer-capability]').textContent = canDownload
      ? 'Il MP3 verrà salvato nella traccia con voce. Un file presente sarà sostituito al termine. Se manca la cover, proveremo a salvarla insieme al brano.'
      : data.message || 'Download non disponibile. Puoi associare il catalogo o caricare un file dal computer.';
    $('[data-deezer-capability]').classList.toggle('audio-download-unavailable', !canDownload);
    paint(); setBusy(busy);
  };
  const download = async track => {
    if (busy || !canDownload) return;
    if (search) resetSearch();
    const selectedProvider = provider, name = names[provider];
    operationSection = 'catalog'; upload = new AbortController(); setBusy(true);
    setStatus(status, `Preparazione del download ${name}…`, true);
    status.parentElement.scrollIntoView({ block: 'nearest' });
    try {
      await mutate(() => api.downloadAudio(selectedProvider, song().id, track.id, { signal: upload.signal, onProgress: progress => {
        if (disposed) return;
        const message = progress.phase === 'prepare' ? `Preparazione della traccia ${name}…`
          : progress.phase === 'verify' ? 'Verifica e salvataggio della traccia completa…'
            : `Download ${name}: ${progress.total ? Math.min(99, Math.floor(progress.received / progress.total * 100)) + '%' : mib(progress.received || 0)}`;
        setStatus(status, message, true);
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
    setStatus(status, 'Caricamento audio…', true);
    try {
      const mime = /\.wav$/i.test(file.name) ? 'audio/wav' : 'audio/mpeg';
      await mutate(() => api.upload(`/songs/${song().id}/audio/${role}`, file, { mime, signal: upload.signal,
        onProgress: percentage => {
          if (disposed || percentage === null) return;
          setStatus(status, percentage === 100 ? 'Verifica e salvataggio…' : `Caricamento: ${percentage}%`, true);
        } }));
      delete pending[role]; $(`[data-audio-file="${role}"]`).value = '';
      status.textContent = 'Audio salvato.'; refreshUsage(); paint();
    } catch (error) { status.textContent = error.message; throw error; }
    finally { upload = null; setBusy(false); }
  };
  for (const [role] of roles) {
    $(`[data-audio-preview="${role}"]`).addEventListener('click', () => preview(song(), role));
    $(`[data-audio-file="${role}"]`).addEventListener('change', async event => {
      const file = event.target.files[0];
      if (!file) { delete pending[role]; $(`[data-audio-role="${role}"] [data-audio-status]`).textContent = ''; paint(); return; }
      pending[role] = file; paint();
      try { await send(role, file); } catch {}
    });
    $(`[data-audio-remove="${role}"]`).addEventListener('click', async () => {
      if (busy) return;
      const status = $(`[data-audio-role="${role}"] [data-audio-status]`);
      operationSection = 'files'; setBusy(true);
      setStatus(status, 'Rimozione audio…', true);
      try {
        if (song()?.audio?.[role]) await mutate(() => api.request(`/songs/${song().id}/audio/${role}`, { method: 'DELETE', revision: true }));
        delete pending[role]; $(`[data-audio-file="${role}"]`).value = ''; paint(); refreshUsage();
        status.textContent = 'Audio rimosso.';
      } catch (error) { status.textContent = error.message; }
      finally {
        setBusy(false);
        if (document.activeElement === document.body && activeSection === 'files') $(`[data-audio-file="${role}"]`).focus();
      }
    });
  }
  $('[data-audio-cancel]').addEventListener('click', () => upload?.abort());
  $('[data-audio-file-cancel]').addEventListener('click', () => upload?.abort());
  const saveAssociation = async track => {
    if (busy) return;
    if (search) resetSearch();
    operationSection = 'catalog'; setBusy(true);
    setStatus(status, track ? 'Salvataggio associazione…' : 'Rimozione associazione…', true);
    try {
      const { artworkUrl, ...metadata } = track || {};
      await associate(track ? metadata : null, provider);
      if (!disposed) { paint(); status.textContent = track ? 'Associazione salvata.' : 'Associazione rimossa.'; }
    } catch (error) { if (!disposed) status.textContent = error.message; }
    finally { setBusy(false); }
  };
  const find = async () => {
    if (busy || search) return;
    if (!query.value.trim()) { status.textContent = 'Inserisci un titolo o un artista.'; query.focus(); return; }
    search = new AbortController();
    const { signal } = search;
    setSearchStatus(names[provider]);
    $('[data-deezer-count]').textContent = '';
    results.replaceChildren();
    let message = '';
    try {
      const result = await searchAudioCatalog(api, provider, query.value, signal);
      if (signal.aborted) return;
      capability(result);
      const ranked = rankAudioTracks(result.tracks.filter(provider === 'deezer' ? isDeezerTrack : isYouTubeMusicTrack), song());
      $('[data-deezer-count]').textContent = `${ranked.length} ${ranked.length === 1 ? 'risultato' : 'risultati'}`;
      if (!ranked.length) message = 'Nessun risultato. Modifica la ricerca o prova con il solo titolo.';
      results.innerHTML = ranked.map((track, index) => {
        const artwork = safeAudioArtwork(track.artworkUrl, provider);
        const label = `${escape(track.title)} — ${escape(track.artist)}`;
        const url = provider === 'deezer' ? `https://www.deezer.com/track/${track.id}` : `https://music.youtube.com/watch?v=${track.id}`;
        const version = track.version || track.title.match(/\b(live|remix|radio edit|remaster\w*)\b/i)?.[0] || (provider === 'deezer' ? 'Versione originale' : 'Versione da verificare');
        return `<article class="deezer-result" aria-label="${label}">
          ${artwork ? `<button type="button" class="audio-result-cover" data-use-cover="${index}" title="Usa questa copertina" aria-label="Usa questa copertina · ${label}">
            <img src="${escape(artwork)}" alt="" loading="lazy" referrerpolicy="no-referrer" />${icon('image')}</button>`
            : '<div class="audio-result-cover" aria-hidden="true">♪</div>'}
          <div class="audio-result-info"><strong>${escape(track.title)}</strong><p>${escape(track.artist)}</p>${track.album ? `<p class="audio-result-album">${escape(track.album)}</p>` : ''}<span class="audio-version">${escape(version)}</span></div><span class="audio-result-duration">${formatDuration(track.duration)}</span>
          <div class="audio-result-actions">
            ${provider === 'deezer' && track.preview ? `<button type="button" class="audio-listen" data-deezer-preview="${index}" aria-label="Ascolta anteprima Deezer · ${escape(track.title)}" title="Ascolta anteprima Deezer">${icon('play')}</button>` : ''}
            <button type="button" class="button primary" data-deezer-download="${index}" aria-label="Scarica MP3: ${label}" ${busy || !canDownload ? 'disabled' : ''}>${icon('download')} Scarica MP3</button>
            <button type="button" class="button secondary square-button" data-deezer-choose="${index}" title="Associa senza scaricare" aria-label="Associa senza scaricare · ${label}">${icon('link-2')}</button>
            <a class="button secondary square-button" href="${url}" target="_blank" rel="noopener noreferrer" title="Apri su ${names[provider]}" aria-label="Apri su ${names[provider]} · ${label} (nuova scheda)">${icon('external-link')}</a>
          </div>
        </article>`;
      }).join('');
      refreshIcons(results);
      for (const button of results.querySelectorAll('[data-use-cover]')) {
        button.onclick = () => useCover({ ...ranked[Number(button.dataset.useCover)], provider });
        button.querySelector('img').onerror = () => {
          const placeholder = document.createElement('div');
          placeholder.className = 'audio-result-cover';
          placeholder.textContent = '♪';
          placeholder.setAttribute('aria-hidden', 'true');
          button.replaceWith(placeholder);
        };
      }
      for (const button of root.querySelectorAll('[data-deezer-download]')) button.addEventListener('click', () => download(ranked[Number(button.dataset.deezerDownload)]));
      for (const button of root.querySelectorAll('[data-deezer-choose]')) {
        button.disabled = busy;
        button.addEventListener('click', () => saveAssociation(ranked[Number(button.dataset.deezerChoose)]));
      }
      for (const button of root.querySelectorAll('[data-deezer-preview]')) button.addEventListener('click', () => {
        const track = ranked[Number(button.dataset.deezerPreview)]; previewDeezer(track, song());
      });
    } catch (error) { message = error.message; }
    finally {
      if (!signal.aborted) {
        search = null;
        setSearchStatus(null, message);
      }
    }
  };
  $('[data-deezer-search]').addEventListener('click', find);
  query.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); find(); } });
  query.addEventListener('input', () => resetSearch());
  cancel.addEventListener('click', () => { resetSearch('Ricerca annullata.'); query.focus(); });
  $('.audio-catalog').addEventListener('keydown', event => {
    if (event.key === 'Escape' && search) { event.preventDefault(); cancel.click(); }
  });
  $('[data-deezer-broad]').addEventListener('click', () => {
    resetSearch(); query.value = song().title.slice(0, 300); find();
  });
  $('[data-deezer-remove]').addEventListener('click', () => saveAssociation(null));
  const loadCapability = () => {
    const generation = providerGeneration;
    setStatus($('[data-deezer-capability]'), 'Verifica disponibilità download…', true);
    api.request(`/${provider}/status`).then(data => { if (!disposed && generation === providerGeneration) capability(data); }).catch(() => {
      if (!disposed && generation === providerGeneration) $('[data-deezer-capability]').textContent = `Impossibile verificare il download ${names[provider]}. Puoi continuare con il caricamento dal computer.`;
    });
  };
  $('[data-audio-provider]').addEventListener('change', event => {
    if (busy) { event.target.value = provider; return; }
    resetSearch(); providerGeneration++;
    provider = event.target.value === 'youtube-music' ? 'youtube-music' : 'deezer'; canDownload = false;
    paint(); setBusy(false); loadCapability();
  });
  query.value = `${song().title} ${song().artist}`.trim().slice(0, 300);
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
