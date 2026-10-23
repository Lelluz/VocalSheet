import { songDuration } from './model.js';

const normalized = value => String(value || '').normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export function rankDeezerTracks(tracks, song) {
  const score = track => (normalized(track.title) === normalized(song.title) ? 10 : 0)
    + (normalized(track.artist) === normalized(song.artist) ? 8 : 0)
    + (song.album && normalized(track.album) === normalized(song.album) ? 4 : 0)
    + (songDuration(song) ? Math.max(0, 3 - Math.abs(songDuration(song) - track.duration) / 10) : 0);
  return [...tracks].sort((a,b) => score(b) - score(a));
}
