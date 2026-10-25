import { AudioCompanionClient, COMPANION_CHUNK_BYTES, companionModelMessage } from './audio-companion-client.js';
import { Sha256 } from './sha256.js';

const labels = { transfer: 'Trasferimento iniziale: lascia aperta la pagina fino alla presa in carico.',
  accepted: 'Generazione avviata: puoi chiudere la pagina. Lascia in esecuzione VocalSheet Audio sul PC.',
  processing: 'Generazione avviata: puoi chiudere la pagina. Elaborazione MDX sul PC…',
  delivery: 'Risultato sul PC, consegna al backend in attesa.', receiving: 'Ricezione della bozza nel backend…',
  ready: 'Pronta da ascoltare e salvare. Nessuna base del brano è stata modificata.', saved: 'Base salvata nel brano.',
  cancelled: 'Lavoro annullato.', expired: 'Lavoro o bozza scaduti.', interrupted: 'Lavoro interrotto: il calcolo non riprende dopo la chiusura del componente.', error: 'Elaborazione non riuscita. Controlla modello, formato e risorse nel componente.' };

// The paired link is only for initial input. All recovered state and audio come from the account's backend.
export class RecoverableAudioCompanion {
  legacy = new AudioCompanionClient();
  state = this.legacy.state;
  jobs = [];
  selected = null;
  api = null;
  timer = null;
  generation = 0;
  listeners = new Set();
  previews = new Set();
  sending = false;

  constructor() {
    this.legacy.subscribe(state => {
      if (!this.selected) this.paint(state);
      else if (this.sending) this.paint({ ...this.state, message: state.message });
    });
  }

  subscribe(listener) { this.listeners.add(listener); listener(this.state); return () => this.listeners.delete(listener); }
  paint(state) { this.state = state; for (const listener of this.listeners) listener(state); }
  connect() { return this.legacy.connect(); }
  refreshModel() { return this.legacy.refreshModel(); }
  async disconnect() {
    await this.legacy.disconnect();
    if (this.selected) this.show(this.selected);
  }
  async forget() {
    this.generation++; clearTimeout(this.timer); this.api = null; this.jobs = []; this.selected = null;
    const generation = this.generation;
    this.release(); await this.legacy.disconnect(); if (generation === this.generation && !this.api) this.paint(this.legacy.state);
  }
  testFile(file) { return this.legacy.testFile(file); }
  generate(file) { return this.legacy.generate(file); }
  release() { for (const preview of this.previews) preview.dispose(); }

  show(row) {
    const same = this.selected?.id === row.id;
    const previous = same ? this.state : {};
    if (!same) this.release();
    this.selected = row;
    const ready = ['ready', 'saved'].includes(row.state);
    if (!ready && !['transfer', 'accepted', 'processing', 'delivery', 'receiving'].includes(row.state)) this.release();
    this.paint({ ...this.legacy.state, ...previous, status: 'job', persistent: true,
      jobsAvailable: true, durableAvailable: true, job: { id: row.id, phase: ready ? 'ready' : row.state, result: row.result },
      jobSource: { ...row.source }, sourceChanged: same && previous.sourceChanged || false,
      saved: row.state === 'saved', saving: same && previous.saving || false,
      saveMessage: row.state === 'saved' && !previous.saveUncertain ? 'Base salvata nel brano.' : previous.saveMessage,
      message: `${labels[row.state] || row.state} Ultimo aggiornamento: ${new Date(row.updated).toLocaleString('it-IT')}.${row.draftUntil ? ` Bozza disponibile fino al ${new Date(row.draftUntil).toLocaleString('it-IT')}.` : ''}` });
  }

  selectJob(id) { const row = this.jobs.find(job => job.id === id); if (row) this.show(row); }

  async recover(api) {
    if (this.api !== api || !this.timer) { this.api = api; }
    clearTimeout(this.timer);
    const generation = this.generation, apiGeneration = api.generation;
    try {
      const { jobs } = await api.request('/audio-jobs');
      if (generation !== this.generation || apiGeneration !== api.generation || this.api !== api) return;
      const before = new Map(this.jobs.map(job => [job.id, job.state]));
      this.jobs = jobs;
      for (const row of jobs) if (row.state === 'ready' && before.get(row.id) !== 'ready') this.onReady?.(row);
      const row = jobs.find(job => job.id === this.selected?.id) || jobs.find(job => ['transfer', 'accepted', 'processing', 'delivery', 'receiving', 'ready'].includes(job.state));
      if (row) this.show(row);
      else if (this.selected) { this.selected = null; this.release(); this.paint(this.legacy.state); }
      this.onJobs?.(jobs);
    } catch (error) {
      if (generation === this.generation && this.selected) this.paint({ ...this.state, message: `${labels[this.selected.state]} Stato non aggiornato: backend non raggiungibile. Ultimo aggiornamento: ${new Date(this.selected.updated).toLocaleString('it-IT')}.` });
    } finally {
      if (generation === this.generation && apiGeneration === api.generation && this.api === api) {
        this.timer = setTimeout(() => { void this.recover(api); }, 3000);
        this.timer.unref?.();
      }
    }
  }

