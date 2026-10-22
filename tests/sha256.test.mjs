import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Sha256 } from '../src/sha256.js';

test('streamed SHA-256 matches independent crypto across padding and chunk boundaries', () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 127, 128, 65539, 1000000]) {
    const bytes = Buffer.alloc(size);
    for (let i = 0; i < size; i++) bytes[i] = i % 251;
    const expected = createHash('sha256').update(bytes).digest('hex');
    for (const chunk of [1, 57, 65536]) {
      const hash = new Sha256();
      for (let start = 0; start < size; start += chunk) hash.update(bytes.subarray(start, start + chunk));
      assert.equal(hash.hex(), expected, `size=${size}, chunk=${chunk}`);
    }
  }
});
