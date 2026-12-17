// Una sola ricerca esplicita, senza DB e senza salvare le risposte.
import { readFile, stat } from 'node:fs/promises';
import { createTimingSearch } from './timing.mjs';
import { compareTiming, complete } from './alignment.mjs';

async function run() {
  const [source, title, artist, file, version, ...extra] = process.argv.slice(2);
  if (!source || !title || !artist || extra.length || (version && !/^(?:[1-9]|1\d|20)$/.test(version))) {
    throw new Error('Uso: node tools/karaoke/probe.mjs fonte titolo artista [testo.txt [numeroVersione]]');
  }
  let saved;
  if (file) {
    if ((await stat(file)).size > 2000000) throw new Error('File di testo troppo grande.');
    saved = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(file));
  }
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel);
  const search = createTimingSearch();
  const { results } = await search({ source, title, artist }, { signal: controller.signal })
    .finally(() => process.off('SIGINT', cancel));
  if (!results.length) return console.log('Nessuna versione trovata.');
  const summaries = results.map(({ externalId, status, metadata, lyrics, timing }, i) => {
    const { lines, missing, extra, issues } = compareTiming(saved ?? lyrics, timing);
    const words = lines.flatMap(line => line.words);
    return { versione: i + 1, externalId, metadata, status, offsetMs: timing.offsetMs,
      confronto: file ? 'file locale' : 'testo della fonte', righeAbbinate: lines.length,
      righeSenzaRiscontro: missing.length, righeSoloFonte: extra.length, inizi: lines.filter(l => l.start !== null).length,
      intervalli: lines.filter(complete).length, parole: words.length, intervalliParola: words.filter(complete).length,
      frammenti: timing.lines.reduce((sum, line) => sum + line.fragments.length, 0), anomalie: issues };
  });
  console.log(JSON.stringify(summaries, null, 2));
  if (!version) return;
  const chosen = results[Number(version) - 1];
  if (chosen?.status !== 'available') throw new Error('Versione non disponibile.');
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: false });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const origin = 'http://127.0.0.1:5173';
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + '/tools/karaoke/preview.html');
    await page.evaluate(async data => {
      const { preview } = await import('/tools/karaoke/preview.js');
      preview(data.text, data.timing);
    }, { text: saved, timing: chosen.timing });
    await page.waitForEvent('close', { timeout: 0 });
  } finally { await browser.close(); }
}

run().catch(error => {
  console.error(error.code || error.name, error.message);
  if (error.retryAfter) console.error('Attendi almeno ' + error.retryAfter + ' s.');
  process.exitCode = 1;
});
