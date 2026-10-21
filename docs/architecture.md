# Architettura di VocalSheet

Mappa dell’implementazione locale. Vedi [decisions.md](decisions.md) per i vincoli e [AGENTS.md](../AGENTS.md) per il metodo di lavoro. Il [piano database](piano-database-utenti.md) descrive lo scopo della transizione implementata.

## Componenti

| File | Responsabilità |
| --- | --- |
| `index.html` | Contenitori, lingua italiana, font e marcatore `vocalsheet-app=local-v1` per il ponte estensione. |
| `src/main.js` | Stato in memoria, accesso, gestione utenti, rendering/azioni, editor, palco, backup, stampa e PDF. |
| `src/api-client.js` | HTTP sulla stessa origine, CSRF, annullamento per sessione, ETag e coda di operazioni specifiche. |
| `src/model.js` | Validazione condivisa di brani, workspace, impostazioni e formato backup; riordino, intervalli e durata. |
| `src/data.js` | Stato iniziale vuoto. Nessuna lettura o pulizia del vecchio browser storage. |
| `src/pagination.js` | Geometria A4 e paginazione con misura fornita dal chiamante. |
| `src/style.css`, `src/theme.css`, `src/icons.js` | Aspetto responsive, tema chiaro/scuro, stampa e icone Lucide. |
| `server/db.mjs`, `server/migrations/` | Driver better-sqlite3, WAL/foreign keys/busy timeout, migrazioni numerate e operazioni SQL parametrizzate. |
| `server/auth.mjs` | Scrypt asincrono con concorrenza limitata, utenti, sessioni, CSRF/origine, limiti login ed eventi admin. |
| `server/app-api.mjs` | Unico handler applicativo per tutti i server, isolamento e transazioni con revisione. |
| `server/covers.mjs` | Allowlist CDN, DNS pubblico vincolato alla connessione HTTPS, timeout/limiti, firme e BLOB deduplicati per proprietario. |
| `server/backups.mjs` | Esportazione portabile, budget 100 MiB e ripristino validato e transazionale. |
| `server/cli.mjs`, `server/terminal.mjs` | Bootstrap/recupero admin interattivo con prompt visibili e password nascosta; backup/ripristino dell’installazione. |
| `server/api.mjs` | Proxy diagnostico Musixmatch, disabilitato di default; se abilitato richiede admin tramite app-api. |
| `server/index.mjs`, `vite.config.js` | Asset e stesso handler API in produzione, sviluppo e preview; chiusura connessioni, binding loopback. |
| `src/musixmatch-client.js`, `extension/musixmatch/` | Ponte browser, worker, policy e parser del sito; nessun trasferimento di cookie al backend. |

## Database e workspace

`VOCALSHEET_DB` seleziona il file (default `data/vocalsheet.sqlite`), escluso da Git e vietato dentro `dist/` e `public/`. Vite ne vieta il download statico, compresi WAL/SHM e accessi `@fs`. Tutti i server devono usare lo stesso percorso per condividere l’istanza. Non esiste sincronizzazione remota.

Le tabelle sono `users`, `sessions`, `songs`, `covers`, `setlists`, `setlist_items`, `user_settings`, `admin_events` e `schema_migrations`. Gli ID utente sono UUID indipendenti dall’email; `password_hash` è nullable per una futura identità esterna, che non è implementata.

Brani, cover e scalette hanno chiavi composte `(user_id,id)`; gli elementi hanno riferimenti composti allo stesso proprietario, posizione univoca e nessun brano duplicato per scaletta. I campi normalizzati del brano sono conservati in `songs.data` JSON validato, con `cover_id` relazionale. Testo, metadati Musixmatch e modifiche personali non sono scartati. Le cover sono BLOB con MIME, dimensione e SHA-256, deduplicati solo nello stesso account. Le immagini non più referenziate vengono eliminate nella transazione.

Il workspace in memoria mantiene `version: 1`, `songs`, `setlists`, `activeSetId`, `selectedSongId` e `settings` (fontSize, columns, font, showNotes, theme). Questa versione interna è distinta dal formato backup e dalle migrazioni SQL. Le impostazioni e le selezioni valide risiedono in `user_settings`; query, modali e pagina corrente sono transitorie. Eliminare un brano elimina i riferimenti; eliminare una scaletta conserva i brani. La selezione viene normalizzata nella stessa transazione.

