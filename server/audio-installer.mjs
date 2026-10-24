import { open } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { fail } from './auth.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const audioInstallerPath = () => process.env.VOCALSHEET_AUDIO_INSTALLER
  ? resolve(root, process.env.VOCALSHEET_AUDIO_INSTALLER)
  : join(process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'VocalSheet') : join(homedir(), '.vocalsheet'), 'downloads', 'VocalSheetAudio-setup.exe');

// Only the server chooses the file; request paths and query parameters cannot.
export async function openAudioInstaller(filename) {
  let file;
  try {
    file = await open(filename, 'r');
    const stat = await file.stat();
    const signature = Buffer.alloc(2);
    await file.read(signature, 0, 2, 0);
    if (!stat.isFile() || stat.size < 2 || signature.toString('ascii') !== 'MZ') throw new Error('Invalid installer');
    return { file, size: stat.size };
  } catch {
    await file?.close();
    throw fail(503, 'AUDIO_INSTALLER_UNAVAILABLE', 'Installer VocalSheet Audio non disponibile. Contatta l’amministratore locale.');
  }
}

export async function streamAudioInstaller(req, res, installer) {
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': 'attachment; filename="VocalSheetAudio-setup.exe"',
    'Content-Length': installer.size,
  });
  if (req.method === 'HEAD') return res.end();
  await pipeline(installer.file.createReadStream({ start: 0, autoClose: false }), res);
}
