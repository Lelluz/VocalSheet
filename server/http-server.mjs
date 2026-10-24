import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { appApi } from './app-api.mjs';
import { createRequestPolicy } from './request-policy.mjs';

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };

export function createAppServer({ requestPolicy = createRequestPolicy(), api = appApi({ requestPolicy }),
  root = fileURLToPath(new URL('../dist', import.meta.url)) } = {}) {
  root = resolve(root);
  let stopping = false, shutdown;
  const pending = new Set();
  const handle = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.url === '/healthz' && ['GET', 'HEAD'].includes(req.method)) {
      let ready = false;
      try { ready = !stopping && api.ready(); } catch { /* Health responses never expose details. */ }
      res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ ok: ready }));
    }
    requestPolicy.checkHost(req);
    if (req.url.startsWith('/api/')) { req.url = req.url.slice(4); return api(req, res); }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
    let path;
    try { path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname)); }
    catch { res.writeHead(400); return res.end('Richiesta non valida.'); }
    if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403); return res.end('Accesso negato.'); }
    try { if (!statSync(path).isFile()) path = resolve(root, 'index.html'); }
    catch { path = resolve(root, 'index.html'); }
    let size;
    try { size = statSync(path).size; }
    catch { res.writeHead(404); return res.end('Esegui npm run build prima di avviare il server.'); }
    res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream', 'Content-Length': size });
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(path), res);
  };
  const server = createServer((req, res) => {
    const operation = Promise.resolve().then(() => handle(req, res)).catch(error => {
      if (res.destroyed) return;
      if (!res.headersSent) res.writeHead(error.status || 500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: { code: error.status ? error.code : 'SERVER_ERROR', message: error.status ? error.message : 'Richiesta non riuscita.' } }));
    });
    pending.add(operation);
    operation.finally(() => pending.delete(operation));
  });
  return { server,
    close({ graceMs = 25000, abortMs = 5000 } = {}) {
      if (shutdown) return shutdown;
      stopping = true;
      shutdown = (async () => {
        let force, deadline;
        const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        const drained = (async () => { await closed; while (pending.size) await Promise.allSettled([...pending]); })();
        try {
          force = setTimeout(() => server.closeAllConnections(), graceMs);
          await Promise.race([drained, new Promise((resolve, reject) => {
            deadline = setTimeout(() => reject(new Error('Arresto scaduto: richieste ancora attive.')), graceMs + abortMs);
          })]);
          api.close();
        } finally { clearTimeout(force); clearTimeout(deadline); }
      })();
      return shutdown;
    },
  };
}