`theme` accetta `system` (predefinito), `light` e `dark`. È un campo opzionale nel backup versione 1: i backup precedenti senza tema restano importabili e usano `system`; i nuovi backup conservano la preferenza e richiedono questa versione dell’app per il ripristino. Non serve una migrazione SQL. Il tema risolto è applicato a `html[data-theme]`; `matchMedia` aggiorna il tema di sistema senza ricreare form o spostare il focus. Accesso e logout seguono il dispositivo; dopo il login viene applicata la preferenza dell’account. Il CSS del tema vale solo su schermo e mantiene il foglio A4 bianco. Nessuna preferenza viene scritta nello storage del browser.

La prima installazione è vuota. Il vecchio LocalStorage e i vecchi backup sono ignorati/rifiutati senza migrazione o cancellazione. Nessuna credenziale o workspace viene scritto nel browser storage.

## Accesso e API

Non ci sono registrazione pubblica o endpoint di bootstrap. `admin:init` crea il primo admin, `admin:recover` recupera un admin esistente; la password è richiesta nel terminale e nascosta. L’admin può creare utenti ordinari, rinominare, disabilitare/riattivare, resettare password e revocare sessioni. Non accede ai workspace altrui. L’ultimo admin attivo è protetto.

Password: scrypt `N=131072`, `r=8`, `p=1`, salt casuale, chiave di 64 byte, maxmem 192 MiB, massimo due derivazioni attive e otto in coda. Sono accettati 12–1024 caratteri senza troncamento. Il benchmark dei test misura la macchina corrente; i tempi sotto concorrenza non sono una soglia garantita. Il login usa errori generici e finestre di 15 minuti: 10 tentativi per email normalizzata e 30 per indirizzo, nel singolo processo.

Il cookie opaco ha 32 byte casuali, `HttpOnly`, `Path=/`, `SameSite=Lax`, niente Domain; il DB conserva solo SHA-256 del token. `Secure` è configurabile per HTTPS e spento su HTTP locale. Scadenza inattiva 24 ore e assoluta 7 giorni. Login e cambio password ruotano il token; cambio/reset password, disabilitazione e revoca invalidano le sessioni interessate. Il cambio obbligatorio limita l’account a `/auth/me`, cambio password e logout.

Le scritture richiedono Origin uguale all’origine della richiesta e token CSRF della sessione; il login controlla l’origine. Le risposte personali e le cover hanno `Cache-Control: no-store`. Gli errori sono `{error:{code,message}}` in italiano: 401, 403, 404, 412, 413 secondo il caso.

Rotte (prefisso `/api`):

- `POST /auth/login`, `/auth/logout`, `/auth/change-password`; `GET /auth/me`.
- `GET /workspace`; `POST /songs`, `PATCH/DELETE /songs/:id`.
- `POST /songs/:id/musixmatch`: sincronizzazione manuale del brano originale con aggiornamento atomico della cover, se fornita.
- `POST /setlists`, `PATCH/DELETE /setlists/:id`, `PUT /setlists/:id/items`.
- `PATCH /settings`, `GET /covers/:id`.
- `POST /imports/musixmatch`, `GET /backup`, `POST /restore`.
- `GET/POST /admin/users`, `PATCH /admin/users/:id`, `POST /admin/users/:id/reset-password`, `/revoke-sessions`.

Il proprietario deriva dalla sessione, mai dal body. ID estranei non sono accessibili; gli admin hanno gli stessi filtri sui contenuti musicali. Gli eventi admin non contengono password, token o musica.

## Scritture e conflitti

`GET /workspace` restituisce la revisione come ETag. Ogni mutazione del workspace controlla If-Match e incrementa la revisione nella transazione. Download cover e derivazioni password avvengono prima della transazione; dopo ogni attesa viene ricontrollata la sessione prima di scrivere.

`WorkspaceSaver` confronta la copia richiesta con quella confermata e invia operazioni specifiche serializzate: nessun endpoint riscrive l’intero workspace a ogni click. Ogni risposta aggiorna la copia confermata, anche dopo successi parziali di un’azione composta. L’importazione può salvare brano, BLOB e riferimento nella scaletta insieme. L’indicatore non conferma salvataggi prima del commit; editor e input restano disponibili in caso di errore. Le modifiche visuali di selezione possono apparire mentre l’operazione è pendente.

Dopo un errore la coda si ferma. Riprova legge prima la revisione: se è cambiata richiede copia di emergenza e ricaricamento, senza sovrascrivere né ripetere automaticamente POST di esito incerto. La copia di emergenza combina lo stato in memoria con gli allegati confermati caricati all’accesso e aggiornati dopo i salvataggi. Se una nuova cover non è disponibile lo segnala e usa il segnaposto nella copia. `beforeunload` segnala modifiche pendenti. Logout annulla le richieste e cambia generazione: code e risposte della vecchia sessione non possono scrivere nel nuovo account. Editor, risultati, preview e byte temporanei vengono svuotati.

