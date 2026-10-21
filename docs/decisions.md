# Decisioni di progetto

Questo registro raccoglie i vincoli espliciti di sviluppo locale e le scelte osservabili nel codice al 21 ottobre 2026. Le motivazioni tecniche sintetizzano l'implementazione e il README; non attestano approvazioni storiche ulteriori. Non contiene proposte da realizzare.

Quando una richiesta cambia una di queste scelte, aggiorna la voce interessata con comportamento, motivazione, conseguenze e verifiche della nuova implementazione. Non trasformare dettagli temporanei in vincoli permanenti.

## D01 — Esecuzione locale

**Stato:** vincolo esplicito del progetto.

Il checkout si sviluppa con npm e server Node/Vite locali. Non registrare, sincronizzare, caricare, pubblicare o distribuire su ChatGPT Sites o altri servizi senza una richiesta esplicita dell'utente. Sviluppo, preview e server di produzione sono vincolati a `127.0.0.1` per impostazione predefinita.

Le porte Vite sono fisse per evitare cambi di origine e apparente perdita dei dati. `PORT` configura il server Node. L'esecuzione locale non significa assenza di rete: Musixmatch, copertine remote e Google Fonts possono richiederla.

**Riferimenti:** [AGENTS.md](../AGENTS.md), [package.json](../package.json), [server/index.mjs](../server/index.mjs).

## D02 — Database locale, account privati e nuovi backup

**Stato:** implementata con il [piano database](piano-database-utenti.md).

SQLite su disco locale, SQL parametrizzato e migrazioni numerate sostituiscono LocalStorage. Il passaggio parte da zero per richiesta esplicita: lo storage precedente non viene letto, modificato o cancellato, e i vecchi backup sono rifiutati. Il nuovo backup `vocalsheet-database-backup` versione 1 include BLOB base64 con hash; limite 100 MiB, verificato anche prima di ogni commit per garantire il successivo ripristino. Gli snapshot completi usano l’API SQLite, fuori dal repository.

I contenuti sono privati per ID utente derivato dalla sessione; chiavi esterne composte impediscono riferimenti incrociati. L’admin gestisce account ma non impersona utenti né consulta librerie altrui. L’isolamento applicativo non cifra il file contro il proprietario della macchina. Il DB non è un asset statico: vietato in public/dist, download Vite bloccato anche via @fs.

**Riferimenti:** [db.mjs](../server/db.mjs), [migrations](../server/migrations/001-initial.sql), [backups.mjs](../server/backups.mjs), [database.test.mjs](../tests/database.test.mjs).

## D03 — Workspace vuoto e brani condivisi

**Stato:** implementata.

Ogni account nasce con libreria/scalette vuote e impostazioni predefinite. Non esiste più pulizia degli esempi all’avvio. Una scaletta contiene riferimenti ordinati ai brani dello stesso account: le modifiche al brano si riflettono in tutte le scalette che lo usano. Eliminare dalla libreria elimina i riferimenti; rimuovere dalla scaletta conserva il brano. Ordine, unicità e selezioni valide vengono conservati in transazione. Gli ID Musixmatch possono coincidere fra account indipendenti.

**Riferimenti:** [data.js](../src/data.js), [model.js](../src/model.js), [app-api.mjs](../server/app-api.mjs).

## D04 — Musixmatch attraverso l'estensione locale

**Stato:** implementata.

L'interfaccia ricerca e importa attraverso un'estensione Manifest V3 non pacchettizzata in Brave, Chrome o Edge. Una scheda dedicata per ogni scheda VocalSheet usa la sessione ordinaria del sito. L'utente completa login e verifiche nel browser.

Non servono chiavi Musixmatch, copia di cookie o credenziali Google nell'app. L'estensione non richiede accesso ai cookie e passa soltanto risultati e testi normalizzati. Le associazioni fra schede risiedono nello storage di sessione dell'estensione. Scollegare non chiude la scheda e non esegue logout.

Il ponte accetta pagine HTTP loopback con il marcatore VocalSheet; worker e policy limitano mittenti e destinazioni. I controlli di origine, frame, URL e campi esportati fanno parte del contratto. Non ampliare i permessi per risolvere un errore del parser. Se il sito non rende disponibile il testo, il percorso previsto è un messaggio comprensibile e la possibilità di inserimento manuale.

L’importazione senza testo richiede una scelta esplicita dopo l’errore. La fonte e il collegamento originale sono conservati anche dopo modifiche personali. La sincronizzazione interroga solo quel brano, su pulsante e conferma preventiva, senza controlli periodici o ricerca approssimativa: sostituisce testo e metadati disponibili e preserva tonalità, BPM e note. Brano e nuova cover sono aggiornati insieme, con sessione, revisione e rollback; errori o testo assente conservano il brano. I reindirizzamenti alla pagina canonica sono accettati solo verificando l’identità, senza ampliare host o permessi.

