# Protocollo locale — incremento fase 2

Implementato nel sorgente **0.2.0**, protocollo **1**. Serve soltanto a identificare il componente, abbinarlo e provare uno scambio di byte. Non avvia il worker, non installa modelli, non genera basi e non accede alle API applicative, a SQLite o ai media del server. Il laboratorio del motore mantiene i propri comandi e limiti sperimentali.

## Trasporto e confine di fiducia

- HTTP su **`http://127.0.0.1:47831`**, binding IPv4 loopback e porta fissa; nessun fallback su altre porte, hostname o LAN. Una seconda istanza fallisce e mostra un errore nella finestra locale.
- Unico `Host` ammesso: **`127.0.0.1:47831`**. Unico header `Origin`, obbligatorio anche per letture: esattamente **`http://127.0.0.1:5173`**, **`http://127.0.0.1:4173`** oppure **`http://127.0.0.1:3000`**. `localhost`, `null`, origini senza porta, HTTPS, suffissi e origini mancanti sono rifiutati. Un `PORT` Node diverso da 3000 non è abilitato da questo incremento.
- CORS restituisce soltanto l'origine riconosciuta, mai `*` o `Allow-Credentials`. Preflight: GET/POST/PUT/DELETE; soli header Authorization, Content-Type e Range; cache preflight zero. `Content-Range` è leggibile dal client. Non viene abilitato un dominio cloud né un'eccezione Private Network Access.
- Il client usa `credentials: omit`, `redirect: error`, `cache: no-store`, `referrerPolicy: no-referrer`; non usa `ApiClient`, cookie, CSRF, ARL, ID account o storage browser. Il servizio rifiuta richieste con `Cookie`. Nessun token negli URL, nei file o nei log. Risposte `no-store` e `nosniff`, nessun contenuto eseguibile o server statico.
- HTTP loopback non protegge da software malevolo eseguito con gli stessi privilegi sul computer. Origin/Host e approvazione nativa proteggono il confine con le pagine browser; non sono un'attestazione dell'applicazione o dell'inferenza.

## Abbinamento e ciclo di vita

Aprire esplicitamente `entry.py serve`: la finestra **Collegamenti locali** avvia il servizio. Senza finestra pronta non si accettano abbinamenti. Il browser interroga la versione solo dopo **Collega VocalSheet Audio** nelle impostazioni. La chiusura delle impostazioni conserva il controller della scheda e non interrompe il collegamento.

`POST /v1/pairings` crea ID casuale da 192 bit, segreto di polling da 256 bit e codice visivo di sei cifre. La finestra mostra origine esatta e codice; l'utente confronta entrambi col browser e preme **Approva** o **Rifiuta**. Il codice è un ausilio visivo, non una password. Non esistono rotte HTTP di approvazione o revoca di collegamenti altrui. Il polling non approva automaticamente.

Solo il possessore del segreto, dalla stessa origine, può reclamare una richiesta approvata. Il claim consuma la richiesta una volta sola e restituisce un nuovo token da 256 bit; una risposta persa richiede un nuovo abbinamento. Nel processo Python si conservano solo hash SHA-256 dei segreti/token, confrontati a tempo costante; nel browser i segreti rimangono nei campi privati del controller in memoria. Nessun recupero dopo riavvio o ricaricamento.

