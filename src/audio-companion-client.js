export const AUDIO_COMPANION_URL = 'http://127.0.0.1:47831';
export const COMPANION_CHUNK_BYTES = 64 * 1024;
export const COMPANION_FILE_BYTES = 1024 * 1024;
const digest = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');

// Un'istanza per scheda; nessun cookie, storage o ApiClient applicativo.
export class AudioCompanionClient {
  #token = null;
  #pair = null;
  #generation = 0;
  #requests = new Set();
  #listeners = new Set();
  #timer = null;
  #busy = false;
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
    this.#generation++;
    for (const controller of this.#requests) controller.abort();
    this.#requests.clear();
    clearTimeout(this.#timer);
    this.#timer = null; this.#token = null; this.#pair = null; this.#busy = false;
    this.state = { status: 'disconnected', message: 'Componente non collegato.' };
  }

  async #request(path, { method = 'GET', token = this.#token, scheme = 'Bearer', body, headers = {}, binary = false } = {}) {
    const generation = this.#generation;
    const controller = new AbortController(); this.#requests.add(controller);
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      if (token) headers.Authorization = `${scheme} ${token}`;
      if (body !== undefined && !(body instanceof Uint8Array)) {
        headers['Content-Type'] = 'application/json'; body = JSON.stringify(body);
      } else if (body !== undefined) headers['Content-Type'] = 'application/octet-stream';
      const response = await fetch(AUDIO_COMPANION_URL + path, { method, headers, body, signal: controller.signal,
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
      if (generation !== this.#generation) throw new DOMException('Collegamento cambiato.', 'AbortError');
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
    } finally { clearTimeout(timeout); controller.abort(); this.#requests.delete(controller); }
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
      this.#paint({ status: 'linked', code: null, message: 'Componente collegato. Puoi provare un file fino a 1 MiB.' });
      this.#heartbeat(generation);
    } catch (error) { if (generation === this.#generation) this.#fail(error); }
  }

  #heartbeat(generation) {
    this.#timer = setTimeout(async () => {
      try {
        await this.#request('/v1/link/heartbeat', { method: 'POST', body: {} });
        this.#heartbeat(generation);
      } catch (error) { if (generation === this.#generation) this.#fail(error); }
    }, 10000);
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
