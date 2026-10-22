import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioCompanionClient, COMPANION_CHUNK_BYTES, AUDIO_COMPANION_URL } from '../src/audio-companion-client.js';

const pairId = 'p'.repeat(32), transferId = 'f'.repeat(32), secret = 's'.repeat(43), token = 't'.repeat(43);
const json = value => {
  const bytes = Buffer.from(JSON.stringify(value));
  return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } });
};
const waitFor = async predicate => {
  for (let i = 0; i < 150; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 20)); }
  assert.fail('Stato atteso non raggiunto');
};

function fixture(t, handler = () => undefined) {
  const nativeFetch = globalThis.fetch, nativeWindow = globalThis.window;
  globalThis.window = { location: { origin: 'http://127.0.0.1:5173' } };
  const requests = [];
  globalThis.fetch = async (url, options) => {
    assert.ok(url.startsWith(AUDIO_COMPANION_URL + '/v1/'));
    assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer'); assert.equal(options.cache, 'no-store');
    assert.ok(!Object.keys(options.headers).some(key => /cookie|csrf/i.test(key)));
    requests.push({ url, options });
    const custom = await handler(url, options);
    if (custom) return custom;
    if (url.endsWith('/info')) return json({ component: 'vocalsheet-audio', version: '0.2.0', protocol: 1,
      maxFileBytes: 1048576, chunkBytes: 65536, windowReady: true, capabilities: ['file-echo'] });
    if (url.endsWith('/pairings')) return json({ id: pairId, secret, code: '123456' });
    if (url.endsWith('/claim')) return json({ status: 'linked', token });
    return json({ status: 'revoked' });
  };
  const client = new AudioCompanionClient();
  t.after(async () => { await client.disconnect(); globalThis.fetch = nativeFetch; globalThis.window = nativeWindow; });
  return { client, requests };
}

test('dedicated client keeps credentials private and bounds upload/download reads', async t => {
  const content = Buffer.alloc(65539, 71);
  const ranges = [], uploads = [], slices = [];
  const { client } = fixture(t, (url, options) => {
    if (url.endsWith('/transfers')) return json({ id: transferId, chunkBytes: 65536 });
    if (options.method === 'PUT') { uploads.push(options.body.length); return json({ received: content.length }); }
    if (url.endsWith('/complete')) return json({ size: content.length, sha256: 'a'.repeat(64) });
    if (options.headers.Range) {
      const [, start, end] = options.headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number);
      ranges.push([start, end]); const bytes = content.subarray(start, end + 1);
      return new Response(bytes, { status: 206, headers: { 'Content-Length': String(bytes.length), 'Content-Range': `bytes ${start}-${end}/${content.length}` } });
    }
  });
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  assert.ok(!JSON.stringify(client).includes(token)); assert.ok(!JSON.stringify(client.state).includes(secret));
  await client.testFile({ size: content.length,
    arrayBuffer: () => assert.fail('Non leggere il file intero'),
    slice: (start, end) => { slices.push(end - start); return new Blob([content.subarray(start, end)]); },
  });
  assert.match(client.state.message, /byte restituiti identici/);
  assert.deepEqual(uploads, [65536, 3]); assert.deepEqual(ranges, [[0, 65535], [65536, 65538]]);
  assert.ok(slices.every(size => size <= COMPANION_CHUNK_BYTES));
});

test('late file reads after disconnect cannot send bytes using a new link', async t => {
  const { client, requests } = fixture(t, url => url.endsWith('/transfers') ? json({ id: transferId, chunkBytes: 65536 }) : undefined);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const transfer = client.testFile({ size: 3, slice: () => ({ arrayBuffer: () => held }) });
  await waitFor(() => requests.some(request => request.url.endsWith('/transfers')));
  await client.disconnect();
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  release(new Uint8Array([1, 2, 3]).buffer); await transfer;
  assert.equal(requests.filter(request => request.options.method === 'PUT').length, 0);
  assert.equal(client.state.status, 'linked');
});

test('cancelled pairing ignores a late response and never claims a token', async t => {
  let release;
  const response = new Promise(resolve => { release = resolve; });
  const { client, requests } = fixture(t, url => url.endsWith('/pairings') ? response : undefined);
  const connect = client.connect();
  await waitFor(() => requests.some(request => request.url.endsWith('/pairings')));
  await client.disconnect();
  release(json({ id: pairId, secret, code: '123456' })); await connect;
  assert.equal(client.state.status, 'disconnected');
  assert.equal(requests.some(request => request.url.endsWith('/claim')), false);
});

test('oversized component responses are stopped before allocation or pairing', async t => {
  const { client, requests } = fixture(t, () => new Response('x', { headers: { 'Content-Length': '100000000' } }));
  await client.connect();
  assert.equal(client.state.status, 'disconnected'); assert.match(client.state.message, /fuori limite/);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.signal.aborted, true, 'Interrompe anche il corpo HTTP non letto');
});

test('protocol mismatch and transport failures remain distinct from a linked component', async t => {
  const { client } = fixture(t, () => json({ protocol: 99 }));
  await client.connect(); assert.match(client.state.message, /incompatibile/);
  globalThis.fetch = async () => { throw new TypeError('Network access denied'); };
  await client.connect(); assert.match(client.state.message, /accesso locale negato/);
});
