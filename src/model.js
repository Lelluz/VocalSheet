import { Sha256 } from './sha256.js';

export const BACKUP_LIMIT = 100 * 1024 * 1024;
export const COVER_LIMIT = 5 * 1024 * 1024;
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const optionalText = (value, max) => value === undefined || typeof value === 'string' && value.length <= max;
const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const only = (value, keys) => record(value) && Object.keys(value).every(key => keys.includes(key));
const assetFields = ['id', 'name', 'mime', 'size', 'hash', 'duration', 'source', 'provenance', 'createdAt'];
const catalogFields = ['id', 'title', 'artist', 'album', 'duration', 'version'];
const songFields = ['id', 'title', 'artist', 'lyrics', 'lyricsOrigin', 'album', 'source', 'copyright', 'cover', 'deezer', 'youtubeMusic', 'audio'];
const pick = (value, keys) => Object.fromEntries(Object.entries(value).filter(([key]) => keys.includes(key)));

export function isGeneratedProvenance(value) {
  return Boolean(value && !Array.isArray(value) && Object.keys(value).length === 6
    && value.model === 'mdx-karaoke' && value.modelHash === 'bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4'
    && value.profile === 'cpu-fp32-mp3-256k-v1' && typeof value.componentVersion === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value.componentVersion)
    && identifier(value.sourceAssetId) && typeof value.sourceHash === 'string' && /^[a-f0-9]{64}$/.test(value.sourceHash));
}

export function isAudioAsset(value) {
  return Boolean(only(value, assetFields) && identifier(value.id) && typeof value.name === 'string' && value.name.length <= 255
    && ['audio/mpeg', 'audio/wav'].includes(value.mime) && Number.isSafeInteger(value.size) && value.size > 0
    && typeof value.hash === 'string' && /^[a-f0-9]{64}$/.test(value.hash) && Number.isFinite(value.duration) && value.duration > 0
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
  const ids = new Set(setlist.songIds);
  return Object.fromEntries(Object.entries(setlist.liveNotes || {}).filter(([id, note]) => note && ids.has(id)));
}

export function songWithoutLegacyFields({ key, notes, bpm, duration, ...song }) {
  return song;
}

export const newSongId = () => 'song-' + crypto.randomUUID();

// Exact namespace fingerprint. A three-letter prefix and a number alone
// would also match independent IDs chosen by local clients.
function historicalId(id) {
  if (!/^[a-z]{3}[-_]/i.test(id)) return false;
  const prefix = new TextEncoder().encode(id.slice(0, 3).toLowerCase());
  return new Sha256().update(prefix).hex() === 'daa3102481c79ee50967d2180c14b2abccf7fc6282f54b42a55e2e78374cd988';
}

export function songIdMap(songs, jobIds = [], generate = newSongId) {
  const occupied = new Set([...songs.map(song => song.id), ...jobIds]);
  const replacements = new Map();
  function replace(id) {
    if (replacements.has(id)) return;
    for (let attempt = 0; attempt < 32; attempt++) {
      const next = generate();
      if (occupied.has(next)) continue;
      occupied.add(next);
      replacements.set(id, next);
      return;
    }
    throw new Error('Impossibile assegnare un identificativo libero.');
  }
  for (const song of songs) {
    if (/^song-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(song.id)) continue;
    if (historicalId(song.id) || song.source && song.source !== 'custom'
      || ['trackId', 'lyricsPath', 'shareUrl', 'partial'].some(key => Object.hasOwn(song, key))) replace(song.id);
  }
  for (const id of jobIds) if (historicalId(id)) replace(id);
  return replacements;
}

export function localSong(value) {
  const song = pick(value, songFields);
  if (song.source !== undefined) song.source = 'custom';
  for (const key of ['deezer', 'youtubeMusic']) {
    if (record(song[key])) song[key] = pick(song[key], catalogFields);
  }
  return song;
}

export function isStoredSong(song) {
  return only(song, songFields) && isSong(song) && !historicalId(song.id)
    && (song.source === undefined || song.source === 'custom')
    && (!song.cover || song.cover === '/covers/fallback.svg' || /^\/api\/covers\/[a-zA-Z0-9_-]{1,128}$/.test(song.cover))
    && ['deezer', 'youtubeMusic'].every(key => !song[key] || only(song[key], catalogFields));
}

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
    && (song.audio === undefined || only(song.audio, ['original', 'instrumental']) && Object.values(song.audio).every(isAudioAsset)));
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

