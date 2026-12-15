export const BACKUP_LIMIT = 100 * 1024 * 1024;
export const COVER_LIMIT = 5 * 1024 * 1024;
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const optionalText = (value, max) => value === undefined || typeof value === 'string' && value.length <= max;

export function isGeneratedProvenance(value) {
  return Boolean(value && !Array.isArray(value) && Object.keys(value).length === 6
    && value.model === 'mdx-karaoke' && value.modelHash === 'bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4'
    && value.profile === 'cpu-fp32-mp3-256k-v1' && typeof value.componentVersion === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value.componentVersion)
    && identifier(value.sourceAssetId) && typeof value.sourceHash === 'string' && /^[a-f0-9]{64}$/.test(value.sourceHash));
}

export function isAudioAsset(value) {
  return Boolean(value && identifier(value.id) && typeof value.name === 'string' && value.name.length <= 255
    && ['audio/mpeg', 'audio/wav'].includes(value.mime) && Number.isSafeInteger(value.size) && value.size > 0
    && /^[a-f0-9]{64}$/.test(value.hash) && Number.isFinite(value.duration) && value.duration > 0
    && ['upload', 'deezer', 'youtube-music', 'generated'].includes(value.source)
    && (value.source === 'generated' ? value.mime === 'audio/mpeg' && value.size <= 32 * 1024 * 1024 && value.duration <= 301 && isGeneratedProvenance(value.provenance) : value.provenance === undefined)
    && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt)));
}

export function isDeezerTrack(value) {
  return Boolean(value && Number.isSafeInteger(value.id) && value.id > 0 && typeof value.title === 'string' && value.title.length <= 300
    && typeof value.artist === 'string' && value.artist.length <= 300 && typeof value.album === 'string' && value.album.length <= 2000
    && Number.isFinite(value.duration) && value.duration >= 0 && value.duration <= 86400 && optionalText(value.version, 300));
}

export function isYouTubeMusicTrack(value) {
  return Boolean(value && typeof value.id === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(value.id) && isDeezerTrack({ ...value, id: 1 }));
}

function isLyricsLocation(value, absolute = false) {
  if (typeof value !== 'string' || value.length > 1000 || /[%](?:2f|5c|2e)|[\\\u0000-\u0020]/i.test(value)) return false;
  if (absolute ? !value.startsWith('https://www.musixmatch.com/lyrics/') : !value.startsWith('/lyrics/')) return false;
  try {
    const url = new URL(value, 'https://www.musixmatch.com');
    return url.origin === 'https://www.musixmatch.com' && !url.username && !url.password && !url.search && !url.hash
      && /^\/lyrics\/[^/]+\/[^/]+\/?$/.test(url.pathname) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(value);
  } catch { return false; }
}

export function isSettings(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key => ['fontSize', 'columns', 'font', 'showNotes', 'theme'].includes(key))
    && (value.fontSize === undefined || Number.isFinite(value.fontSize) && value.fontSize >= 12 && value.fontSize <= 24)
    && (value.columns === undefined || [1, 2].includes(value.columns))
    && (value.font === undefined || ['sans', 'serif'].includes(value.font))
    && (value.showNotes === undefined || typeof value.showNotes === 'boolean')
    && (value.theme === undefined || ['system', 'light', 'dark'].includes(value.theme)));
}

export function isLayout(value) {
  return isSettings(value) && !Object.hasOwn(value, 'theme');
}

export function normalizeLayout(value = {}) {
  return {
    fontSize: Math.min(24, Math.max(12, Number(value.fontSize) || 17)),
    columns: value.columns === 2 ? 2 : 1,
    font: value.font === 'serif' ? 'serif' : 'sans',
    showNotes: value.showNotes !== false,
  };
}

export const liveNote = (setlist, songId) => Object.hasOwn(setlist?.liveNotes || {}, songId) ? setlist.liveNotes[songId] : '';

export function setlistLiveNotes(setlist) {
  return Object.fromEntries(Object.entries(setlist.liveNotes || {}).filter(([id, note]) => note && setlist.songIds.includes(id)));
}

export function songWithoutLegacyFields({ key, notes, bpm, duration, ...song }) {
  return song;
}

export const newSongId = () => 'song-' + crypto.randomUUID();

