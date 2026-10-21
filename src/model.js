export const STORAGE_KEY = 'vocalsheet.workspace.v1';

export function isWorkspace(value) {
  return value && value.version === 1 && Array.isArray(value.songs) && Array.isArray(value.setlists)
    && value.songs.length <= 5000 && value.setlists.length <= 500
    && value.songs.every(s => s && typeof s.id === 'string' && typeof s.title === 'string' && typeof s.artist === 'string' && typeof s.lyrics === 'string' && s.lyrics.length < 500000 && (!s.duration || Number.isFinite(s.duration)))
    && new Set(value.songs.map(s => s.id)).size === value.songs.length
    && new Set(value.setlists.map(s => s.id)).size === value.setlists.length
    && value.setlists.every(s => s && typeof s.id === 'string' && typeof s.name === 'string' && Array.isArray(s.songIds) && new Set(s.songIds).size === s.songIds.length && s.songIds.every(id => value.songs.some(song => song.id === id)));
}

export function normalizeWorkspace(value) {
  return {
    ...value,
    activeSetId: value.setlists.some(s => s.id === value.activeSetId) ? value.activeSetId : value.setlists[0]?.id || null,
    settings: {
      fontSize: Math.min(24, Math.max(12, Number(value.settings?.fontSize) || 17)),
      columns: value.settings?.columns === 2 ? 2 : 1,
      font: value.settings?.font === 'serif' ? 'serif' : 'sans',
      showNotes: value.settings?.showNotes !== false,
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

export function formatDuration(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}
