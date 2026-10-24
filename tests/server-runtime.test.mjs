import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { request as httpRequest } from 'node:http';
import { createRequestPolicy } from '../server/request-policy.mjs';
import { checkOrigin } from '../server/auth.mjs';
import { createAppServer } from '../server/http-server.mjs';
import { testBackend, apiSession } from './helpers/database.mjs';

const origin = 'https://quality.example.test';
const policy = settings => createRequestPolicy({ VOCALSHEET_PUBLIC_ORIGIN: origin, VOCALSHEET_SECURE_COOKIE: '1', ...settings });
const request = (peer, forwarded, headers = {}) => ({ socket: { remoteAddress: peer }, headers: { host: 'quality.example.test', origin, 'x-forwarded-for': forwarded, ...headers } });
// Native HTTP permits explicit Host, which Node's fetch intentionally replaces.
const nativeFetch = (url, options = {}) => new Promise((resolve, reject) => {
  const req = httpRequest(url, options, res => {
    const chunks = [];
    res.on('data', chunk => chunks.push(chunk));
    res.on('end', () => resolve(new Response(options.method === 'HEAD' ? null : Buffer.concat(chunks), { status: res.statusCode, headers: res.headers })));
    res.on('error', reject);
  });
  req.on('error', reject); req.end(options.body);
});

test('public origin configuration rejects ambiguous URLs and mismatched HTTPS cookies', () => {
  for (const value of ['https://quality.example.test/', 'https://quality.example.test/path', 'https://user@quality.example.test',
    'https://*.example.test', 'https://quality.example.test?x', 'https://quality.example.test#x', 'file:///tmp/test', 'invalid']) {
    assert.throws(() => policy({ VOCALSHEET_PUBLIC_ORIGIN: value }));
  }
  assert.throws(() => policy({ VOCALSHEET_SECURE_COOKIE: '0' }));
  assert.throws(() => policy({ VOCALSHEET_PUBLIC_ORIGIN: 'http://quality.example.test' }));
  for (const value of ['*', 'localhost', '10.0.0.0/0', '10.0.0.0/33', '10.0.0.0/', '::/129', '127.0.0.1/8/extra']) {
    assert.throws(() => policy({ VOCALSHEET_TRUSTED_PROXIES: value }));
  }
});

test('exact Host and Origin ignore spoofed forwarding headers and retain local CSRF behavior', () => {
  const p = policy();
  const valid = request('127.0.0.1');
  p.checkHost(valid); checkOrigin(valid, p.publicOrigin);
  assert.throws(() => p.checkHost(request('127.0.0.1', '', { host: 'evil.test', 'x-forwarded-host': 'quality.example.test' })), { code: 'HOST_INVALID' });
  for (const headers of [{ origin: 'https://evil.test' }, { origin: undefined }, { 'sec-fetch-site': 'cross-site' }]) {
    assert.throws(() => checkOrigin(request('127.0.0.1', '', headers), p.publicOrigin), { code: 'ORIGIN_INVALID' });
  }
  checkOrigin(request('127.0.0.1', '', { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }));
});

test('only explicitly trusted TCP peers can supply one canonical client IP', () => {
  const p = policy({ VOCALSHEET_TRUSTED_PROXIES: '172.30.83.0/29,::1' });
  assert.equal(p.clientAddress(request('198.51.100.2', '203.0.113.10')), '198.51.100.2');
  assert.equal(p.clientAddress(request('::ffff:172.30.83.2', '203.0.113.10')), '203.0.113.10');
  assert.equal(p.clientAddress(request('::1', '2001:0db8:0000::1')), '2001:db8::1');
  assert.equal(p.clientAddress(request('::1', '::ffff:192.0.2.1')), '192.0.2.1');
  for (const value of [undefined, '203.0.113.10, 192.0.2.2', '192.0.2.2:1234', 'unknown', ['192.0.2.1', '192.0.2.2']]) {
    assert.equal(p.clientAddress(request('172.30.83.2', value)), '172.30.83.2');
  }
  assert.equal(createRequestPolicy({}).clientAddress(request('127.0.0.1', '192.0.2.1')), '127.0.0.1');
});

