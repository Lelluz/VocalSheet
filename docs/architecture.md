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
| `server/backups.mjs`, `server/audio-backups.mjs` | Compatibilità JSON v1, archivio v2 a flusso, budget manifest 100 MiB e ripristino validato e transazionale. |
| `server/audio-storage.mjs`, `server/media-snapshots.mjs` | Validazione audio, storage privato, Range, staging, quote, pin, pulizia e snapshot DB/media. |
| `server/generated-audio.mjs` | Staging effimero a blocchi della base generata, legato a sessione/sorgente/revisione, slot, pin e scadenza. L'API esegue il commit specifico. |
| `src/audio-player.js`, `src/audio-editor.js` | Elemento audio persistente, risorse temporanee e interfaccia degli allegati. |
| `src/audio-generated-preview.js` | Anteprima MP3 via MediaSource, finestra mobile/budget, hash incrementale e rilascio delle risorse. |
| `src/deezer-client.js`, `server/deezer.mjs` | Ordinamento dei candidati e ricerca pubblica limitata, separati dall’acquisizione completa. |
| `server/deezer-download.mjs` | Acquisizione MP3 Deezer con ARL personale, HTTPS/DNS vincolati, decifratura a flusso e validazione prima del commit. |
| `server/youtube-music.mjs` | Ricerca musicale e acquisizione con yt-dlp/FFmpeg esterni, pipe limitate, annullamento dei processi e metadati normalizzati. |
| `companion/audio/` | Laboratorio Windows/CPU, worker isolato, catalogo firmato, benchmark e packaging; servizio loopback e `jobs.py` per lavori MDX effimeri, senza accesso ai dati applicativi. |
| `src/audio-companion-client.js`, `src/audio-companion-settings.js`, `src/sha256.js` | Controller per scheda con token in memoria, abbinamento, prove echo/MDX nelle impostazioni e trasferimenti con hash incrementale. |
| `server/cli.mjs`, `server/terminal.mjs` | Bootstrap/recupero admin interattivo con prompt visibili e password nascosta; backup/ripristino dell’installazione. |
| `server/api.mjs` | Proxy diagnostico Musixmatch, disabilitato di default; se abilitato richiede admin tramite app-api. |
| `server/index.mjs`, `vite.config.js` | Asset e stesso handler API in produzione, sviluppo e preview; chiusura connessioni, binding loopback. |
| `src/musixmatch-client.js`, `extension/musixmatch/` | Ponte browser, worker, policy e parser del sito; nessun trasferimento di cookie al backend. |

## Database e workspace

`VOCALSHEET_DB` seleziona il file (default `data/vocalsheet.sqlite`), escluso da Git e vietato dentro `dist/` e `public/`. Vite ne vieta il download statico, compresi WAL/SHM e accessi `@fs`. Tutti i server devono usare lo stesso percorso per condividere l’istanza. Non esiste sincronizzazione remota.

Le tabelle sono `users`, `sessions`, `songs`, `covers`, `setlists`, `setlist_items`, `user_settings`, `admin_events`, `audio_assets`, `song_audio`, `media_pins`, `installation` e `schema_migrations`. Gli ID utente sono UUID indipendenti dall’email; `password_hash` è nullable per una futura identità esterna, che non è implementata.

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

La scheda Musixmatch di Aggiungi brano verifica `STATUS` all’apertura e al ritorno del focus alla finestra. I controlli di collegamento si aprono soltanto dall’avviso di un problema; la ricerca resta montata e nascosta durante la gestione della connessione, preservando input, risultati e richieste pendenti. Il ritorno ripristina il focus sull’avviso o sul titolo della ricerca. I controlli restano disponibili anche nelle impostazioni.

`LYRICS` accetta percorso e ID Musixmatch atteso e può restituire anche `track`, con metadati selezionati esplicitamente. Un reindirizzamento verso un’altra pagina lyrics dello stesso sito richiede corrispondenza dell’ID (o della coppia artista/commontrack per client precedenti). L’importazione conserva l’indirizzo canonico verificato; in caso di testo non disponibile richiede la scelta esplicita senza testo.

La sincronizzazione parte solo da pulsante e conferma, usando il percorso salvato senza ricerca per titolo. `musixmatchSongUpdate()` nel modello valida testo e identità e aggiorna solo i campi del provider, preservando tonalità, BPM e note. La UI richiede la coda di salvataggio libera, consente di annullare il recupero e blocca la chiusura durante il commit; nessuna modifica viene applicata allo stato prima della risposta del server. L’endpoint verifica proprietario e revisione prima del download e ricontrolla sessione e revisione nella transazione. Una cover non fornita viene conservata, una cover fornita deve superare gli stessi controlli dell’importazione. Un risultato identico conserva revisione e dati; un errore non lascia scritture parziali. Origine e collegamenti restano nel backup. Audio e associazione Deezer sono conservati durante la sincronizzazione.

