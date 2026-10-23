export function createInitialState() {
  return {
    version: 1,
    songs: [],
    setlists: [],
    activeSetId: null,
    selectedSongId: null,
    settings: { theme: 'system' },
  };
}
