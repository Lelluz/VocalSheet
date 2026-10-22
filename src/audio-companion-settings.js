export const audioCompanionSettingsHTML = () => `<div class="settings-section" data-companion-settings>
  <h3>VocalSheet Audio</h3><p>Prova del collegamento locale per le future basi senza voce. Apri la finestra VocalSheet Audio, poi abbinala qui. La generazione non è ancora disponibile.</p>
  <p data-companion-status role="status" aria-live="polite"></p>
  <div class="settings-buttons"><button type="button" class="button secondary" data-companion-connect>Collega VocalSheet Audio</button><button type="button" class="button secondary" data-companion-disconnect hidden>Revoca collegamento audio</button></div>
  <label data-companion-file-label hidden>Prova scambio file (massimo 1 MiB)<input type="file" data-companion-file aria-label="Prova scambio file" /></label>
  <p class="muted">L’approvazione avviene nella finestra locale, confrontando origine e codice. Il file di prova viene restituito, verificato e scartato senza modificare i brani.</p>
</div>`;

export function bindAudioCompanionSettings(root, client) {
  const $ = selector => root.querySelector(selector);
  const unsubscribe = client.subscribe(state => {
    const active = root.ownerDocument.activeElement;
    $('[data-companion-status]').textContent = `${state.version ? `Versione ${state.version} · ` : ''}${state.message}`;
    $('[data-companion-connect]').hidden = state.status !== 'disconnected';
    $('[data-companion-disconnect]').hidden = state.status === 'disconnected';
    $('[data-companion-disconnect]').textContent = state.status === 'pairing' || state.status === 'connecting' ? 'Annulla abbinamento audio' : 'Revoca collegamento audio';
    $('[data-companion-file-label]').hidden = !['linked', 'transfer'].includes(state.status);
    $('[data-companion-file]').disabled = state.status !== 'linked';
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
  return unsubscribe;
}