Il client invia il risultato all’importazione autenticata. Il server scarica la cover solo da `https://s.mxmcdn.net`, non segue redirect, rifiuta credenziali/porte arbitrarie e verifica tutti gli indirizzi IPv4 risolti contro reti private/riservate. La connessione usa l’IP validato mantenendo hostname TLS. IPv6 non è usato per questi download. Limite 5 MiB, scadenza complessiva 12 secondi e inattività 10 secondi; firme/MIME JPEG, PNG e WebP devono coincidere. Un fallimento non lascia dati parziali e permette la scelta esplicita senza cover. Dopo il commit i brani usano solo `/api/covers/:id`, anche con i domini esterni bloccati.

Il proxy `/status`, `/search`, `/lyrics` resta diagnostico e separato. È disabilitato salvo `VOCALSHEET_DIAGNOSTICS=1` e allora richiede admin. Non è un fallback del client.

## Backup e A4

Il backup utente completo è `vocalsheet-database-backup` versione 2, archivio `.vsb` a flusso con manifest, cover base64 e audio binari separati. Il manifest resta entro 100 MiB a ogni commit, i byte audio rispettano quota e limiti dedicati. Il restore valida hash, strutture e riferimenti in staging prima della transazione. I JSON versione 1 restano importabili e producono brani senza audio. La cache delle cover e la copia di emergenza non caricano i byte audio; dichiarano gli allegati esclusi. Gli snapshot amministrativi proteggono i file con pin, eseguono `db.backup()` e copiano gli audio immutabili nella directory adiacente `.media`; il solo SQLite è parziale se ha audio. Ripristino su DB assente e media vuoti, a server fermi. Procedure nel [README](../README.md#backup), contratto in [audio.md](audio.md).

## Audio e Deezer

Il pannello Audio offre **Servizio audio → YouTube Music / Deezer**, con YouTube Music predefinito a ogni apertura e ricerca subito visibile, precompilata con titolo/artista. Il pannello largo fino a 1040 px affianca catalogo e file; sotto 850 px dispone le sezioni in verticale. **Scarica MP3** è l’azione principale; associazione senza download, anteprima e link sono raccolti in **Altre opzioni**, quota e associazione corrente in dettagli espandibili. `song.deezer` e `song.youtubeMusic` sono indipendenti; un solo asset per ruolo continua a essere attivo. Le ricerche espongono `artworkUrl` temporaneo dai provider; `src/audio-artwork.js` condivide la validazione dei CDN fra server e UI. Le immagini non vengono salvate nelle associazioni né sostituiscono i BLOB privati del brano. Il client `downloadAudio()` e l’handler POST condividono avanzamento NDJSON, slot, commit atomico, quota, verifica sessione/proprietà/revisione ed errori con esito incerto. I backup v2 conservano anche `source: youtube-music`, senza cambiare versione dell’archivio o schema SQL. Vecchi backup importabili; il nuovo provider richiede questa versione dell’app.

YouTube Music è disponibile agli utenti autenticati senza cookie Google. Il modulo dedicato avvia solo argomenti controllati su yt-dlp/FFmpeg, senza shell, plugin o configurazioni personali; l’ambiente dei figli esclude le credenziali applicative. Tool per utente in `%LOCALAPPDATA%/VocalSheet/tools/` (equivalente Unix sotto `~/.local/share/vocalsheet/tools/`), poi PATH, con override server `VOCALSHEET_YTDLP_PATH`/`VOCALSHEET_FFMPEG_PATH`. Ricerca categoria brani, fino a sei risultati con dettagli, concorrenza e cache limitate. Download audio a flusso verso FFmpeg, MP3 a flusso nello staging privato con limiti sulla sorgente e sull’uscita; annullamento/timeout terminano l’albero dei processi. File finale validato per ID, durata e frame prima del commit comune. Prova reale separata riuscita su audio pubblico Blender; non garantisce disponibilità del catalogo. Configurazione e criteri in [audio.md](audio.md#youtube-music).

La migrazione 002 aggiunge asset e associazioni per ruolo con proprietario composto; la 003 aggiunge identità d’installazione e pin delle copie. `VOCALSHEET_MEDIA_DIR` seleziona uno storage privato legato all’installazione SQLite e bloccato nei percorsi statici, anche Vite `@fs`. File caricati a flusso, verificati, sincronizzati e rinominati prima di registrare il collegamento in transazione. Sessione e revisione ricontrollate dopo le attese; sostituzioni fallite preservano il precedente audio. Riconciliazione all’avvio con cancellazione differita di sette giorni. Il workspace trasporta soltanto metadati e riferimenti; le normali PATCH del testo non possono riscrivere le associazioni audio.

Le card della libreria e della scaletta espongono azioni distinte `song-audio` e `play-song`. La prima apre un pannello laterale non modale fuori da `#app`, con upload e salvataggio esplicito dell’associazione Deezer; l’editor del testo non contiene controlli audio. La seconda avvia direttamente l’unico elemento audio persistente, mostrando la barra fissa in basso senza dialog. L’ascolto dal pannello usa la stessa barra e continua dopo la sua chiusura. Il rendering aggiorna il brano del player senza collegarlo automaticamente alla selezione del testo; ricerca, cambio vista e pagine dello stesso brano non interrompono la traccia. Selezione di un altro testo, cambio versione, sostituzione/rimozione dell’asset, logout e sessione scaduta fermano l’audio. La barra usa pulsanti e cursori HTML accessibili, sincronizzati con gli eventi dell’elemento audio nascosto: play/pausa, posizione, volume e mute. Cover privata, titolo, artista e versione completano il layout compatto, su due righe su mobile e coerente con il tema. Un ResizeObserver misura l’altezza della barra per riservare spazio al layout, al pannello e ai controlli palco. Gli URL temporanei vengono liberati al cambio sorgente/chiusura del player/logout. Player e pannello esclusi da paginazione e stampa.

La ricerca Deezer usa soltanto `api.deezer.com` senza credenziali, con host fisso, timeout, limite risposta e frequenza. L’ordinamento è suggerito, l’associazione `song.deezer` è facoltativa e salvata esplicitamente senza cambiare metadati editoriali/Musixmatch. Le anteprime ammesse dal CDN esatto restano transitorie. Il connettore completo è separato: `VOCALSHEET_DEEZER_ARL` nel `.env` abilita per gli amministratori una singola sessione Deezer dell’installazione, senza trasferire credenziali al browser o ai backup. Usa stato JSON della pagina e servizio media per MP3 completo, senza account pubblici, Python o FFmpeg. HTTPS senza redirect, DNS pubblico vincolato, CDN limitati e decifratura a flusso con Blowfish. Validazione di ID, dimensione, frame e durata prima del commit atomico di asset, ruolo `original` e associazione Deezer; quota, sessione, proprietà e revisione sono ricontrollati. L’API restituisce avanzamento NDJSON e workspace/revisione soltanto a commit concluso; chiusura del pannello, annullamento e logout interrompono la richiesta. Un esito di rete incerto richiede ricaricamento, un rifiuto definitivo conserva l’audio precedente e permette upload locali. Verifiche con provider simulato e MP3 riprodotto in Chromium; disponibilità sul servizio Deezer reale ancora da verificare. Vedi [audio.md](audio.md) per configurazione, formati, limiti, API e verifiche.

## Laboratorio della separazione locale

La [prima fase](../companion/audio/README.md) del piano è un programma Python autonomo, non una dipendenza del server Node. Il wrapper usa solo i due candidati del catalogo Ed25519 incluso, con configurazioni e hash fissati. Il download a flusso richiede consenso, verifica dimensione/hash prima dell'attivazione e non avviene nel worker. Un processo per elaborazione, in un Job Object Windows con limite di memoria e kill-on-close, consente di terminare anche FFmpeg. Il supervisore impone timeout e budget dei temporanei/log. CPU esplicita, nessuna accelerazione o ripiego GPU implicito; MP3 stereo 256 kbit/s prodotto da FFmpeg privato.

L'avvio senza argomenti oppure `serve` apre la finestra di approvazione e il servizio browser; `--root` sceglie cache e temporanei privati. `lab` e i comandi di separazione lavorano su file scelti e directory dedicate, senza HTTP. Il bundle PyInstaller 0.3.0/protocollo 1 include runtime/codec, non pesi/input; i vecchi bundle 0.1.0 non contengono il servizio aggiornato. La scelta MDX accetta i limiti qualitativi osservati senza altri confronti o ascolti. Il servizio applica cinque minuti al worker, il laboratorio conserva dieci minuti. Inventari, materiali disponibili e hash accompagnano gli artefatti di sviluppo, senza approvare licenze o distribuzione. Il [collaudo Windows pulito](../companion/audio/packaging/windows-clean.md) è separato e non eseguito. Stato delle prove in [benchmark.md](../companion/audio/benchmark.md).

L'incremento fase 4 aggiunge nelle impostazioni la lettura dell'originale salvato con Range autenticati e il salvataggio esplicito della base. Il browser separa le due API: al componente solo byte/hash; al backend applicativo risultato a blocchi e provenienza limitata. `generated-audio.mjs` tiene staging privato per cinque minuti con slot/pin e sessione precisa. Il commit API ricontrolla sorgente (anche hash dei file), sessione, CSRF e revisione, valida MP3/profilo/durata, quota e budget backup e sostituisce soltanto il ruolo base. La migrazione 004 aggiunge provenienza JSON; backup v2 confronta tutti i campi e ripristina la base anche senza originale o componente. I v2 precedenti e JSON v1 restano importabili. Il risultato Python resta disponibile sui rifiuti entro le scadenze; dopo commit incerto nessun tentativo automatico. Contratto completo in [audio.md](audio.md#persistenza-mdx--incremento-fase-4). La fase 5 integra lo stesso controller nel pannello Audio con identità storica, stato riapribile e messaggi persistenti. `src/audio-generated-preview.js` alimenta un MediaSource MP3 dell’unico player: Range da 64 KiB, finestra mobile circa 20 secondi avanti/10 indietro, budget conservativo 1 MiB di MP3. Chiusura/cambio sorgente e invalidazioni rilasciano letture, listener e object URL. [Contratto](audio.md#anteprima-mdx-e-pannello-audio--fase-5).

Il servizio 0.3.0 usa HTTP/protocollo 1 su `127.0.0.1:47831`, Host esatto e sole origini HTTP `127.0.0.1:5173`, `:4173`, `:3000`. Nessun cookie o credenziale applicativa. Approvazione Tk con origine/codice, claim monouso, segreti in memoria (hash nel servizio), abbinamento 60 secondi, lease 45 con heartbeat ogni 10 e massimo un'ora. Quattro richieste/collegamenti, tentativi limitati e isolamento per token/origine. La capacità `file-echo` mantiene prova da 1 MiB e scadenza cinque minuti.

La capacità `mdx-jobs` aggiunge un posto globale di upload/elaborazione/arresto, input MP3/WAV da 100 MiB e 300 secondi decodificati. Sorgente e risultato attraversano blocchi/Range da 64 KiB con hash integrali; il browser scrive il risultato in un writable e lo conferma soltanto dopo la verifica. `jobs.py` chiama il Runner isolato, senza duplicare il motore HTTP o installare pesi. Scadenze distinte: upload cinque minuti, elaborazione trenta, risultato cinque dal completamento. Un risultato massimo per collegamento, 32 MiB ciascuno. Temporanei `browser-runs` e `runs`, con marcatore/lock e pulizia degli interrotti. Revoca, lease e chiusura segnalano annullamento e attendono il Runner prima della pulizia; il posto rimane occupato durante l'arresto. Logout/401/pagehide dimenticano segreti e tentano revoca. Generazioni separate di collegamento/lavoro neutralizzano risposte tardive. Il controller sopravvive alla modale; la prova nelle impostazioni usa un file locale senza leggere originali dal backend o salvare basi nei brani. Contratto e limiti in [protocol.md](../companion/audio/protocol.md).

Il benchmark può elaborare più tracce complete e ripetizioni seriali, senza cambiare i limiti del worker. Il report atomico distingue una sessione completa da fallimenti/interruzioni e conserva le misure disponibili anche sui timeout; non contiene nomi o percorsi degli input. La chiusura del Job Object attende l'uscita di tutti i processi prima di rimuovere i temporanei, evitando file ancora aperti dai figli. Queste verifiche tecniche non approvano automaticamente il modello o la distribuzione.

## Paginazione

`recalculatePages()` passa la misura Canvas a `paginateSong()`. `PAPER` è 794 × 1123; `paperHTML()` serve anteprima/stampa e `drawPage()` il PDF raster jsPDF a doppia risoluzione. La stessa selezione pagine è usata da entrambi i percorsi. La stampa browser consente PDF con testo selezionabile. Questi contratti restano invariati.

## Verifiche

`npm test` copre validazione/paginazione, proxy e parser simulati, DB/API reali su file temporanei, isolamento, sessioni, CSRF, revisioni, rollback simulato, backup/ripristino con BLOB e UI jsdom con HTTP reale. I test browser riusano Vite del checkout ma inoltrano `/api` a server HTTP con SQLite temporanei; non creano account nel DB personale. Provano login, gestione utenti, cambio password, mobile/tastiera, input dopo conflitto, emergenza/riprova, cover offline, A4/stampa/PDF ed estensione reale con sito simulato. Non provano la disponibilità del sito/CDN Musixmatch reale.
