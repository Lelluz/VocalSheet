const hosts = {
  deezer: ['e-cdns-images.dzcdn.net', 'cdn-images.dzcdn.net'],
  'youtube-music': ['i.ytimg.com', 'i9.ytimg.com', 'lh3.googleusercontent.com'],
};

// Remote previews stay separate from the private image stored with a song.
export function safeAudioArtwork(value, provider) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && hosts[provider]?.includes(url.hostname)
      && !url.port && !url.username && !url.password && !url.hash ? url.href : '';
  } catch { return ''; }
}

// The cover picker and audio panel share the same per-account search limits.
// Retry only a local cooldown, before any request has reached the provider.
export async function searchAudioCatalog(api, provider, query, signal) {
  const generation = api.generation;
  const request = () => api.request(`/${provider}/search?q=${encodeURIComponent(query)}`, { signal, adoptRevision: false });
  try { return await request(); }
  catch (error) {
    if (!['DEEZER_RATE', 'YOUTUBE_RATE'].includes(error.code)) throw error;
    await new Promise(resolve => setTimeout(resolve, 1050));
    signal.throwIfAborted();
    if (generation !== api.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
    return request();
  }
}
