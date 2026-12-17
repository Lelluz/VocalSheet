import { pitchOffset, liveNote } from './model.js';

export class ApiClient {
  constructor() { this.csrf = ''; this.etag = ''; this.generation = 0; this.controller = new AbortController(); }
  reset() { this.controller.abort(); this.controller = new AbortController(); this.generation++; this.csrf = ''; this.etag = ''; }
  async downloadDeezer(songId, trackId, { signal, onProgress = () => {} } = {}) {
    return this.downloadAudio('deezer', songId, trackId, { signal, onProgress });
  }
  async downloadAudio(provider, songId, trackId, { signal, onProgress = () => {} } = {}) {
    if (!['deezer', 'youtube-music'].includes(provider)) throw new Error('Servizio audio non valido.');
    const generation = this.generation;
    const combined = signal ? AbortSignal.any([this.controller.signal, signal]) : this.controller.signal;
    let reader;
    const responseError = (data, status) => {
      if (status === 401) this.onUnauthorized?.();
      return Object.assign(new Error(data.error?.message || 'Download non riuscito.'), { status, code: data.error?.code, rejected: data.rejected === true });
    };
    try {
      const response = await fetch(`/api/songs/${encodeURIComponent(songId)}/audio/${provider}`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: combined,
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': this.csrf, 'If-Match': this.etag }, body: JSON.stringify({ trackId }) });
      if (generation !== this.generation) throw new Error('Sessione cambiata.');
      if (!response.ok) throw responseError(await response.json(), response.status);
      if (!response.headers.get('content-type')?.startsWith('application/x-ndjson') || !response.body) throw new Error('Risposta non valida.');
      reader = response.body.getReader(); const decoder = new TextDecoder(); let pending = '';
      while (true) {
        const { value, done } = await reader.read();
        if (generation !== this.generation) throw new Error('Sessione cambiata.');
        pending += decoder.decode(value, { stream: !done });
        let newline;
        while ((newline = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, newline); pending = pending.slice(newline + 1);
          if (!line) continue;
          const event = JSON.parse(line);
          if (event.type === 'error') throw responseError(event, event.status);
          if (event.type === 'progress') onProgress(event);
          else if (event.type === 'result' && event.workspace && /^"\d+"$/.test(event.etag)) {
            this.etag = event.etag; return { workspace: event.workspace };
          }
        }
        if (done) throw new Error('Risposta incompleta.');
      }
    } catch (error) {
      if (generation !== this.generation || combined.aborted) throw Object.assign(new Error('Download annullato. Ricarica lo studio prima di riprovare: il salvataggio potrebbe essere già completato.'), { code: 'ABORTED' });
      if (error.status) throw error;
      throw Object.assign(new Error('Connessione interrotta durante il download. Ricarica lo studio prima di riprovare: l’esito è incerto.'), { code: 'NETWORK' });
    } finally { await reader?.cancel().catch(() => {}); reader?.releaseLock(); }
  }
  async audioRange(asset, start, end, signal, path = `/audio/${encodeURIComponent(asset.id)}`) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || end - start > 65536 || end > asset.size) throw new Error('Intervallo della sorgente fuori limite.');
    const generation = this.generation;
    const response = await fetch(`/api${path}`, { credentials: 'same-origin', cache: 'no-store',
      signal: signal ? AbortSignal.any([this.controller.signal, signal]) : this.controller.signal,
      headers: { Range: `bytes=${start}-${end - 1}` } });
    if (generation !== this.generation || signal?.aborted) { await response.body?.cancel(); throw new DOMException('Sessione cambiata.', 'AbortError'); }
    if (response.status === 401) this.onUnauthorized?.();
    if (response.status !== 206 || response.headers.get('Content-Range') !== `bytes ${start}-${end - 1}/${asset.size}`
      || Number(response.headers.get('Content-Length')) !== end - start) { await response.body?.cancel(); throw new Error('Intervallo della sorgente non valido o sessione scaduta.'); }
    const reader = response.body.getReader(), bytes = new Uint8Array(end - start); let offset = 0;
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        if (offset + value.length > bytes.length) throw new Error('Sorgente fuori limite.');
        bytes.set(value, offset); offset += value.length;
      }
      if (generation !== this.generation || signal?.aborted) throw new DOMException('Sessione cambiata.', 'AbortError');
      if (offset !== bytes.length) throw new Error('Sorgente incompleta.');
      return bytes;
    } finally { await reader.cancel().catch(() => {}); }
  }
  timing(songId, signal) {
    // A comparison must never advance the revision used by pending workspace writes.
    return this.request(`/songs/${encodeURIComponent(songId)}/timing`, { signal, adoptRevision: false });
  }
  saveTiming(songId, method, expected, content, map = false) {
    return this.request(`/songs/${encodeURIComponent(songId)}/timing${map ? '/map' : ''}`, {
      method, revision: true, body: { expected, content },
    });
  }
  async request(path, { method = 'GET', body, revision = false, signal, adoptRevision = true } = {}) {
    const generation = this.generation;
    let response;
    try {
      response = await fetch(`/api${path}`, {
        method, credentials: 'same-origin', cache: 'no-store', signal: signal ? AbortSignal.any([this.controller.signal, signal]) : this.controller.signal,
        headers: { ...(body !== undefined ? { 'Content-Type': body instanceof Uint8Array ? 'application/octet-stream' : 'application/json' } : {}),
          ...(method !== 'GET' ? { 'X-CSRF-Token': this.csrf } : {}), ...(revision ? { 'If-Match': this.etag } : {}) },
        ...(body !== undefined ? { body: body instanceof Uint8Array ? body : JSON.stringify(body) } : {}),
      });
    } catch (error) {
      if (generation !== this.generation || error.name === 'AbortError') throw Object.assign(new Error('Richiesta annullata.'), { code: 'ABORTED' });
      throw Object.assign(new Error('Server non raggiungibile. Le modifiche restano in memoria: scarica una copia di emergenza o riprova.'), { code: 'NETWORK' });
    }
    const data = await response.json();
    if (signal?.aborted) throw Object.assign(new Error('Richiesta annullata.'), { code: 'ABORTED' });
    if (generation !== this.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
    if (!response.ok) {
      if (response.status === 401) this.onUnauthorized?.();
      throw Object.assign(new Error(data.error?.message || 'Operazione non riuscita.'), {
        status: response.status, code: data.error?.code, rejected: data.rejected === true,
        retryAfter: Number(response.headers.get('Retry-After')) || 0,
      });
    }
    if (data.csrf) this.csrf = data.csrf;
    if (adoptRevision && response.headers.get('etag')) this.etag = response.headers.get('etag');
    return data;
  }
  upload(path, file, { method = 'PUT', mime = 'application/vnd.vocalsheet.backup', signal, onProgress } = {}) {
    const generation = this.generation;
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      const sessionSignal = this.controller.signal;
      const clean = () => { sessionSignal.removeEventListener('abort', abort); signal?.removeEventListener('abort', abort); };
      const fail = (message, code, status) => { clean(); reject(Object.assign(new Error(message), { code, status })); };
      xhr.open(method, `/api${path}`); xhr.withCredentials = true;
      xhr.setRequestHeader('Content-Type', mime); xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'backup'));
      xhr.setRequestHeader('X-CSRF-Token', this.csrf); xhr.setRequestHeader('If-Match', this.etag);
      xhr.upload.onprogress = event => onProgress?.(event.lengthComputable ? Math.round(event.loaded / event.total * 100) : null);
      xhr.onload = () => {
        if (generation !== this.generation) return fail('Sessione cambiata.', 'ABORTED');
        let data; try { data = JSON.parse(xhr.responseText); } catch { return fail('Risposta del server non valida. Ricarica prima di riprovare: l’esito è incerto.', 'NETWORK'); }
        if (xhr.status < 200 || xhr.status >= 300) { if (xhr.status === 401) this.onUnauthorized?.(); return fail(data.error?.message || 'Caricamento non riuscito.', data.error?.code, xhr.status); }
        clean(); if (xhr.getResponseHeader('etag')) this.etag = xhr.getResponseHeader('etag'); resolve(data);
      };
      xhr.onerror = () => fail('Connessione interrotta. Ricarica prima di riprovare: l’esito è incerto.', 'NETWORK');
      xhr.onabort = () => fail('Caricamento annullato. Verifica lo studio prima di riprovare: il server potrebbe aver già completato il salvataggio.', 'ABORTED');
      sessionSignal.addEventListener('abort', abort, { once: true }); signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted || sessionSignal.aborted) return fail('Caricamento annullato.', 'ABORTED');
      xhr.send(file);
    });
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const preferences = workspace => ({ settings: workspace.settings, activeSetId: workspace.activeSetId, selectedSongId: workspace.selectedSongId });

