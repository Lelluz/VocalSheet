// Native MP3 seeking can estimate byte positions from the initial bitrate.
// Feed the persistent audio element complete frames on the file's own timeline.
export class IndexedMp3 {
  static supported() { return Boolean(globalThis.MediaSource?.isTypeSupported('audio/mpeg')); }

  constructor(audio, asset, api, onError) {
    this.audio = audio; this.asset = asset; this.api = api; this.onError = onError;
    this.controller = new AbortController();
    const { signal } = this.controller;
    this.media = new MediaSource();
    this.url = URL.createObjectURL(this.media);
    this.media.addEventListener('sourceopen', async () => {
      try {
        const index = await api.request(`/audio/${encodeURIComponent(asset.id)}/index`, { signal, adoptRevision: false });
        if (signal.aborted) return;
        this.index = index;
        this.buffer = this.media.addSourceBuffer('audio/mpeg');
        this.buffer.mode = 'sequence';
        this.buffer.addEventListener('updateend', () => this.pump(), { signal });
        this.media.duration = asset.duration;
        this.pump();
      } catch { if (!signal.aborted) onError(); }
    }, { once: true, signal });
    for (const event of ['timeupdate', 'seeking', 'waiting', 'playing']) {
      audio.addEventListener(event, () => this.pump(), { signal });
    }
    audio.src = this.url;
  }

  async pump() {
    const { signal } = this.controller;
    const { buffer, media, audio } = this;
    if (signal.aborted || this.reading || !buffer || buffer.updating || media.readyState === 'closed') return;
    try {
      const { offsets, step } = this.index;
      const time = audio.currentTime;
      const ranges = buffer.buffered;
      if (ranges.length) {
        const start = ranges.start(0), end = ranges.end(ranges.length - 1);
        // At high bitrates the first Range may contain only the preroll.
        // Append the next block rather than repeatedly restarting the same seek.
        if (time < start || time > end + 1 + step) {
          // Reopen even an ended MediaSource when jumping back from the last block.
          buffer.remove(0, Infinity);
          return;
        }
        if (this.next === offsets.length - 1) {
          if (media.readyState === 'open') media.endOfStream();
          return;
        }
        if (time - start > 12) { buffer.remove(0, time - 8); return; }
        if (end - time >= 16) return;
      } else {
        // Include preceding frames for the Layer III bit reservoir and decoder warm-up.
        this.next = Math.max(0, Math.floor((time - 1) / step));
        buffer.timestampOffset = this.next * step;
      }

      const start = offsets[this.next];
      let end = this.next + 1;
      while (end + 1 < offsets.length && offsets[end + 1] - start <= 65536 && (end - this.next) * step < 5) end++;
      this.reading = true;
      const bytes = await this.api.audioRange(this.asset, start, offsets[end], signal);
      if (signal.aborted) return;
      this.next = end;
      buffer.appendBuffer(bytes);
    } catch {
      if (!signal.aborted) this.onError();
    } finally { this.reading = false; }
  }

  dispose() {
    this.controller.abort();
    if (this.media.readyState === 'open' && this.buffer?.updating) this.buffer.abort();
    URL.revokeObjectURL(this.url);
  }
}