function backupSong(song) {
  return only(song, [...songFields, 'trackId', 'lyricsPath', 'shareUrl', 'partial', 'key', 'notes', 'bpm', 'duration'])
    && isSong(song)
    && (song.bpm === undefined || song.bpm === '' || (typeof song.bpm === 'number' || optionalText(song.bpm, 40))
      && Number(song.bpm) >= 20 && Number(song.bpm) <= 400)
    && (song.duration === undefined || Number.isFinite(song.duration) && song.duration >= 0 && song.duration <= 86400)
    && ['deezer', 'youtubeMusic'].every(key => !song[key] || only(song[key], catalogFields));
}

function validExclusions(entries, ids, pending) {
  if (entries === undefined) return true;
  if (!Array.isArray(entries) || entries.length > 10000) return false;
  const seen = new Set();
  return entries.every(entry => {
    if (!record(entry)) return false;
    const { songId, role, state, ...asset } = entry;
    if (!ids.has(songId) || !['original', 'instrumental'].includes(role) || seen.has(songId + '/' + role)) return false;
    seen.add(songId + '/' + role);
    if (pending) return only(asset, ['name', 'size']) && typeof asset.name === 'string' && asset.name.length <= 1024
      && Number.isSafeInteger(asset.size) && asset.size >= 0 && state === 'temporary-not-included';
    return isAudioAsset(asset) && (state === undefined || state === 'confirmed-not-included');
  });
}

function validAudioReferences(songs, audio) {
  if (!Array.isArray(audio) || audio.length > 10000 || !audio.every(isAudioAsset)) return false;
  const assets = new Map(audio.map(asset => [asset.id, asset]));
  if (assets.size !== audio.length) return false;
  const referenced = new Set();
  for (const song of songs) for (const asset of Object.values(song.audio || {})) {
    const entry = assets.get(asset.id);
    if (!entry || assetFields.some(key => key !== 'provenance' && entry[key] !== asset[key])) return false;
    if (entry.provenance && Object.keys(entry.provenance).some(key => entry.provenance[key] !== asset.provenance[key])) return false;
    referenced.add(asset.id);
  }
  return referenced.size === assets.size;
}

function validBackup(value, version) {
  const keys = ['format', 'version', 'workspace', 'attachments'];
  if (![1, 2].includes(version) || !only(value, keys.concat(version === 2 ? ['audio'] : ['incomplete', 'excludedAudio', 'pendingAudio']))
    || value.format !== 'vocalsheet-database-backup' || value.version !== version
    || !isWorkspace(value.workspace, backupSong) || !Array.isArray(value.attachments) || value.attachments.length > 5000) return false;
  if (version === 2 && !validAudioReferences(value.workspace.songs, value.audio)) return false;
  const covers = new Set(), hashes = new Set();
  for (const a of value.attachments) {
    if (!only(a, ['id', 'mime', 'hash', 'base64']) || !identifier(a.id) || covers.has('/api/covers/' + a.id)
      || !['image/jpeg', 'image/png', 'image/webp'].includes(a.mime) || typeof a.hash !== 'string'
      || !/^[a-f0-9]{64}$/.test(a.hash) || hashes.has(a.hash) || typeof a.base64 !== 'string' || !a.base64.length
      || a.base64.length > Math.ceil(COVER_LIMIT / 3) * 4 || a.base64.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(a.base64)) return false;
    covers.add('/api/covers/' + a.id);
    hashes.add(a.hash);
  }
  const used = new Set();
  for (const song of value.workspace.songs) {
    if (version === 1 && song.audio && Object.keys(song.audio).length) return false;
    if (!song.cover || song.cover === '/covers/fallback.svg') continue;
    if (!covers.has(song.cover)) return false;
    used.add(song.cover);
  }
  // Emergency copies from older clients can include stale cached covers.
  return used.size === covers.size || version === 1 && value.incomplete !== undefined;
}

