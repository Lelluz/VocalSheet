# VocalSheet

Uno studio essenziale per creare scalette, organizzare i brani e preparare fogli A4 per cantanti. Interfaccia in italiano, responsive e utilizzabile con tastiera.

## Avvio

Richiede Node.js 22.9 o superiore.

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Apri l’indirizzo locale indicato da Vite, normalmente `http://localhost:5173`.

Per servire la build di produzione con il proxy Musixmatch:

```powershell
npm run build
npm start
```

Il server serve l’app e `/api` sulla stessa origine, normalmente `http://localhost:3000`. La porta è configurabile con `PORT`.

## Musixmatch

Imposta la tua chiave in `.env` e riavvia il server:

```dotenv
MUSIXMATCH_API_KEY=la_tua_chiave
PORT=3000
```

La chiave viene letta esclusivamente dal server. Non usare il prefisso `VITE_` e non includere `.env` nel controllo versione. Il proxy usa gli endpoint ufficiali `track.search` e `track.lyrics.get` di Musixmatch v1.1, con ricerca distinta per titolo e artista, timeout, gestione di chiavi non valide, quote esaurite e testi non disponibili.

La disponibilità e l’estensione dei testi dipendono dal piano e dalla licenza Musixmatch: l’app conserva il testo effettivamente restituito e l’attribuzione, indica le risposte parziali riconoscibili e non cerca di completarle automaticamente. Puoi modificare il testo usando contenuti che hai il diritto di utilizzare. Per informazioni, consulta la [documentazione ufficiale Musixmatch](https://github.com/musixmatch/musixmatch-sdk/blob/master/swagger/swagger.json).

Il catalogo iniziale contiene sei brani dimostrativi originali, con testi e copertine originali in SVG. Non contiene testi di canzoni commerciali.

### Hosting statico

La build `dist/` è una SPA distribuibile su hosting statico, incluso Sites. In questa modalità la libreria locale, l’editor, l’anteprima e il PDF sono utilizzabili; un hosting statico non esegue il proxy Node. Per abilitare la ricerca Musixmatch su un hosting statico, ospita il proxy su un server e imposta `VITE_API_BASE` prima della build, oppure inoltra `/api` al server tramite reverse proxy. Preferisci un reverse proxy sulla stessa origine; per un dominio separato devi configurare CORS e il controllo degli accessi sul tuo proxy. Non esporre la chiave nel client.

## Funzionalità

- Creazione, modifica, duplicazione ed eliminazione delle scalette; data, luogo e descrizione del live.
- Libreria locale con ricerca per titolo, artista e album; creazione e modifica dei brani.
- Drag & drop dei brani, con alternative accessibili “Sposta verso l’alto” e “Sposta verso il basso”.
- Editor di testo con sezioni `[STROFA]`, `[RITORNELLO]`, `[BRIDGE]`, tonalità, BPM, durata e note.
- Anteprima A4 con impaginazione automatica a una o due colonne, intestazione su ogni pagina e indicazione delle continuazioni.
- Carattere e dimensione del testo configurabili.
- PDF lato client dell’intera scaletta, della pagina visibile o di intervalli come `1-3, 5`.
- Stampa A4 con la stessa selezione di pagine e regole `@media print`.
- Modalità palco con navigazione tramite frecce, Page Up/Down e barra spaziatrice; Esc per uscire.
- LocalStorage con backup JSON, validazione e importazione con conferma della sostituzione.
- Gestione di liste vuote, errori API, memoria piena e copertine mancanti.

Le modifiche ai brani della libreria si riflettono in tutte le scalette che li contengono. I dati restano nel browser e non vengono sincronizzati tra dispositivi: usa il backup per trasferirli o conservarli. La prima visita carica i caratteri da Google Fonts; senza rete vengono utilizzati i caratteri di sistema. Per l’uso locale senza Internet mantieni il server avviato. Non è una PWA con service worker.

## PDF e impaginazione

Il motore usa misure del testo effettive via Canvas. Suddivide le righe rispettando la larghezza della colonna, gestisce parole molto lunghe, sposta i titoli delle sezioni per mantenerli con le prime righe ed evita overflow verticali. Il PDF è generato da Canvas a doppia risoluzione e incorporato in jsPDF: supporta i caratteri disponibili nel browser, le copertine e l’impaginazione a due colonne. Il PDF è raster e il testo non è selezionabile. Per un PDF con testo selezionabile usa **Stampa → Salva come PDF**.

## Verifica

```powershell
npm test
npm run build
npm audit
```

I test comprendono intervalli PDF, paginazione lunga e Unicode, riordino, validazione dei backup, contratti del proxy Musixmatch con risposte simulate e interazioni DOM per creazione scalette, aggiunta/modifica brani, lettura, ricerca, impostazioni e salvataggio. I test DOM non sostituiscono una verifica visiva in un browser reale. La ricerca live richiede una chiave Musixmatch valida.

## Struttura

```text
src/main.js         Interfaccia, flussi, lettore, PDF e backup
src/style.css       Design responsive e stampa A4
src/model.js        Validazione, riordino e intervalli di pagine
src/pagination.js   Suddivisione testi in pagine e colonne
src/data.js         Catalogo originale e scalette iniziali
server/api.mjs      Proxy server-side Musixmatch
server/index.mjs    Server di produzione e asset statici
public/covers/      Copertine originali SVG
tests/             Test di logica, API e interazione DOM
```

Stack: JavaScript vanilla, Vite, CSS personalizzato, Lucide, jsPDF. Il CSS personalizzato permette un design coerente e una stampa precisa senza una dipendenza aggiuntiva da Tailwind.
