// Read just the visible seconds, independently of the player's playback buffer.
export function waveform(api, asset, signal) {
  let index, pcm, pending, decoder;

  async function bytes(start, end, request) {
    const data = new Uint8Array(end - start);
    for (let at = start; at < end; at += 65536) {
      data.set(await api.audioRange(asset, at, Math.min(end, at + 65536), request), at - start);
    }
    return data;
  }

  async function wavInfo() {
    // The server admits only mono/stereo PCM, but metadata may precede the samples.
    let format;
    for (let at = 12; at + 8 <= asset.size;) {
      const chunk = await bytes(at, Math.min(asset.size, at + 24), signal);
      const view = new DataView(chunk.buffer);
      const length = view.getUint32(4, true);
      const id = String.fromCharCode(...chunk.subarray(0, 4));
      if (id === 'fmt ') format = { rate: view.getUint32(12, true), block: view.getUint16(20, true), bits: view.getUint16(22, true) };
      if (id === 'data') return { ...format, start: at + 8, length };
      at += 8 + length + length % 2;
    }
    throw new Error('Dati PCM assenti.');
  }

  return async (from, to, width) => {
    pending?.abort();
    pending = new AbortController();
    const request = AbortSignal.any([signal, pending.signal]);
    const peaks = new Float32Array(width);
    if (asset.mime === 'audio/wav') {
      const { rate, block, bits, start, length } = await (pcm ??= wavInfo());
      const first = Math.floor(from * rate) * block;
      const data = await bytes(start + first, start + Math.min(length, Math.ceil(to * rate) * block), request);
      const samples = bits === 16 ? new Int16Array(data.buffer) : data;
      for (let i = 0; i < samples.length; i++) {
        const x = Math.floor(i * width / samples.length);
        peaks[x] = Math.max(peaks[x], Math.abs(bits === 16 ? samples[i] / 32768 : (samples[i] - 128) / 128));
      }
    } else {
      const { offsets, step } = await (index ??= api.request(`/audio/${encodeURIComponent(asset.id)}/index`,
        { signal, adoptRevision: false }));
      // Include a block of preroll for the MP3 bit reservoir.
      const first = Math.max(0, Math.floor(from / step) - 1);
      const last = Math.min(offsets.length - 1, Math.ceil(to / step));
      const data = await bytes(offsets[first], offsets[last], request);
      decoder ??= new OfflineAudioContext(1, 1, 8000);
      const audio = await decoder.decodeAudioData(data.buffer);
      request.throwIfAborted();
      const skip = Math.round((from - first * step) * audio.sampleRate);
      const count = Math.round((to - from) * audio.sampleRate);
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const samples = audio.getChannelData(channel).subarray(skip, skip + count);
        for (let i = 0; i < samples.length; i++) {
          const x = Math.floor(i * width / count);
          peaks[x] = Math.max(peaks[x], Math.abs(samples[i]));
        }
      }
    }
    return peaks;
  };
}
