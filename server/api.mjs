const SITE_ROOT = 'https://www.musixmatch.com';
const messages = {
  403: 'Il sito Musixmatch ha rifiutato la richiesta. Riprova più tardi o inserisci il testo manualmente.',
  404: 'Testo non disponibile per questo brano. Puoi inserirlo manualmente.',
  429: 'Troppe richieste a Musixmatch. Attendi qualche istante.',
};

// Read JSON embedded by Next.js, without executing scripts or retaining user/auth data.
export function parseMusixmatchPage(html) {
  const script = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .find(([, attributes]) => /(?:^|\s)id\s*=\s*["']__NEXT_DATA__["']/i.test(attributes));
  if (!script) throw new Error('Dati della pagina Musixmatch mancanti.');
  const data = JSON.parse(script[2]).props?.pageProps?.data;
  if (!data || typeof data !== 'object') throw new Error('Formato della pagina Musixmatch non riconosciuto.');
  return data;
}

export async function requestMusixmatchPage(path, fetcher = fetch) {
  try {
    const response = await fetcher(new URL(path, SITE_ROOT), {
      signal: AbortSignal.timeout(12000),
      headers: { Accept: 'text/html,application/xhtml+xml' },
      redirect: 'error',
    });
    if (!response.ok) {
      const status = [403, 404, 429].includes(response.status) ? response.status : 502;
      return { status, data: { error: messages[status] || 'Musixmatch non è al momento raggiungibile.' } };
    }
    const html = await response.text();
    try {
      return { status: 200, data: parseMusixmatchPage(html) };
    } catch {
      return { status: 502, data: { error: 'La pagina Musixmatch non contiene i dati attesi. Il sito potrebbe aver cambiato formato o richiedere una verifica nel browser.' } };
    }
  } catch {
    return { status: 502, data: { error: 'Connessione a Musixmatch interrotta. Riprova tra poco.' } };
  }
}

function lyricsPath(value) {
  if (typeof value !== 'string' || value.length > 1000) return '';
  try {
    const url = new URL(value, SITE_ROOT);
    // Keep requests on the public lyrics pages; never accept an arbitrary proxy URL.
    if (url.origin !== SITE_ROOT || url.username || url.password || !/^\/lyrics\/[^/]+\/[^/]+\/?$/.test(url.pathname)) return '';
    if (/%(?:2f|5c|2e)|[\\\u0000-\u0020]/i.test(url.pathname)) return '';
    return url.pathname.replace(/\/$/, '');
  } catch { return ''; }
}

function mapTrack(track) {
  if (!track || !Number.isSafeInteger(track.track_id) || typeof track.track_name !== 'string' || typeof track.artist_name !== 'string') return null;
  const path = Number.isSafeInteger(track.artist_id) && Number.isSafeInteger(track.commontrack_id)
    ? `/lyrics/${track.artist_id}/${track.commontrack_id}`
    : lyricsPath(track.track_share_url);
  if (!path) return null;
  return {
    id: `mxm-${track.track_id}`, trackId: track.track_id, lyricsPath: path,
    title: track.track_name, artist: track.artist_name,
    album: track.album_name || 'Album non disponibile',
    cover: track.album_coverart_350x350 || track.album_coverart_100x100 || '',
    duration: track.track_length || 0, lyrics: '', source: 'musixmatch', partial: false,
    key: '', bpm: '', notes: '', shareUrl: `${SITE_ROOT}${path}`,
  };
}

export function apiHandler(fetcher = fetch) {
  return async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'GET') return send(405, { error: 'Metodo non consentito.' });
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/status') return send(200, { configured: true, mode: 'website' });
    if (url.pathname === '/search') {
      const title = url.searchParams.get('title')?.trim().slice(0, 200) || '';
      const artist = url.searchParams.get('artist')?.trim().slice(0, 200) || '';
      if (!title && !artist) return send(400, { error: 'Inserisci un titolo o un artista.' });
      const query = new URLSearchParams({ query: [title, artist].filter(Boolean).join(' ') });
      const result = await requestMusixmatchPage(`/search?${query}`, fetcher);
      if (result.status !== 200) return send(result.status, result.data);
      const search = result.data.openSearch?.data?.opensearchTrackSearch;
      if (search?.header?.status_code && search.header.status_code !== 200) {
        const status = [403, 429].includes(search.header.status_code) ? search.header.status_code : 502;
        return send(status, { error: messages[status] || 'Ricerca Musixmatch non disponibile. Riprova più tardi.' });
      }
      if (!Array.isArray(search?.body?.tracks)) return send(502, { error: 'Il sito Musixmatch non ha restituito i risultati nel formato atteso.' });
      const tracks = [search.body.bestMatch, ...search.body.tracks].map(mapTrack).filter(Boolean);
      return send(200, { tracks: [...new Map(tracks.map(track => [track.id, track])).values()] });
    }
    if (url.pathname === '/lyrics') {
      const path = lyricsPath(url.searchParams.get('path'));
      if (!path) return send(400, { error: 'Indirizzo del brano Musixmatch non valido.' });
      const result = await requestMusixmatchPage(path, fetcher);
      if (result.status !== 200) return send(result.status, result.data);
      const info = result.data.trackInfo?.data;
      if (!info || typeof info !== 'object') return send(502, { error: 'Il sito Musixmatch non ha restituito il brano nel formato atteso.' });
      const lyrics = info.lyrics;
      if (info.track?.hasPreReleaseRestricted || typeof lyrics?.body !== 'string' || !lyrics.body.trim()) return send(404, { error: messages[404] });
      return send(200, {
        lyrics: lyrics.body,
        partial: lyrics.body.includes('*******') || Boolean(lyrics.restricted || lyrics.isPartial),
        copyright: lyrics.copyright || '', trackingUrl: lyrics.pixelTrackingUrl || '',
      });
    }
    return send(404, { error: 'Endpoint non disponibile.' });
  };
}
