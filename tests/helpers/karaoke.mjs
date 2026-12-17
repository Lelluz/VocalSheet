import { apiSession } from './database.mjs';
import { wav } from './audio.mjs';

export const path = '/songs/fixture';
export const timing = path + '/timing';
export const lyrics = '  L’estate 🌙\r\n\nCitta\u0300\nCitta\u0300';
export const source = '[00:00.105]L\'estate\n[00:01.00]Città\n[00:02.30]Città';

export async function upload(backend, client, endpoint, buffer, archive = false) {
  const response = await fetch(backend.origin + '/api' + endpoint, { method: archive ? 'POST' : 'PUT', body: buffer,
    headers: { Cookie: client.cookie, Origin: backend.origin, 'X-CSRF-Token': client.csrf, 'If-Match': client.etag,
      'Content-Type': archive ? 'application/vnd.vocalsheet.backup' : 'audio/wav' } });
  if (response.ok) client.etag = response.headers.get('etag');
  await response.body.cancel();
  return response.status;
}

export async function prepare(backend) {
  const client = apiSession(backend.origin);
  await client.login();
  await client.request('/workspace');
  await client.request('/songs', { method: 'POST', body: { id: 'fixture', title: 'Riva', artist: 'Isole', lyrics,
    copyright: 'Miei', lyricsOrigin: { source: 'qq', externalId: null } } });
  for (const id of ['prima', 'seconda']) {
    await client.request('/setlists', { method: 'POST', body: { id, name: id, songIds: ['fixture'] } });
  }
  await client.request('/settings', { method: 'PATCH', body: { activeSetId: 'prima', selectedSongId: 'fixture' } });
  await upload(backend, client, path + '/audio/original', wav(5));
  return client;
}
