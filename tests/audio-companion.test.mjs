import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
      maxFileBytes: 1048576, chunkBytes: 65536, windowReady: true, capabilities: ['file-echo', 'mdx-jobs'],
      maxSourceBytes: 104857600, maxAudioSeconds: 300, maxResultBytes: 33554432 });
    if (url.endsWith('/pairings')) return json({ id: pairId, secret, code: '123456' });
    if (url.endsWith('/claim')) return json({ status: 'linked', token });
    return json({ status: 'revoked' });
  };
  const client = new AudioCompanionClient();
  t.after(async () => { await client.disconnect(); globalThis.fetch = nativeFetch; globalThis.window = nativeWindow; });
  return { client, requests };
}

test('model readiness updates without reconnecting and missing models never read audio', async t => {
  let status = 'missing';
  const { client, requests } = fixture(t, url => {
    if (url.endsWith('/info')) return json({ component: 'vocalsheet-audio', version: '0.4.1', protocol: 1,
      maxFileBytes: 1048576, chunkBytes: 65536, windowReady: true, capabilities: ['file-echo', 'mdx-jobs', 'model-status-v1'],
      maxSourceBytes: 104857600, maxAudioSeconds: 300, maxResultBytes: 33554432, model: { status } });
    if (url.endsWith('/heartbeat')) return json({ status: 'linked', model: { status } });
  });
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  assert.equal(client.state.model.status, 'missing');
  await client.generate({ name: 'fixture.wav', size: 10, slice: () => assert.fail('Do not read audio without a model') });
  assert.match(client.state.message, /Installa modello nel passo 1/);
  assert.ok(!requests.some(request => request.url.endsWith('/jobs')));
  status = 'ready'; await client.refreshModel();
  assert.equal(client.state.model.status, 'ready');
  assert.equal(client.state.message, 'Componente collegato.');
  assert.equal(requests.filter(request => request.url.endsWith('/pairings')).length, 1);
});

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

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const jobId = 'j'.repeat(32);
function jobFixture(t, handler = () => undefined) {
  const content = Buffer.alloc(65539, 33), output = Buffer.alloc(65540, 71);
  const ranges = [], uploads = [];
  const { client, requests } = fixture(t, async (url, options) => {
    const custom = await handler(url, options);
    if (custom) return custom;
    if (url.endsWith('/jobs')) {
      assert.deepEqual(JSON.parse(options.body), { size: content.length, format: 'wav', sha256: sha(content) });
      return json({ id: jobId, chunkBytes: 65536 });
    }
    if (/\/chunks\//.test(url)) {
      uploads.push(options.body.length);
      return json({ received: Number(url.split('/').at(-1)) * 65536 + options.body.length, sha256: sha(options.body) });
    }
    if (url.endsWith('/start')) return json({ phase: 'prepare' });
    if (url.endsWith(`/jobs/${jobId}`) && options.method === 'GET') return json({ id: jobId, phase: 'ready',
      result: { size: output.length, sha256: sha(output), mime: 'audio/mpeg' } });
    if (url.endsWith('/result')) {
      const [, start, end] = options.headers.Range.match(/bytes=(\d+)-(\d+)/).map(Number);
      ranges.push([start, end]); const bytes = output.subarray(start, end + 1);
      return new Response(bytes, { status: 206, headers: { 'Content-Length': String(bytes.length), 'Content-Range': `bytes ${start}-${end}/${output.length}` } });
    }
  });
  const file = { name: 'synthetic.wav', size: content.length, arrayBuffer: () => assert.fail('Intero input in memoria'),
    slice: (start, end) => new Blob([content.subarray(start, end)]) };
  return { client, requests, file, content, output, ranges, uploads };
}

