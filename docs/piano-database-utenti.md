# Piano per database e gestione utenti

La soluzione proposta è mantenere l'app JavaScript attuale e il server Node, aggiungendo **SQLite, autenticazione con sessioni e un pannello amministratore**. Ogni utente avrà libreria, testi, copertine, scalette e impostazioni privati nel database. Si parte da un'installazione pulita, senza recuperare dati da LocalStorage o dai vecchi backup. Il browser conserverà in memoria lo stato necessario all'interfaccia.

Il piano è stato implementato nel checkout locale: per avvio, setup admin, recupero e backup vedere il [README](../README.md). Le verifiche automatiche usano database e profili temporanei; non attestano il funzionamento del sito/CDN Musixmatch reale. Le scelte su Google restano future.

Questo documento descrive lo scopo concordato del piano; il comportamento effettivo è documentato in [architecture.md](architecture.md) e [decisions.md](decisions.md).

Il testo originale del piano segue. Questo è un piano di implementazione: il comportamento attuale resta descritto in [architecture.md](architecture.md) e [decisions.md](decisions.md). La proposta conserva lo sviluppo locale e il binding su `127.0.0.1`; non comprende pubblicazione o distribuzione.

## Architettura proposta

Un'unica applicazione Node servirà API e interfaccia. Un unico database SQLite conterrà i dati di tutti gli account, separati tramite identificativo utente. Per “istanza personale” si intende questo spazio logico privato: non occorrono processi, cartelle di progetto o database distinti per account.

SQLite è proporzionato all'esecuzione su una sola macchina e a un numero contenuto di scritture concorrenti. PostgreSQL diventerebbe opportuno con più server applicativi o molte scritture simultanee; la documentazione SQLite indica questi confini. Il numero di account, da solo, non richiede un database diverso. [Riferimento SQLite](https://www.sqlite.org/whentouse.html).

Scelte iniziali:

