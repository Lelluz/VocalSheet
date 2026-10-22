import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GeneratedAudioPreview, PREVIEW_BUFFER_BYTES } from '../src/audio-generated-preview.js';

const waitFor = async predicate => {
  for (let i = 0; i < 300; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.fail('Anteprima non avanzata');
};

function mediaFixture(t, { late = false, corrupt = false } = {}) {
  const originalMedia = globalThis.MediaSource, create = URL.createObjectURL, revoke = URL.revokeObjectURL;
  const bytes = Buffer.alloc(32000 * 150, 7), reads = [], revoked = [], errors = [];
  let release, disposed = 0;
  class BufferSource extends EventTarget {
    start = 0; end = 0; appends = 0;
    get buffered() {
      const { start, end } = this;
      return { length: end > start ? 1 : 0, start: () => start, end: () => end };
    }
    appendBuffer(value) {
      assert.ok(value.byteLength <= 65536); this.end += value.byteLength / 32000; this.appends++;
      assert.ok((this.end - this.start) * 32000 <= PREVIEW_BUFFER_BYTES);
      queueMicrotask(() => this.dispatchEvent(new Event('updateend')));
    }
    remove(_, end) { this.start = end; queueMicrotask(() => this.dispatchEvent(new Event('updateend'))); }
    abort() {}
  }
  globalThis.MediaSource = class extends EventTarget {
    static isTypeSupported(type) { return type === 'audio/mpeg'; }
    readyState = 'open';
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('sourceopen'))); }
    addSourceBuffer(type) { assert.equal(type, 'audio/mpeg'); this.buffer = new BufferSource(); return this.buffer; }
    endOfStream() { this.readyState = 'ended'; }
  };
  URL.createObjectURL = value => { assert.ok(value instanceof MediaSource); return 'blob:media-source'; };
  URL.revokeObjectURL = value => revoked.push(value);
  t.after(() => { globalThis.MediaSource = originalMedia; URL.createObjectURL = create; URL.revokeObjectURL = revoke; });
  const audio = new EventTarget(); audio.currentTime = 0; audio.load = () => {}; audio.play = () => assert.fail('No autoplay');
  const controller = new AbortController();
  const resource = { signal: controller.signal, size: bytes.length, hash: corrupt ? '0'.repeat(64) : createHash('sha256').update(bytes).digest('hex'),
    read: async (start, end) => {
      reads.push([start, end]);
      if (late) await new Promise(resolve => { release = resolve; });
      return bytes.subarray(start, end);
    },
    dispose: () => { disposed++; controller.abort(); },
  };
  const preview = new GeneratedAudioPreview(audio, resource, { onError: error => errors.push(error), onInvalidate: () => audio.invalidated = true });
  t.after(() => preview.dispose());
  return { preview, audio, reads, errors, revoked, controller, release: () => release(), disposed: () => disposed };
}

test('preview backpressure bounds retained media and read size across an entire long result, without autoplay', async t => {
  const { preview, audio, reads, errors, revoked, disposed } = mediaFixture(t);
  await waitFor(() => !preview.busy && preview.offset > 0);
  assert.ok(preview.offset < 1024 * 1024, 'Paused preview does not read the whole result');
  for (let i = 0; i < 30 && preview.media.readyState !== 'ended'; i++) {
    audio.currentTime = Math.max(0, preview.buffer.end - 2);
    audio.dispatchEvent(new Event('timeupdate'));
    await waitFor(() => !preview.busy);
  }
  assert.equal(preview.media.readyState, 'ended');
  assert.equal(preview.offset, preview.resource.size);
  assert.ok(preview.offset - preview.released <= PREVIEW_BUFFER_BYTES);
  assert.ok(preview.buffer.start > 100, 'Already played bytes are evicted');
  assert.ok(reads.every(([start, end]) => end - start <= 65536));
  assert.deepEqual(errors, []);
  preview.dispose(); preview.dispose();
  assert.equal(disposed(), 1); assert.deepEqual(revoked, ['blob:media-source']);
});

test('invalidating a preview during a read releases the media URL and ignores late bytes', async t => {
  const { preview, audio, reads, controller, release, errors, revoked } = mediaFixture(t, { late: true });
  await waitFor(() => reads.length === 1);
  controller.abort(); release(); await waitFor(() => !preview.busy);
  assert.equal(preview.buffer.appends, 0); assert.equal(audio.invalidated, true);
  assert.deepEqual(errors, []); assert.deepEqual(revoked, ['blob:media-source']);
});

test('preview integral hash mismatch stops the resource and exposes an error', async t => {
  const { preview, audio, errors, disposed } = mediaFixture(t, { corrupt: true });
  await waitFor(() => !preview.busy && preview.offset > 0);
  for (let i = 0; i < 30 && !preview.closed; i++) {
    audio.currentTime = preview.buffer.end - 2; audio.dispatchEvent(new Event('timeupdate'));
    await waitFor(() => !preview.busy);
  }
  assert.match(errors[0]?.message, /Hash/); assert.equal(disposed(), 1);
});
