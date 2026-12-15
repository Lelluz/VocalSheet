import { companionModelMessage } from './audio-companion-client.js';
import { icon } from './icons.js';
import { loadingButton, loadingWave, setStatus } from './loading.js';

const audioGenerationPanelHTML = () => `<div class="settings-section audio-generation audio-generation-panel" data-companion-settings>
  <div class="audio-section-heading"><h3>Crea una base senza voce</h3><p>Usa la traccia con voce del brano, poi ascolta e salva il risultato.</p></div>
  <ol class="audio-generation-steps" aria-label="Passaggi per creare una base">
    <li data-companion-step="setup"><span aria-hidden="true">1</span> Collega</li>
    <li data-companion-step="generate"><span aria-hidden="true">2</span> Genera</li>
    <li data-companion-step="result"><span aria-hidden="true">3</span> Ascolta e salva</li>
  </ol>
  <details class="audio-generation-setup" data-companion-setup open>
    <summary>VocalSheet Audio <span data-companion-setup-label>Da collegare</span></summary>
    <div class="audio-generation-setup-body">
      <p>Apri il componente sul PC e collega questa scheda. Alla prima installazione, prepara il modello dalla finestra del programma.</p>
      <div class="audio-generation-actions"><button type="button" class="button primary" data-companion-connect>${icon('link-2')} Collega VocalSheet Audio</button><button type="button" class="button secondary" data-companion-disconnect hidden>${icon('unlink')}<span>Revoca collegamento audio</span></button><a class="button secondary" href="/api/downloads/audio-installer" data-companion-installer hidden>${icon('download')} Scarica installer Windows</a></div>
      <p class="muted" data-companion-installer-status role="status">${loadingWave}Verifica disponibilità installer…</p>
      <p data-companion-model-status role="status" aria-live="polite"></p>
      <button type="button" class="button secondary square-button" data-companion-model-refresh hidden aria-label="Aggiorna stato modello" title="Aggiorna stato modello">${icon('refresh-cw')}</button>
      <details><summary>Prima installazione e collegamento</summary><ol><li>Installa e apri VocalSheet Audio sullo stesso PC.</li><li>Nel passo <strong>1. Prepara il modello</strong>, premi <strong>Installa modello</strong>, conferma il download e attendi <strong>Modello MDX pronto</strong>.</li><li>Premi <strong>Collega VocalSheet Audio</strong> qui sopra e approva nella finestra del programma confrontando origine e codice.</li></ol><p>Dalla versione 0.4.1 tutto si gestisce nella stessa finestra. Se manca il passo 1, aggiorna il programma. Consenti l’accesso alla rete locale nel browser se richiesto. Nessun modello viene scaricato automaticamente.</p></details>
    </div>
  </details>
  <section class="audio-generation-work" aria-labelledby="audio-generation-title">
    <div class="audio-generation-work-heading"><span class="audio-generation-symbol" aria-hidden="true">♫</span><div><p class="audio-generation-eyebrow" data-companion-stage>TRACCIA DI PARTENZA</p><h4 id="audio-generation-title" data-companion-title tabindex="-1">Prepara la generazione</h4></div></div>
    <div class="audio-generation-source"><span>Traccia con voce</span><p data-companion-identity></p></div>
    <p data-companion-source-status role="status"></p>
    <p data-companion-status role="status" aria-live="polite"></p>
    <p data-companion-generation-status role="status"></p>
    <div data-companion-stored hidden><button type="button" class="button primary" data-companion-generate>${icon('wand-sparkles')}<span>Genera dalla traccia con voce</span></button></div>
    <div class="audio-generation-actions audio-generation-primary"><button type="button" class="button secondary" data-companion-preview hidden title="Ascolta base generata" aria-label="Ascolta base generata">${icon('headphones')}<span>Ascolta base generata</span></button><button type="button" class="button primary" data-companion-persist hidden>${icon('save')}<span>Salva base nel brano</span></button></div>
    <p class="audio-generation-listen-note" data-companion-listen-note hidden>Ascolta prima di salvare: possono rimanere residui vocali, fruscii o strumenti attenuati.</p>
    <div class="audio-generation-actions audio-generation-secondary" data-companion-secondary hidden><button type="button" class="text-button" data-companion-save hidden>${icon('download')} Scarica base temporanea</button><button type="button" class="text-button" data-companion-cancel hidden>${icon('trash-2')}<span>Annulla e scarta lavoro</span></button></div>
    <p data-companion-download-status role="status" aria-live="polite"></p>
  </section>
  <details class="audio-generation-help"><summary>Requisiti, qualità e durata della bozza</summary>
    <p>Solo MDX su CPU: originale salvato entro cinque minuti e 100 MiB; MP3 stereo 44,1 kHz / 256 kbit/s. Elaborazione fino a trenta minuti. Almeno 868 MiB liberi per sorgente e temporanei, oltre al modello. La base può contenere residui vocali, fruscii o strumenti attenuati.</p>
    <p>Attendi “Generazione avviata: puoi chiudere la pagina”: fino ad allora serve la scheda. Dopo la presa in carico lascia aperto VocalSheet Audio; sospendere il PC può sospendere il calcolo. Chiudere il componente interrompe il calcolo, senza ripresa automatica.</p>
    <p>La bozza dura 24 ore dalla ricezione ed è esclusa dal backup finché non salvi la base. La copia completa sul PC attende la consegna entro 24 ore e la scadenza della delega. Logout e revoca della sessione invalidano la delega. L’anteprima usa una finestra audio limitata e non parte automaticamente. Puoi sempre caricare una base manualmente da File salvati.</p>
  </details>
</div>`;

