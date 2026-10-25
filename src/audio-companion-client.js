import { Sha256 } from './sha256.js';

export const AUDIO_COMPANION_URL = 'http://127.0.0.1:47831';
export const COMPANION_CHUNK_BYTES = 64 * 1024;
export const COMPANION_FILE_BYTES = 1024 * 1024;
export const COMPANION_SOURCE_BYTES = 100 * 1024 * 1024;
export const COMPANION_RESULT_BYTES = 32 * 1024 * 1024;
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');

export const companionModelMessage = model => ({
  checking: 'Verifica del modello MDX in corso nella finestra VocalSheet Audio.',
  missing: 'Modello MDX da installare: apri VocalSheet Audio e premi Installa modello nel passo 1.',
  downloading: 'Download del modello MDX in corso nella finestra VocalSheet Audio. Attendi il completamento.',
  cancelled: 'Installazione del modello annullata. Apri VocalSheet Audio e premi Installa modello per riprovare.',
  error: 'Modello MDX non pronto. Apri VocalSheet Audio: il passo 1 mostra l’errore e permette di riprovare.',
  ready: 'Modello MDX pronto.',
}[model?.status] || '');

// Un'istanza per scheda; nessun cookie, storage o ApiClient applicativo.
export class AudioCompanionClient {
  #token = null;
  #pair = null;
  #generation = 0;
  #requests = new Set();
  #listeners = new Set();
  #timer = null;
  #busy = false;
  #job = null;
  #jobGeneration = 0;
  #jobRequests = new Set();
  #jobTimer = null;
  #jobsAvailable = false;
  #durableAvailable = false;
  #previews = new Set();
  #saveController = null;
  state = { status: 'disconnected', message: 'Componente non collegato.' };

  subscribe(listener) {
    this.#listeners.add(listener); listener(this.state);
    return () => this.#listeners.delete(listener);
  }

  #paint(value) {
    this.state = { ...this.state, ...value };
    for (const listener of this.#listeners) listener(this.state);
  }

