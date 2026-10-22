import { fileURLToPath } from 'node:url';
import { createYouTubeMusic, runMediaTool } from '../../server/youtube-music.mjs';
export const youtubeTrack = { id: 'YtFixture01', title: 'Versione scelta', artist: 'Artista È', album: 'Album', duration: 100 * 1152 / 44100, version: '' };
export const youtubeArtwork = 'https://i.ytimg.com/vi/YtFixture01/hqdefault.jpg';
export const youtubeSearchTrack = { ...youtubeTrack, artworkUrl: youtubeArtwork };
export const mediaFixturePath = fileURLToPath(new URL('./media-tool.mjs', import.meta.url));
export function youtubeFixture(mode = 'normal', calls = []) {
  return createYouTubeMusic({ paths: () => ({ ytDlp: 'yt-dlp', ffmpeg: 'ffmpeg' }), run: (tool, args, options) => {
    calls.push({ tool, args });
    return runMediaTool(process.execPath, [mediaFixturePath, mode, tool, ...args], options);
  } });
}