export const audioCompanionSettingsHTML = (panel = false) => panel ? audioGenerationPanelHTML() : `<div class="settings-section audio-generation" data-companion-settings>
  <h3>VocalSheet Audio</h3>
  <p>Solo MDX su CPU: originale salvato entro cinque minuti e 100 MiB; MP3 stereo 44,1 kHz / 256 kbit/s. Elaborazione fino a trenta minuti. Almeno 868 MiB liberi per sorgente e temporanei, oltre al modello.</p>
  <p>La base può contenere residui vocali, fruscii o strumenti attenuati. Ascoltala prima di salvarla.</p>
  <div class="settings-buttons"><a class="button secondary" href="/api/downloads/audio-installer" data-companion-installer hidden>${icon('download')} Scarica installer Windows</a></div>
  <p data-companion-installer-status role="status">${loadingWave}Verifica disponibilità installer…</p>
  <details><summary>Come preparare e collegare VocalSheet Audio</summary><ol><li>Installa e apri VocalSheet Audio sullo stesso PC.</li><li>Nella sua finestra, al passo <strong>1. Prepara il modello</strong>, premi <strong>Installa modello</strong> e conferma il download. Attendi <strong>Modello MDX pronto</strong>.</li><li>Qui premi <strong>Collega VocalSheet Audio</strong>, poi approva nella finestra del programma confrontando origine e codice.</li></ol><p>Installazione del modello, collegamenti e generazioni si gestiscono nella stessa finestra dalla versione 0.4.1. Se manca il passo 1, aggiorna il programma con il nuovo installer. Consenti l’accesso alla rete locale nel browser se richiesto. L’upload manuale resta sempre disponibile; nessun modello viene scaricato automaticamente.</p></details>
  <p data-companion-model-status role="status" aria-live="polite"></p>
  <button type="button" class="button secondary square-button" data-companion-model-refresh hidden aria-label="Aggiorna stato modello" title="Aggiorna stato modello">${icon('refresh-cw')}</button>
  <p data-companion-identity></p><p data-companion-source-status role="status"></p>
  <p data-companion-status role="status" aria-live="polite"></p>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-connect>${icon('link-2')} Collega VocalSheet Audio</button><button type="button" class="button secondary" data-companion-disconnect hidden>${icon('unlink')}<span>Revoca collegamento audio</span></button></div>
  <label data-companion-file-label hidden>Prova scambio file (massimo 1 MiB)<input type="file" data-companion-file aria-label="Prova scambio file" /></label>
  <label data-companion-source-label hidden>Prova separazione MDX (MP3/WAV, massimo cinque minuti e 100 MiB)<input type="file" accept=".mp3,.wav" data-companion-source aria-label="Prova separazione MDX" /></label>
  <div data-companion-stored hidden><label>Brano con traccia salvata<select data-companion-song aria-label="Brano con traccia salvata"></select></label><button type="button" class="button secondary" data-companion-generate>${icon('wand-sparkles')}<span>Genera dalla traccia salvata</span></button></div>
  <button type="button" class="button secondary" data-companion-preview hidden title="Ascolta base generata" aria-label="Ascolta base generata">${icon('headphones')}<span>Ascolta base generata</span></button>
  <button type="button" class="button primary" data-companion-persist hidden>${icon('save')}<span>Salva base nel brano</span></button>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-save hidden>${icon('download')} Scarica base temporanea</button><button type="button" class="button secondary" data-companion-cancel hidden>${icon('trash-2')}<span>Annulla e scarta lavoro</span></button></div>
  <p data-companion-download-status role="status" aria-live="polite"></p>
  <p class="muted">L’anteprima usa una finestra audio limitata e non parte automaticamente. Attendi “Generazione avviata: puoi chiudere la pagina”: fino ad allora serve la scheda. Dopo la presa in carico lascia aperto il componente Windows; la sospensione del PC può sospendere il calcolo. La bozza nel backend dura 24 ore dalla ricezione ed è esclusa dal backup finché non salvi la base. La copia completa sul PC attende la consegna entro 24 ore e la scadenza della delega; chiudere il componente interrompe il calcolo, senza checkpoint. Logout e revoca della sessione invalidano la delega. Le prove da file nelle impostazioni restano effimere (cinque minuti, scheda collegata).</p>
</div>`;

