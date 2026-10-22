import { randomUUID, createHash } from 'node:crypto';
import { writeFileSync, appendFileSync, unlinkSync, createReadStream } from 'node:fs';
import { join } from 'node:path';
import { fail } from './auth.mjs';
import { isGeneratedProvenance } from '../src/model.js';

export const GENERATED_CHUNK = 65536;
const missing = () => fail(404, 'GENERATED_MISSING', 'Caricamento generato scaduto o non disponibile.');
const invalid = () => fail(400, 'GENERATED_INVALID', 'Metadati o blocco della base generata non validi.');

// Staging applicativo effimero, distinto dal risultato Python. Nessun token nel DB.
export function generatedUploads(db, storage) {
  const uploads = new Map();
  const dispose = upload => {
    if (!uploads.delete(upload.id)) return;
    try { unlinkSync(upload.path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    finally { upload.unpin(); upload.release(); }
  };
  const timer = setInterval(() => {
    if (!db.open) { clearInterval(timer); return; }
    for (const upload of uploads.values()) if (!upload.busy && (upload.expires <= Date.now()
      || !db.prepare('SELECT 1 FROM sessions WHERE token_hash=?').get(upload.session))) {
      try { dispose(upload); } catch (error) { console.error('Pulizia staging audio non riuscita:', error.code || error.name); }
    }
  }, 1000);
  timer.unref();
  return {
    create(session, songId, revision, body, source) {
      if (!body || Object.keys(body).length !== 3 || !isGeneratedProvenance(body.provenance)
        || !Number.isSafeInteger(body.size) || body.size <= 0 || body.size > Math.min(storage.limits.file, 32 * 1024 * 1024)
        || typeof body.hash !== 'string' || !/^[a-f0-9]{64}$/.test(body.hash)) throw invalid();
      if (!source || source.id !== body.provenance.sourceAssetId || source.hash !== body.provenance.sourceHash) throw fail(409, 'GENERATED_SOURCE', 'La traccia con voce è cambiata. Genera una nuova base.');
      if (source.size > 100 * 1024 * 1024 || source.duration > 300) throw invalid();
      const release = storage.reserve(session.id);
      const id = randomUUID(), path = join(storage.root, 'temporary', id);
      let unpin = () => {};
      try {
        unpin = storage.pin(db, [source.storage_key]);
        writeFileSync(path, '', { flag: 'wx', mode: 0o600 });
        uploads.set(id, { id, path, release, unpin, userId: session.id, session: session.token_hash, songId, revision,
          source, ...body, received: 0, expires: Date.now() + 300000, busy: false });
        return { id, chunkBytes: GENERATED_CHUNK };
      } catch (error) { unpin(); release(); throw error; }
    },
    get(id, session) {
      const upload = uploads.get(id);
      if (!upload || upload.userId !== session.id || upload.session !== session.token_hash) throw missing();
      if (upload.expires <= Date.now()) { if (!upload.busy) dispose(upload); throw missing(); }
      if (upload.busy) throw fail(409, 'GENERATED_BUSY', 'Caricamento già in corso.');
      return upload;
    },
    async chunk(upload, req, index, check) {
      const remaining = upload.size - upload.received;
      if (index !== upload.received / GENERATED_CHUNK || remaining <= 0 || req.headers['content-type'] !== 'application/octet-stream') throw invalid();
      upload.busy = true;
      const timer = setTimeout(() => req.destroy(), Math.min(8000, Math.max(1, upload.expires - Date.now())));
      try {
        const expected = Math.min(GENERATED_CHUNK, remaining), chunks = []; let size = 0;
        for await (const bytes of req.iterator({ destroyOnReturn: false })) {
          size += bytes.length; if (size > expected) throw invalid(); chunks.push(bytes);
        }
        check();
        if (Date.now() >= upload.expires || size !== expected) throw invalid();
        appendFileSync(upload.path, Buffer.concat(chunks)); upload.received += size;
        return { received: upload.received };
      } finally { clearTimeout(timer); upload.busy = false; }
    },
    async verifySource(upload) {
      const hash = createHash('sha256'); let size = 0;
      for await (const bytes of createReadStream(storage.filePath(upload.source.storage_key))) {
        size += bytes.length;
        if (size > upload.source.size) throw fail(409, 'GENERATED_SOURCE', 'Dimensione della traccia con voce non corrispondente.');
        hash.update(bytes);
      }
      if (size !== upload.source.size || hash.digest('hex') !== upload.provenance.sourceHash) throw fail(409, 'GENERATED_SOURCE', 'Hash della traccia con voce non corrispondente. Nessuna base salvata.');
    },
    dispose,
    close() { clearInterval(timer); for (const upload of uploads.values()) dispose(upload); },
  };
}
