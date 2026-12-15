# Local development

VocalSheet is a local-only project. Work in this checkout using npm and the local Node/Vite servers.

- Do not register, synchronize, upload, publish or deploy this project to ChatGPT Sites or any other hosting service unless the user explicitly requests it.
- Keep development, preview and production servers bound to `127.0.0.1` by default.
- Preserve local browser data and keep API credentials in the untracked `.env` file.

## Orientamento

VocalSheet è uno studio locale per libreria brani, scalette e fogli A4 per cantanti. L'interfaccia e i messaggi per l'utente sono in italiano.

Prima di intervenire, leggi i file pertinenti:

- [README.md](README.md): avvio, funzionalità e ricerca dei testi.
- [docs/architecture.md](docs/architecture.md): moduli, flussi e dati persistenti.
- [docs/decisions.md](docs/decisions.md): decisioni da preservare e motivazioni ricavabili dall'implementazione.

Il codice e `package.json` descrivono il comportamento effettivo. Se trovi discrepanze nella documentazione, verifica l'implementazione e aggiorna i documenti coinvolti nella stessa modifica. Le decisioni documentate non sono una roadmap di funzionalità da implementare.

## Metodo di lavoro

- Parti da `git status --short` e leggi il diff dei file che devi modificare. Il checkout può contenere lavoro dell'utente: non annullarlo, non ripulirlo e non includerlo in commit senza una richiesta pertinente.
- Per interventi articolati, esplicita brevemente obiettivo, parti coinvolte, vincoli sui dati e verifica prevista. Mantieni il piano vicino al lavoro; non creare file di stato o backlog per ogni intervento.
- Scegli la modifica più circoscritta che risolve il problema. Evita riformattazioni globali, migrazioni di stack e nuove dipendenze se non servono al compito.
- Riutilizza gli script npm esistenti. Aggiorna `package-lock.json` con npm se cambi le dipendenze; non modificarlo a mano.
- Non leggere o stampare `.env` per orientarti: usa `.env.example`. Non sovrascrivere una configurazione esistente e non aggiungere credenziali, cookie, backup personali o profili browser al repository.
- Per verifiche che scrivono dati, usa fixture e profili browser temporanei. Non svuotare LocalStorage e non importare backup di prova nel profilo personale.
- Se una porta è occupata, verifica quale processo la usa; non fermare processi sconosciuti e non cambiare automaticamente porta o hostname. L'origine determina i cookie di sessione; il workspace dipende da `VOCALSHEET_DB`.
- A fine lavoro riporta risultato, verifiche eseguite e limiti rimasti. Distingui le prove simulate da una verifica sui cataloghi reali.
Infine fai un commit automatico (senza push) secondo le convenzioni concordate.

## Commit

- Tutti i nuovi commit creati dagli agenti devono seguire [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/): `<tipo>[scope opzionale][!]: <descrizione>`.
- Usa `feat` per nuove funzionalità, `fix` per correzioni e tipi coerenti come `docs`, `refactor`, `test`, `build`, `ci`, `chore`, `perf`, `style` o `revert` per gli altri interventi. Tipo e scope devono essere in minuscolo.
- Scrivi una descrizione breve e concreta; aggiungi uno scope solo quando chiarisce la parte coinvolta, per esempio `fix(lyrics): preserve credits when editing songs`.
- Segnala modifiche incompatibili con `!` prima dei due punti oppure con un footer `BREAKING CHANGE: <descrizione>`. Se serve un corpo, separalo dal titolo con una riga vuota e spiega motivazione, comportamento e verifiche pertinenti.
- Prima del commit controlla il diff in staging e l'identità effettiva con `git var GIT_AUTHOR_IDENT` e `git var GIT_COMMITTER_IDENT`. Usa l'identità Git locale del repository; non cambiare la configurazione globale o quella di altri repository.

## Convenzioni e vincoli