test('temporary preview reads bounded authenticated ranges, aborts late bytes and rejects obsolete resources', async t => {
  let release, hold = false, pendingSignal;
  const fixture = jobFixture(t, (url, options) => {
    if (hold && url.endsWith('/result')) {
      pendingSignal = options.signal;
      return new Promise(resolve => { release = () => resolve(new Response(fixture.output.subarray(0, 65536), {
        status: 206, headers: { 'Content-Length': '65536', 'Content-Range': `bytes 0-65535/${fixture.output.length}` },
      })); });
    }
  });
  const { client, file } = fixture;
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  const preview = client.createPreview();
  await assert.rejects(preview.read(0, 65537), /fuori limite/);
  assert.deepEqual(Buffer.from(await preview.read(0, 65536)), fixture.output.subarray(0, 65536));
  hold = true; const read = preview.read(0, 65536);
  await waitFor(() => release);
  preview.dispose(); assert.equal(pendingSignal.aborted, true);
  release(); await assert.rejects(read, { name: 'AbortError' });
  await assert.rejects(preview.read(0, 1), { name: 'AbortError' });
  assert.equal(client.state.job.phase, 'ready', 'Closing player leaves the job available');
  const second = client.createPreview();
  await client.cancelJob(); assert.equal(second.signal.aborted, true);
  assert.throws(() => client.createPreview(), /non più disponibile/);
});

test('changed source invalidates playback and saving, keeps download and historical identity; logout invalidates resources', async t => {
  const { client, content, output } = jobFixture(t);
  const song = { id: 'song', title: 'Titolo <originale>', artist: 'Autore', audio: { original: {
    id: 'source', name: 'originale.wav', hash: sha(content), duration: 1, size: content.length, mime: 'audio/wav',
  } } };
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generateStored({ audioRange: async (_, start, end) => content.subarray(start, end) }, song);
  await waitFor(() => client.state.job?.phase === 'ready');
  const preview = client.createPreview();
  client.reconcileSongs([song]); assert.equal(preview.signal.aborted, false);
  client.reconcileSongs([{ ...song, audio: {} }]);
  assert.equal(preview.signal.aborted, true); assert.equal(client.state.sourceChanged, true);
  assert.equal(client.state.jobSource.title, song.title);
  await assert.rejects(client.saveGenerated({ request: () => assert.fail('No write after source change') }));
  const chunks = [];
  await client.downloadResult({ write: async bytes => chunks.push(bytes), close: async () => {}, abort: async () => {} });
  assert.deepEqual(Buffer.concat(chunks), output);
  await client.disconnect(); assert.equal(client.state.jobSource, undefined);
});

test('revocation or expiry observed by polling releases a preview and any pending result request', async t => {
  let expired = false;
  const errorBody = JSON.stringify({ error: { code: 'AUTH', message: 'Collegamento revocato o scaduto.' } });
  const { client, file } = jobFixture(t, url => expired && /\/jobs\//.test(url)
    ? new Response(errorBody, { status: 401, headers: { 'Content-Length': String(Buffer.byteLength(errorBody)) } }) : undefined);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  const preview = client.createPreview(); expired = true;
  await waitFor(() => client.state.status === 'disconnected');
  assert.equal(preview.signal.aborted, true);
  assert.match(client.state.message, /revocato o scaduto/);
});

test('a changed source aborts an in-flight result read during save without committing or discarding the ready result', async t => {
  let release, signal;
  const fixture = jobFixture(t, (url, options) => {
    if (url.endsWith('/result')) {
      signal = options.signal;
      return new Promise(resolve => { release = () => resolve(new Response(fixture.output.subarray(0, 65536), {
        status: 206, headers: { 'Content-Length': '65536', 'Content-Range': `bytes 0-65535/${fixture.output.length}` },
      })); });
    }
  });
  const { client, file } = fixture;
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  client.state.jobSource = { songId: 'song', assetId: 'source', hash: 'a'.repeat(64) };
  const save = client.saveGenerated({ request: async path => {
    assert.ok(path.endsWith('/generated'), 'No chunks or commit after invalidation');
    return { id: 'a'.repeat(36), chunkBytes: 65536 };
  } });
  await waitFor(() => release);
  client.reconcileSongs([]); assert.equal(signal.aborted, true);
  release(); await assert.rejects(save, { name: 'AbortError' });
  assert.equal(client.state.saveUncertain, false); assert.equal(client.state.job.phase, 'ready');
});