**Riferimenti:** [src/musixmatch-client.js](../src/musixmatch-client.js), [extension/musixmatch/manifest.json](../extension/musixmatch/manifest.json), [extension/musixmatch/AGENTS.md](../extension/musixmatch/AGENTS.md).

## D05 — Proxy Node diagnostico separato e protetto

**Stato:** implementata.

Le rotte `/api/status`, `/api/search`, `/api/lyrics` conservano i nomi ma sono disabilitate per impostazione predefinita. L’attivazione esplicita `VOCALSHEET_DIAGNOSTICS=1` richiede comunque un admin autenticato. Il proxy non condivide la sessione Musixmatch del browser e non è un fallback dell’interfaccia. Non servono chiavi API o copia dei cookie.

**Riferimenti:** [app-api.mjs](../server/app-api.mjs), [api.mjs](../server/api.mjs), [.env.example](../.env.example).

## D06 — JavaScript vanilla e CSS personalizzato

**Stato:** implementata.

L'app usa moduli ESM, Vite, Lucide e jsPDF. L'interfaccia è resa con HTML e azioni delegate; la logica indipendente dal DOM è separata in moduli dedicati. Il CSS personalizzato gestisce stile, responsive e stampa precisa senza Tailwind.

Il tema dell’interfaccia può seguire il sistema oppure essere chiaro/scuro. La preferenza è privata per account in `user_settings`, inclusa nel backup come campo opzionale `settings.theme`, senza usare LocalStorage. I backup versione 1 precedenti restano validi e assumono il tema di sistema; i nuovi backup con tema richiedono l’app aggiornata. La pagina di accesso segue il dispositivo. Il foglio A4 resta bianco su schermo e in stampa/PDF, così la scelta estetica dell’interfaccia non cambia l’output. Verifica: compatibilità dei backup e persistenza, cambio tema da tastiera/mobile e colori del foglio in browser.

Mantieni queste convenzioni negli interventi ordinari. Una migrazione a framework, TypeScript o altra libreria grafica costituisce un cambiamento di architettura da motivare rispetto al compito, non una preparazione necessaria per lavorare con agenti.

**Riferimenti:** [package.json](../package.json), [src/main.js](../src/main.js), [src/style.css](../src/style.css).

## D07 — Paginazione condivisa e PDF raster

**Stato:** implementata.

La misura del testo via Canvas alimenta una paginazione comune a lettura, anteprima, stampa e PDF. L'impaginazione gestisce una/due colonne, Unicode, parole lunghe e intestazioni di sezione. Il PDF client incorpora immagini delle pagine disegnate a doppia risoluzione in jsPDF; il testo non è selezionabile. Il salvataggio tramite stampa del browser è l'alternativa prevista per testo selezionabile.

Una modifica di font, dimensioni o geometria va controllata nelle rappresentazioni DOM, CSS di stampa e Canvas. I test di logica e jsdom non dimostrano l'assenza di difetti visivi nel browser.

**Riferimenti:** [src/pagination.js](../src/pagination.js), [src/main.js](../src/main.js), [src/style.css](../src/style.css).

## D08 — Sessioni locali e revisioni di scrittura

**Stato:** implementata.

L’installazione non offre registrazione pubblica né bootstrap HTTP. Il primo admin e il recupero sono comandi interattivi con password nascosta. Scrypt asincrono evita una seconda dipendenza nativa; salt/parametri sono salvati nell’hash, le verifiche sono limitate e confrontate a tempo costante. I cookie opachi HttpOnly non entrano in LocalStorage; il DB conserva il loro hash. Durate iniziali: 24 ore inattive, 7 giorni assoluti. Il cambio obbligatorio è imposto dal server. Google resta una fase futura, con ID interno indipendente dall’email.

Tutte le mutazioni controllano origine e CSRF. Il workspace usa ETag/If-Match e revisione in transazione. Il frontend invia operazioni specifiche serializzate, ferma la coda dopo errori, conserva l’input e consente copia di emergenza/riprova. Un conflitto richiede ricaricamento esplicito. Non si ripetono automaticamente creazioni di esito incerto. Logout invalida code e risposte della sessione precedente.

**Riferimenti:** [auth.mjs](../server/auth.mjs), [cli.mjs](../server/cli.mjs), [api-client.js](../src/api-client.js).

## D09 — Cover private e importazione completa

**Stato:** implementata.

Ricerca e testi continuano attraverso l’estensione, senza nuovi permessi. Il backend salva la cover pubblica in SQLite e restituisce una rotta privata. Solo `s.mxmcdn.net` HTTPS è consentito; DNS pubblico, IP vincolato alla connessione, nessun redirect, firma/MIME e limiti proteggono il download. Le fixture coprono l’allowlist; il comportamento del CDN reale va verificato separatamente. Se la cover fallisce, niente scritture parziali; salvare senza cover è una scelta esplicita. I risultati non salvati possono mostrare immagini remote. Una cover confermata resta utilizzabile con Musixmatch/CDN bloccati.

**Riferimenti:** [covers.mjs](../server/covers.mjs), [database.spec.mjs](../tests/browser/database.spec.mjs).
