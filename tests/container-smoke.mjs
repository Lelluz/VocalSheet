// Explicit opt-in Linux container rehearsal: node tests/container-smoke.mjs
// Builds no images and touches only its own Compose projects, volumes and temp files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { wav } from './helpers/audio.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = mkdtempSync(join(tmpdir(), 'vocalsheet-container-'));
const project = `vocalsheet-cloud-smoke-${randomUUID().slice(0, 8)}`;
const restoredProject = project + '-restore';
const image = process.env.VOCALSHEET_TEST_IMAGE || 'vocalsheet:cloud-local';
const environment = join(directory, 'container.env');
const override = join(directory, 'backups.json');
const backupDirectory = join(directory, 'backups');
mkdirSync(backupDirectory);
writeFileSync(environment, `VOCALSHEET_IMAGE=${image}\nVOCALSHEET_PUBLIC_ORIGIN=https://localhost\nVOCALSHEET_PROXY_BIND=127.0.0.1\nVOCALSHEET_PROXY_SUBNET=172.30.83.0/29\n`);
writeFileSync(override, JSON.stringify({ services: { app: { volumes: [`${backupDirectory.replaceAll('\\', '/')}:/backups`] } } }));

function docker(args, input) {
  return execFileSync('docker', args, { cwd: root, encoding: 'utf8', input, timeout: 180000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}
function compose(name, https, args, input) {
  return docker(['compose', '--env-file', environment, '-p', name, '-f', 'compose.yaml',
    ...(https ? ['-f', 'compose.https.yaml'] : []), '-f', override, ...args], input);
}
async function portFree(port) {
  const probe = createServer();
  try {
    await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(port, '127.0.0.1', resolve); });
    await new Promise(resolve => probe.close(resolve));
  } catch { throw new Error(`Porta ${port} occupata o non disponibile. Verifica il processo; nessuna porta viene cambiata.`); }
}
function client(origin) {
  const state = { cookie: '', csrf: '', etag: '' };
  return {
    async request(path, { method = 'GET', json, body, headers = {}, digest = false } = {}) {
      const data = json === undefined ? body : Buffer.from(JSON.stringify(json));
      return new Promise((resolve, reject) => {
        const url = new URL(path, origin);
        assert.ok(['http://127.0.0.1:3000', 'https://localhost'].includes(url.origin));
        const req = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
          method, agent: false, ...(url.protocol === 'https:' ? { rejectUnauthorized: false } : {}),
          headers: { Cookie: state.cookie, Origin: origin, 'X-CSRF-Token': state.csrf, 'If-Match': state.etag,
            ...(json === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        }, res => {
          const chunks = [], hash = createHash('sha256'); let size = 0, first;
          res.on('data', chunk => { size += chunk.length; first ||= chunk.subarray(0, 8); if (digest) hash.update(chunk); else chunks.push(chunk); });
          res.on('error', reject);
          res.on('end', () => {
            if (res.headers['set-cookie']) state.cookie = res.headers['set-cookie'][0].split(';')[0];
            if (res.headers.etag) state.etag = res.headers.etag;
            const bytes = digest ? null : Buffer.concat(chunks);
            const result = !digest && res.headers['content-type']?.includes('application/json') ? JSON.parse(bytes.toString()) : null;
            if (result?.csrf) state.csrf = result.csrf;
            resolve({ status: res.statusCode, headers: res.headers, data: result, bytes, size, first, hash: digest ? hash.digest('hex') : null });
          });
        });
        req.setTimeout(120000, () => req.destroy(new Error('Timeout della prova container.')));
        req.on('error', error => reject(new Error(`${method} ${url}: ${error.message}`, { cause: error })));
        if (data instanceof Readable) data.on('error', error => req.destroy(error)).pipe(req);
        else req.end(data);
      });
    },
    async login() {
      const response = await this.request('/api/auth/login', { method: 'POST', json: { email: 'admin@example.test', password: 'Password di prova 2026!' } });
      assert.equal(response.status, 200); return response;
    },
  };
}

