const API_ROOT = 'https://api.musixmatch.com/ws/1.1/';
const messages = {
  401: 'La chiave Musixmatch non è valida. Controlla la configurazione del server.',
  402: 'Quota Musixmatch esaurita. Riprova più tardi.',
  403: 'Il piano Musixmatch non consente questa richiesta.',
  404: 'Testo non disponibile per questo brano. Puoi inserirlo manualmente.',
  429: 'Troppe richieste a Musixmatch. Attendi qualche istante.',
};

export async function requestMusixmatch(method, params, key, fetcher = fetch) {
  if (!key) return { status: 503, data: { error: 'Musixmatch non è configurato. Aggiungi MUSIXMATCH_API_KEY nel file .env del server.' } };
  const url = new URL(method, API_ROOT);
  url.search = new URLSearchParams({ ...params, apikey: key, format: 'json' });
  try {
    const response = await fetcher(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) return { status: 502, data: { error: 'Musixmatch non è al momento raggiungibile.' } };
    const payload = await response.json();
    const status = payload.message?.header?.status_code;
    if (status !== 200) return { status: status >= 400 && status < 500 ? status : 502, data: { error: messages[status] || 'Risposta Musixmatch non disponibile. Riprova più tardi.' } };
    return { status: 200, data: payload.message.body };
  } catch {
    return { status: 502, data: { error: 'Connessione a Musixmatch interrotta. Riprova tra poco.' } };
  }
}

export function apiHandler(getKey, fetcher = fetch) {
  return async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'GET') return send(405, { error: 'Metodo non consentito.' });
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/status') return send(200, { configured: Boolean(getKey()) });
    if (url.pathname === '/search') {
      const title = url.searchParams.get('title')?.trim().slice(0, 200) || '';
      const artist = url.searchParams.get('artist')?.trim().slice(0, 200) || '';
      if (!title && !artist) return send(400, { error: 'Inserisci un titolo o un artista.' });
      const params = { page_size: '20', page: '1', s_track_rating: 'desc' };
      if (title) params.q_track = title;
      if (artist) params.q_artist = artist;
      const result = await requestMusixmatch('track.search', params, getKey(), fetcher);
      if (result.status !== 200) return send(result.status, result.data);
      return send(200, { tracks: (result.data.track_list || []).map(({ track: t }) => ({
        id: `mxm-${t.track_id}`, trackId: t.track_id, title: t.track_name, artist: t.artist_name,
        album: t.album_name || 'Album non disponibile', cover: t.album_coverart_350x350 || t.album_coverart_100x100 || '',
        duration: t.track_length || 0, lyrics: '', source: 'musixmatch', partial: false,
        key: '', bpm: '', notes: '', shareUrl: t.track_share_url || '',
      })) });
    }
    const match = /^\/lyrics\/(\d+)$/.exec(url.pathname);
    if (match) {
      const result = await requestMusixmatch('track.lyrics.get', { track_id: match[1] }, getKey(), fetcher);
      if (result.status !== 200) return send(result.status, result.data);
      const lyrics = result.data.lyrics || {};
      return send(200, { lyrics: lyrics.lyrics_body || '', partial: Boolean(lyrics.lyrics_body?.includes('*******')) || Number(lyrics.lyrics_restricted) === 1,
        copyright: lyrics.lyrics_copyright || '', trackingUrl: lyrics.pixel_tracking_url || '',
      });
    }
    return send(404, { error: 'Endpoint non disponibile.' });
  };
}