export function isLyricsOrigin(origin) {
  if (!origin || typeof origin !== 'object' || Array.isArray(origin)
    || !Object.keys(origin).every(key => ['source', 'externalId'].includes(key))) return false;
  const { source, externalId } = origin;
  if (!['lrclib', 'better-lyrics', 'qq', 'kugou'].includes(source)) return false;
  return externalId === null || (source === 'lrclib' && typeof externalId === 'string'
    && /^[1-9]\d{0,15}$/.test(externalId) && Number.isSafeInteger(Number(externalId)));
}

export function isSong(song) {
  return Boolean(song && identifier(song.id) && typeof song.title === 'string' && song.title.trim() && song.title.length <= 300
    && typeof song.artist === 'string' && song.artist.trim() && song.artist.length <= 300
    && typeof song.lyrics === 'string' && song.lyrics.length < 500000
    && optionalText(song.album, 2000) && optionalText(song.copyright, 4000)
    && (song.lyricsOrigin === undefined || isLyricsOrigin(song.lyricsOrigin))
    // Read legacy backups/extensions; normalization and every writer discard these fields.
    && optionalText(song.notes, 4000) && optionalText(song.key, 40)
    && (song.source === undefined || ['custom', 'musixmatch'].includes(song.source))
    && (song.trackId === undefined || Number.isSafeInteger(song.trackId) && song.trackId > 0)
    && (song.partial === undefined || typeof song.partial === 'boolean')
    && optionalText(song.cover, 2048)
    && (song.lyricsPath === undefined || isLyricsLocation(song.lyricsPath))
    && (song.shareUrl === undefined || isLyricsLocation(song.shareUrl, true))
    && (song.deezer === undefined || song.deezer === null || isDeezerTrack(song.deezer))
    && (song.youtubeMusic === undefined || song.youtubeMusic === null || isYouTubeMusicTrack(song.youtubeMusic))
    && (song.audio === undefined || song.audio && !Array.isArray(song.audio) && Object.keys(song.audio).every(role => ['original', 'instrumental'].includes(role) && isAudioAsset(song.audio[role]))));
}

export function musixmatchSongUpdate(current, result) {
  if (current?.source !== 'musixmatch' || typeof result?.lyrics !== 'string' || !result.lyrics.trim()) {
    throw new Error('Il testo Musixmatch non è disponibile. Il brano attuale viene conservato.');
  }
  const track = result.track;
  if (track && (!Number.isSafeInteger(track.trackId) || track.trackId <= 0 || current.trackId && current.trackId !== track.trackId)) {
    throw new Error('Musixmatch ha restituito un brano diverso. Nessuna modifica applicata.');
  }
  const updated = { ...songWithoutLegacyFields(current), lyrics: result.lyrics, copyright: result.copyright || '', partial: result.partial === true };
  delete updated.lyricsOrigin;
  if (track) for (const key of ['title', 'artist', 'album', 'lyricsPath', 'shareUrl']) {
    if (track[key] !== undefined) updated[key] = track[key];
  }
  if (track?.trackId) updated.trackId = track.trackId;
  // A missing provider image must not remove an existing private cover.
  if (track?.cover) updated.cover = track.cover;
  if (!isSong(updated)) throw new Error('I dati Musixmatch non sono validi. Nessuna modifica applicata.');
  return updated;
}

export function musixmatchSongLocation(song) {
  if (song?.source !== 'musixmatch') return '';
  if (isLyricsLocation(song.lyricsPath)) return song.lyricsPath;
  if (isLyricsLocation(song.shareUrl, true)) return new URL(song.shareUrl).pathname.replace(/\/$/, '');
  return '';
}

export function isDatabaseBackup(value) {
  return Boolean(value && value.format === 'vocalsheet-database-backup' && value.version === 1
    && isWorkspace(value.workspace) && Array.isArray(value.attachments) && value.attachments.length <= 5000
    && new Set(value.attachments.map(a => a?.id)).size === value.attachments.length
    && value.attachments.every(a => a && identifier(a.id) && ['image/jpeg', 'image/png', 'image/webp'].includes(a.mime)
      && /^[a-f0-9]{64}$/.test(a.hash) && typeof a.base64 === 'string' && a.base64.length <= Math.ceil(COVER_LIMIT / 3) * 4
      && a.base64.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(a.base64))
    && value.workspace.songs.every(song => (!song.audio || !Object.keys(song.audio).length) && (!song.cover || song.cover === '/covers/fallback.svg'
      || value.attachments.some(a => song.cover === `/api/covers/${a.id}`))));
}