- JavaScript ESM senza TypeScript o framework UI; CSS personalizzato. Segui lo stile del file: due spazi, apici singoli e punto e virgola nel JavaScript.
- Tieni validazione, riordino e parsing intervalli in `src/model.js`; paginazione in `src/pagination.js`; stato iniziale vuoto in `src/data.js`.
- `src/main.js` coordina stato, rendering, eventi, backup e PDF. Usa le convenzioni `data-action`, la mappa `actions`, `persist()` e `refreshIcons()` dove pertinenti.
- Il rendering usa stringhe HTML: applica `escape()` ai dati di utenti e provider e mantieni la validazione degli URL delle copertine. Non inserire HTML proveniente dai testi.
- Conserva etichette accessibili, gestione del focus nelle modali, scorciatoie e alternative al drag & drop. Le modifiche responsive non devono compromettere stampa e modalità palco.
- Il workspace è in SQLite, con migrazioni SQL numerate. Non leggere, scrivere o cancellare il vecchio LocalStorage; non importare i vecchi backup. Il formato portabile è `vocalsheet-database-backup` versione 2 in archivio `.vsb`; conserva l'importazione JSON versione 1 senza audio. Il contratto è in [docs/audio.md](docs/audio.md). Usa database e directory media temporanei per i test, mai account di prova nel DB personale.
- Gli audio sono file privati immutabili, associati al brano per proprietario e ruolo. Mantieni upload/backup a flusso, Range autenticati, quota, staging, pin durante le copie e pulizia differita. Configura DB e media come coppia; non esporre lo storage via Vite o statici. Il connettore Deezer completo usa l’ARL personale nel `.env`, soltanto per gli amministratori locali: conserva acquisizione a flusso e commit atomico di audio/associazione. Ricerca e anteprima non sostituiscono il download completo; le fixture non provano la disponibilità del servizio reale.
- YouTube Music usa yt-dlp e FFmpeg esterni, senza cookie, shell o configurazioni personali; mantieni argomenti controllati, pipe limitate e arresto dei processi durante annullamento/timeout. Le associazioni dei provider sono indipendenti dall’origine dell’asset e dal testo. Conserva importazione dei backup precedenti e provenienza dei nuovi audio.
- Le API derivano il proprietario dalla sessione. Preserva chiavi composte per utente, CSRF/origine, hash dei token e revisione `ETag`/`If-Match` in transazione. Non sostituire le operazioni specifiche con riscritture dell’intero JSON. Non mostrare “Salvato” prima del commit e conserva l’input nei conflitti.
- Le cover salvate sono BLOB privati. Conserva upload manuale, limiti, MIME/firme e backup con hash. Mantieni i controlli separati sui CDN e sugli indirizzi pubblici dei servizi audio. Non usare URL remoti per i brani confermati.
- La nuova libreria e le nuove scalette partono vuote. I brani sono condivisi per ID fra scalette: una modifica in libreria si riflette in tutte le scalette che li referenziano.
- Ricerca esplicita tramite `src/lyrics-search.js` e `POST /api/lyrics/search`. Invia solo i metadati necessari a LRCLIB o Better Lyrics (anche per QQ Music e KuGou). Preserva crediti, scelta della versione, sostituzione in bozza e `lyricsOrigin` facoltativa. Nessuna chiave o sessione esterna.
- La 009 si avvia anche aprendo il DB da Vite o dal comando di backup. Prima di intervenire sui dati reali segui [la procedura di recupero](docs/conversione-brani.md). Per le prove usa copie isolate dei sorgenti senza ambiente personale e la coppia DB/media temporanea.
- Anteprima, stampa e PDF condividono la paginazione. Mantieni la coerenza tra `PAPER`, CSS A4, `paperHTML()` e `drawPage()`; il PDF jsPDF attuale è raster.

## Comandi

Richiede Node.js 22.9 o superiore. Esegui dalla radice del checkout, in PowerShell.

| Comando | Uso |
| --- | --- |
| `npm ci` | Installazione riproducibile dal lockfile; sostituisce `node_modules`, da usare solo quando serve installare le dipendenze. |
| `npm run dev` | Vite su `http://127.0.0.1:5173`, porta fissa. |
| `npm test` | Suite Node: DB/API/auth, backup, modello, paginazione, connettori e parser dei testi e UI jsdom. |
| `npm run build` | Build locale in `dist/`, senza pubblicazione. |
| `npm run preview` | Anteprima Vite su `http://127.0.0.1:4173`. |
| `npm start` | Serve `dist/` e `/api` su `127.0.0.1:3000`; legge `.env` se presente. |
| `npx playwright install chromium` | Installa il browser di test, solo se manca. |
| `npm run test:browser` | Test browser di accesso, UI, A4/PDF e ricerca con cataloghi simulati e DB temporanei. |
| `npm run admin:init` | Primo admin con password interattiva nascosta; solo se non esiste un admin. |
| `npm run admin:recover` | Ripristina accesso a un admin esistente e revoca le sue sessioni. |
| `npm run db:backup -- PERCORSO` | Snapshot SQLite fuori dal repository, senza sovrascrittura. |
| `npm run db:restore -- PERCORSO` | Ripristina snapshot nella destinazione DB vuota, a server fermi. |
| `npm audit` | Controllo dipendenze quando pertinente; non eseguire correzioni automatiche indiscriminate. |

## Verifiche proporzionate alla modifica

Non sono configurati lint o typecheck. Non inventare comandi e non aggiungere test che rispecchiano soltanto l'implementazione.

| Area modificata | Verifica |
| --- | --- |
| Solo documentazione | Controlla percorsi, link relativi e corrispondenza di comandi e affermazioni con il codice. |
| Modello, migrazioni, paginazione | `npm test` e `npm run build`; aggiungi casi di regressione per perdita dati, riferimenti, Unicode o overflow pertinenti. |
| UI o CSS | `npm test`, `npm run build` e verifica in browser dei flussi coinvolti, incluse tastiera e dimensioni ristrette. |
| A4, stampa o PDF | Controlli UI più anteprima, stampa ed esportazione con testi lunghi, una/due colonne e selezione pagine. jsdom non verifica il layout effettivo. |
| Ricerca o importazione testi | `npm test`, `npm run build` e `npm run test:browser`. |
| Server o configurazione Vite | `npm test`, `npm run build` e controllo del server locale coinvolto, inclusi binding e rotte. |

Playwright avvia Vite oppure riusa il server già attivo sulla porta 5173 (`reuseExistingServer: true`): verifica che sia questo checkout. I test usano contesti temporanei e non richiedono il login personale. Le richieste API dei browser di test sono inoltrate a server HTTP/SQLite temporanei: non creare account nel DB del server Vite riusato. Non considerare i test simulati una prova della disponibilità dei servizi reali.

Quando cambiano un contratto, un comando o una decisione strutturale, aggiorna la documentazione pertinente. Aggiungi un `AGENTS.md` di sottocartella solo quando servono istruzioni specifiche che non appartengono alla radice.
