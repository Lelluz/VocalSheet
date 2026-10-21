export const CHANNEL = 'vocalsheet-musixmatch-v1';
export const SITE = 'https://www.musixmatch.com';

export function isLocalApp(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)
      && !url.username && !url.password;
  } catch { return false; }
}

export function getLyricsPath(value) {
  if (typeof value !== 'string' || value.length > 1000) return '';
  try {
    const url = new URL(value, SITE);
    if (url.origin !== SITE || url.username || url.password || !/^\/lyrics\/[^/]+\/[^/]+\/?$/.test(url.pathname)) return '';
    if (/%(?:2f|5c|2e)|[\\\u0000-\u0020]/i.test(url.pathname)) return '';
    return url.pathname.replace(/\/$/, '');
  } catch { return ''; }
}

export function requestTarget(action, payload = {}) {
  if (action === 'SEARCH') {
    if (typeof payload.title !== 'string' || typeof payload.artist !== 'string') throw new Error('Ricerca non valida.');
    const query = [payload.title.trim().slice(0, 200), payload.artist.trim().slice(0, 200)].filter(Boolean).join(' ');
    if (!query) throw new Error('Inserisci almeno un titolo o un artista.');
    return `${SITE}/search?${new URLSearchParams({ query })}`;
  }
  if (action === 'LYRICS') {
    const path = getLyricsPath(payload.path);
    if (!path) throw new Error('Indirizzo del brano Musixmatch non valido.');
    return SITE + path;
  }
  throw new Error('Operazione non disponibile.');
}
