import test from 'node:test';
import assert from 'node:assert/strict';
import { safeAudioArtwork } from '../src/audio-artwork.js';

test('catalog artwork only accepts HTTPS images on the selected provider CDN without credentials or custom ports', () => {
  for (const [provider, host] of [['deezer', 'e-cdns-images.dzcdn.net'], ['youtube-music', 'i.ytimg.com']]) {
    assert.equal(safeAudioArtwork(`https://${host}/cover.jpg`, provider), `https://${host}/cover.jpg`);
    for (const value of [undefined, '', 'javascript:alert(1)', `http://${host}/cover.jpg`, `https://${host}.evil.example/cover.jpg`,
      `https://name:secret@${host}/cover.jpg`, `https://${host}:8443/cover.jpg`, `https://${host}/cover.jpg#x`,
      'https://127.0.0.1/cover.jpg', 'https://artwork.example.test/cover.jpg']) assert.equal(safeAudioArtwork(value, provider), '');
  }
  assert.equal(safeAudioArtwork('https://i.ytimg.com/cover.jpg', 'deezer'), '');
  assert.equal(safeAudioArtwork('https://e-cdns-images.dzcdn.net/cover.jpg', 'youtube-music'), '');
});