export class WorkspaceSaver {
  constructor(api, workspace) { this.api = api; this.generation = api.generation; this.confirmed = structuredClone(workspace); this.queue = Promise.resolve(); this.error = null; }
  run(callback) {
    const operation = this.queue.then(async () => {
      if (this.generation !== this.api.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
      if (this.error) throw this.error;
      const result = await callback();
      if (this.generation !== this.api.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
      this.confirmed = structuredClone(result.workspace); return structuredClone(result.workspace);
    });
    this.queue = operation.catch(error => { this.error = error; });
    return operation;
  }
  save(workspace, removal, artwork) {
    const target = structuredClone(workspace);
    const operation = this.queue.then(async () => {
      if (this.generation !== this.api.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
      if (this.error) throw this.error;
      const write = async (path, method, body) => {
        if (this.generation !== this.api.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
        const result = await this.api.request(path, { method, body, revision: true });
        this.confirmed = result.workspace;
        return result.workspace;
      };
      for (const song of target.songs) {
        const current = this.confirmed.songs.find(item => item.id === song.id);
        if (!current) {
          const setlistId = target.setlists.find(set => set.songIds.includes(song.id) && this.confirmed.setlists.some(current => current.id === set.id))?.id;
          await write('/songs', 'POST', { ...song, setlistId, ...(artwork?.id === song.id ? { catalogCover: artwork.choice } : {}) });
        } else if (!same(current, song)) {
          // A draft queued before an attachment commit must not reset its cover.
          const changes = Object.fromEntries(Object.entries(song).filter(([key, value]) => key !== 'timing' && key !== 'cover' && !same(current[key], value)));
          if (removal?.id === song.id && changes.lyrics !== undefined) changes.removeTiming = removal.confirmation;
          if (Object.keys(changes).length) await write(`/songs/${song.id}`, 'PATCH', changes);
        }
      }
      for (const setlist of target.setlists) {
        const current = this.confirmed.setlists.find(item => item.id === setlist.id);
        if (!current) await write('/setlists', 'POST', setlist);
        else {
          if (current.name !== setlist.name || current.description !== setlist.description || !same(current.layout, setlist.layout)) await write(`/setlists/${setlist.id}`, 'PATCH', { name: setlist.name, description: setlist.description || '', layout: setlist.layout });
          if (!same(current.songIds, setlist.songIds)) await write(`/setlists/${setlist.id}/items`, 'PUT', { songIds: setlist.songIds });
          for (const id of setlist.songIds) {
            const confirmed = this.confirmed.setlists.find(item => item.id === setlist.id);
            const item = {};
            if (pitchOffset(confirmed, id) !== pitchOffset(setlist, id)) item.pitchSemitones = pitchOffset(setlist, id);
            if (liveNote(confirmed, id) !== liveNote(setlist, id)) item.notes = liveNote(setlist, id);
            if (Object.keys(item).length) {
              await write(`/setlists/${setlist.id}/items/${id}`, 'PATCH', item);
            }
          }
        }
      }
      for (const setlist of [...this.confirmed.setlists]) if (!target.setlists.some(item => item.id === setlist.id)) await write(`/setlists/${setlist.id}`, 'DELETE');
      for (const song of [...this.confirmed.songs]) if (!target.songs.some(item => item.id === song.id)) await write(`/songs/${song.id}`, 'DELETE');
      if (!same(preferences(this.confirmed), preferences(target))) await write('/settings', 'PATCH', preferences(target));
      return structuredClone(this.confirmed);
    });
    this.queue = operation.catch(error => { this.error = error; });
    return operation;
  }
  async retry() {
    const expected = this.api.etag;
    const result = await this.api.request('/workspace');
    if (this.api.etag !== expected) {
      this.api.etag = expected;
      throw Object.assign(new Error('Il database contiene modifiche più recenti. Scarica la copia di emergenza e ricarica lo studio.'), { status: 412 });
    }
    this.confirmed = result.workspace; this.error = null;
  }
}