// Check the original graph before changing any ID or applying defaults.
export function convertBackup(value, version = 1) {
  if (!validBackup(value, version)) return null;
  const { workspace } = value;
  const ids = new Set(workspace.songs.map(song => song.id));
  if (value.incomplete !== undefined && typeof value.incomplete !== 'boolean'
    || !validExclusions(value.excludedAudio, ids, false) || !validExclusions(value.pendingAudio, ids, true)
    || (value.excludedAudio?.length || value.pendingAudio?.length) && !value.incomplete) return null;
  const replacements = songIdMap(workspace.songs);
  const rename = id => replacements.get(id) ?? id;
  const rekey = map => map && Object.fromEntries(Object.entries(map).map(([id, item]) => [rename(id), item]));
  const converted = normalizeWorkspace({
    ...workspace, selectedSongId: rename(workspace.selectedSongId),
    songs: workspace.songs.map(song => ({ ...song, id: rename(song.id) })),
    setlists: workspace.setlists.map(set => ({ ...set, songIds: set.songIds.map(rename),
      liveNotes: rekey(set.liveNotes), pitchOffsets: rekey(set.pitchOffsets) })),
  });
  if (!isWorkspace(converted)) return null;
  const result = { ...value, workspace: converted };
  for (const key of ['excludedAudio', 'pendingAudio']) {
    if (value[key]) result[key] = value[key].map(item => ({ ...item, songId: rename(item.songId) }));
  }
  return result;
}

export const isDatabaseBackup = value => Boolean(convertBackup(value));

export function isWorkspace(value, validateSong = isStoredSong) {
  if (!only(value, ['version', 'songs', 'setlists', 'settings', 'activeSetId', 'selectedSongId'])
    || value.version !== 1 || !Array.isArray(value.songs) || !Array.isArray(value.setlists)
    || value.songs.length > 5000 || value.setlists.length > 500
    || !value.songs.every(validateSong) || !value.setlists.every(record)) return false;
  const songs = new Set(value.songs.map(s => s.id));
  const sets = new Set(value.setlists.map(s => s.id));
  return songs.size === value.songs.length && sets.size === value.setlists.length
    && (value.activeSetId == null || sets.has(value.activeSetId))
    && (value.selectedSongId == null || songs.has(value.selectedSongId))
    && value.setlists.every(s => only(s, ['id', 'name', 'description', 'date', 'venue', 'layout', 'songIds', 'liveNotes', 'pitchOffsets'])
      && identifier(s.id) && typeof s.name === 'string' && s.name.trim() && s.name.length <= 180
      && optionalText(s.date, 100) && optionalText(s.venue, 2000)
      && optionalText(s.description, 2000) && Array.isArray(s.songIds) && new Set(s.songIds).size === s.songIds.length && s.songIds.every(id => songs.has(id))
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
  const ids = new Set(setlist.songIds);
  return Object.fromEntries(Object.entries(setlist.pitchOffsets || {}).filter(([id, pitch]) => pitch !== 0 && ids.has(id)));
}

export function normalizeWorkspace(value) {
  const songs = new Map(value.songs.map(song => [song.id, song]));
  return {
    ...value,
    songs: value.songs.map(localSong),
    setlists: value.setlists.map(({ date, venue, pitchOffsets, liveNotes, layout, ...setlist }) => {
      const offsets = setlistPitchOffsets({ ...setlist, pitchOffsets });
      const notes = setlistLiveNotes({ ...setlist, liveNotes: liveNotes ?? Object.fromEntries(setlist.songIds.map(id => [id,
        songs.get(id)?.notes || '',
      ])) });
      return { ...setlist, layout: normalizeLayout(layout ?? value.settings),
        ...(Object.keys(offsets).length ? { pitchOffsets: offsets } : {}),
        ...(Object.keys(notes).length ? { liveNotes: notes } : {}) };
    }),
    activeSetId: value.setlists.some(s => s.id === value.activeSetId) ? value.activeSetId : value.setlists[0]?.id || null,
    selectedSongId: songs.has(value.selectedSongId) ? value.selectedSongId : null,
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