## Musixmatch e cover

Il client continua a inviare `STATUS`, `CONNECT`, `DISCONNECT`, `SEARCH`, `LYRICS` all’estensione tramite postMessage correlati. Il ponte verifica origine/frame/marcatore; worker e policy gestiscono una scheda Musixmatch dedicata e il parser restituisce solo campi normalizzati. Il login VocalSheet è indipendente da Musixmatch. Testo non disponibile può essere inserito manualmente, senza aggirare verifiche del sito.

`LYRICS` accetta percorso e ID Musixmatch atteso e può restituire anche `track`, con metadati selezionati esplicitamente. Un reindirizzamento verso un’altra pagina lyrics dello stesso sito richiede corrispondenza dell’ID (o della coppia artista/commontrack per client precedenti). L’importazione conserva l’indirizzo canonico verificato; in caso di testo non disponibile richiede la scelta esplicita senza testo.

La sincronizzazione parte solo da pulsante e conferma, usando il percorso salvato senza ricerca per titolo. `musixmatchSongUpdate()` nel modello valida testo e identità e aggiorna solo i campi del provider, preservando tonalità, BPM e note. La UI richiede la coda di salvataggio libera, consente di annullare il recupero e blocca la chiusura durante il commit; nessuna modifica viene applicata allo stato prima della risposta del server. L’endpoint verifica proprietario e revisione prima del download e ricontrolla sessione e revisione nella transazione. Una cover non fornita viene conservata, una cover fornita deve superare gli stessi controlli dell’importazione. Un risultato identico conserva revisione e dati; un errore non lascia scritture parziali. Origine e collegamenti restano nel backup versione 1, senza nuovi campi obbligatori o migrazioni.

Il client invia il risultato all’importazione autenticata. Il server scarica la cover solo da `https://s.mxmcdn.net`, non segue redirect, rifiuta credenziali/porte arbitrarie e verifica tutti gli indirizzi IPv4 risolti contro reti private/riservate. La connessione usa l’IP validato mantenendo hostname TLS. IPv6 non è usato per questi download. Limite 5 MiB, scadenza complessiva 12 secondi e inattività 10 secondi; firme/MIME JPEG, PNG e WebP devono coincidere. Un fallimento non lascia dati parziali e permette la scelta esplicita senza cover. Dopo il commit i brani usano solo `/api/covers/:id`, anche con i domini esterni bloccati.

Il proxy `/status`, `/search`, `/lyrics` resta diagnostico e separato. È disabilitato salvo `VOCALSHEET_DIAGNOSTICS=1` e allora richiede admin. Non è un fallback del client.

## Backup e A4

Il backup utente è `vocalsheet-database-backup` versione 1, con workspace e allegati base64 identificati per ID, MIME e SHA-256. Si accetta solo questo formato; firma, codifica, hash, riferimenti e totale decodificato sono validati prima della sostituzione. Il restore è transazionale e modifica soltanto il workspace autenticato. Ogni commit controlla che il JSON esportabile resti entro 100 MiB. Gli snapshot dell’installazione usano `db.backup()`, sono fuori dal repository e contengono dati riservati di tutti gli account; il ripristino richiede server fermi e destinazione vuota. Procedura nel [README](../README.md#backup).

`recalculatePages()` passa la misura Canvas a `paginateSong()`. `PAPER` è 794 × 1123; `paperHTML()` serve anteprima/stampa e `drawPage()` il PDF raster jsPDF a doppia risoluzione. La stessa selezione pagine è usata da entrambi i percorsi. La stampa browser consente PDF con testo selezionabile. Questi contratti restano invariati.

## Verifiche

`npm test` copre validazione/paginazione, proxy e parser simulati, DB/API reali su file temporanei, isolamento, sessioni, CSRF, revisioni, rollback simulato, backup/ripristino con BLOB e UI jsdom con HTTP reale. I test browser riusano Vite del checkout ma inoltrano `/api` a server HTTP con SQLite temporanei; non creano account nel DB personale. Provano login, gestione utenti, cambio password, mobile/tastiera, input dopo conflitto, emergenza/riprova, cover offline, A4/stampa/PDF ed estensione reale con sito simulato. Non provano la disponibilità del sito/CDN Musixmatch reale.
