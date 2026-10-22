export const audioCompanionSettingsHTML = (panel = false) => `<div class="settings-section audio-generation" data-companion-settings>
  <h3>${panel ? 'Genera una base con MDX' : 'VocalSheet Audio'}</h3>
  <p>Solo MDX su CPU: originale salvato entro cinque minuti e 100 MiB; MP3 stereo 44,1 kHz / 256 kbit/s. Elaborazione fino a trenta minuti. Almeno 868 MiB liberi per sorgente e temporanei, oltre al modello.</p>
  <p>La base può contenere residui vocali, fruscii o strumenti attenuati. Ascoltala prima di salvarla.</p>
  <details><summary>Come collegare il componente locale</summary><p>Avvia VocalSheet Audio sullo stesso PC, premi Collega e approva nella finestra locale confrontando origine e codice. Consenti l’accesso alla rete locale nel browser se richiesto. L’upload manuale resta sempre disponibile.</p><p>Serve il sorgente 0.3.0 con capacità MDX e cache verificata. I vecchi bundle 0.1.0 non sono compatibili. Per avvio e installazione esplicita del modello segui <code>companion/audio/README.md</code> nel checkout locale; nessun download parte automaticamente.</p></details>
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
  <p class="muted">L’anteprima non parte automaticamente e usa una finestra audio limitata; premi Riproduci nel player. Per riascoltare dall’inizio riapri l’anteprima. Il risultato scade cinque minuti dal completamento e richiede il collegamento attivo. Chiudere il pannello conserva il lavoro; ricaricare la scheda lo perde.</p>
</div>`;

export function bindAudioCompanionSettings(root, client, { api, songs = () => [], mutate, songId, preview, busy = () => false } = {}) {
  const $ = selector => root.querySelector(selector);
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
    $('[data-companion-identity]').textContent = source && state.status === 'job'
      ? `Lavoro per «${source.title || source.songId}» · ${source.artist || ''}. Originale: ${source.name || source.assetId} (${source.assetId}).${!ownJob ? ' È un altro brano: riapri il suo pannello Audio per ascoltare o salvare.' : ''}`
      : state.status === 'job' ? 'Lavoro di prova da file locale: nessun brano associato.'
        : song ? `Sorgente: «${song.title}» · ${song.artist || ''}${asset ? ` · ${asset.name}` : ''}` : '';
    $('[data-companion-source-status]').textContent = state.sourceChanged ? state.saveMessage
      : !sourceValid ? 'Per generare, salva una traccia con voce entro cinque minuti e 100 MiB. Puoi continuare a caricare una base manualmente.' : '';
    $('[data-companion-status]').textContent = `${state.version ? `Versione ${state.version} · ` : ''}${state.message}`;
    $('[data-companion-connect]').hidden = state.status !== 'disconnected';
    $('[data-companion-disconnect]').hidden = state.status === 'disconnected';
    $('[data-companion-disconnect]').textContent = state.status === 'pairing' || state.status === 'connecting' ? 'Annulla abbinamento audio' : 'Revoca collegamento audio';
    if ($('[data-companion-file-label]')) $('[data-companion-file-label]').hidden = !['linked', 'transfer'].includes(state.status);
    if ($('[data-companion-file]')) $('[data-companion-file]').disabled = state.status !== 'linked';
    if ($('[data-companion-source-label]')) $('[data-companion-source-label]').hidden = !state.jobsAvailable || !['linked', 'job'].includes(state.status);
    if ($('[data-companion-source]')) $('[data-companion-source]').disabled = state.status !== 'linked';
    $('[data-companion-stored]').hidden = !api || !state.jobsAvailable || !['linked', 'job'].includes(state.status);
    $('[data-companion-generate]').disabled = state.status !== 'linked' || !sourceValid || busy();
    if (select) { select.disabled = state.status !== 'linked'; if (state.status === 'job' && source) select.value = source.songId; }
    $('[data-companion-preview]').hidden = !ready || !ownJob || !preview;
    $('[data-companion-preview]').disabled = state.sourceChanged;
    $('[data-companion-persist]').hidden = !ready || !source || !ownJob;
    $('[data-companion-persist]').disabled = state.saving || state.saveUncertain || state.saved || state.sourceChanged || busy();
    $('[data-companion-cancel]').hidden = state.status !== 'job';
    $('[data-companion-save]').hidden = !ready;
    $('[data-companion-cancel]').textContent = ready ? 'Scarta risultato temporaneo' : 'Annulla e scarta lavoro';
    $('[data-companion-save]').disabled = downloading;
    if (state.status === 'linked' && !state.jobsAvailable) $('[data-companion-status]').textContent = 'Componente incompatibile con la generazione MDX. Aggiorna al sorgente 0.3.0; puoi usare l’upload manuale.';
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
      await mutate(() => client.saveGenerated(api));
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
