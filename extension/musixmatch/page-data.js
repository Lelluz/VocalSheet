// Self-contained: Chrome serializes this function and runs it in the Musixmatch
// tab's isolated world. Only the normalized result leaves that tab.
export function readMusixmatchPage(kind, expectedUrl = '', suppliedData, expectedTrackId) {
  const fail = (code, message) => ({ ok: false, error: { code, message } });
  let data = suppliedData;
  let redirected = false;
  if (data == null) {
    if (expectedUrl) {
      const expected = new URL(expectedUrl);
      const current = new URL(location.href);
      if (current.origin !== expected.origin || current.pathname !== expected.pathname || current.search !== expected.search) {
        if (kind !== 'LYRICS' || current.origin !== expected.origin || current.search || current.hash
          || current.username || current.password || !/^\/lyrics\/[^/]+\/[^/]+\/?$/.test(current.pathname)
          || /%(?:2f|5c|2e)|[\\\u0000-\u0020]/i.test(current.pathname)) {
          return fail('PAGE_CHANGED', 'La scheda Musixmatch è cambiata. Torna a VocalSheet e riprova.');
        }
        redirected = true;
      }
    }
    const script = document.getElementById('__NEXT_DATA__');
    if (!script) return fail('SITE_UNAVAILABLE', 'Musixmatch non ha mostrato i dati richiesti. Controlla la scheda aperta, completa eventuali verifiche o il login, poi riprova.');
    try { data = JSON.parse(script.textContent).props?.pageProps?.data; }
    catch { return fail('FORMAT_CHANGED', 'Il formato della pagina Musixmatch non è riconosciuto.'); }
  }
  const text = (value, limit = 1000) => typeof value === 'string' ? value.slice(0, limit) : '';
  if (kind === 'SEARCH') {
    const search = data?.openSearch?.data?.opensearchTrackSearch;
    if (search?.header?.status_code && search.header.status_code !== 200) {
      return fail('SITE_UNAVAILABLE', 'La ricerca Musixmatch non è disponibile. Controlla la scheda del sito e riprova.');
    }
    if (!Array.isArray(search?.body?.tracks)) return fail('FORMAT_CHANGED', 'La pagina Musixmatch non contiene i risultati attesi. Controlla di aver effettuato il login.');
    const tracks = [search.body.bestMatch, ...search.body.tracks].filter(Boolean).slice(0, 50).map(track => {
      if (!Number.isSafeInteger(track.track_id) || track.track_id <= 0 || typeof track.track_name !== 'string' || typeof track.artist_name !== 'string') return null;
      let path = '';
      if (Number.isSafeInteger(track.artist_id) && track.artist_id > 0 && Number.isSafeInteger(track.commontrack_id) && track.commontrack_id > 0) {
        path = `/lyrics/${track.artist_id}/${track.commontrack_id}`;
      } else if (typeof track.track_share_url === 'string') {
        try {
          const url = new URL(track.track_share_url, 'https://www.musixmatch.com');
          if (url.origin === 'https://www.musixmatch.com' && !url.username && !url.password && /^\/lyrics\/[^/]+\/[^/]+\/?$/.test(url.pathname) && !/%(?:2f|5c|2e)|[\\\u0000-\u0020]/i.test(url.pathname)) path = url.pathname.replace(/\/$/, '');
        } catch { /* Skip unusable links. */ }
      }
      if (!path) return null;
      const cover = text(track.album_coverart_350x350 || track.album_coverart_100x100);
      return {
        id: `mxm-${track.track_id}`, trackId: track.track_id, lyricsPath: path,
        title: text(track.track_name, 200), artist: text(track.artist_name, 200),
        album: text(track.album_name, 200) || 'Album non disponibile',
        cover: cover.startsWith('https://') ? cover : '',
        duration: Number.isFinite(track.track_length) && track.track_length > 0 ? track.track_length : 0,
        lyrics: '', source: 'musixmatch', partial: false, key: '', bpm: '', notes: '',
        shareUrl: `https://www.musixmatch.com${path}`,
      };
    }).filter(Boolean);
    return { ok: true, data: { tracks: [...new Map(tracks.map(track => [track.id, track])).values()] } };
  }
  if (kind === 'LYRICS') {
    const info = data?.trackInfo?.data;
    if (!info || typeof info !== 'object') return fail('FORMAT_CHANGED', 'La pagina Musixmatch non contiene il brano nel formato atteso.');
    // Search results use snake_case; the public lyrics page uses camelCase.
    const rawTrack = info.track;
    const track = rawTrack && {
      track_id: rawTrack.track_id ?? rawTrack.id, track_name: rawTrack.track_name ?? rawTrack.name,
      artist_id: rawTrack.artist_id ?? rawTrack.artistId, artist_name: rawTrack.artist_name ?? rawTrack.artistName,
      commontrack_id: rawTrack.commontrack_id ?? rawTrack.commonTrackId,
      album_name: rawTrack.album_name ?? rawTrack.albumName, track_length: rawTrack.track_length,
      album_coverart_350x350: rawTrack.album_coverart_350x350 ?? rawTrack.coverImageHD,
      album_coverart_100x100: rawTrack.album_coverart_100x100 ?? rawTrack.coverImage,
    };
    if (expectedTrackId != null && (!Number.isSafeInteger(expectedTrackId) || expectedTrackId <= 0
      || track?.track_id !== undefined && track.track_id !== expectedTrackId)) {
      return fail('TRACK_MISMATCH', 'Musixmatch ha restituito un brano diverso. Nessuna modifica applicata.');
    }
    if (redirected && (expectedTrackId == null || track?.track_id !== expectedTrackId)) {
      const ids = new URL(expectedUrl).pathname.match(/^\/lyrics\/(\d+)\/(\d+)\/?$/);
      if (!ids || track?.artist_id !== Number(ids[1]) || track?.commontrack_id !== Number(ids[2])) {
        return fail('PAGE_CHANGED', 'Non è stato possibile verificare il brano dopo il reindirizzamento Musixmatch.');
      }
    }
    const lyrics = info.lyrics;
    if (info.track?.hasPreReleaseRestricted || typeof lyrics?.body !== 'string' || !lyrics.body.trim()) {
      return fail('LYRICS_UNAVAILABLE', 'Testo non disponibile per questo brano. Puoi inserirlo manualmente.');
    }
    if (lyrics.body.length > 200000) return fail('LYRICS_TOO_LONG', 'Il testo supera la dimensione supportata.');
    return { ok: true, data: {
      lyrics: lyrics.body, copyright: text(lyrics.copyright, 4000),
      partial: lyrics.body.includes('*******') || Boolean(lyrics.restricted || lyrics.isPartial),
      ...(Number.isSafeInteger(track?.track_id) && track.track_id > 0 && typeof track.track_name === 'string' && track.track_name.trim()
        && typeof track.artist_name === 'string' && track.artist_name.trim() ? { track: {
          trackId: track.track_id, title: text(track.track_name, 200), artist: text(track.artist_name, 200),
          ...(typeof track.album_name === 'string' ? { album: text(track.album_name, 200) } : {}),
          ...(Number.isFinite(track.track_length) && track.track_length >= 0 && track.track_length <= 86400 ? { duration: track.track_length } : {}),
          ...(text(track.album_coverart_350x350 || track.album_coverart_100x100).startsWith('https://')
            ? { cover: text(track.album_coverart_350x350 || track.album_coverart_100x100) } : {}),
          ...(suppliedData == null ? { lyricsPath: location.pathname.replace(/\/$/, ''), shareUrl: `https://www.musixmatch.com${location.pathname.replace(/\/$/, '')}` } : {}),
        } } : {}),
    } };
  }
  return fail('INVALID_REQUEST', 'Operazione non disponibile.');
}