test('stored source and generated result cross separate APIs in bounded blocks, commit only after result digest', async t => {
  const { client, content, output } = jobFixture(t);
  const sizes = [], calls = [];
  const api = {
    audioRange: async (asset, start, end) => { assert.equal(asset.hash, sha(content)); sizes.push(end - start); return content.subarray(start, end); },
    request: async (path, options) => {
      calls.push({ path, options });
      if (path.endsWith('/generated')) return { id: 'a'.repeat(36), chunkBytes: 65536 };
      if (options.body instanceof Uint8Array) assert.ok(options.body.length <= 65536);
      if (path.endsWith('/commit')) return { workspace: { songs: [] } };
      return {};
    },
  };
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generateStored(api, { id: 'song', audio: { original: { id: 'source', mime: 'audio/wav', size: content.length, duration: 1, hash: sha(content) } } });
  await waitFor(() => client.state.job?.phase === 'ready');
  assert.equal(calls.length, 0, 'No persistence before an explicit save');
  assert.deepEqual(sizes, [65536, 3, 65536, 3]);
  await client.saveGenerated(api);
  assert.deepEqual(Buffer.concat(calls.filter(call => call.options.body instanceof Uint8Array).map(call => call.options.body)), output);
  assert.ok(calls.at(-1).path.endsWith('/commit')); assert.equal(client.state.saved, true);
});

test('generated commit network uncertainty blocks repeat saves while a definitive conflict keeps the result', async t => {
  const { client, file } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  client.state.jobSource = { songId: 'song', assetId: 'source', hash: 'a'.repeat(64) };
  let commits = 0, rejected = true;
  const api = { request: async path => {
    if (path.endsWith('/generated')) return { id: 'a'.repeat(36), chunkBytes: 65536 };
    if (path.endsWith('/commit')) { commits++; throw Object.assign(new Error('fixture'), { rejected, status: rejected ? 412 : undefined }); }
    return {};
  } };
  await assert.rejects(client.saveGenerated(api));
  assert.equal(client.state.saveUncertain, false); assert.equal(client.state.job.phase, 'ready');
  rejected = false;
  await assert.rejects(client.saveGenerated(api)); assert.equal(client.state.saveUncertain, true);
  await assert.rejects(client.saveGenerated(api)); assert.equal(commits, 2);
});

test('cancellation during a generated chunk wait ignores the late response and never sends commit', async t => {
  const { client, file } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  client.state.jobSource = { songId: 'song', assetId: 'source', hash: 'a'.repeat(64) };
  let release, waiting = false, commits = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const api = { request: async (path, options) => {
    if (path.endsWith('/generated')) return { id: 'a'.repeat(36), chunkBytes: 65536 };
    if (options.method === 'PUT') { waiting = true; await gate; }
    if (path.endsWith('/commit')) commits++;
    return {};
  } };
  const save = client.saveGenerated(api); const rejected = assert.rejects(save);
  await waitFor(() => waiting); await client.cancelJob(); release(); await rejected;
  assert.equal(commits, 0); assert.equal(client.state.status, 'linked');
});

test('stored source mismatch and revocation during Range wait cannot create a worker', async t => {
  const { client, content, requests } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generateStored({ audioRange: async () => content }, { id: 'song', audio: { original: { id: 'source', mime: 'audio/wav', size: content.length, duration: 1, hash: 'a'.repeat(64) } } });
  assert.equal(requests.some(request => request.url.endsWith('/jobs')), false);
  assert.equal(client.state.status, 'disconnected');
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  let release, waiting = false;
  const gate = new Promise(resolve => { release = resolve; });
  const run = client.generateStored({ audioRange: async () => { waiting = true; await gate; return content; } },
    { id: 'song', audio: { original: { id: 'source', mime: 'audio/wav', size: content.length, duration: 1, hash: sha(content) } } });
  await waitFor(() => waiting); await client.disconnect(); release(); await run;
  assert.equal(requests.some(request => request.url.endsWith('/jobs')), false);
});

