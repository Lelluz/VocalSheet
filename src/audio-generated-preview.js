import { Sha256 } from './sha256.js';

const CHUNK = 65536;
export const PREVIEW_BUFFER_BYTES = 1024 * 1024;

// Solo MP3 dal lavoro corrente. Nessun Blob audio, URL remoto o token nel media src.
// Il SourceBuffer conserva una finestra mobile; nessuna coda di blocchi JavaScript.
export class GeneratedAudioPreview {
  static supported() { return Boolean(globalThis.MediaSource?.isTypeSupported('audio/mpeg')); }

  constructor(audio, resource, { onError, onInvalidate, onProgress } = {}) {
    this.audio = audio; this.resource = resource; this.onError = onError; this.onProgress = onProgress;
    this.offset = 0; this.released = 0; this.segments = []; this.hash = new Sha256();
    this.media = new MediaSource(); this.url = URL.createObjectURL(this.media);
    this.abort = new AbortController();
    const signal = this.abort.signal;
    resource.signal.addEventListener('abort', () => { this.dispose(); onInvalidate?.(); }, { once: true, signal });
    this.media.addEventListener('sourceopen', () => {
      if (this.closed) return;
      try {
        this.buffer = this.media.addSourceBuffer('audio/mpeg');
        this.buffer.mode = 'sequence';
        void this.pump();
      } catch (error) { this.dispose(); this.onError?.(error); }
    }, { once: true, signal });
    for (const event of ['timeupdate', 'playing', 'seeking']) audio.addEventListener(event, () => { void this.pump(); }, { signal });
    audio.src = this.url; audio.load();
  }

  change(operation) {
    return new Promise((resolve, reject) => {
      const done = () => { clean(); resolve(); };
      const fail = () => { clean(); reject(new Error('Anteprima MP3 non decodificabile. Puoi scaricare la base.')); };
      const abort = () => { clean(); reject(new DOMException('Anteprima chiusa.', 'AbortError')); };
      const clean = () => {
        this.buffer.removeEventListener('updateend', done); this.buffer.removeEventListener('error', fail);
        this.abort.signal.removeEventListener('abort', abort);
      };
      this.buffer.addEventListener('updateend', done, { once: true });
      this.buffer.addEventListener('error', fail, { once: true });
      this.abort.signal.addEventListener('abort', abort, { once: true });
      try { operation(); } catch (error) { clean(); reject(error); }
    });
  }

  async pump() {
    if (this.closed || this.busy || !this.buffer || this.media.readyState !== 'open') return;
    this.busy = true;
    try {
      while (!this.closed) {
        const cut = Math.max(0, this.audio.currentTime - 10);
        if (this.buffer.buffered.length && this.buffer.buffered.start(0) < cut) {
          await this.change(() => this.buffer.remove(0, cut));
          while (this.segments.length && this.segments[0].end <= cut) this.released = this.segments.shift().offset;
        }
        if (this.closed) return;
        this.onProgress?.();
        if (this.offset === this.resource.size) {
          if (this.hash.hex() !== this.resource.hash) throw new Error('Hash della base non corrispondente. Anteprima interrotta.');
          this.media.endOfStream(); return;
        }
        const ranges = this.buffer.buffered;
        if (ranges.length && ranges.end(ranges.length - 1) - this.audio.currentTime >= 20) return;
        // Anche un MP3 malformato senza timestamp non può riempire il SourceBuffer.
        const end = Math.min(this.offset + CHUNK, this.resource.size);
        if (end - this.released > PREVIEW_BUFFER_BYTES) {
          if (!ranges.length) throw new Error('Anteprima senza intervalli audio validi. Puoi scaricare la base.');
          return;
        }
        const bytes = await this.resource.read(this.offset, end);
        if (this.closed) return;
        this.hash.update(bytes);
        await this.change(() => this.buffer.appendBuffer(bytes));
        if (this.closed) return;
        this.offset = end;
        const buffered = this.buffer.buffered;
        this.segments.push({ offset: end, end: buffered.length ? buffered.end(buffered.length - 1) : 0 });
      }
    } catch (error) {
      if (!this.closed) { this.dispose(); this.onError?.(error); }
    } finally { this.busy = false; }
  }

  dispose() {
    if (this.closed) return;
    this.closed = true; this.abort.abort();
    if (this.media.readyState === 'open') { try { this.buffer?.abort(); } catch {} }
    this.resource.dispose(); this.segments = []; this.hash = null;
    URL.revokeObjectURL(this.url);
  }
}
