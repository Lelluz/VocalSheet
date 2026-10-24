import { readFile } from 'node:fs/promises';
import { zipSync } from 'fflate';

// Explicit allowlist: never include checkout configuration or personal files.
export const extensionFiles = ['manifest.json', 'background.js', 'bridge.js', 'policy.js', 'page-data.js', 'README.md'];

export async function extensionDownload() {
  const entries = await Promise.all(extensionFiles.map(async name => [name,
    await readFile(new URL(`../extension/musixmatch/${name}`, import.meta.url))]));
  const manifest = JSON.parse(entries[0][1].toString('utf8'));
  if (!/^\d+(?:\.\d+){0,3}$/.test(manifest.version)) throw new Error('Versione estensione non valida.');
  return {
    filename: `vocalsheet-musixmatch-${manifest.version}.zip`,
    bytes: zipSync(Object.fromEntries(entries.map(([name, bytes]) => [`vocalsheet-musixmatch/${name}`, bytes]))),
  };
}
