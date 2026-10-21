import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appApi } from './app-api.mjs';

const root = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const api = appApi();
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer((req, res) => {
  if (req.url.startsWith('/api/')) { req.url = req.url.slice(4); return api(req, res); }
  let path;
  try { path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname)); }
  catch { res.writeHead(400); return res.end('Bad request'); }
  if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403); return res.end('Forbidden'); }
  try { if (!statSync(path).isFile()) path = resolve(root, 'index.html'); }
  catch { path = resolve(root, 'index.html'); }
  const stream = createReadStream(path);
  stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.end('Esegui npm run build prima di avviare il server.'); });
  res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
  stream.pipe(res);
});
server.listen(Number(process.env.PORT) || 3000, '127.0.0.1', () => console.log(`VocalSheet: http://127.0.0.1:${Number(process.env.PORT) || 3000}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => { api.close(); process.exit(0); }));
