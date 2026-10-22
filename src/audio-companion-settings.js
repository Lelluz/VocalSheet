export const audioCompanionSettingsHTML = () => `<div class="settings-section" data-companion-settings>
  <h3>VocalSheet Audio</h3><p>Collega il componente locale e prova MDX su un file sintetico o autorizzato. Il risultato è temporaneo e la qualità può variare. Nessun brano viene modificato.</p>
  <p data-companion-status role="status" aria-live="polite"></p>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-connect>Collega VocalSheet Audio</button><button type="button" class="button secondary" data-companion-disconnect hidden>Revoca collegamento audio</button></div>
  <label data-companion-file-label hidden>Prova scambio file (massimo 1 MiB)<input type="file" data-companion-file aria-label="Prova scambio file" /></label>
  <label data-companion-source-label hidden>Prova separazione MDX (MP3/WAV, massimo cinque minuti e 100 MiB)<input type="file" accept=".mp3,.wav" data-companion-source aria-label="Prova separazione MDX" /></label>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-save hidden>Scarica base temporanea</button><button type="button" class="button secondary" data-companion-cancel hidden>Annulla e scarta lavoro</button></div>
  <p data-companion-download-status role="status" aria-live="polite"></p>
  <p class="muted">L’approvazione avviene nella finestra locale, confrontando origine e codice. Il file di prova viene restituito, verificato e scartato senza modificare i brani.</p>
</div>`;

export function bindAudioCompanionSettings(root, client) {
  const $ = selector => root.querySelector(selector);
  let downloading = false;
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
    $('[data-companion-cancel]').hidden = state.status !== 'job';
    $('[data-companion-save]').hidden = state.job?.phase !== 'ready';
    if (state.status !== 'job') $('[data-companion-download-status]').textContent = '';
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