  #reset() {
    this.#clearJob();
    this.#generation++;
    for (const controller of this.#requests) controller.abort();
    this.#requests.clear();
    clearTimeout(this.#timer);
    this.#timer = null; this.#token = null; this.#pair = null; this.#busy = false;
    this.state = { status: 'disconnected', message: 'Componente non collegato.' };
  }

  async #request(path, { method = 'GET', token = this.#token, scheme = 'Bearer', body, headers = {}, binary = false, jobGeneration, signal } = {}) {
    const generation = this.#generation;
    const controller = new AbortController(); this.#requests.add(controller);
    if (jobGeneration !== undefined) this.#jobRequests.add(controller);
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      if (token) headers.Authorization = `${scheme} ${token}`;
      if (body !== undefined && !(body instanceof Uint8Array)) {
        headers['Content-Type'] = 'application/json'; body = JSON.stringify(body);
      } else if (body !== undefined) headers['Content-Type'] = 'application/octet-stream';
      const response = await fetch(AUDIO_COMPANION_URL + path, { method, headers, body, signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
        mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' });
      const limit = binary ? COMPANION_CHUNK_BYTES : 4096;
      const length = Number(response.headers.get('Content-Length'));
      if (!Number.isInteger(length) || length <= 0 || length > limit) throw new Error('Risposta del componente fuori limite.');
      // Il lettore interrompe anche un servizio estraneo che dichiara una lunghezza falsa.
      const reader = response.body.getReader();
      const bytes = new Uint8Array(length); let offset = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (offset + value.length > length) throw new Error('Risposta del componente fuori limite.');
          bytes.set(value, offset); offset += value.length;
        }
      } finally { await reader.cancel().catch(() => {}); }
      if (offset !== length) throw new Error('Risposta incompleta dal componente.');
      if (signal?.aborted || generation !== this.#generation || jobGeneration !== undefined && jobGeneration !== this.#jobGeneration) throw new DOMException('Collegamento o lavoro cambiato.', 'AbortError');
      if (!response.ok) {
        const error = JSON.parse(new TextDecoder().decode(bytes)).error;
        throw Object.assign(new Error(error?.message || 'Operazione locale non riuscita.'), { code: error?.code });
      }
      return binary ? { bytes, range: response.headers.get('Content-Range'), status: response.status }
        : JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      if (error instanceof TypeError || controller.signal.aborted && generation === this.#generation) {
        throw new Error('Componente non raggiungibile o accesso locale negato dal browser. Apri la finestra VocalSheet Audio e controlla il permesso di rete locale.');
      }
      throw error;
    } finally { clearTimeout(timeout); controller.abort(); this.#requests.delete(controller); this.#jobRequests.delete(controller); }
  }

  async connect() {
    if (this.state.status !== 'disconnected') return;
    this.#reset(); const generation = this.#generation;
    this.#paint({ status: 'connecting', message: 'Verifica del componente locale…' });
    try {
      const info = await this.#request('/v1/info');
      if (info.component !== 'vocalsheet-audio' || info.protocol !== 1 || !/^\d+\.\d+\.\d+$/.test(info.version)
        || info.chunkBytes !== COMPANION_CHUNK_BYTES || info.maxFileBytes !== COMPANION_FILE_BYTES || !info.capabilities?.includes('file-echo')) {
        throw new Error('Protocollo del componente incompatibile. Aggiorna VocalSheet Audio.');
      }
      if (!info.windowReady) throw new Error('Apri la finestra locale di VocalSheet Audio prima di abbinare.');
      this.#jobsAvailable = info.capabilities.includes('mdx-jobs') && info.maxSourceBytes === COMPANION_SOURCE_BYTES
        && info.maxAudioSeconds === 300 && info.maxResultBytes === COMPANION_RESULT_BYTES;
      this.#durableAvailable = this.#jobsAvailable && info.capabilities.includes('durable-mdx-v1');
      if (info.capabilities.includes('model-status-v1')) this.#setModel(info.model);
      this.#pair = await this.#request('/v1/pairings', { method: 'POST', body: {} });
      if (!/^[A-Za-z0-9_-]{32}$/.test(this.#pair.id) || !/^[A-Za-z0-9_-]{43}$/.test(this.#pair.secret) || !/^\d{6}$/.test(this.#pair.code)) {
        throw new Error('Risposta di abbinamento non valida.');
      }
      this.#paint({ status: 'pairing', version: info.version, code: this.#pair.code,
        message: `Confronta il codice ${this.#pair.code} e l’origine ${window.location.origin} nella finestra locale, poi premi Approva. Scade fra 60 secondi.` });
      this.#timer = setTimeout(() => this.#claim(generation), 1000);
    } catch (error) { if (generation === this.#generation) this.#fail(error); }
  }

  #fail(error) {
    this.#reset(); this.#paint({ message: error.message });
  }

  async #claim(generation) {
    try {
      const pair = this.#pair;
      const result = await this.#request(`/v1/pairings/${pair.id}/claim`, { method: 'POST', token: pair.secret, scheme: 'Pair', body: {} });
      if (result.status === 'pending') {
        this.#timer = setTimeout(() => this.#claim(generation), 1000); return;
      }
      if (result.status !== 'linked' || !/^[A-Za-z0-9_-]{43}$/.test(result.token)) throw new Error('Risposta di collegamento non valida.');
      this.#token = result.token; this.#pair = null;
      this.#paint({ status: 'linked', code: null, jobsAvailable: this.#jobsAvailable, durableAvailable: this.#durableAvailable, message: 'Componente collegato.' });
      this.#heartbeat(generation);
    } catch (error) { if (generation === this.#generation) this.#fail(error); }
  }

  #heartbeat(generation) {
    this.#timer = setTimeout(async () => {
      try {
        const value = await this.#request('/v1/link/heartbeat', { method: 'POST', body: {} });
        if (value.model) this.#setModel(value.model);
        this.#heartbeat(generation);
      } catch (error) { if (generation === this.#generation) this.#fail(error); }
    }, 10000);
  }

  #setModel(value) {
    const status = ['checking', 'missing', 'downloading', 'cancelled', 'error', 'ready'].includes(value?.status) ? value.status : 'checking';
    const changed = this.state.model?.status !== status;
    this.#paint({ model: { status }, ...(changed && this.state.status === 'linked' ? { message: 'Componente collegato.' } : {}) });
  }

