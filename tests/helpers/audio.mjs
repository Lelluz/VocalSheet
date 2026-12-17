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

// 9456 frames without a seek table. Initial bitrate suggests 4:38 instead of 4:07.
export function vbrWithCues() {
  const high = Buffer.alloc(522); high.set([255, 251, 160, 0]);
  const tail = mp3(2556);
  // Two independent 128 kb/s sine frames (libmp3lame, 44.1 kHz, reservoir off).
  // Repeat whole cycles around 3:05 and 4:00 without requiring an encoder in CI.
  const tone = (second, data) => {
    const frame = Buffer.alloc(417);
    frame.write(data, 'base64');
    const start = Math.floor((second - 0.5) * 44100 / 1152) - 6900;
    tail.fill(frame, start * 417, (start + 96) * 417);
  };
  tone(185, '//uQZAAP8ahkwILgUqAAAA0gAAABBqGTAguBSoAAADSAAAAE/hHqOBhKgEQY4GEFuo7//lP/+I3//D0Pv/9BT//gwW//1HP/8XF//8RnV//yop//1b//KCj+Eeo4GEqARBjgYQW6jv/+U//4jf/8PQ+//0FP/+DBb//Uc//xcX//xGdX//Kin//Vv/8oKExB');
  tone(240, '//uQZAAP8WVowILgVDAAAA0gAAABBZWjAguBUMAAADSAAAAE//4R6KQYfe4RBuQYIicoHP//9f+IzX////9G/////D0Ev////yr///r/0oCX//CPRSDD73CINyDBETlA5///r/xGa/////o3////4egl////+Vf//9f+lASTEFNRTQuMSAoYWxwaGEgMCkAA');
  return Buffer.concat([mp3(2000), ...Array(4900).fill(high), tail]);
}
