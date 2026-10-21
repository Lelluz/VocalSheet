(() => {
  const channel = 'vocalsheet-musixmatch-v1';
  const actions = new Set(['STATUS', 'CONNECT', 'DISCONNECT', 'SEARCH', 'LYRICS']);
  if (window.top !== window || !['127.0.0.1', 'localhost'].includes(location.hostname)) return;
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (!document.querySelector('meta[name="vocalsheet-app"][content="local-v1"]')) return;
    const message = event.data;
    if (!message || message.channel !== channel || message.direction !== 'request'
      || typeof message.id !== 'string' || message.id.length > 100 || !actions.has(message.action)) return;
    let response;
    try {
      response = await chrome.runtime.sendMessage({ channel, action: message.action, payload: message.payload });
    } catch {
      response = { ok: false, error: { code: 'EXTENSION_RELOADED', message: 'L’estensione è stata aggiornata. Ricarica VocalSheet e riprova.' } };
    }
    window.postMessage({ channel, direction: 'response', id: message.id, response }, location.origin);
  });
})();
