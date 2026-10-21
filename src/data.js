export function createInitialState() {
  return {
    version: 1,
    songs: [],
    setlists: [],
    activeSetId: null,
    selectedSongId: null,
    settings: { fontSize: 17, columns: 1, font: 'sans', showNotes: true, theme: 'system' },
  };
}
