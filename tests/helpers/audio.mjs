// A real PCM tone fixture, playable by Chromium; no external encoder is required.
export function wav(seconds = 1) {
  const samples = Math.round(8000 * seconds); const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write('RIFF'); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24); buffer.writeUInt32LE(16000, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) buffer.writeInt16LE(Math.round(Math.sin(i / 8000 * 440 * 2 * Math.PI) * 500), 44 + i * 2);
  return buffer;
}

// MPEG-1 Layer III silence: zero-length granules, no bit reservoir, 128 kb/s, 44.1 kHz.
export function mp3(frames = 100) {
  const frame = Buffer.alloc(417); frame.set([255, 251, 144, 0]);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}