test('API login limits follow the trusted client and cannot be bypassed by untrusted headers', async t => {
  for (const trusted of [false, true]) {
    const backend = await testBackend({ requestPolicy: policy({ VOCALSHEET_TRUSTED_PROXIES: trusted ? '127.0.0.1' : '' }) });
    t.after(() => backend.close());
    const client = apiSession(backend.origin, nativeFetch);
    const headers = { Host: 'quality.example.test', Origin: origin, 'X-Forwarded-For': '192.0.2.1' };
    assert.equal((await client.request('/workspace', { headers: { ...headers, Host: 'evil.test' } })).data.error.code, 'HOST_INVALID');
    assert.equal((await client.request('/auth/login', { method: 'POST', body: {}, headers: { ...headers, Origin: 'https://evil.test' } })).data.error.code, 'ORIGIN_INVALID');
    for (let i = 0; i < 31; i++) {
      const response = await client.request('/auth/login', { method: 'POST', body: { email: `test${i}@example.test`, password: null },
        headers: { ...headers, 'X-Forwarded-For': trusted ? '192.0.2.1' : `192.0.2.${i + 1}` } });
      assert.equal(response.status, i === 30 ? 429 : 401);
    }
    const other = await client.request('/auth/login', { method: 'POST', body: { email: 'other@example.test', password: null },
      headers: { ...headers, 'X-Forwarded-For': '192.0.2.99' } });
    assert.equal(other.status, trusted ? 401 : 429);
  }
});

test('production HTTP server serves static files, protects Host, checks health and keeps API CSRF', async t => {
  const backend = await testBackend({ requestPolicy: policy() });
  const root = mkdtempSync(join(tmpdir(), 'vocalsheet-http-'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>Prova</title>');
  const app = createAppServer({ api: backend.handler, requestPolicy: policy(), root });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await app.close(); await backend.close();
    assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
    rmSync(root, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const health = await fetch(base + '/healthz');
  assert.equal(health.status, 200); assert.deepEqual(await health.json(), { ok: true });
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(base + '/healthz', { method: 'HEAD' })).status, 200);
  assert.equal((await fetch(base + '/')).status, 403);
  const home = await nativeFetch(base + '/', { headers: { Host: 'quality.example.test' } });
  assert.equal(home.status, 200); assert.match(await home.text(), /Prova/);
  const client = apiSession(base, nativeFetch);
  const headers = { Host: 'quality.example.test', Origin: origin };
  const login = await client.request('/auth/login', { method: 'POST', headers, body: { email: 'admin@example.test', password: 'Password di prova 2026!' } });
  assert.equal(login.status, 200);
  assert.equal((await client.request('/workspace', { headers })).status, 200);
  assert.equal((await client.request('/setlists', { method: 'POST', headers: { ...headers, 'X-CSRF-Token': '' }, body: { id: 'one', name: 'Prova' } })).status, 403);
  assert.equal((await client.request('/setlists', { method: 'POST', headers, body: { id: 'one', name: 'Prova' } })).status, 200);
});

test('shutdown waits for asynchronous work even after the client disconnects, and closes once', async () => {
  let release, entered, closed = 0, committed = false;
  const started = new Promise(resolve => { entered = resolve; });
  const waiting = new Promise(resolve => { release = resolve; });
  const api = async () => { entered(); await waiting; assert.equal(closed, 0); committed = true; };
  api.ready = () => true; api.close = () => { closed++; };
  const app = createAppServer({ api });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const controller = new AbortController();
  const response = fetch(`http://127.0.0.1:${app.server.address().port}/api/wait`, { signal: controller.signal }).catch(() => {});
  await started; controller.abort(); await response;
  const closing = app.close({ graceMs: 10, abortMs: 2000 });
  assert.equal(app.close(), closing);
  assert.equal(closed, 0); release();
  await closing; assert.equal(committed, true); assert.equal(closed, 1);
});

test('health failure is generic and an unresponsive shutdown never closes a live API', async () => {
  let release, entered, closed = false;
  const started = new Promise(resolve => { entered = resolve; });
  const api = () => { entered(); return new Promise(resolve => { release = resolve; }); };
  api.ready = () => { throw new Error('Private database path'); }; api.close = () => { closed = true; };
  const app = createAppServer({ api });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const health = await fetch(base + '/healthz');
  assert.equal(health.status, 503); assert.deepEqual(await health.json(), { ok: false });
  const response = fetch(base + '/api/wait').catch(() => {});
  await started;
  await assert.rejects(app.close({ graceMs: 10, abortMs: 10 }), /Arresto scaduto/);
  assert.equal(closed, false); release(); await response;
});
