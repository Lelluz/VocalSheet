# Protocollo locale — collegamento e lavori MDX

## Preparazione nella finestra principale — 0.4.1

Il protocollo resta 1. La capacità opzionale `model-status-v1` aggiunge `model` a `GET /v1/info` e a `POST /v1/link/heartbeat`: `{status, received, total}` e, su errore o annullamento, un codice limitato senza dettagli del motore. Gli stati sono `checking`, `missing`, `downloading`, `ready`, `cancelled`, `error`; byte ricevuti e totali si riferiscono soltanto al modello. Non vengono esposti percorsi, URL configurabili, log o identificativi account. Nei componenti precedenti il campo è assente.

All'avvio la GUI controlla la cache su un thread dedicato, senza rete. Soltanto **Installa modello** nella finestra nativa, dopo conferma di dimensione/origine del download, avvia l'installazione esistente da catalogo firmato. **Annulla download**, **Verifica modello** e chiusura operano sullo stesso controller, senza bloccare heartbeat e abbinamenti. Non esiste una rotta HTTP per installare o scegliere pesi. Se lo stato è diverso da `ready`, la creazione di lavori effimeri e autonomi riceve HTTP 409 `MODEL_NOT_READY`, prima di allocare temporanei. Il Runner verifica comunque modello e sorgente prima del worker. Il browser disabilita la generazione e indica il passo da completare; i vecchi componenti conservano il comportamento precedente descritto sotto.

Consegna autonoma introdotta nel sorgente **0.4.0**, protocollo **1**, con nuova capacità `durable-mdx-v1`. Identificazione, abbinamento, echo e prove MDX temporanee restano compatibili; il percorso autonomo è descritto nella sezione finale. Non installa modelli, non accede a SQLite/media; il supervisore usa soltanto API delegate per il singolo lavoro. Il laboratorio mantiene dieci minuti sperimentali, i lavori browser cinque minuti. Le sezioni delle fasi 2–5 conservano le semantiche effimere, ancora applicate alle prove da file nelle impostazioni. I bundle storici 0.3.0 non contengono la nuova capacità.