  async refreshModel() {
    if (!this.#token) return;
    const generation = this.#generation;
    try {
      const value = await this.#request('/v1/link/heartbeat', { method: 'POST', body: {} });
      if (value.model) this.#setModel(value.model);
    } catch (error) { if (generation === this.#generation) this.#fail(error); }
  }

  async disconnect() {
    const token = this.#token, pair = this.#pair;
    this.#reset();
    this.#paint({ message: 'Collegamento rimosso. Se il componente non è raggiungibile, il lease scade entro 45 secondi.' });
    try {
      if (token) await this.#request('/v1/link', { method: 'DELETE', token, body: {} });
      else if (pair) await this.#request(`/v1/pairings/${pair.id}`, { method: 'DELETE', token: pair.secret, scheme: 'Pair', body: {} });
    } catch { /* Il token viene comunque dimenticato; la revoca remota è limitata dal lease. */ }
  }

  #clearJob() {
    this.#releasePreviews();
    this.#jobGeneration++;
    clearTimeout(this.#jobTimer); this.#jobTimer = null;
    for (const controller of this.#jobRequests) controller.abort();
    this.#jobRequests.clear(); this.#job = null;
  }

  #jobRequest(generation, path, options) {
    if (generation !== this.#jobGeneration || !this.#token) throw new DOMException('Lavoro cambiato.', 'AbortError');
    return this.#request(path, { ...options, jobGeneration: generation });
  }

  async generate(file) {
    return this.generateSource({ size: file?.size, format: /\.(mp3|wav)$/i.exec(file?.name || '')?.[1].toLowerCase(),
      read: async (start, end) => new Uint8Array(await file.slice(start, end).arrayBuffer()) });
  }

  async generateStored(api, song) {
    const asset = song?.audio?.original;
    if (!asset || asset.duration > 300) { this.#paint({ message: 'Scegli una traccia con voce salvata entro cinque minuti.' }); return; }
    const controller = new AbortController();
    return this.generateSource({ size: asset.size, format: asset.mime === 'audio/mpeg' ? 'mp3' : 'wav', hash: asset.hash,
      source: { songId: song.id, assetId: asset.id, hash: asset.hash, title: song.title, artist: song.artist, name: asset.name }, controller,
      read: (start, end) => api.audioRange(asset, start, end, controller.signal) });
  }

  async handoff(api, song, created) {
    if (!this.#durableAvailable) throw new Error('Aggiorna VocalSheet Audio alla versione 0.4.0 con capacità durable-mdx-v1.');
    const asset = song.audio.original, controller = new AbortController();
    await this.generateSource({ size: asset.size, format: asset.mime === 'audio/mpeg' ? 'mp3' : 'wav', hash: asset.hash, controller,
      delegation: { id: created.job.id, token: created.delegate, expires: created.job.expires, acceptUntil: created.job.acceptUntil },
      read: (start, end) => api.audioRange(asset, start, end, controller.signal) });
  }

  async generateSource(file) {
    if (!this.#token || this.#busy || this.#job || !this.#jobsAvailable) return;
    if (this.state.model && this.state.model.status !== 'ready') {
      this.#paint({ message: companionModelMessage(this.state.model) }); return;
    }
    const format = file.format;
    if (!format || !file.size || file.size > COMPANION_SOURCE_BYTES) {
      this.#paint({ message: 'Scegli un MP3 o WAV entro 100 MiB e cinque minuti.' }); return;
    }
    this.#clearJob(); const generation = this.#jobGeneration;
    if (file.controller) this.#jobRequests.add(file.controller);
    this.#busy = true;
    this.#paint({ status: 'job', job: null, jobSource: file.source || null, sourceChanged: false, saveMessage: '', saveUncertain: false, saving: false, saved: false, message: 'Verifica della sorgente a blocchi…' });
    const request = (path, options) => this.#jobRequest(generation, path, options);
    try {
      const hash = new Sha256();
      for (let start = 0; start < file.size; start += COMPANION_CHUNK_BYTES) {
        const bytes = await file.read(start, Math.min(start + COMPANION_CHUNK_BYTES, file.size));
        if (generation !== this.#jobGeneration) return;
        hash.update(bytes);
      }
      const sourceHash = hash.hex();
      if (file.hash && sourceHash !== file.hash) throw new Error('Hash della sorgente salvata non corrispondente.');
      const created = await request(file.delegation ? '/v1/durable-jobs' : '/v1/jobs', { method: 'POST', body: { size: file.size, format, sha256: sourceHash,
        ...(file.delegation ? { delegation: file.delegation } : {}) } });
      if (!/^[A-Za-z0-9_-]{32}$/.test(created.id) || created.chunkBytes !== COMPANION_CHUNK_BYTES) throw new Error('Lavoro non valido.');
      this.#job = created.id;
      for (let start = 0, index = 0; start < file.size; start += COMPANION_CHUNK_BYTES, index++) {
        const bytes = await file.read(start, Math.min(start + COMPANION_CHUNK_BYTES, file.size));
        if (generation !== this.#jobGeneration) return;
        const result = await request(`/v1/jobs/${created.id}/chunks/${index}`, { method: 'PUT', body: bytes });
        if (result.received !== Math.min(start + bytes.length, file.size) || result.sha256 !== await digest(bytes)) throw new Error('Verifica del blocco audio non riuscita.');
        if (generation !== this.#jobGeneration) return;
        this.#paint({ message: `Trasferimento sorgente: ${Math.round(result.received / file.size * 100)}%.` });
      }
      await request(`/v1/jobs/${created.id}/start`, { method: 'POST', body: {} });
      if (file.delegation) {
        this.#clearJob(); this.#busy = false;
        this.#paint({ status: 'linked', job: null, message: 'Input inviato. Verifica della presa in carico nel backend…' });
        return;
      }
      this.#pollJob(generation);
    } catch (error) {
      if (generation === this.#jobGeneration) {
        if (!this.#job && ['BUSY', 'INPUT', 'DISK'].includes(error.code)) {
          this.#busy = false; this.#paint({ status: 'linked', message: error.message });
        } else this.#jobFailure(error);
      }
    }
  }

  #jobFailure(error) {
    // Un esito di rete incerto può aver creato un lavoro: la revoca lo arresta comunque.
    void this.disconnect(); this.#paint({ message: error.message });
  }

  #pollJob(generation) {
    this.#jobTimer = setTimeout(async () => {
      try {
        const value = await this.#jobRequest(generation, `/v1/jobs/${this.#job}`);
        const messages = { prepare: 'Preparazione MDX…', copy: 'Preparazione della copia…', separate: 'Separazione MDX su CPU…',
          convert: 'Conversione MP3…', ready: this.state.saved ? 'Base salvata nel brano. Puoi scartare il risultato temporaneo.'
            : this.state.jobSource ? 'Base temporanea pronta. Salvala nel brano, scaricala o scartala entro cinque minuti.'
              : 'Base temporanea pronta. Scaricala o scartala entro cinque minuti. Nessun brano modificato.',
          error: value.error?.code === 'CONSENT' ? 'Modello MDX da installare o cache incompleta (CONSENT). Consulta le istruzioni del componente; nessun download automatico.'
            : `Elaborazione non riuscita (${value.error?.code || 'ENGINE'}). ${value.error?.message || 'Scarta il lavoro per riprovare.'}`, cancelling: 'Arresto del motore…', cancelled: 'Lavoro annullato.' };
        if (!messages[value.phase] || value.id !== this.#job) throw new Error('Stato del lavoro non valido.');
        if (value.phase === 'ready' && (!Number.isInteger(value.result?.size) || value.result.size <= 0
          || value.result.size > COMPANION_RESULT_BYTES || !/^[a-f0-9]{64}$/.test(value.result.sha256)
          || value.result.mime !== 'audio/mpeg')) throw new Error('Risultato del componente fuori limite.');
        this.#paint({ status: 'job', job: value, message: messages[value.phase] });
        // Continua anche sul risultato: riconosce scadenza e scarto da altri comandi.
        this.#pollJob(generation);
      } catch (error) { if (generation === this.#jobGeneration) this.#jobFailure(error); }
    }, 1000);
  }

  async cancelJob() {
    const id = this.#job, token = this.#token, linkGeneration = this.#generation;
    if (!id) { await this.disconnect(); return; }
    this.#clearJob(); this.#busy = false;
    const generation = this.#jobGeneration;
    this.#paint({ status: 'linked', job: null, jobSource: null, saveMessage: '', message: 'Scarto richiesto. Un nuovo lavoro attende l’arresto e la pulizia del motore.' });
    try { await this.#request(`/v1/jobs/${id}`, { method: 'DELETE', token, body: {} }); }
    catch (error) { if (linkGeneration === this.#generation && generation === this.#jobGeneration) this.#jobFailure(error); }
  }

  #releasePreviews() { for (const preview of this.#previews) preview.dispose(); }

  reconcileSongs(songs) {
    const source = this.state.jobSource;
    if (!source || this.state.sourceChanged || this.state.status !== 'job') return;
    const asset = songs.find(song => song.id === source.songId)?.audio?.original;
    if (asset?.id === source.assetId && asset.hash === source.hash) return;
    this.#releasePreviews();
    this.#saveController?.abort();
    this.#paint({ sourceChanged: true, saveMessage: 'La traccia con voce è cambiata o il brano è stato rimosso. Questo risultato appartiene alla sorgente precedente: puoi scaricarlo o scartarlo.' });
    if (this.state.job?.phase !== 'ready' && !this.state.saving) {
      void this.cancelJob();
      this.#paint({ message: `Generazione annullata per «${source.title || source.songId}»: la traccia con voce è cambiata.` });
    }
  }

  createPreview() {
    const generation = this.#jobGeneration, job = this.state.job;
    if (job?.phase !== 'ready' || this.state.sourceChanged) throw new Error('Anteprima non più disponibile.');
    this.#releasePreviews();
    const controller = new AbortController();
    const preview = { id: job.id, size: job.result.size, hash: job.result.sha256, signal: controller.signal,
      read: async (start, end) => {
        if (controller.signal.aborted) throw new DOMException('Anteprima chiusa.', 'AbortError');
        const bytes = await this.#resultRange(generation, job, start, end, controller.signal);
        if (controller.signal.aborted) throw new DOMException('Anteprima chiusa.', 'AbortError');
        return bytes;
      },
      dispose: () => { this.#previews.delete(preview); controller.abort(); },
    };
    this.#previews.add(preview);
    return preview;
  }

  async #resultRange(generation, job, start, end, signal) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start
      || end > job.result.size || end - start > COMPANION_CHUNK_BYTES) throw new Error('Intervallo del risultato fuori limite.');
    const response = await this.#jobRequest(generation, `/v1/jobs/${job.id}/result`, { binary: true, signal, headers: { Range: `bytes=${start}-${end - 1}` } });
    if (response.status !== 206 || response.range !== `bytes ${start}-${end - 1}/${job.result.size}`
      || response.bytes.length !== end - start) throw new Error('Intervallo del risultato non valido.');
    return response.bytes;
  }

  async downloadResult(writable, expectedId = this.#job, signal) {
    const generation = expectedId === this.#job ? this.#jobGeneration : null, job = this.state.job;
    try {
      if (expectedId !== this.#job || job?.phase !== 'ready') throw new Error('Risultato non più disponibile.');
      const hash = new Sha256();
      for (let start = 0; start < job.result.size; start += COMPANION_CHUNK_BYTES) {
        const end = Math.min(start + COMPANION_CHUNK_BYTES, job.result.size);
        const bytes = await this.#resultRange(generation, job, start, end, signal);
        hash.update(bytes); await writable.write(bytes);
        if (generation !== this.#jobGeneration) throw new DOMException('Lavoro cambiato.', 'AbortError');
      }
      if (hash.hex() !== job.result.sha256) throw new Error('Hash del risultato non corrispondente.');
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => {});
      if (generation !== null && generation === this.#jobGeneration) this.#paint({ message: error.message });
      throw error;
    }
  }

  async saveGenerated(api) {
    const generation = this.#jobGeneration, job = this.state.job, source = this.state.jobSource;
    if (!source || job?.phase !== 'ready' || this.state.sourceChanged || this.state.saveUncertain || this.state.saving || this.state.saved) throw new Error('Risultato non disponibile per il salvataggio.');
    const controller = new AbortController(); this.#jobRequests.add(controller); this.#saveController = controller;
    const check = () => {
      if (generation !== this.#jobGeneration || controller.signal.aborted) throw new DOMException('Lavoro cambiato.', 'AbortError');
      if (this.state.sourceChanged) throw new Error('La sorgente del lavoro è cambiata.');
    };
    const request = async (path, options = {}) => {
      check(); const value = await api.request(path, { ...options, revision: true, signal: controller.signal }); check(); return value;
    };
    let id, commitSent = false;
    this.#paint({ saving: true, saveMessage: 'Salvataggio della base in corso…' });
    try {
      const created = await request(`/songs/${source.songId}/audio/generated`, { method: 'POST', body: {
        size: job.result.size, hash: job.result.sha256, provenance: { model: 'mdx-karaoke',
          modelHash: 'bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4', profile: 'cpu-fp32-mp3-256k-v1',
          componentVersion: this.state.version, sourceAssetId: source.assetId, sourceHash: source.hash } } });
      id = created.id;
      if (!/^[a-f0-9-]{36}$/.test(id) || created.chunkBytes !== COMPANION_CHUNK_BYTES) throw new Error('Caricamento generato non valido.');
      let index = 0;
      await this.downloadResult({
        write: async bytes => { await request(`/audio/generated/${id}/chunks/${index++}`, { method: 'PUT', body: bytes }); },
        close: async () => {}, abort: async () => {},
      }, job.id, controller.signal);
      check(); commitSent = true;
      const result = await request(`/audio/generated/${id}/commit`, { method: 'POST', body: {} });
      this.#paint({ saved: true, saveMessage: 'Base salvata nel brano.', message: 'Base salvata nel brano. Puoi scartare il risultato temporaneo.' });
      return result;
    } catch (error) {
      if (!commitSent) error.rejected = true;
      if (generation === this.#jobGeneration && commitSent && !error.rejected) this.#paint({ saveUncertain: true });
      if (generation === this.#jobGeneration) this.#paint({ saveMessage: this.state.saveUncertain
        ? 'Esito del salvataggio incerto. Ricarica lo studio prima di riprovare. Il risultato temporaneo resta disponibile entro la scadenza.'
        : `${error.message} Il risultato temporaneo resta disponibile entro la scadenza.` });
      throw error;
    } finally {
      this.#jobRequests.delete(controller);
      if (this.#saveController === controller) this.#saveController = null;
      if (generation === this.#jobGeneration) this.#paint({ saving: false });
      if (id && !commitSent && !controller.signal.aborted) {
        try { await api.request(`/audio/generated/${id}`, { method: 'DELETE', revision: true }); } catch { /* Scadenza staging entro cinque minuti. */ }
      }
    }
  }

  async testFile(file) {
    if (!this.#token || this.#busy) return;
    if (!file || file.size <= 0 || file.size > COMPANION_FILE_BYTES) {
      this.#paint({ message: 'Scegli un file di prova fra 1 byte e 1 MiB.' }); return;
    }
    const generation = this.#generation;
    this.#busy = true;
    const request = (path, options) => {
      if (generation !== this.#generation) throw new DOMException('Collegamento cambiato.', 'AbortError');
      return this.#request(path, options);
    };
    this.#paint({ status: 'transfer', message: 'Trasferimento del file di prova…' });
    let transfer;
    try {
      transfer = await request('/v1/transfers', { method: 'POST', body: { size: file.size } });
      if (!/^[A-Za-z0-9_-]{32}$/.test(transfer.id) || transfer.chunkBytes !== COMPANION_CHUNK_BYTES) throw new Error('Trasferimento non valido.');
      for (let start = 0, index = 0; start < file.size; start += COMPANION_CHUNK_BYTES, index++) {
        const end = Math.min(start + COMPANION_CHUNK_BYTES, file.size);
        const bytes = new Uint8Array(await file.slice(start, end).arrayBuffer());
        await request(`/v1/transfers/${transfer.id}/chunks/${index}`, { method: 'PUT', body: bytes });
      }
      const complete = await request(`/v1/transfers/${transfer.id}/complete`, { method: 'POST', body: {} });
      if (complete.size !== file.size || !/^[a-f0-9]{64}$/.test(complete.sha256)) throw new Error('Verifica del file non valida.');
      // Confronto per blocchi con il File originale, senza raccogliere il download in un Blob.
      for (let start = 0; start < file.size; start += COMPANION_CHUNK_BYTES) {
        const end = Math.min(start + COMPANION_CHUNK_BYTES, file.size);
        const response = await request(`/v1/transfers/${transfer.id}`, { binary: true, headers: { Range: `bytes=${start}-${end - 1}` } });
        const original = await file.slice(start, end).arrayBuffer();
        if (response.status !== 206 || response.range !== `bytes ${start}-${end - 1}/${file.size}`
          || response.bytes.length !== end - start || await digest(response.bytes) !== await digest(original)) throw new Error('I byte restituiti non coincidono con il file originale.');
      }
      await request(`/v1/transfers/${transfer.id}`, { method: 'DELETE', body: {} }); transfer = null;
      if (generation === this.#generation) this.#paint({ status: 'linked', message: `Scambio verificato: ${file.size} byte restituiti identici. File temporaneo scartato. Nessuna separazione eseguita.` });
    } catch (error) {
      if (generation === this.#generation) {
        if (error.code === 'LINK_EXPIRED' || !error.code) { void this.disconnect(); this.#paint({ message: error.message }); }
        else this.#paint({ status: 'linked', message: error.message });
      }
    } finally {
      if (generation === this.#generation) {
        this.#busy = false;
        if (transfer) {
          try { await request(`/v1/transfers/${transfer.id}`, { method: 'DELETE', body: {} }); } catch {}
        }
      }
    }
  }
}
