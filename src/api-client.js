export class ApiClient {
  constructor() { this.csrf = ''; this.etag = ''; this.generation = 0; this.controller = new AbortController(); }
  reset() { this.controller.abort(); this.controller = new AbortController(); this.generation++; this.csrf = ''; this.etag = ''; }
  async request(path, { method = 'GET', body, revision = false } = {}) {
    const generation = this.generation;
    let response;
    try {
      response = await fetch(`/api${path}`, {
        method, credentials: 'same-origin', cache: 'no-store', signal: this.controller.signal,
        headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(method !== 'GET' ? { 'X-CSRF-Token': this.csrf } : {}), ...(revision ? { 'If-Match': this.etag } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      if (generation !== this.generation || error.name === 'AbortError') throw Object.assign(new Error('Richiesta annullata.'), { code: 'ABORTED' });
      throw Object.assign(new Error('Server non raggiungibile. Le modifiche restano in memoria: scarica una copia di emergenza o riprova.'), { code: 'NETWORK' });
    }
    const data = await response.json();
    if (generation !== this.generation) throw Object.assign(new Error('Sessione cambiata.'), { code: 'ABORTED' });
    if (!response.ok) throw Object.assign(new Error(data.error?.message || 'Operazione non riuscita.'), { status: response.status, code: data.error?.code });
    if (data.csrf) this.csrf = data.csrf;
    if (response.headers.get('etag')) this.etag = response.headers.get('etag');
    return data;
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const preferences = workspace => ({ settings: workspace.settings, activeSetId: workspace.activeSetId, selectedSongId: workspace.selectedSongId });

export class WorkspaceSaver {
  constructor(api, workspace) { this.api = api; this.generation = api.generation; this.confirmed = structuredClone(workspace); this.queue = Promise.resolve(); this.error = null; }
  save(workspace) {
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
          const imported = song.source === 'musixmatch';
          const setlistId = imported ? target.setlists.find(set => set.songIds.includes(song.id) && this.confirmed.setlists.some(current => current.id === set.id))?.id : undefined;
          let saved;
          try { saved = await write(imported ? '/imports/musixmatch' : '/songs', 'POST', imported ? { song, setlistId } : song); }
          catch (error) { error.songId = song.id; throw error; }
          song.cover = saved.songs.find(item => item.id === song.id).cover;
        } else {
          // A previous queued import may have replaced a remote URL with a private cover URL.
          if (current.cover?.startsWith('/api/covers/') && /^https:\/\//.test(song.cover || '')) song.cover = current.cover;
          if (!same(current, song)) await write(`/songs/${song.id}`, 'PATCH', song);
        }
      }
      for (const setlist of target.setlists) {
        const current = this.confirmed.setlists.find(item => item.id === setlist.id);
        if (!current) await write('/setlists', 'POST', setlist);
        else {
          if (current.name !== setlist.name || current.description !== setlist.description) await write(`/setlists/${setlist.id}`, 'PATCH', { name: setlist.name, description: setlist.description || '' });
          if (!same(current.songIds, setlist.songIds)) await write(`/setlists/${setlist.id}/items`, 'PUT', { songIds: setlist.songIds });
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