- Conservare JavaScript ESM, Vite, CSS personalizzato e il server HTTP Node esistente.
- Usare SQL parametrizzato e migrazioni SQL numerate, senza ORM. Driver proposto: `better-sqlite3`, con versione fissata nel lockfile e verifica della compatibilità con Node e Windows prima dell'adozione. [Documentazione del driver](https://github.com/WiseLibs/better-sqlite3).
- Salvare il database in una directory dati esclusa da Git e fuori da `dist/`, configurabile tramite `.env`. Non distribuirlo come asset statico.
- Abilitare chiavi esterne per ogni connessione, WAL, un timeout di attesa per i lock e transazioni brevi. Mantenere il file su disco locale. [Chiavi esterne](https://www.sqlite.org/foreignkeys.html), [WAL](https://www.sqlite.org/wal.html).
- Usare lo stesso percorso dati configurato per sviluppo, preview e produzione quando si vuole accedere alla stessa istanza. I test avranno database temporanei separati.

Non servono Redis, storage esterno per le immagini, code di elaborazione o servizi di autenticazione separati. L'app locale continuerà a richiedere il server acceso; il database non rende automaticamente l'istanza raggiungibile da altri dispositivi. Un eventuale accesso di rete richiederà una successiva configurazione esplicita con HTTPS.

## Modello dati

Separare i dati in poche tabelle relazionali permette di proteggere riferimenti, ordine e proprietà senza riscrivere l'intero workspace a ogni modifica.

| Tabella | Contenuto essenziale |
| --- | --- |
| `users` | ID, email normalizzata univoca, nome visualizzato, ruolo `admin` o `user`, stato attivo/disabilitato, hash password, obbligo di cambio password, revisione del workspace e date. |
| `sessions` | Hash del token di sessione, utente, creazione, ultima attività e scadenze. |
| `songs` | Proprietario, ID del brano, titolo, artista, album, testo, provenienza, identificativi e URL Musixmatch, copyright, flag di testo parziale e riferimento alla cover. Tonalità e note condivise sono dismesse dalla migrazione 007; BPM e durata editoriale dalla 008. Note live e pitch appartengono agli elementi delle scalette; le durate effettive agli asset audio. |
| `covers` | Proprietario, ID, byte binari `BLOB`, MIME verificato, dimensione e hash del contenuto. |
| `setlists` | Proprietario, ID, nome, descrizione e date. |
| `setlist_items` | Proprietario, scaletta, brano e posizione ordinata. |
| `user_settings` | Una riga per utente con font, dimensione, colonne, visibilità note e selezioni da ripristinare all'accesso. |
| `admin_events` | Amministratore, account interessato, tipo di operazione e data, senza credenziali o contenuti musicali. |
| `schema_migrations` | Migrazioni applicate al database. |

Il nuovo account parte con libreria e scalette vuote. I brani restano condivisi per riferimento fra le scalette dello stesso utente: modificarne uno aggiorna tutte le scalette che lo utilizzano.

Vincoli da definire fin dalla prima migrazione:

- Chiavi e riferimenti composti includono `user_id`: un elemento di scaletta può riferire soltanto un brano e una scaletta dello stesso proprietario. Lo stesso vale per il collegamento fra brano e cover.
- Rendere gli ID dei brani univoci all'interno dell'utente. Due account possono importare lo stesso brano Musixmatch e modificarlo indipendentemente.
- Impedire duplicati dello stesso brano in una scaletta e posizioni duplicate. Aggiornare il riordino in transazione.
- Eliminare un brano rimuove i suoi riferimenti nelle scalette dello stesso account; eliminare una scaletta conserva i brani. Ripristinare selezioni valide nella stessa operazione.
- Indicizzare chiavi esterne e filtri per proprietario. Eliminare una cover soltanto quando nessun brano dello stesso account la referenzia.

Non creare un catalogo globale condiviso di testi o cover. È possibile deduplicare le immagini identiche entro lo stesso account; la condivisione fra utenti aggiungerebbe regole di proprietà non richieste.

## Autenticazione e sessioni

La prima versione userà email e password. Non ci saranno registrazione pubblica, recupero via email o pulsante Google. L'amministratore creerà gli account e assegnerà una password temporanea generata, mostrata una sola volta, da cambiare al primo accesso. Il canale con cui consegnarla resta esterno all'app.

Per contenere le dipendenze, usare `crypto.scrypt` asincrono di Node con salt casuale individuale, parametri salvati insieme all'hash e confronto a tempo costante. Parametri iniziali proposti: `N=2^17`, `r=8`, `p=1`, con `maxmem` adeguato e limite alle verifiche contemporanee. OWASP preferisce Argon2id e indica scrypt come alternativa; qui la scelta evita un secondo modulo nativo. Misurare i tempi sulla macchina prevista prima di fissare la configurazione. [OWASP password](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [Node crypto](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback).

Prevedere password lunghe, senza troncamento silenzioso, messaggi di accesso fallito che non rivelino l'esistenza dell'email e limitazione dei tentativi per account e indirizzo. Il cambio obbligatorio consente soltanto cambio password e logout prima di accedere al workspace.

Le sessioni saranno salvate nel database. Il browser riceverà un token casuale opaco di almeno 32 byte in un cookie `HttpOnly`, senza `Domain`, con `Path=/` e `SameSite=Lax`; nel database resterà il suo hash. Il token verrà rinnovato dopo l'accesso e il cambio password. Logout, reset password e disabilitazione revocheranno le sessioni interessate. Valori iniziali proposti: scadenza per inattività di 24 ore e assoluta di 7 giorni. Queste durate sono scelte di prodotto modificabili. [OWASP sessioni](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Per HTTP locale su loopback occorre una configurazione cookie dedicata senza `Secure`; su un'eventuale installazione HTTPS usare `Secure`. Non usare token in LocalStorage. Proteggere le scritture con token CSRF legato alla sessione e controllo dell'origine; anche il login deve rifiutare origini estranee. API e interfaccia resteranno sulla stessa origine, senza CORS permissivo.

## Isolamento e amministrazione

L'utente corrente deriva esclusivamente dalla sessione verificata. Le API del workspace non accetteranno dal client un proprietario con cui eseguire le query. Ogni lettura o modifica, compreso il download di una cover o di un backup, applicherà il filtro per utente. Un ID di un altro account restituirà `404`; il pannello nascosto nell'interfaccia non sostituisce questi controlli.

L'amministratore gestirà gli account ma accederà ai contenuti del proprio workspace. Non sono previsti impersonificazione o accesso alle librerie altrui dal pannello. Chi controlla il file SQLite e la macchina conserva comunque accesso tecnico ai dati: l'isolamento applicativo non equivale a cifratura fra utenti.

Il pannello **Gestione utenti**, accessibile solo agli admin, comprenderà:

- Elenco e ricerca per nome/email, stato, data di creazione e ultimo accesso.
- Creazione di un account ordinario con nome ed email.
- Modifica del nome, disabilitazione/riattivazione e reset della password temporanea.
- Revoca delle sessioni; disabilitare un utente manterrà i suoi dati.

La prima versione non richiede eliminazione definitiva degli account o promozione di altri amministratori dall'interfaccia. Sono operazioni ulteriori con effetti diversi dalla semplice disabilitazione.

Il primo admin sarà creato tramite un comando locale dedicato con input interattivo della password, disponibile solo se non esiste ancora un amministratore. Nessuna credenziale predefinita, password negli argomenti della shell o endpoint pubblico di bootstrap. Un comando locale di recupero permetterà al proprietario dell'installazione di ripristinare l'accesso amministrativo. Impedire dal pannello la disabilitazione dell'ultimo admin attivo e registrare gli eventi amministrativi essenziali senza password o token.

## API e salvataggio nell'interfaccia

Le rotte seguenti descrivono il contratto da implementare; non sono comandi o endpoint già disponibili.

| Area | Rotte proposte |
| --- | --- |
| Accesso | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`. |
| Workspace | `GET /api/workspace` per caricare dati e impostazioni, senza byte delle immagini. |
| Brani | `POST /api/songs`, `PATCH /api/songs/:id`, `DELETE /api/songs/:id`. |
| Scaletta | `POST /api/setlists`, `PATCH /api/setlists/:id`, `DELETE /api/setlists/:id`, `PUT /api/setlists/:id/items` per sostituire l'elenco ordinato dei riferimenti. |
| Impostazioni | `PATCH /api/settings`. |
| Cover | `GET /api/covers/:id` autenticato, con byte e MIME dal database. |
| Importazioni | `POST /api/imports/musixmatch`, `POST /api/restore` per i backup della nuova applicazione. |
| Backup | `GET /api/backup` per l'esportazione completa del proprio account. |
| Amministrazione | `GET/POST /api/admin/users`, `PATCH /api/admin/users/:id`, `POST /api/admin/users/:id/reset-password`, `POST /api/admin/users/:id/revoke-sessions`. |

Usare risposte di errore coerenti con codice e messaggio italiano; `401` per sessione assente/scaduta, `403` per privilegi insufficienti, `412` per revisione superata e `413` per dimensioni eccessive. Applicare limiti alle richieste e validazione lato server, anche se il client ha già validato. Le risposte contenenti dati personali e le cover avranno inizialmente `Cache-Control: no-store`.

Il frontend continuerà a lavorare con la forma del workspace attuale. Un piccolo `src/api-client.js` gestirà HTTP, CSRF ed errori. Le azioni in `main.js` invieranno operazioni specifiche e aggiorneranno lo stato dopo il successo; non sostituire `localStorage.setItem()` con un caricamento indiscriminato dell'intero JSON a ogni click.

Ogni modifica persistente al workspace userà una revisione globale: `GET /api/workspace` la restituisce come `ETag`, il client invia `If-Match`, il server verifica e incrementa la revisione nella stessa transazione della modifica. Una scheda con dati vecchi non può sovrascrivere quelli nuovi. Il client serializza le proprie scritture, conserva l'input in caso di conflitto e propone il ricaricamento senza scartarlo silenziosamente. Anche ripristino e importazione devono verificare la revisione.

L'indicatore mostrerà **Salvataggio in corso**, **Salvato** soltanto dopo il commit, oppure un errore con possibilità di riprovare. Se il server non risponde, mantenere l'editor e i dati non confermati in memoria e consentire di scaricare una copia di emergenza; avvisare prima di uscire con modifiche pendenti. Non riprovare automaticamente creazioni non idempotenti. Al logout o cambio account interrompere le richieste pendenti e ignorare le risposte appartenenti alla sessione precedente, svuotando anche risultati Musixmatch, editor, anteprime e URL temporanei.

Le selezioni da ricordare fra accessi saranno in `user_settings`; modale aperta, query di ricerca, zoom e pagina corrente possono restare transitori. Non occorre persistere ogni dettaglio visivo.

## Importazione Musixmatch e immagini

Ricerca e testi continueranno a passare dall'estensione e dalla sessione Musixmatch del browser. L'accesso VocalSheet sarà indipendente dal login sul sito. Non trasferire cookie o credenziali al server e non introdurre un fallback al proxy diagnostico.

Il flusso di importazione sarà:

1. L'estensione restituisce i campi normalizzati del brano e il testo disponibile, come oggi.
2. Il client invia questi dati all'endpoint autenticato di importazione.
3. Il server valida i campi e recupera la cover pubblica dal CDN autorizzato. Il download avviene prima di aprire la transazione di scrittura.
4. Una transazione salva byte della cover, metadati, testo e l'eventuale inserimento nella scaletta. La risposta restituisce il brano con URL locale `/api/covers/:id` e nuova revisione.
5. Anteprima, stampa e PDF leggono la cover dal database tramite questa rotta. Per i brani salvati non si userà più il CDN come sorgente visuale.

Conservare tutti i campi funzionali oggi disponibili: testo con interruzioni di riga, titolo, artista, album, durata, provenienza, `trackId`, `lyricsPath`, `shareUrl`, copyright e flag `partial`, oltre alle modifiche personali. “Testo intero su DB” significa conservare integralmente quello ottenuto, non rendere completo un testo che Musixmatch fornisce parzialmente. Non archiviare l'HTML o l'intero `__NEXT_DATA__`.

Il recupero delle immagini deve essere circoscritto: solo HTTPS su host CDN esplicitamente autorizzati, niente credenziali negli URL, porte arbitrarie o redirect automatici; bloccare indirizzi loopback, privati e riservati anche dopo risoluzione DNS e garantire che la connessione usi l'indirizzo validato. Prevedere timeout e limite iniziale di 5 MiB per immagine, verificare firma dei byte e MIME, accettando inizialmente JPEG, PNG e WebP. L'allowlist esatta va ricavata dai domini effettivamente utilizzati e coperta da fixture, senza accettare qualunque URL contenuto in un backup. [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

Se una cover dichiarata non può essere recuperata, l'importazione completa fallisce senza scritture parziali. L'utente può riprovare oppure scegliere esplicitamente di salvare senza cover, con segnalazione della mancanza. Lo stesso principio vale per il testo non disponibile: preservare la possibilità attuale di inserimento manuale, senza presentare l'importazione come completa. Non aggiungere download autenticati dal sito per aggirare un rifiuto del CDN.

Le cover uguali possono condividere un BLOB entro lo stesso account, usando l'hash del contenuto. Il segnaposto grafico distribuito con l'app rimane un asset statico. I risultati di ricerca possono mostrare immagini remote prima del salvataggio; dopo un'importazione completata, disabilitare la rete verso Musixmatch/CDN non deve impedire di leggere, stampare o esportare il brano con la sua cover.

## Avvio da zero

L'applicazione non è mai entrata in produzione e i dati locali esistenti non devono essere recuperati. Alla prima esecuzione si inizializza un database vuoto e si crea il primo admin tramite il comando dedicato; ogni account parte con libreria e scalette vuote e impostazioni predefinite.

Rimuovere dal nuovo flusso la lettura e la scrittura del workspace in LocalStorage, la pulizia dei vecchi esempi e l'importazione dei backup della precedente applicazione. Non servono schermate di trasferimento, convertitori o procedure di riconciliazione. Gli eventuali valori già presenti nel browser vengono ignorati, senza richiedere di cancellarli.

Restano le migrazioni SQL numerate per inizializzare ed evolvere lo schema del nuovo database nel tempo.

## Backup e ripristino

Servono due strumenti con scopi distinti:

- **Backup dell'utente:** esportazione dei soli propri dati, incluse le immagini, senza utenti, hash password o sessioni. Definire un nuovo formato identificato come `vocalsheet-database-backup`, versione 1, con workspace e allegati base64 identificati e verificati tramite hash. Accettare soltanto questo formato, senza supporto ai vecchi JSON LocalStorage. Gli URL locali delle cover non bastano per un backup portabile.
- **Backup dell'installazione:** snapshot coerente dell'intero SQLite, fuori dal repository, con accesso riservato al proprietario della macchina. Usare l'API di backup del driver/SQLite, non copiare soltanto il file principale mentre WAL è attivo. Definire un comando locale e una procedura di ripristino provata. [SQLite backup](https://www.sqlite.org/backup.html).

La versione del nuovo formato backup sarà distinta dalla versione dello schema SQL. Il ripristino sostituirà solo il workspace dell'utente autenticato, dopo conferma esplicita, con validazione completa e transazione, senza modificare le credenziali.

Definire un limite documentato per i nuovi backup con immagini. Valore iniziale proposto: 100 MiB per file, da verificare con dati rappresentativi e controllo del totale dei byte decodificati prima di scrivere. L'esportazione deve sempre permettere un successivo ripristino: se un account supera questo limite occorre esportare un formato a flusso con allegati o adeguare insieme entrambi i percorsi, evitando backup inutilizzabili.

## Preparazione al futuro accesso Google

Mantenere un ID utente interno indipendente dall'email e dal metodo di accesso. Il campo password potrà essere nullo per futuri account esclusivamente Google. Quando si implementerà Google, aggiungere una tabella `auth_identities` con utente, provider e identificatore esterno univoco, usando per Google la coppia issuer e `sub`, non l'email come identità stabile. [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect).

Il futuro flusso dovrà validare i token lato server tramite una libreria ufficiale, usare `state` e `nonce` e collegarsi alle stesse sessioni e agli stessi workspace. Il collegamento a un account esistente richiederà una prova esplicita di controllo dell'account: non unirli automaticamente perché l'email coincide.

Per ora la creazione pubblica degli account resta disabilitata. La futura registrazione Google costituirà una fase separata: abiliterà la creazione di utenti ordinari con workspace vuoto, senza assegnare privilegi admin e senza cambiare il modello dei dati musicali.

## Sequenza di implementazione

| Fase | Intervento | Risultato verificabile |
| --- | --- | --- |
| 1 | Driver, directory dati, schema, migrazioni e backup dell'installazione. | Un DB nuovo si inizializza; migrazioni ripetute non duplicano dati; backup e ripristino conservano i BLOB. |
| 2 | Bootstrap admin, login/logout, cambio password, sessioni e controlli di proprietà. | Due utenti sono isolati tramite API; sessioni revocate e privilegi vengono verificati dal server. |
| 3 | API di brani, scalette, impostazioni e frontend asincrono. | CRUD e riordino persistono dopo riavvio; errori e conflitti non producono falsi messaggi di salvataggio. |
| 4 | Importazione Musixmatch e cover BLOB; adattamento di immagini, stampa e PDF. | Un brano importato rimane utilizzabile con cover anche bloccando i domini esterni. |
| 5 | Pannello utenti e backup portabili. | Admin crea/disabilita/resetta utenti; i nuovi backup conservano e ripristinano anche le immagini. |
| 6 | Verifiche complete e aggiornamento della documentazione operativa. | Avvio e recupero sono documentati; flussi esistenti e isolamento passano le verifiche. |

Le verifiche delle fasi useranno fixture e database temporanei. Il primo utilizzo dell'applicazione partirà da un database vuoto.

## File coinvolti

Mantenere una suddivisione contenuta, senza introdurre livelli generici per ogni tabella:

- `server/db.mjs` e `server/migrations/`: connessione, migrazioni e transazioni per workspace e utenti.
- `server/auth.mjs`: password, sessioni, CSRF e controllo admin.
- `server/app-api.mjs`: instradamento delle nuove API e importazioni; estrarre il recupero cover in un modulo dedicato se necessario.
- `server/index.mjs` e `vite.config.js`: montare lo stesso handler applicativo in produzione, sviluppo e preview, chiudendo le connessioni correttamente all'arresto.
- `src/api-client.js`, `src/main.js`, `src/style.css`: accesso, salvataggio asincrono, gestione utenti e stati di errore italiani; riutilizzare modali, `data-action`, focus e icone.
- `src/model.js`: validazione del workspace e del nuovo formato backup; riusare la logica condivisibile anche sul server e aggiungere controlli sui campi facoltativi oggi poco vincolati. Rimuovere i contratti dedicati al salvataggio precedente quando non più utilizzati.
- `src/data.js`: conservare lo stato iniziale vuoto e rimuovere la logica di pulizia dei vecchi esempi, non più necessaria.
- `package.json`, `package-lock.json`, `.env.example`, `.gitignore`: dipendenza SQLite, comandi amministrativi e backup, percorso DB ed esclusioni dei file dati/WAL/backup. Non sovrascrivere `.env`.
- `tests/` e `tests/browser/`: integrazione DB/API e flussi browser con utenti e dati temporanei.

Il proxy diagnostico `server/api.mjs` resta separato. I suoi endpoint esistenti devono richiedere un admin autenticato o essere disabilitati per impostazione predefinita, mantenendo l'eventuale attivazione diagnostica esplicita; non devono diventare un accesso anonimo al nuovo backend. Non cambiare i nomi delle rotte senza necessità.

Aggiornare [README.md](../README.md), [architecture.md](architecture.md), [decisions.md](decisions.md) e [AGENTS.md](../AGENTS.md) insieme all'implementazione, descrivendo database, avvio da zero, setup admin, autenticazione, nuovi backup e comandi effettivi. Eliminare i vincoli di compatibilità con la persistenza precedente. L'estensione non richiede nuovi permessi per questo piano.

## Verifiche di accettazione

1. **Persistenza:** creare e modificare brani/scalette/impostazioni, riavviare il server e rientrare. Nessuna scrittura di workspace o credenziali in LocalStorage; anche le cover devono essere presenti come byte nel DB.
2. **Isolamento:** con due account e lo stesso ID Musixmatch, modifiche indipendenti. Tentare lettura, modifica, cancellazione, download cover e riferimenti incrociati usando ID dell'altro account: nessun accesso né scrittura consentiti.
3. **Amministrazione:** un utente ordinario non può creare account o invocare rotte admin. Disabilitazione e reset bloccano subito le vecchie sessioni; ultimo admin protetto; cambio password obbligatorio effettivo.
4. **Integrità:** riordino, cancellazione brani e ripristino conservano riferimenti e ordine. Errore durante una transazione o spazio disco esaurito non lascia importazioni parziali.
5. **Concorrenza:** due schede scrivono dalla stessa revisione; la seconda riceve un conflitto senza perdere l'input. Logout durante un'importazione non mostra dati del vecchio account al nuovo.
6. **Avvio pulito:** con LocalStorage assente, popolato o corrotto, un nuovo account mostra sempre libreria e scalette vuote e impostazioni predefinite. Nessuna lettura, scrittura o cancellazione del vecchio workspace; i vecchi backup vengono rifiutati senza modificare il DB.
7. **Backup:** esportazione e ripristino su DB vuoto con confronto di testi, metadati, impostazioni e hash delle cover; file malformati o eccessivi rifiutati prima della sostituzione.
8. **Sicurezza HTTP:** richieste senza sessione, CSRF, tentativi ripetuti di login, URL immagini non consentiti, redirect e MIME falsi respinti; SQL parametrizzato e output HTML con escape.
9. **UI:** login, cambio password, pannello admin, modali, tastiera e schermo stretto. Anteprima A4, stampa e PDF con testi lunghi, una/due colonne e intervalli di pagine mantengono il comportamento attuale.
10. **Musixmatch:** fixture e sito simulato dimostrano il contratto dell'estensione e il salvataggio completo. La verifica reale di testo e download cover è distinta e richiede l'accesso ordinario al sito; non dichiararla superata sulla base delle fixture.

Eseguire `npm test`, `npm run build` e `npm run test:extension` dopo l'implementazione, oltre ai controlli browser dei flussi coinvolti. Aggiornare o rimuovere i test del precedente salvataggio e recupero dati in favore del nuovo comportamento. Controllare binding e rotte dei server locali usando database e profili browser temporanei.