export function bindAudioCompanionSettings(root, client, { api, songs = () => [], mutate, songId, preview, busy = () => false } = {}) {
  const $ = selector => root.querySelector(selector);
  if (api) {
    void api.request('/downloads/audio-installer/status').then(value => {
      if (!root.isConnected) return;
      $('[data-companion-installer]').hidden = !value.available;
      $('[data-companion-installer-status]').textContent = value.available
        ? 'Installer di sviluppo per Windows x64. Apri VocalSheet Audio, premi Installa modello nel passo 1 e poi collega il browser. Tutto si gestisce dalla stessa finestra.'
        : 'Installer non disponibile: chiedi all’amministratore locale di configurarlo.';
    }).catch(() => {
      if (root.isConnected) $('[data-companion-installer-status]').textContent = 'Impossibile verificare la disponibilità dell’installer. Riapri il pannello per riprovare.';
    });
  } else $('[data-companion-installer-status]').textContent = 'Installer non disponibile.';
  let downloading = false;
  let lastSaveMessage;
  let lastSetupState;
  const panel = root.classList.contains('audio-generation-panel');
  const select = $('[data-companion-song]');
  for (const song of songs().filter(song => song.audio?.original && select)) {
    const option = root.ownerDocument.createElement('option'); option.value = song.id; option.textContent = `${song.title} · ${song.artist}`; select.append(option);
  }
  const currentSong = () => songs().find(song => song.id === (songId || select?.value));
  const paint = state => {
    const active = root.ownerDocument.activeElement;
    const source = state.jobSource;
    const connection = state.connectionStatus || state.status;
    const linked = connection === 'linked';
    const ownJob = !songId || source?.songId === songId;
    const job = state.status === 'job';
    const phase = state.job?.phase;
    const stopped = job && ['error', 'interrupted', 'cancelled', 'expired'].includes(phase);
    const ready = job && phase === 'ready';
    const song = currentSong(), asset = song?.audio?.original;
    const sourceValid = asset && asset.duration <= 300 && asset.size <= 104857600;
    const modelReady = !state.model || state.model.status === 'ready';
    setStatus($('[data-companion-model-status]'), companionModelMessage(state.model), ['checking', 'downloading'].includes(state.model?.status));
    $('[data-companion-model-refresh]').hidden = !state.model || !linked;
    $('[data-companion-identity]').textContent = source && state.status === 'job'
      ? `Lavoro per «${source.title || source.songId}» · ${source.artist || ''}. Originale: ${source.name || source.assetId}${panel ? '' : ` (${source.assetId})`}.${!ownJob ? ' È un altro brano: riapri il suo pannello Audio per ascoltare o salvare.' : ''}`
      : state.status === 'job' ? 'Lavoro di prova da file locale: nessun brano associato.'
        : song ? `Sorgente: «${song.title}» · ${song.artist || ''}${asset ? ` · ${asset.name}` : ''}` : '';
    $('[data-companion-source-status]').textContent = state.sourceChanged ? state.saveMessage
      : !sourceValid ? 'Per generare, salva una traccia con voce entro cinque minuti e 100 MiB. Puoi continuare a caricare una base manualmente.' : '';
    const loading = job ? !ready && !stopped : ['connecting', 'pairing', 'transfer'].includes(state.status);
    setStatus($('[data-companion-status]'), `${!panel && state.version ? `Versione ${state.version} · ` : ''}${state.message}`, loading);
    $('[data-companion-connect]').hidden = connection !== 'disconnected';
    $('[data-companion-disconnect]').hidden = connection === 'disconnected';
    $('[data-companion-disconnect] span').textContent = connection === 'pairing' || connection === 'connecting' ? 'Annulla abbinamento audio' : 'Scollega questa scheda';
    if ($('[data-companion-file-label]')) $('[data-companion-file-label]').hidden = !['linked', 'transfer'].includes(state.status);
    if ($('[data-companion-file]')) $('[data-companion-file]').disabled = state.status !== 'linked';
    if ($('[data-companion-source-label]')) $('[data-companion-source-label]').hidden = !state.jobsAvailable || !['linked', 'job'].includes(state.status);
    if ($('[data-companion-source]')) $('[data-companion-source]').disabled = state.status !== 'linked' || !modelReady;
    const persistent = Boolean(state.persistent);
    $('[data-companion-stored]').hidden = !api || !(state.durableAvailable ?? state.jobsAvailable) || !['linked', 'job'].includes(state.status) || panel && state.status === 'job' && (!persistent || ['transfer', 'accepted', 'processing', 'delivery', 'receiving'].includes(state.job?.phase));
    $('[data-companion-generate]').disabled = !linked || !sourceValid || !modelReady || busy() || state.saving || Boolean(state.generationBlocked) || state.status === 'job' && !persistent;
    $('[data-companion-generate] span').textContent = ready && persistent ? 'Genera un’altra base' : panel ? 'Genera dalla traccia con voce' : 'Genera dalla traccia salvata';
    if ($('[data-companion-generation-status]')) $('[data-companion-generation-status]').textContent = state.generationBlocked || '';
    if (select) { select.disabled = busy(); if (state.status === 'job' && source) select.value = source.songId; }
    $('[data-companion-preview]').hidden = !ready || !ownJob || !preview;
    $('[data-companion-preview]').disabled = state.sourceChanged;
    $('[data-companion-persist]').hidden = !ready || !source || !ownJob;
    $('[data-companion-persist]').disabled = state.saving || state.saveUncertain || state.saved || state.sourceChanged || busy();
    $('[data-companion-cancel]').hidden = state.status !== 'job';
    $('[data-companion-save]').hidden = !ready;
    $('[data-companion-cancel] span').textContent = ready ? 'Scarta risultato temporaneo' : 'Annulla e scarta lavoro';
    $('[data-companion-save]').disabled = downloading;
    if (state.status === 'linked' && (!state.jobsAvailable || state.durableAvailable === false)) $('[data-companion-status]').textContent = 'Aggiorna VocalSheet Audio alla versione 0.4.0 per generare dal brano con continuità. Le prove temporanee e l’upload manuale restano disponibili.';
    if (state.status !== 'job') $('[data-companion-download-status]').textContent = '';
    if (state.saveMessage !== lastSaveMessage) {
      lastSaveMessage = state.saveMessage;
      setStatus($('[data-companion-download-status]'), state.saveMessage || '', state.saving);
    }
    if (panel) {
      const stage = job ? ready ? 'result' : 'generate' : state.status === 'linked' && modelReady ? 'generate' : 'setup';
      for (const step of root.querySelectorAll('[data-companion-step]')) {
        if (step.dataset.companionStep === stage) step.setAttribute('aria-current', 'step');
        else step.removeAttribute('aria-current');
      }
      root.dataset.stage = stage;
      $('[data-companion-stage]').textContent = job ? state.saved ? 'SALVATA NEL BRANO' : ready ? 'BASE GENERATA' : 'GENERAZIONE' : 'TRACCIA DI PARTENZA';
      $('[data-companion-title]').textContent = state.sourceChanged ? 'La traccia di partenza è cambiata'
        : job ? state.saved ? 'La base è stata salvata' : ready ? 'La base è pronta' : stopped ? 'Generazione da verificare' : 'Preparazione della base in corso'
          : state.status === 'linked' && modelReady && sourceValid ? 'Tutto pronto per generare' : 'Prepara la generazione';
      $('[data-companion-setup-label]').textContent = job ? 'Gestisci collegamento' : state.status === 'linked' ? modelReady ? 'Pronto' : 'Modello da preparare'
        : state.status === 'disconnected' ? 'Da collegare' : 'Collegamento in corso';
      const setupState = job ? 'job' : state.status === 'linked' && modelReady ? 'ready' : 'setup';
      if (setupState !== lastSetupState) {
        $('[data-companion-setup]').open = setupState === 'setup';
        lastSetupState = setupState;
      }
      $('[data-companion-listen-note]').hidden = !ready || state.saved;
      $('[data-companion-secondary]').hidden = !job;
      $('[data-companion-persist] span').textContent = state.saved ? 'Base salvata' : state.saving ? 'Salvataggio…' : 'Salva base nel brano';
    }
    if (active && root.contains(active) && (active.closest('[hidden]') || active.disabled || active.closest('details:not([open])') && active.tagName !== 'SUMMARY')) {
      $(panel ? '[data-companion-title]' : state.status === 'disconnected' ? '[data-companion-connect]' : '[data-companion-disconnect]').focus();
    }
  };
  const unsubscribe = client.subscribe(paint);
  unsubscribe.refresh = () => paint(client.state);
  $('[data-companion-connect]').addEventListener('click', () => { void client.connect(); });
  $('[data-companion-model-refresh]').addEventListener('click', () => { void client.refreshModel(); });
  $('[data-companion-disconnect]').addEventListener('click', () => { void client.disconnect(); });
  $('[data-companion-file]')?.addEventListener('change', event => {
    const file = event.target.files[0]; event.target.value = '';
    if (file) void client.testFile(file);
  });
  $('[data-companion-source]')?.addEventListener('change', event => {
    const file = event.target.files[0]; event.target.value = '';
    if (file) void client.generate(file);
  });
  $('[data-companion-cancel]').addEventListener('click', () => { void client.cancelJob(); });
  select?.addEventListener('change', () => { client.selectSong?.(select.value); paint(client.state); });
  $('[data-companion-generate]').addEventListener('click', () => { if (!busy()) void client.generateStored(api, currentSong()); });
  $('[data-companion-preview]').addEventListener('click', () => {
    try {
      const source = client.state.jobSource;
      const song = songs().find(song => song.id === source?.songId);
      if (songId && songId !== source?.songId) return;
      preview(client.createPreview(), { ...song, id: source?.songId || `job-${client.state.job?.id}`,
        title: source?.title || song?.title || 'Base MDX temporanea', artist: source?.artist || song?.artist || 'Prova locale' });
    } catch (error) { $('[data-companion-download-status]').textContent = error.message; }
  });
  $('[data-companion-persist]').addEventListener('click', async () => {
    const song = songs().find(song => song.id === client.state.jobSource?.songId), id = client.state.job?.id;
    if (!song || songId && song.id !== songId || busy() || client.state.saving || client.state.saveUncertain || client.state.saved || client.state.sourceChanged) return;
    if (song.audio?.instrumental && !window.confirm('Sostituire la base salvata? La precedente resta disponibile fino al salvataggio riuscito.')) return;
    const status = $('[data-companion-download-status]');
    setStatus(status, 'Salvataggio della base in corso…', true);
    try {
      await mutate(() => client.saveGenerated(api, Boolean(song.audio?.instrumental)));
      if (client.state.job?.id === id) status.textContent = 'Base salvata nel brano.';
    } catch (error) {
      if (client.state.job?.id === id) status.textContent = client.state.saveUncertain
        ? 'Esito del salvataggio incerto. Ricarica lo studio prima di riprovare. Il risultato temporaneo resta disponibile entro la scadenza.' : `${error.message} Il risultato temporaneo resta disponibile entro la scadenza.`;
    }
  });
  $('[data-companion-save]').addEventListener('click', async () => {
    if (downloading) return;
    const id = client.state.job?.id;
    const status = $('[data-companion-download-status]');
    if (!window.showSaveFilePicker) { status.textContent = 'Questo browser non supporta il salvataggio a flusso. Usa Chrome o Edge per questa prova.'; return; }
    downloading = true;
    const restore = loadingButton($('[data-companion-save]'), 'Download MP3…');
    try {
      const handle = await window.showSaveFilePicker({ suggestedName: 'base-mdx.mp3', types: [{ description: 'Audio MP3', accept: { 'audio/mpeg': ['.mp3'] } }] });
      await client.downloadResult(await handle.createWritable(), id);
      if (client.state.job?.id === id) status.textContent = 'Copia MP3 verificata e salvata sul computer.';
    } catch (error) { if (error.name !== 'AbortError' && client.state.job?.id === id) status.textContent = error.message; }
    finally { downloading = false; restore(); }
  });
  return unsubscribe;
}
