import { companionModelMessage } from './audio-companion-client.js';

export const audioCompanionSettingsHTML = (panel = false) => `<div class="settings-section audio-generation" data-companion-settings>
  <h3>${panel ? 'Crea una base senza voce' : 'VocalSheet Audio'}</h3>
  ${panel ? '<p>Parti dalla traccia con voce salvata nel brano. Collega VocalSheet Audio, genera la base e ascoltala prima di salvarla.</p><details><summary>Requisiti e limiti di elaborazione</summary>' : ''}
  <p>Solo MDX su CPU: originale salvato entro cinque minuti e 100 MiB; MP3 stereo 44,1 kHz / 256 kbit/s. Elaborazione fino a trenta minuti. Almeno 868 MiB liberi per sorgente e temporanei, oltre al modello.</p>${panel ? '</details>' : ''}
  <p>La base può contenere residui vocali, fruscii o strumenti attenuati. Ascoltala prima di salvarla.</p>
  <div class="settings-buttons"><a class="button secondary" href="/api/downloads/audio-installer" data-companion-installer hidden>Scarica installer Windows</a></div>
  <p data-companion-installer-status role="status">Verifica disponibilità installer…</p>
  <details><summary>Come preparare e collegare VocalSheet Audio</summary><ol><li>Installa e apri VocalSheet Audio sullo stesso PC.</li><li>Nella sua finestra, al passo <strong>1. Prepara il modello</strong>, premi <strong>Installa modello</strong> e conferma il download. Attendi <strong>Modello MDX pronto</strong>.</li><li>Qui premi <strong>Collega VocalSheet Audio</strong>, poi approva nella finestra del programma confrontando origine e codice.</li></ol><p>Installazione del modello, collegamenti e generazioni si gestiscono nella stessa finestra dalla versione 0.4.1. Se manca il passo 1, aggiorna il programma con il nuovo installer. Consenti l’accesso alla rete locale nel browser se richiesto. L’upload manuale resta sempre disponibile; nessun modello viene scaricato automaticamente.</p></details>
  <p data-companion-model-status role="status" aria-live="polite"></p>
  <button type="button" class="button secondary" data-companion-model-refresh hidden>Aggiorna stato modello</button>
  <p data-companion-identity></p><p data-companion-source-status role="status"></p>
  <p data-companion-status role="status" aria-live="polite"></p>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-connect>Collega VocalSheet Audio</button><button type="button" class="button secondary" data-companion-disconnect hidden>Revoca collegamento audio</button></div>
  ${panel ? '' : `<label data-companion-file-label hidden>Prova scambio file (massimo 1 MiB)<input type="file" data-companion-file aria-label="Prova scambio file" /></label>
  <label data-companion-source-label hidden>Prova separazione MDX (MP3/WAV, massimo cinque minuti e 100 MiB)<input type="file" accept=".mp3,.wav" data-companion-source aria-label="Prova separazione MDX" /></label>
  `}
  <div data-companion-stored hidden>${panel ? '' : '<label>Brano con traccia salvata<select data-companion-song aria-label="Brano con traccia salvata"></select></label>'}<button type="button" class="button secondary" data-companion-generate>${panel ? 'Genera dalla traccia con voce' : 'Genera dalla traccia salvata'}</button></div>
  <button type="button" class="button secondary" data-companion-preview hidden>Ascolta base generata</button>
  <button type="button" class="button primary" data-companion-persist hidden>Salva base nel brano</button>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-save hidden>Scarica base temporanea</button><button type="button" class="button secondary" data-companion-cancel hidden>Annulla e scarta lavoro</button></div>
  <p data-companion-download-status role="status" aria-live="polite"></p>
  ${panel ? '<details><summary>Anteprima, salvataggio e durata della bozza</summary>' : ''}
  <p class="muted">L’anteprima usa una finestra audio limitata e non parte automaticamente. Attendi “Generazione avviata: puoi chiudere la pagina”: fino ad allora serve la scheda. Dopo la presa in carico lascia aperto il componente Windows; la sospensione del PC può sospendere il calcolo. La bozza nel backend dura 24 ore dalla ricezione ed è esclusa dal backup finché non salvi la base. La copia completa sul PC attende la consegna entro 24 ore e la scadenza della delega; chiudere il componente interrompe il calcolo, senza checkpoint. Logout e revoca della sessione invalidano la delega. Le prove da file nelle impostazioni restano effimere (cinque minuti, scheda collegata).</p>${panel ? '</details>' : ''}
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
  const select = $('[data-companion-song]');
  for (const song of songs().filter(song => song.audio?.original && select)) {
    const option = root.ownerDocument.createElement('option'); option.value = song.id; option.textContent = `${song.title} · ${song.artist}`; select.append(option);
  }
  const currentSong = () => songs().find(song => song.id === (songId || select?.value));
  const paint = state => {
    const active = root.ownerDocument.activeElement;
    const source = state.jobSource;
    const ownJob = !songId || source?.songId === songId;
    const ready = state.status === 'job' && state.job?.phase === 'ready';
    const song = currentSong(), asset = song?.audio?.original;
    const sourceValid = asset && asset.duration <= 300 && asset.size <= 104857600;
    const modelReady = !state.model || state.model.status === 'ready';
    $('[data-companion-model-status]').textContent = companionModelMessage(state.model);
    $('[data-companion-model-refresh]').hidden = !state.model || state.status !== 'linked';
    $('[data-companion-identity]').textContent = source && state.status === 'job'
      ? `Lavoro per «${source.title || source.songId}» · ${source.artist || ''}. Originale: ${source.name || source.assetId} (${source.assetId}).${!ownJob ? ' È un altro brano: riapri il suo pannello Audio per ascoltare o salvare.' : ''}`
      : state.status === 'job' ? 'Lavoro di prova da file locale: nessun brano associato.'
        : song ? `Sorgente: «${song.title}» · ${song.artist || ''}${asset ? ` · ${asset.name}` : ''}` : '';
    $('[data-companion-source-status]').textContent = state.sourceChanged ? state.saveMessage
      : !sourceValid ? 'Per generare, salva una traccia con voce entro cinque minuti e 100 MiB. Puoi continuare a caricare una base manualmente.' : '';
    $('[data-companion-status]').textContent = `${state.version ? `Versione ${state.version} · ` : ''}${state.message}`;
    $('[data-companion-connect]').hidden = state.status !== 'disconnected';
    $('[data-companion-disconnect]').hidden = state.status === 'disconnected';
    $('[data-companion-disconnect]').textContent = state.status === 'pairing' || state.status === 'connecting' ? 'Annulla abbinamento audio' : 'Scollega questa scheda';
    if ($('[data-companion-file-label]')) $('[data-companion-file-label]').hidden = !['linked', 'transfer'].includes(state.status);
    if ($('[data-companion-file]')) $('[data-companion-file]').disabled = state.status !== 'linked';
    if ($('[data-companion-source-label]')) $('[data-companion-source-label]').hidden = !state.jobsAvailable || !['linked', 'job'].includes(state.status);
    if ($('[data-companion-source]')) $('[data-companion-source]').disabled = state.status !== 'linked' || !modelReady;
    $('[data-companion-stored]').hidden = !api || !(state.durableAvailable ?? state.jobsAvailable) || !['linked', 'job'].includes(state.status);
    $('[data-companion-generate]').disabled = state.status !== 'linked' || !sourceValid || !modelReady || busy();
    if (select) { select.disabled = state.status !== 'linked'; if (state.status === 'job' && source) select.value = source.songId; }
    $('[data-companion-preview]').hidden = !ready || !ownJob || !preview;
    $('[data-companion-preview]').disabled = state.sourceChanged;
    $('[data-companion-persist]').hidden = !ready || !source || !ownJob;
    $('[data-companion-persist]').disabled = state.saving || state.saveUncertain || state.saved || state.sourceChanged || busy();
    $('[data-companion-cancel]').hidden = state.status !== 'job';
    $('[data-companion-save]').hidden = !ready;
    $('[data-companion-cancel]').textContent = ready ? 'Scarta risultato temporaneo' : 'Annulla e scarta lavoro';
    $('[data-companion-save]').disabled = downloading;
    if (state.status === 'linked' && (!state.jobsAvailable || state.durableAvailable === false)) $('[data-companion-status]').textContent = 'Aggiorna VocalSheet Audio alla versione 0.4.0 per generare dal brano con continuità. Le prove temporanee e l’upload manuale restano disponibili.';
    if (state.status !== 'job') $('[data-companion-download-status]').textContent = '';
    if (state.saveMessage !== lastSaveMessage) {
      lastSaveMessage = state.saveMessage;
      $('[data-companion-download-status]').textContent = state.saveMessage || '';
    }
    if (active && root.contains(active) && (active.hidden || active.disabled)) {
      $(state.status === 'disconnected' ? '[data-companion-connect]' : '[data-companion-disconnect]').focus();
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
  select?.addEventListener('change', () => paint(client.state));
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
    status.textContent = 'Salvataggio della base in corso…';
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
    downloading = true; $('[data-companion-save]').disabled = true;
    try {
      const handle = await window.showSaveFilePicker({ suggestedName: 'base-mdx.mp3', types: [{ description: 'Audio MP3', accept: { 'audio/mpeg': ['.mp3'] } }] });
      await client.downloadResult(await handle.createWritable(), id);
      if (client.state.job?.id === id) status.textContent = 'Copia MP3 verificata e salvata sul computer.';
    } catch (error) { if (error.name !== 'AbortError' && client.state.job?.id === id) status.textContent = error.message; }
    finally { downloading = false; $('[data-companion-save]').disabled = false; }
  });
  return unsubscribe;
}
