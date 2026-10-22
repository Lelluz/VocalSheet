// A real child process used by the connector tests. No network or personal data.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { mp3 } from './audio.mjs';
const [mode, tool, ...args] = process.argv.slice(2);
if (mode === 'tree') {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true, stdio: 'ignore' });
  writeFileSync(tool, String(child.pid)); setInterval(() => {}, 1000);
} else if (args.includes('--version') || args.includes('-version')) {
  if (mode === 'missing-tools') process.exitCode = 1;
  else console.log(tool === 'yt-dlp' ? '2026.10.21' : 'ffmpeg version fixture');
} else if (tool === 'ffmpeg') {
  process.stdin.pipe(process.stdout);
} else if (args.includes('--dump-single-json')) {
  if (args.at(-1).includes('/search?')) console.log(JSON.stringify({ entries: [
    { id: 'YtFixture01', title: 'Versione scelta' }, { id: 'YtFixture01', title: 'Duplicato' },
    { id: 'invalid-id', title: 'Da escludere' },
  ] }));
  else console.log(JSON.stringify({ id: mode === 'wrong-id' ? 'YtFixture02' : 'YtFixture01', title: 'Versione scelta', artist: 'Artista È', album: 'Album',
    duration: mode === 'truncated' ? 180 : 100 * 1152 / 44100, is_live: mode === 'live',
    thumbnail: mode === 'unsafe-artwork' ? 'https://i.ytimg.com.evil.example/cover.jpg' : 'https://i.ytimg.com/vi/YtFixture01/hqdefault.jpg',
    thumbnails: [{ url: 'https://lh3.googleusercontent.com/fixture-album' }] }));
} else if (mode === 'failure') {
  process.stderr.write('secret-provider-token https://private.example/media'); process.exitCode = 1;
} else if (mode === 'slow') {
  setInterval(() => {}, 1000);
} else if (mode === 'huge') {
  process.stdout.write(Buffer.alloc(200000));
} else process.stdout.write(mp3());