let started = false;
try {
  for (const port of [3000, 80, 443]) await portFree(port);
  // Refuse a collision instead of silently changing the network of the rehearsal.
  const networks = docker(['network', 'ls', '-q']).split(/\s+/).filter(Boolean);
  if (networks.length) {
    const { BlockList } = await import('node:net');
    const target = new BlockList(); target.addSubnet('172.30.83.0', 29);
    for (const network of JSON.parse(docker(['network', 'inspect', ...networks]))) {
      for (const config of network.IPAM?.Config || []) {
        if (!config.Subnet || config.Subnet.includes(':')) continue;
        const [address, prefix] = config.Subnet.split('/'); const existing = new BlockList(); existing.addSubnet(address, Number(prefix));
        assert.ok(!target.check(address) && !existing.check('172.30.83.0'), `Subnet di prova già usata da ${network.Name}.`);
      }
    }
  }
  started = true;
  console.log('Avvio del progetto Compose temporaneo in HTTP locale.');
  compose(project, false, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '90']);
  compose(project, false, ['exec', '-T', 'app', 'node', '--input-type=module'], `
    import assert from 'node:assert/strict';
    import { existsSync } from 'node:fs';
    import { openDatabase } from './server/db.mjs';
    import { createUser, hashPassword } from './server/auth.mjs';
    assert.equal(process.getuid(), 1000);
    for (const path of ['.env', '.git', 'companion', 'tests', 'node_modules/vite', 'node_modules/jsdom']) assert.equal(existsSync(path), false, path);
    const db = openDatabase();
    assert.equal(db.prepare('SELECT count(*) FROM users').pluck().get(), 0);
    assert.equal(db.prepare('SELECT count(*) FROM songs').pluck().get(), 0);
    createUser(db, { email: 'admin@example.test', name: 'Prova container', role: 'admin', mustChange: false, passwordHash: await hashPassword('Password di prova 2026!') });
    db.close();
  `);
  const local = client('http://127.0.0.1:3000');
  assert.equal((await local.request('/healthz')).status, 200);
  assert.equal((await local.request('/')).status, 200);
  await local.login();
  let workspace = await local.request('/api/workspace'); assert.deepEqual(workspace.data.workspace.songs, []);
  assert.equal((await local.request('/api/songs', { method: 'POST', json: { id: 'fixture', title: 'Prova container', artist: 'Sintetico', lyrics: 'Prima riga\nSeconda riga' } })).status, 200);
  assert.equal((await local.request('/api/songs/fixture/audio/original', { method: 'PUT', body: wav(), headers: { 'Content-Type': 'audio/wav' } })).status, 200);
  compose(project, false, ['up', '-d', '--no-build', '--force-recreate', '--wait', '--wait-timeout', '90']);
  workspace = await local.request('/api/workspace'); assert.equal(workspace.data.workspace.songs[0].audio.original.size, wav().length);
  console.log('OK: Linux non-root, installazione vuota, login, upload e persistenza dopo ricreazione.');

  compose(project, false, ['down']); // Keep only this rehearsal's workspace volume.
  compose(project, true, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '90']);
  const secure = client('https://localhost');
  let ready = false;
  for (let i = 0; i < 30; i++) {
    try { ready = (await secure.request('/healthz')).status === 200; } catch { /* Local Caddy certificate startup. */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal(ready, true);
  const appId = compose(project, true, ['ps', '-q', 'app']);
  const info = JSON.parse(docker(['inspect', appId]))[0];
  assert.ok(!Object.values(info.HostConfig.PortBindings || {}).some(Boolean));
  assert.equal(info.Config.User, 'node'); assert.equal(info.HostConfig.ReadonlyRootfs, true);
  const login = await secure.login();
  assert.match(login.headers['set-cookie'][0], /; Secure/);
  // The successful login already counted once for this TCP client. Spoofed
  // forwarding headers must not create new client buckets through the edge.
  for (let i = 0; i < 30; i++) {
    const denied = await secure.request('/api/auth/login', { method: 'POST', json: { email: `missing${i}@example.test`, password: null },
      headers: { 'X-Forwarded-For': `192.0.2.${i + 1}`, 'X-Real-IP': `192.0.2.${i + 1}`, Forwarded: `for=192.0.2.${i + 1}` } });
    assert.equal(denied.status, i === 29 ? 429 : 401);
  }
  workspace = await secure.request('/api/workspace'); assert.equal(workspace.status, 200);
  assert.equal((await secure.request('/api/settings', { method: 'PATCH', json: { settings: { theme: 'dark' } }, headers: { 'X-CSRF-Token': '' } })).status, 403);
  assert.equal((await secure.request('/api/settings', { method: 'PATCH', json: { settings: { theme: 'dark' } }, headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await secure.request('/api/settings', { method: 'PATCH', json: { settings: { theme: 'dark' } } })).status, 200);
  assert.equal((await secure.request('/api/settings', { method: 'PATCH', json: { settings: { theme: 'light' } }, headers: { 'If-Match': '"0"' } })).status, 412);
  // Upload exactly the default 100 MiB limit, generated and sent in 64 KiB blocks.
  const size = 100 * 1024 ** 2, header = wav().subarray(0, 44);
  header.writeUInt32LE(size - 8, 4); header.writeUInt32LE(size - 44, 40);
  const expectedHash = createHash('sha256');
  const source = Readable.from((async function* () {
    expectedHash.update(header); yield header;
    const block = Buffer.alloc(65536);
    for (let remaining = size - 44; remaining > 0; remaining -= block.length) {
      const part = block.subarray(0, Math.min(remaining, block.length)); expectedHash.update(part); yield part;
    }
  })());
  const uploaded = await secure.request('/api/songs/fixture/audio/original', { method: 'PUT', body: source,
    headers: { 'Content-Type': 'audio/wav', 'Content-Length': size, 'X-File-Name': 'fixture-100MiB.wav' } });
  assert.equal(uploaded.status, 200);
  const fixtureHash = expectedHash.digest('hex');
  const asset = uploaded.data.workspace.songs[0].audio.original;
  assert.equal(asset.size, size);
  const range = await secure.request(`/api/audio/${asset.id}`, { headers: { Range: 'bytes=0-43' } });
  assert.equal(range.status, 206); assert.deepEqual(range.bytes, header); assert.equal(range.headers['cache-control'], 'no-store');
  const archive = await secure.request('/api/backup/archive', { digest: true });
  assert.equal(archive.status, 200); assert.ok(archive.size > size); assert.equal(archive.headers['cache-control'], 'no-store');
  const extension = await secure.request('/api/extensions/musixmatch/download');
  assert.equal(extension.status, 200); assert.equal(extension.bytes.readUInt16LE(), 0x4b50);
  assert.equal((await client('https://localhost').request(`/api/audio/${asset.id}`)).status, 401);
  console.log('OK: HTTPS locale Caddy, cookie Secure, limite login anti-spoofing, CSRF, conflitto, upload 100 MiB, Range, archivio e ZIP estensione.');

  compose(project, true, ['exec', '-T', 'app', 'node', 'server/cli.mjs', 'db:backup', '/backups/installation.sqlite']);
  compose(restoredProject, false, ['run', '--rm', '--no-deps', 'app', 'node', 'server/cli.mjs', 'db:restore', '/backups/installation.sqlite']);
  compose(restoredProject, false, ['up', '-d', '--no-build', '--wait', '--wait-timeout', '90']);
  const restored = client('http://127.0.0.1:3000'); await restored.login();
  workspace = await restored.request('/api/workspace');
  assert.equal(workspace.data.workspace.settings.theme, 'dark');
  assert.equal(workspace.data.workspace.songs[0].audio.original.id, asset.id);
  const audio = await restored.request(`/api/audio/${asset.id}`, { digest: true });
  assert.equal(audio.status, 200); assert.equal(audio.size, size); assert.equal(audio.hash, fixtureHash);
  compose(restoredProject, false, ['stop', '--timeout', '35']);
  const stopped = JSON.parse(docker(['inspect', compose(restoredProject, false, ['ps', '-aq', 'app'])]))[0];
  assert.equal(stopped.State.ExitCode, 0);
  console.log('OK: snapshot DB/media, ripristino su volume vuoto, hash integrale audio e SIGTERM ordinato.');
} catch (error) {
  if (started) {
    console.error(compose(project, true, ['logs', '--no-color', '--tail', '30']));
    if (error.stderr) console.error(error.stderr.toString());
  }
  throw error;
} finally {
  const cleanupErrors = [];
  if (started) {
    for (const [name, https] of [[project, true], [project, false], [restoredProject, false]]) {
      try { compose(name, https, ['down', '--volumes', '--remove-orphans']); }
      catch (error) { cleanupErrors.push(error); }
    }
  }
  assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep) && basename(directory).startsWith('vocalsheet-container-'));
  rmSync(directory, { recursive: true, force: true });
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, 'Pulizia Compose incompleta: controlla i progetti di collaudo indicati.');
}
