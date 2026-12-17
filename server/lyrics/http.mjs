import { fail } from '../auth.mjs';
import { invalidResponse } from './common.mjs';

const maxBytes = 2 * 1024 * 1024;
const unavailable = () => fail(502, 'LYRICS_UNAVAILABLE', 'Fonte dei testi non raggiungibile. Riprova più tardi.');
const limited = seconds => Object.assign(fail(429, 'LYRICS_RATE', 'Limite temporaneo della fonte. Attendi prima di riprovare.'),
  { retryAfter: seconds });

function retryDelay(value, now) {
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - now) / 1000);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 1;
}

async function readJson(response, signal) {
  if (!response.body || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type'))
    || Number(response.headers.get('content-length')) > maxBytes) throw invalidResponse();
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    signal.throwIfAborted();
    size += chunk.length;
    if (size > maxBytes) throw invalidResponse();
    chunks.push(chunk);
  }
  signal.throwIfAborted();
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
  catch { throw invalidResponse(); }
}

// Un client per servizio HTTP. Il limite vale anche per le letture di dettaglio.
export function lyricsClient({ fetchImpl = fetch, now = Date.now, timeoutMs = 10000, reportBusy = false } = {}) {
  let nextRequest = 0;
  let pending = false;
  return async (url, { signal, provider }) => {
    signal?.throwIfAborted();
    const start = now();
    if (pending || start < nextRequest) throw limited(Math.max(1, Math.ceil((nextRequest - start) / 1000)));
    nextRequest = start + 1000;
    pending = true;
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    let response;
    try {
      response = await fetchImpl(url, { signal: combined, redirect: 'error', credentials: 'omit',
        headers: { Accept: 'application/json', 'User-Agent': 'VocalSheet/1.0.0 (http://127.0.0.1:3000/)' } });
      combined.throwIfAborted();
      if (response.status === 429 || response.status === 503) {
        const time = now();
        const delay = retryDelay(response.headers.get('retry-after'), time);
        nextRequest = time + delay * 1000;
        if (reportBusy && response.status === 503) {
          throw Object.assign(fail(503, 'LYRICS_BUSY', 'Fonte temporaneamente occupata.'), { retryAfter: delay });
        }
        throw limited(delay);
      }
      if (response.status === 401) throw fail(502, 'LYRICS_AUTH', 'La fonte richiede una chiave o un accesso esterno.');
      if (response.status === 403) throw fail(502, 'LYRICS_FORBIDDEN', 'Accesso negato dalla fonte dei testi.');
      if (response.status === 404) throw fail(404, 'LYRICS_NOT_FOUND', 'La versione richiesta non è disponibile.');
      if (response.status !== 200 || response.redirected) throw unavailable();
      if (provider && response.headers.has('x-provider') && response.headers.get('x-provider') !== provider) throw invalidResponse();
      return await readJson(response, combined);
    } catch (error) {
      signal?.throwIfAborted();
      if (timeout.aborted) throw fail(504, 'LYRICS_TIMEOUT', 'La fonte dei testi non ha risposto in tempo.');
      if (error.status && error.code?.startsWith('LYRICS_')) throw error;
      throw unavailable();
    } finally {
      pending = false;
      if (response?.body && !response.bodyUsed) response.body.cancel().catch(() => {});
    }
  };
}
