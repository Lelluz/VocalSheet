const CHANNEL = 'vocalsheet-musixmatch-v1';

export function extensionRequest(action, payload = {}, timeout = action === 'STATUS' ? 1800 : 27000) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    let retryTimer;
    const finish = (error, data) => {
      clearTimeout(timer);
      clearInterval(retryTimer);
      window.removeEventListener('message', receive);
      if (error) reject(error); else resolve(data);
    };
    const receive = event => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const message = event.data;
      if (message?.channel !== CHANNEL || message.direction !== 'response' || message.id !== id) return;
      if (message.response?.ok) finish(null, message.response.data);
      else {
        const error = new Error(message.response?.error?.message || 'Risposta dell’estensione non valida.');
        error.code = message.response?.error?.code || 'INVALID_RESPONSE';
        finish(error);
      }
    };
    const timer = setTimeout(() => {
      const error = new Error(action === 'STATUS' || action === 'CONNECT'
        ? 'Installa o abilita l’estensione VocalSheet · Musixmatch in questo browser, poi ricarica VocalSheet.'
        : 'L’estensione non ha risposto. Controlla la scheda Musixmatch e riprova.');
      error.code = 'EXTENSION_UNAVAILABLE';
      finish(error);
    }, timeout);
    window.addEventListener('message', receive);
    const send = () => window.postMessage({ channel: CHANNEL, direction: 'request', id, action, payload }, window.location.origin);
    // The content script may start after the app module on a fresh page load.
    // Only the read-only handshake is retried; navigation is always sent once.
    if (action === 'STATUS') retryTimer = setInterval(send, 200);
    send();
  });
}