| Limite | Valore implementato |
| --- | --- |
| Richiesta di abbinamento, anche se già approvata | 60 secondi assoluti dalla creazione |
| Polling del claim | Ogni secondo mentre la richiesta è pendente |
| Abbinamenti richiesti | 5/minuto per origine e 10/minuto globali, inclusi tentativi rifiutati per capacità |
| Autorizzazioni fallite | 10/minuto per origine, 30/minuto globali; poi HTTP 429 |
| Richieste pendenti + collegamenti attivi | Massimo 4 complessivi, nessuna coda |
| Lease del collegamento | 45 secondi dal claim o dall'ultimo heartbeat accettato |
| Heartbeat browser | Ogni 10 secondi; un errore dimentica il token e richiede nuovo abbinamento |
| Scadenza assoluta del collegamento | Un'ora dal claim, anche con heartbeat |
| Conservazione del trasferimento | 5 minuti assoluti dalla creazione, anche con heartbeat |
| Richiesta HTTP | 5 secondi complessivi, anche contro header/corpi lenti; client 8 secondi |
| Concorrenza HTTP | Massimo 8 richieste attive e backlog socket 8; oltre la capacità la connessione è chiusa |

Il servizio usa un orologio monotono e pulisce periodicamente (circa 0,5 s), prima delle operazioni e dei comandi nativi. Solo l'heartbeat rinnova il lease, mai il trasferimento. Timer rallentati dal browser possono fare scadere il collegamento. Non si promette continuità dopo sospensione o chiusura della scheda.

**Revoca collegamento audio**, logout e risposta applicativa 401 dimenticano subito i segreti e annullano le richieste del controller. Il client tenta la revoca remota; `pagehide` la tenta anche su ricaricamento/chiusura. Se la richiesta non arriva, la pulizia remota è garantita dal lease, senza beacon, cookie o token persistenti. Un abbinamento la cui risposta non arriva scade entro 60 secondi. La revoca nativa invalida immediatamente il token; il browser se ne accorge alla richiesta successiva o al prossimo heartbeat. La chiusura della finestra revoca tutti i collegamenti, chiude i temporanei e arresta il server attendendo i thread. Un riavvio parte vuoto.

## Rotte implementate

Nessuna query string. I corpi JSON richiedono `Content-Type: application/json`, lunghezza dichiarata e massimo 1024 byte; campi diversi da quelli elencati sono rifiutati. Anche POST/DELETE senza parametri inviano `{}`. I segreti passano solo nell'header `Authorization`.

| Rotta | Autorizzazione e risultato |
| --- | --- |
| `GET /v1/info` | Origin/Host; componente `vocalsheet-audio`, versione, protocollo 1, capacità `file-echo`, limiti e finestra pronta. Non dichiara disponibilità del modello. |
| `POST /v1/pairings` | `{}`; restituisce `id`, `secret`, `code`, `expiresIn`. |
| `POST /v1/pairings/:id/claim` | `Pair <secret>`, `{}`; `pending` oppure `linked` con token, ID collegamento e scadenze. |
| `DELETE /v1/pairings/:id` | `Pair <secret>`, `{}`; annulla solo quella richiesta. |
| `POST /v1/link/heartbeat` | `Bearer <token>`, `{}`; rinnova il lease entro la scadenza assoluta. |
| `DELETE /v1/link` | `Bearer <token>`, `{}`; revoca soltanto quel collegamento e scarta il file. Un token già revocato riceve 401. |
| `POST /v1/transfers` | Bearer, `{size}` intero da 1 a 1.048.576; un solo trasferimento per collegamento, restituisce ID e `chunkBytes: 65536`. |
| `PUT /v1/transfers/:id/chunks/:index` | Bearer, `application/octet-stream`; blocchi ordinati, indice da zero. |
| `POST /v1/transfers/:id/complete` | Bearer, `{}`; verifica completezza e ricalcola SHA-256 leggendo il file a blocchi; restituisce dimensione e hash. Nessuna inferenza. |
| `GET /v1/transfers/:id` | Bearer, solo dopo complete; `Range: bytes=start-end` singolo ed esplicito, massimo 64 KiB; 206 con Content-Length e Content-Range. |
| `DELETE /v1/transfers/:id` | Bearer, `{}`; chiude e scarta il trasferimento corrente. ID estranei o già scartati ricevono 404. |