Il bundle storico 0.3.0 usa il servizio effimero delle fasi 2–5: avvio senza argomenti oppure `serve`; laboratorio esplicito `lab`. Nessuna rotta o capacità aggiuntiva per il confezionamento della fase 6. Gli artefatti precedenti 0.1.0 non vengono aggiornati in sede; installer, firma e Windows pulito restano verifiche separate. [Procedura futura](packaging/windows-clean.md), [prove locali](benchmark.md#confezionamento-locale--fase-6).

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
| Sorgente di un lavoro MDX | 100 MiB, MP3/WAV, trasferimento entro 5 minuti dalla creazione |
| Elaborazione MDX | 5 minuti di audio decodificato, timeout 30 minuti dallo start |
| Risultato MDX / errore terminale | 5 minuti dal completamento, sempre entro lease e scadenza del collegamento |
| Richiesta HTTP | 5 secondi complessivi, anche contro header/corpi lenti; client 8 secondi |
| Concorrenza HTTP | Massimo 8 richieste attive e backlog socket 8; oltre la capacità la connessione è chiusa |

Il servizio usa un orologio monotono e pulisce periodicamente (circa 0,5 s), prima delle operazioni e dei comandi nativi. Solo l'heartbeat rinnova il lease, mai il trasferimento. Timer rallentati dal browser possono fare scadere il collegamento. Non si promette continuità dopo sospensione o chiusura della scheda.

**Revoca collegamento audio**, logout e risposta applicativa 401 dimenticano subito i segreti e annullano le richieste del controller. Il client tenta la revoca remota; `pagehide` la tenta anche su ricaricamento/chiusura. Se la richiesta non arriva, la pulizia remota è garantita dal lease, senza beacon, cookie o token persistenti. Un abbinamento la cui risposta non arriva scade entro 60 secondi. La revoca nativa invalida immediatamente il token; il browser se ne accorge alla richiesta successiva o al prossimo heartbeat. La chiusura della finestra revoca tutti i collegamenti, chiude i temporanei e arresta il server attendendo i thread. Un riavvio parte vuoto.

## Rotte implementate

Nessuna query string. I corpi JSON richiedono `Content-Type: application/json`, lunghezza dichiarata e massimo 1024 byte; campi diversi da quelli elencati sono rifiutati. Anche POST/DELETE senza parametri inviano `{}`. I segreti passano solo nell'header `Authorization`.

| Rotta | Autorizzazione e risultato |
| --- | --- |
| `GET /v1/info` | Origin/Host; componente `vocalsheet-audio`, versione, protocollo 1, capacità, limiti e finestra pronta; dalla 0.4.1 anche `model-status-v1` e stato del modello. |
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

L'echo rimane distinto dal trasporto audio seguente. La fase 4 aggiunge Range dell'originale e staging/commit sul backend applicativo senza modificare questo protocollo o inviare credenziali applicative al componente. [Contratto applicativo](../../docs/audio.md#persistenza-mdx--incremento-fase-4).

## Lavori MDX — incremento fase 3

Tutte le rotte seguenti richiedono Bearer e la stessa origine del collegamento. Nessun parametro è un nome di file, percorso, URL, modello o comando. ID casuali da 192 bit, appartenenti al collegamento; ID altrui ricevono 404, token revocati 401. JSON massimo 1024 byte, campi esatti.

| Rotta | Contratto implementato |
| --- | --- |
| `POST /v1/jobs` | `{size, format, sha256}`: intero 1–104857600, `mp3` o `wav`, digest esadecimale minuscolo di 64 caratteri. 201 con `id`, `chunkBytes: 65536`. |
| `PUT /v1/jobs/:id/chunks/:index` | Binario, esattamente 64 KiB salvo l'ultimo, indice decimale da zero. 200 con `received` e SHA-256 del blocco. Ordinamento/duplicati identici come nell'echo; alterazioni o salti: 409. |
| `POST /v1/jobs/:id/start` | `{}`; solo con tutti i byte e hash integrale corrispondente. 202, stato iniziale. Ripeterlo non avvia un secondo worker e riceve 409. |
| `GET /v1/jobs/:id` | `id`, `phase`, `received`, `size`; solo su `ready` anche `result` con size, sha256, mime, duration, channels, sampleRate. Su errore, `error:{code,message}` in italiano senza log/percorsi. |
| `GET /v1/jobs/:id/result` | Solo `ready`; Range esplicito singolo fino a 64 KiB, 206 octet-stream con Content-Length/Content-Range; MIME MP3 dichiarato nei metadati. Niente HEAD o download intero. |
| `DELETE /v1/jobs/:id` | `{}`; imposta annullamento/scarto. 200 con `phase: cancelling` finché il Runner lavora, altrimenti `cancelled`. Lo scarto completato rende l'ID inesistente (404 anche su DELETE ripetuto). |

`GET /v1/info` dichiara `maxSourceBytes: 104857600`, `maxAudioSeconds: 300`, `maxResultBytes: 33554432`. Nessuna rotta HTTP installa pesi: il pulsante nativo esplicito conserva catalogo Ed25519, consenso e verifica hash. Il servizio usa esclusivamente `mdx-karaoke`, CPU e profilo `cpu-fp32-mp3-256k-v1` tramite `Runner`; cache assente/corrotta fallisce con `CONSENT`, senza download. Il worker riconferma cache e copia della sorgente, blocca la rete e decodifica rigorosamente prima dell'inferenza; oltre 300 secondi fallisce con `DURATION`, senza troncare per produrre una base parziale.

Il browser calcola SHA-256 incrementale leggendo `File.slice()` da 64 KiB prima di creare il lavoro. Il servizio aggiorna l'hash sui soli blocchi nuovi e lo confronta allo start; il browser confronta anche il digest di ciascuna ricevuta. Il Runner ricopia e riconfronta l'hash atteso, così una sorgente alterata prima del worker fallisce. Per scaricare, il controller verifica status, lunghezza e Content-Range di ogni blocco, aggiorna SHA-256 incrementale e scrive in un writable; chiude il writable solo dopo il digest integrale corretto, altrimenti lo abortisce. La UI usa il selettore File System Access su Chrome/Edge. Il test sostituisce soltanto il selettore/writable con un sink di fixture: non attesta una scelta manuale del file nella finestra di sistema.

Il ciclo è `upload → prepare/copy → separate → convert → ready`, oppure `error`; annullamento passa per `cancelling` prima dello scarto. Gli avanzamenti sono fasi reali del Runner, senza percentuali d'inferenza inventate. Polling stato ogni secondo e heartbeat ogni dieci; solo il secondo rinnova il lease. Le scadenze di upload, elaborazione e risultato sono indipendenti e monotone. Il timeout di elaborazione segnala `TIMEOUT`. `DELETE`, revoca nativa/browser, lease e autorizzazione scaduti, chiusura nativa segnalano l'evento di annullamento al Runner. Il Runner termina e attende tutti i processi del Job Object **prima** della pulizia; il posto resta occupato fino al suo ritorno. La chiusura attende i thread fuori dal lock dello stato.

Un solo posto globale per upload/elaborazione/arresto, nessuna coda (`BUSY`, 409). Dopo `ready` il posto è libero, ma ciascun collegamento conserva al massimo un lavoro fino a scarto/scadenza (`JOB_EXISTS`, 409): massimo quattro risultati da 32 MiB. Errori e timeout eliminano i file, conservando solo stato per cinque minuti. Una revoca elimina anche lo stato; nessun risultato è recuperabile da un nuovo collegamento.

Sorgente e risultato sono in `browser-runs` sotto la root privata, in `RunDirectory` con marcatore e lock. I temporanei interni rimangono in `runs`. Al successivo lavoro si puliscono soltanto directory riconosciute e non attive, senza seguire link/junction; l'app non recupera lavori interrotti. Sorgente rimossa al completamento, risultato e directory allo scarto. Budget del Runner invariati: 8 GiB memoria aggregata, intermedi 512 MiB, risultato 32 MiB, log 1 MiB, monitor 100 ms; spazio libero minimo iniziale del trasferimento 868 MiB e ricontrollo Runner 768 MiB. I budget disco sono campionati, non quote filesystem. Nessun segreto del collegamento viene passato al Runner/worker o salvato su disco.

Il controller distingue generazione di collegamento e di lavoro, abortisce richieste e ignora risposte/file letti tardivamente dopo scarto, revoca, logout o nuovo abbinamento. Un esito incerto durante creazione/upload revoca il collegamento per cancellare anche lavori il cui ID non è arrivato al browser. La chiusura delle impostazioni non interrompe il controller. La fase 4 aggiunge originali salvati tramite API applicative e persistenza esplicita del risultato/provenienza. Un rifiuto applicativo conserva il risultato Python; dopo commit incerto il browser blocca altri salvataggi e richiede ricaricamento. Il componente continua a non conoscere DB/media, utenti o credenziali applicative.

## Consegna autonoma — fase 5-bis

`GET /v1/info` aggiunge `durable-mdx-v1` alle capacità (`file-echo`, `mdx-jobs`), mantenendo protocollo 1 e i limiti dei byte già negoziati. Il browser abilita la generazione dal brano solo con questa capacità; un vecchio componente riceve istruzioni di aggiornamento. Nessuna continuità viene promessa alle prove da file delle impostazioni.

`POST /v1/durable-jobs`, con Bearer del collegamento approvato, accetta JSON esatto `{size,format,sha256,delegation}`. `delegation` contiene solo `{id,token,expires,acceptUntil}` del lavoro backend. L’origine backend deriva dall’Origin già autorizzato del collegamento: nessun URL, hostname, percorso o metodo arbitrario accettato dal browser. Creazione duplicata dello stesso lavoro nello stesso collegamento restituisce il medesimo ID; altro collegamento/token è rifiutato. Le rotte `/v1/jobs/:id/chunks/:index` e `/start` trasferiscono e verificano l’originale come prima. Lo start delegato è idempotente; un solo thread può effettuare l’inferenza.

Dopo hash completo e chiusura dell’input, il supervisore salva un manifest minimo atomico e la delega in `delegate.bin` protetta con **DPAPI CurrentUser / UI_FORBIDDEN**, senza fallback in chiaro. Registra `/accept` nel backend con claim unico e hash della sorgente prima dell’inferenza. Da quel confine la revoca/perdita del collegamento della scheda non annulla il lavoro; gli esiti incerti dell’accettazione sono riconciliati dal supervisore con lo stesso claim. Il browser promette la chiusura soltanto dopo aver osservato `accepted`/`processing` nel backend. Il codice del worker, i cataloghi firmati, MDX/CPU e i budget del Runner rimangono invariati.

Il supervisore usa `http.client.HTTPConnection` esclusivamente a `127.0.0.1` su 5173/4173/3000, sulla stessa origine del collegamento. Percorsi `/api/audio-jobs/native/:id` e suffissi/metodi fissati nel codice, token solo nell’header Authorization. Niente cookie, CSRF, password, netrc, proxy di ambiente, configurazione personale, redirect o API di libreria/commit. Il worker di inferenza mantiene il blocco completo della rete; la delega non entra nel suo spec o ambiente. Le API browser mantengono Origin/CSRF/sessione, quelle native richiedono invece la delega e rifiutano Cookie/Origin/CSRF. [Contratti backend esatti](../../docs/audio.md#lavori-persistenti-e-bozze--fase-5-bis).

Durante l’inferenza un thread del supervisore invia stato/verifica l’autorizzazione ogni cinque secondi circa; non rinnova la sessione originaria. Revoca osservata o scadenza fermano il Runner e i figli. Un backend assente non può comunicare subito una revoca: il calcolo può proseguire nei limiti, ma nessuna consegna scaduta/revocata viene accettata. Input entro cinque minuti dalla creazione; massimo trenta minuti di calcolo dopo accettazione; delega assoluta entro 24 ore e validità della sessione originaria. Quattro risultati locali in attesa e uno slot globale di upload/calcolo, nessuna coda illimitata. Le consegne di risultati completi possono procedere mentre viene calcolato il lavoro successivo.

I risultati completi vengono copiati e sincronizzati in `deliveries/<ID backend>/result.mp3`, con sostituzione atomica del manifest e SHA-256. La consegna interroga sempre lo stato prima di riprovare dopo un errore, verifica il prefisso confermato e usa blocchi di 64 KiB con offset/hash, più finalizzazione idempotente. Attese crescenti 1–30 secondi, mai oltre la delega; conservazione locale quindi mai superiore a 24 ore dal completamento. Dopo conferma `ready`/`saved` nel backend la copia locale viene rimossa. La bozza privata ricevuta dura 24 ore dalla ricezione e non richiede più il componente per anteprima/download.

Alla riapertura del componente si verificano scadenze, DPAPI e hash dei soli risultati completi prima di riprendere la consegna. Un manifest di inferenza non completa viene comunicato come `interrupted`, senza checkpoint o nuova inferenza automatica. Revoca nativa/scarto e guasti non seguono symlink/junction fuori dalla directory privata. **Scollega questa scheda**, **Annulla lavoro** e **Revoca lavoro** nativa hanno comandi distinti. La chiusura del componente interrompe il calcolo e conserva soltanto consegne complete o riconciliazioni terminali; non avvia il programma automaticamente con Windows.

Le prove della fase 5-bis sono nel [benchmark](benchmark.md#continuità-e-consegna-autonoma--fase-5-bis). Il seguito qui sotto resta evidenza storica delle fasi effimere.

## Evidenza storica delle fasi 2–5

La fase 5 non modifica servizio, versione 0.3.0, protocollo 1 o capacità negoziate. Il pannello Audio browser riusa le medesime rotte Range per alimentare un MediaSource MP3, sempre con Bearer nell'header e credenziali omesse; il media element vede soltanto un object URL locale, senza token. Nessuna nuova rotta di preview o autorizzazione persistente. Finestra, memoria limitata, hash e invalidazione delle risorse sono documentati nel [contratto applicativo](../../docs/audio.md#anteprima-mdx-e-pannello-audio--fase-5). I bundle 0.1.0 non contengono il servizio aggiornato.

I test Python usano HTTP loopback reale, file sintetici, clock controllato per le scadenze e pulsanti Tk reali in finestra nascosta. Coprono origini/Host, cookie, preflight, segreti e claim monouso, rifiuto/annullamento, lease e scadenza assoluta, isolamento, Range/blocchi alterati o troncati, limiti, porta occupata, richieste lente e pulizia. I test Node verificano letture limitate e risposte tardive dopo cambio collegamento.

Gli E2E aprono l'app con DB/media e profili temporanei e usano lo stesso server Python e la stessa finestra Tk nascosta: il solo harness di test invoca i pulsanti via stdin, senza endpoint HTTP privilegiati o approvazione automatica nel programma. Provano versione, approvazione/rifiuto, tre blocchi di un file sintetico da 131.079 byte, byte identici, revoca da entrambe le parti, isolamento tra schede, reload/logout e tastiera a 390 px. Un sito ostile servito dal routing di test è bloccato; errore di trasporto/permesso e versione incompatibile sono risposte simulate. Fetch non permette di distinguere in modo affidabile servizio spento da permesso locale negato: il messaggio espone entrambe le possibilità senza diagnosticare un rifiuto certo.

Le prove della fase 2 restano distinte dalla nuova [inferenza sintetica MDX dal browser](benchmark.md#lavori-mdx-dal-browser--incremento-fase-3). Worker di fixture coprono arresto, figli, timeout e pulizia; il test opt-in usa il vero modello già verificato, senza download, e rifiuta WAV malformato/troncato e traccia di 301 secondi. Non sono prove di qualità musicale, HTTPS/cloud, installer o Windows pulito.
