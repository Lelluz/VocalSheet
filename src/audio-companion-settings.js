export const audioCompanionSettingsHTML = () => `<div class="settings-section" data-companion-settings>
  <h3>VocalSheet Audio</h3><p>Collega il componente locale e prova MDX su un file sintetico o autorizzato, oppure sulla traccia con voce di un brano salvato. La qualità può variare. Il brano cambia soltanto con Salva base nel brano.</p>
  <p data-companion-status role="status" aria-live="polite"></p>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-connect>Collega VocalSheet Audio</button><button type="button" class="button secondary" data-companion-disconnect hidden>Revoca collegamento audio</button></div>
  <label data-companion-file-label hidden>Prova scambio file (massimo 1 MiB)<input type="file" data-companion-file aria-label="Prova scambio file" /></label>
  <label data-companion-source-label hidden>Prova separazione MDX (MP3/WAV, massimo cinque minuti e 100 MiB)<input type="file" accept=".mp3,.wav" data-companion-source aria-label="Prova separazione MDX" /></label>
  <div data-companion-stored hidden><label>Brano con traccia salvata<select data-companion-song aria-label="Brano con traccia salvata"></select></label><button type="button" class="button secondary" data-companion-generate>Genera dalla traccia salvata</button></div>
  <button type="button" class="button primary" data-companion-persist hidden>Salva base nel brano</button>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-save hidden>Scarica base temporanea</button><button type="button" class="button secondary" data-companion-cancel hidden>Annulla e scarta lavoro</button></div>
  <p data-companion-download-status role="status" aria-live="polite"></p>
  <p class="muted">L’approvazione avviene nella finestra locale, confrontando origine e codice. Il file di prova viene restituito, verificato e scartato senza modificare i brani.</p>
</div>`;

export function bindAudioCompanionSettings(root, client, { api, songs = () => [], mutate } = {}) {
  const $ = selector => root.querySelector(selector);
  let downloading = false;
  const select = $('[data-companion-song]');
  for (const song of songs().filter(song => song.audio?.original)) {
    const option = root.ownerDocument.createElement('option'); option.value = song.id; option.textContent = `${song.title} · ${song.artist}`; select.append(option);
  }
  const unsubscribe = client.subscribe(state => {
    const active = root.ownerDocument.activeElement;
    $('[data-companion-status]').textContent = `${state.version ? `Versione ${state.version} · ` : ''}${state.message}`;
    $('[data-companion-connect]').hidden = state.status !== 'disconnected';
    $('[data-companion-disconnect]').hidden = state.status === 'disconnected';
    $('[data-companion-disconnect]').textContent = state.status === 'pairing' || state.status === 'connecting' ? 'Annulla abbinamento audio' : 'Revoca collegamento audio';
    $('[data-companion-file-label]').hidden = !['linked', 'transfer'].includes(state.status);
    $('[data-companion-file]').disabled = state.status !== 'linked';
    $('[data-companion-source-label]').hidden = !state.jobsAvailable || !['linked', 'job'].includes(state.status);
    $('[data-companion-source]').disabled = state.status !== 'linked';
    $('[data-companion-stored]').hidden = !api || !state.jobsAvailable || !['linked', 'job'].includes(state.status);
    $('[data-companion-generate]').disabled = state.status !== 'linked' || !select.value;
    select.disabled = state.status !== 'linked';
    if (state.status === 'job' && state.jobSource) select.value = state.jobSource.songId;
    $('[data-companion-persist]').hidden = state.job?.phase !== 'ready' || !state.jobSource;
    $('[data-companion-persist]').disabled = state.saving || state.saveUncertain || state.saved;
    $('[data-companion-cancel]').hidden = state.status !== 'job';
    $('[data-companion-save]').hidden = state.job?.phase !== 'ready';
    if (state.status !== 'job') $('[data-companion-download-status]').textContent = '';
    if (state.saveUncertain && state.status === 'job' && !$('[data-companion-download-status]').textContent) {
      $('[data-companion-download-status]').textContent = 'Esito del salvataggio incerto. Ricarica lo studio prima di riprovare. Il risultato temporaneo resta disponibile entro la scadenza.';
    }
    if (active && root.contains(active) && (active.hidden || active.disabled)) {
      $(state.status === 'disconnected' ? '[data-companion-connect]' : '[data-companion-disconnect]').focus();
    }
  });
  $('[data-companion-connect]').addEventListener('click', () => { void client.connect(); });
  $('[data-companion-disconnect]').addEventListener('click', () => { void client.disconnect(); });
  $('[data-companion-file]').addEventListener('change', event => {
    const file = event.target.files[0]; event.target.value = '';
    if (file) void client.testFile(file);
  });
  $('[data-companion-source]').addEventListener('change', event => {
    const file = event.target.files[0]; event.target.value = '';
    if (file) void client.generate(file);
  });
  $('[data-companion-cancel]').addEventListener('click', () => { void client.cancelJob(); });
  $('[data-companion-generate]').addEventListener('click', () => { void client.generateStored(api, songs().find(song => song.id === select.value)); });
  $('[data-companion-persist]').addEventListener('click', async () => {
    const song = songs().find(song => song.id === client.state.jobSource?.songId), id = client.state.job?.id;
    if (!song || client.state.saving || client.state.saveUncertain || client.state.saved) return;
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
