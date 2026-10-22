const hosts = {
  deezer: ['e-cdns-images.dzcdn.net', 'cdn-images.dzcdn.net'],
  'youtube-music': ['i.ytimg.com', 'i9.ytimg.com', 'lh3.googleusercontent.com'],
};

// Catalog artwork is transient: it never replaces the song's private cover.
export function safeAudioArtwork(value, provider) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && hosts[provider]?.includes(url.hostname)
      && !url.port && !url.username && !url.password && !url.hash ? url.href : '';
  } catch { return ''; }
}