  async generateStored(api, song) {
    if (!this.legacy.state.durableAvailable) { this.paint({ ...this.state, message: 'Aggiorna VocalSheet Audio alla versione 0.4.0 con capacità durable-mdx-v1. L’upload manuale resta disponibile.' }); return; }
    if (this.sending || this.selected || this.legacy.state.status !== 'linked') return;
    if (this.legacy.state.model && this.legacy.state.model.status !== 'ready') {
      this.paint({ ...this.state, message: companionModelMessage(this.legacy.state.model) }); return;
    }
    const asset = song?.audio?.original;
    if (!asset || asset.size > 104857600 || asset.duration > 300) return;
    const id = crypto.randomUUID(), generation = this.generation;
    this.sending = true;
    try {
      const created = await api.request('/audio-jobs', { method: 'POST', body: { songId: song.id, id } });
      if (generation !== this.generation) return;
      this.show(created.job);
      await this.legacy.handoff(api, song, created);
    } catch (error) {
      if (generation === this.generation) this.paint({ ...this.state, message: `${error.message} Verifica i lavori nel backend prima di avviare un’altra generazione.` });
    } finally {
      this.sending = false;
      if (generation === this.generation) await this.recover(api);
    }
  }

  async cancelJob() {
    if (!this.selected) return this.legacy.cancelJob();
    const row = this.selected, generation = this.generation, api = this.api;
    try {
      if (this.sending) await this.legacy.disconnect();
      if (generation !== this.generation) return;
      await api.request(`/audio-jobs/${row.id}`, { method: 'DELETE' });
      if (generation !== this.generation) return;
      this.release(); this.selected = null; this.paint(this.legacy.state);
      await this.recover(api);
    } catch (error) { if (generation === this.generation) this.paint({ ...this.state, saveMessage: error.message }); }
  }

  reconcileSongs(songs) {
    if (!this.selected) return this.legacy.reconcileSongs(songs);
    const source = this.selected.source, asset = songs.find(song => song.id === source.songId)?.audio?.original;
    const changed = asset?.id !== source.assetId || asset?.hash !== source.hash;
    if (changed && !this.state.sourceChanged) { this.release(); this.paint({ ...this.state, sourceChanged: true,
      saveMessage: 'Originale cambiato o brano eliminato. Il risultato appartiene alla sorgente precedente e resta scaricabile fino alla scadenza.' }); }
  }

  createPreview() {
    if (!this.selected) return this.legacy.createPreview();
    const row = this.selected, controller = new AbortController();
    if (!['ready', 'saved'].includes(row.state) || this.state.sourceChanged) throw new Error('Anteprima non disponibile.');
    this.release();
    const resource = { id: row.id, size: row.result.size, hash: row.result.sha256, signal: controller.signal,
      read: (start, end) => this.range(row, start, end, controller.signal),
      dispose: () => { controller.abort(); this.previews.delete(resource); } };
    this.previews.add(resource); return resource;
  }

  range(row, start, end, signal) { return this.api.audioRange({ ...row.result }, start, end, signal, `/audio-jobs/${encodeURIComponent(row.id)}/result`); }

  async downloadResult(writable, expectedId = this.selected?.id, signal) {
    if (!this.selected) return this.legacy.downloadResult(writable, expectedId, signal);
    const row = this.selected, generation = this.generation, hash = new Sha256();
    try {
      if (row.id !== expectedId || !['ready', 'saved'].includes(row.state)) throw new Error('Bozza non disponibile.');
      for (let start = 0; start < row.result.size; start += COMPANION_CHUNK_BYTES) {
        const bytes = await this.range(row, start, Math.min(start + COMPANION_CHUNK_BYTES, row.result.size), signal);
        if (generation !== this.generation || row.id !== this.selected?.id) throw new Error('Lavoro o sessione cambiati.');
        hash.update(bytes); await writable.write(bytes);
        if (generation !== this.generation || row.id !== this.selected?.id) throw new Error('Lavoro o sessione cambiati.');
      }
      if (hash.hex() !== row.result.sha256) throw new Error('Hash della bozza non valido.');
      await writable.close();
    } catch (error) { await writable.abort().catch(() => {}); throw error; }
  }

  async saveGenerated(api, replace = false) {
    if (!this.selected) return this.legacy.saveGenerated(api);
    const row = this.selected, generation = this.generation;
    if (row.state !== 'ready' || this.state.sourceChanged || this.state.saving || this.state.saveUncertain) throw new Error('Bozza non disponibile per il salvataggio.');
    this.paint({ ...this.state, saving: true, saveMessage: 'Salvataggio della base in corso…' });
    try {
      const result = await api.request(`/audio-jobs/${row.id}/commit`, { method: 'POST', body: { replace }, revision: true });
      if (generation !== this.generation) throw new Error('Sessione cambiata.');
      row.state = 'saved'; this.show(row); return result;
    } catch (error) {
      const uncertain = !error.status || error.status >= 500;
      if (generation === this.generation) this.paint({ ...this.state, saveUncertain: uncertain,
        saveMessage: uncertain ? 'Esito del salvataggio incerto. Ricarica lo studio: non ripetere il commit.' : `${error.message} Bozza conservata.` });
      throw error;
    } finally { if (generation === this.generation) this.paint({ ...this.state, saving: false }); }
  }
}