test('MDX source integrity and result download stream in bounded blocks to a writable sink', async t => {
  const { client, file, output, uploads, ranges } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  const blocks = []; let closed = false;
  await client.downloadResult({ write: async bytes => { blocks.push(bytes); }, close: async () => { closed = true; }, abort: async () => assert.fail('Abort inatteso') });
  assert.equal(closed, true); assert.deepEqual(Buffer.concat(blocks), output);
  assert.deepEqual(uploads, [65536, 3]); assert.deepEqual(ranges, [[0, 65535], [65536, 65539]]);
  await client.cancelJob(); assert.equal(client.state.job, null);
});

test('late MDX input read after cancellation cannot use the next link', async t => {
  const { client, file, requests } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const pending = client.generate({ ...file, slice: () => ({ arrayBuffer: () => held }) });
  await client.cancelJob();
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  release(new Uint8Array(3).buffer); await pending;
  assert.equal(requests.some(request => request.url.endsWith('/jobs')), false);
  assert.equal(client.state.status, 'linked');
});

test('late job creation after logout is ignored and cannot start a worker', async t => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const { client, file, requests } = jobFixture(t, url => url.endsWith('/jobs') ? held : undefined);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  const pending = client.generate(file);
  await waitFor(() => requests.some(request => request.url.endsWith('/jobs')));
  await client.disconnect(); release(json({ id: jobId, chunkBytes: 65536 })); await pending;
  assert.equal(client.state.status, 'disconnected');
  assert.equal(requests.some(request => request.options.method === 'PUT'), false);
});

test('corrupt result hash aborts the destination before confirming the file', async t => {
  const { client, file } = jobFixture(t, (url, options) => url.endsWith('/result') && options.headers.Range === 'bytes=0-65535'
    ? new Response(Buffer.alloc(65536), { status: 206, headers: { 'Content-Length': '65536', 'Content-Range': 'bytes 0-65535/65540' } }) : undefined);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  let aborted = false;
  await assert.rejects(client.downloadResult({ write: async () => {}, close: async () => assert.fail('Non confermare byte corrotti'), abort: async () => { aborted = true; } }), /Hash/);
  assert.equal(aborted, true);
});

test('cancellation while the writable sink is pending aborts it and ignores the late write', async t => {
  const { client, file } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  let release, started = false, aborted = false;
  const held = new Promise(resolve => { release = resolve; });
  const pending = assert.rejects(client.downloadResult({ write: async () => { started = true; await held; },
    close: async () => assert.fail('Non confermare un download annullato'), abort: async () => { aborted = true; } }), /cambiato/);
  await waitFor(() => started); await client.cancelJob();
  release(); await pending;
  assert.equal(aborted, true); assert.equal(client.state.status, 'linked');
});

test('a stale save picker cannot write or change the message of a newer job', async t => {
  const { client, file } = jobFixture(t);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  const message = client.state.message; let aborted = false;
  await assert.rejects(client.downloadResult({ write: async () => assert.fail('Selettore superato'),
    close: async () => assert.fail('Selettore superato'), abort: async () => { aborted = true; } }, 'x'.repeat(32)), /non più disponibile/);
  assert.equal(aborted, true); assert.equal(client.state.message, message);
});

test('a late cancellation failure cannot revoke a newer job on the same link', async t => {
  let release;
  const held = new Promise((resolve, reject) => { release = () => reject(new TypeError('late failure')); });
  const { client, file } = jobFixture(t, (url, options) => url.endsWith(`/jobs/${jobId}`) && options.method === 'DELETE' ? held : undefined);
  await client.connect(); await waitFor(() => client.state.status === 'linked');
  await client.generate(file); await waitFor(() => client.state.job?.phase === 'ready');
  const pending = client.cancelJob();
  await client.generate(file);
  release(); await pending;
  await waitFor(() => client.state.job?.phase === 'ready');
  assert.equal(client.state.status, 'job');
});