export function isWorkspace(value) {
  return value && value.version === 1 && Array.isArray(value.songs) && Array.isArray(value.setlists)
    && value.songs.length <= 5000 && value.setlists.length <= 500
    && value.songs.every(isSong)
    && new Set(value.songs.map(s => s.id)).size === value.songs.length
    && new Set(value.setlists.map(s => s.id)).size === value.setlists.length
    && value.setlists.every(s => s && identifier(s.id) && typeof s.name === 'string' && s.name.trim() && s.name.length <= 180
      && optionalText(s.description, 2000) && Array.isArray(s.songIds) && new Set(s.songIds).size === s.songIds.length && s.songIds.every(id => value.songs.some(song => song.id === id))
      && (s.layout === undefined || isLayout(s.layout))
      && (s.liveNotes === undefined || s.liveNotes && typeof s.liveNotes === 'object' && !Array.isArray(s.liveNotes)
        && Object.entries(s.liveNotes).every(([id, note]) => s.songIds.includes(id) && typeof note === 'string' && note.length <= 4000))
      && (s.pitchOffsets === undefined || s.pitchOffsets && typeof s.pitchOffsets === 'object' && !Array.isArray(s.pitchOffsets)
        && Object.entries(s.pitchOffsets).every(([id, pitch]) => s.songIds.includes(id) && isPitchSemitones(pitch))))
    && (value.settings === undefined || isSettings(value.settings));
}

export const isPitchSemitones = value => Number.isInteger(value) && value >= -12 && value <= 12;

export const pitchOffset = (setlist, songId) => Object.hasOwn(setlist?.pitchOffsets || {}, songId) ? setlist.pitchOffsets[songId] : 0;

export function setlistPitchOffsets(setlist) {
  return Object.fromEntries(Object.entries(setlist.pitchOffsets || {}).filter(([id, pitch]) => pitch !== 0 && setlist.songIds.includes(id)));
}

export function normalizeWorkspace(value) {
  return {
    ...value,
    songs: value.songs.map(songWithoutLegacyFields),
    setlists: value.setlists.map(({ date, venue, pitchOffsets, liveNotes, layout, ...setlist }) => {
      const offsets = setlistPitchOffsets({ ...setlist, pitchOffsets });
      const notes = setlistLiveNotes({ ...setlist, liveNotes: liveNotes ?? Object.fromEntries(setlist.songIds.map(id => [id,
        value.songs.find(song => song.id === id)?.notes || '',
      ])) });
      return { ...setlist, layout: normalizeLayout(layout ?? value.settings),
        ...(Object.keys(offsets).length ? { pitchOffsets: offsets } : {}),
        ...(Object.keys(notes).length ? { liveNotes: notes } : {}) };
    }),
    activeSetId: value.setlists.some(s => s.id === value.activeSetId) ? value.activeSetId : value.setlists[0]?.id || null,
    selectedSongId: value.songs.some(s => s.id === value.selectedSongId) ? value.selectedSongId : null,
    settings: {
      theme: ['light', 'dark'].includes(value.settings?.theme) ? value.settings.theme : 'system',
    },
  };
}

export function moveSong(ids, from, to) {
  if (from < 0 || to < 0 || from >= ids.length || to >= ids.length) return [...ids];
  const result = [...ids];
  result.splice(to, 0, result.splice(from, 1)[0]);
  return result;
}

export function parsePageRange(input, total) {
  if (!input.trim()) throw new Error('Inserisci le pagine da esportare, ad esempio 1–3, 5.');
  const result = new Set();
  for (const token of input.replace(/[–—]/g, '-').split(',')) {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(token);
    if (!match) throw new Error('Intervallo non valido. Usa un formato come 1-3, 5.');
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (start < 1 || end > total || start > end) throw new Error(`Scegli pagine comprese tra 1 e ${total}.`);
    for (let page = start; page <= end; page++) result.add(page - 1);
  }
  return [...result].sort((a, b) => a - b);
}

export function songDuration(song) {
  const seconds = song.audio?.original?.duration;
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

export function formatDuration(seconds) {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}