Gli errori sono `{error:{code,message}}` in italiano. Codici HTTP principali: 400 struttura/corpo troncato, 401 token/segreto assente o scaduto, 403 Host/Origin/CORS/cookie, 404 rotta/trasferimento estraneo, 409 ordine o stato incoerente, 413 dimensione, 415 MIME, 416 Range, 429 troppi tentativi, 503 finestra non pronta. Una connessione lenta viene interrotta entro il timeout; non è garantita una risposta JSON dopo l'interruzione del socket.

## Trasferimento con memoria limitata

Ogni collegamento possiede un proprio `TemporaryFile` privato, con nome assegnato dal sistema e cancellazione alla chiusura; nessun nome, percorso o URL arriva dal browser. Massimo quattro file da 1 MiB, indipendenti dal laboratorio e dallo storage applicativo. La chiusura del processo libera anche gli handle delete-on-close di Windows, senza scansioni o cancellazioni ricorsive della directory temporanea.

Un blocco è lungo esattamente 64 KiB, tranne l'ultimo. Offset derivato dall'indice; salti e dimensioni incoerenti falliscono. Prima del completamento, ripetere un blocco identico riesce senza accodarlo; byte diversi ricevono 409. Il componente non accetta corpi chunked, base64 o caricamenti illimitati. Un secondo trasferimento richiede prima lo scarto del precedente.

Il browser legge `File.slice()` per blocchi e li invia in sequenza, poi richiede il file in Range da massimo 64 KiB. Confronta SHA-256 di ciascun blocco restituito con quello dello stesso intervallo del File originale, verifica status/lunghezza/Content-Range e scarta il file remoto. Il digest integrale restituito dal servizio è un controllo del file ricevuto; il client verifica l'uguaglianza tramite i confronti per blocco, senza calcolare un digest integrale o raccogliere il risultato in un Blob. Risposte JSON limitate a 4 KiB e risposte binarie a 64 KiB, con interruzione del lettore se superano la lunghezza dichiarata. Nessun `arrayBuffer()` sull'intero file, né download implicito sul disco del browser.

Questo scambio verifica il trasporto, **non** il trasferimento applicativo di audio fino a 100 MiB. Letture Range dalle API dell'originale, staging del risultato sul backend, metadati di provenienza, validazione audio/durata e commit finale appartengono agli incrementi successivi. Il limite applicativo di cinque minuti non è ancora implementato; il worker del laboratorio resta a dieci minuti. Non si inviano credenziali applicative al componente per realizzare i passaggi futuri.

## Evidenza e limiti delle prove

I test Python usano HTTP loopback reale, file sintetici, clock controllato per le scadenze e pulsanti Tk reali in finestra nascosta. Coprono origini/Host, cookie, preflight, segreti e claim monouso, rifiuto/annullamento, lease e scadenza assoluta, isolamento, Range/blocchi alterati o troncati, limiti, porta occupata, richieste lente e pulizia. I test Node verificano letture limitate e risposte tardive dopo cambio collegamento.

Gli E2E aprono l'app con DB/media e profili temporanei e usano lo stesso server Python e la stessa finestra Tk nascosta: il solo harness di test invoca i pulsanti via stdin, senza endpoint HTTP privilegiati o approvazione automatica nel programma. Provano versione, approvazione/rifiuto, tre blocchi di un file sintetico da 131.079 byte, byte identici, revoca da entrambe le parti, isolamento tra schede, reload/logout e tastiera a 390 px. Un sito ostile servito dal routing di test è bloccato; errore di trasporto/permesso e versione incompatibile sono risposte simulate. Fetch non permette di distinguere in modo affidabile servizio spento da permesso locale negato: il messaggio espone entrambe le possibilità senza diagnosticare un rifiuto certo.

Non sono prove di inferenza, qualità musicale, HTTPS/cloud, installer o Windows pulito. I browser e le suite effettivamente eseguiti sono registrati nel [benchmark](benchmark.md#collegamento-browser--incremento-fase-2).
