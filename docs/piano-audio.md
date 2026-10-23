# Piano per tracce audio e integrazione Deezer

**Stato di implementazione:** upload locale, due ruoli, player, catalogo/anteprime Deezer, backup versione 2 e snapshot coordinati sono implementati; contratti e limiti effettivi in [audio.md](audio.md). Dopo il rinvio del 21 ottobre, il 22 ottobre 2026 l’utente ha scelto di procedere con il download Deezer come OnTheSpot: è implementato un connettore Node con sessione personale ARL, MP3, avanzamento, annullamento e commit atomico, riservato agli amministratori locali. La fase 5 Deezer è verificata con provider simulato; il criterio di disponibilità del servizio reale resta aperto. Su successiva richiesta dello stesso giorno è stato aggiunto YouTube Music come servizio selezionabile, con yt-dlp/FFmpeg e prova reale separata riuscita su un contenuto pubblico Blender; dettagli in [audio.md](audio.md#youtube-music). Il testo seguente conserva il piano originario e la precedente analisi.

VocalSheet deve permettere di associare a ogni brano una traccia con voce e una base senza voce, ascoltabili mentre si legge il testo. Entrambe possono essere caricate dal computer; per la traccia con voce è richiesto anche il download da Deezer, con ricerca e suggerimenti facoltativi basati sui dati del brano.

Questo piano, concordato il 21 ottobre 2026, descrive funzionalità da implementare. Il comportamento attuale resta documentato in [architecture.md](architecture.md) e [decisions.md](decisions.md). Nessuna modifica applicativa, migrazione o pubblicazione è compresa nella stesura del piano. Sviluppo e verifiche restano locali, con server su `127.0.0.1` e dati di prova separati da quelli personali.

## Funzionalità richieste

| Funzionalità | Comportamento previsto |
| --- | --- |
| Traccia con voce | Un allegato facoltativo, caricabile dal computer e, attraverso un connettore da definire, acquisibile da Deezer. |
| Base senza voce | Un allegato facoltativo caricabile soltanto dal computer nella prima versione. Nessuna separazione automatica della voce. |
| Gestione allegati | Ascolto di prova, nome originale, durata, dimensione, sostituzione e rimozione indipendenti per i due ruoli. |
| Ricerca Deezer | Ricerca nel pannello di aggiunta/modifica del brano, con suggerimenti automatici e query modificabile. |
| Scelta del risultato | Conferma esplicita, possibilità di scegliere un'altra versione, ignorare i suggerimenti o rimuovere l'associazione. |
| Lettore e palco | Selezione della versione, play/pausa, avanzamento nella traccia e volume, con testo visibile. |
| Dati privati | Audio accessibili soltanto al proprietario, come libreria, testi e cover. |

Gli allegati appartengono al brano in libreria. Tutte le scalette che referenziano quel brano usano gli stessi audio; rimuoverlo da una scaletta conserva gli allegati. Eliminare il brano dalla libreria rimuove i collegamenti e avvia la pulizia dei file non più referenziati.

## Analisi del downloader OnTheSpot

Riferimento esaminato: [ots-downloader/onthespot](https://github.com/ots-downloader/onthespot), ramo `master`, commit `7f7e04d883dc2d12499e6a0f9a80a09116cf69f7`. Il file Python fornito coincide con il modulo Deezer di questa revisione, ignorando le righe vuote.

Il repository contiene il flusso completo che manca nel singolo modulo: [downloader.py, righe 302–380](https://github.com/ots-downloader/onthespot/blob/7f7e04d883dc2d12499e6a0f9a80a09116cf69f7/src/onthespot/downloader.py#L302-L380) seleziona il formato disponibile, richiede l'audio completo, recupera i byte e salva il risultato decifrato. Il codice gestisce MP3 e FLAC. La finalizzazione del file e l'eventuale elaborazione dei metadati sono nel medesimo worker, con supporto di [utils.py](https://github.com/ots-downloader/onthespot/blob/7f7e04d883dc2d12499e6a0f9a80a09116cf69f7/src/onthespot/utils.py).

Il modulo [api/deezer.py](https://github.com/ots-downloader/onthespot/blob/7f7e04d883dc2d12499e6a0f9a80a09116cf69f7/src/onthespot/api/deezer.py) combina catalogo pubblico, sessione tramite cookie ARL, dati della pagina web e decifratura. [accounts.py](https://github.com/ots-downloader/onthespot/blob/7f7e04d883dc2d12499e6a0f9a80a09116cf69f7/src/onthespot/accounts.py) gestisce le sessioni del programma. Il ramo degli account pubblici recupera cookie pubblicati da terzi: questo meccanismo non è previsto per VocalSheet.

La presenza del flusso conferma che OnTheSpot implementa un downloader di brani completi. La sua disponibilità attuale per account, territorio, catalogo e qualità richiede una prova reale separata. L'analisi non ha eseguito OnTheSpot né utilizzato sessioni o scaricato audio completo.

Ricerca e dettagli del catalogo pubblico sono stati verificati con richieste senza autenticazione a [search/track](https://api.deezer.com/search/track?q=Daft%20Punk%20One%20More%20Time&limit=3) e [track](https://api.deezer.com/track/3135556): risposte HTTP 200 con metadati e campo `preview`. Questa verifica non prova il download completo.

Il download di OnTheSpot dipende da endpoint interni e protezioni del servizio, oltre alle API pubbliche. I [termini Deezer, sezioni IV e V](https://developers.deezer.com/termsofuse), limitano gli usi dei contenuti e vietano l'aggiramento delle protezioni per scaricarli. Il repository è distribuito con [licenza GPL versione 2](https://github.com/ots-downloader/onthespot/blob/7f7e04d883dc2d12499e6a0f9a80a09116cf69f7/LICENSE). La scelta del canale di acquisizione e l'eventuale riuso del codice richiedono una valutazione distinta di autorizzazioni e compatibilità della licenza.

Il download Deezer resta un requisito esplicito. La ricerca e l'associazione al catalogo non lo sostituiscono; il connettore di acquisizione va definito e verificato prima di presentarlo come disponibile nell'app.

## Interfaccia e suggerimenti Deezer

Aggiungere una sezione Audio nell'editor del brano e nel percorso di aggiunta, utilizzabile anche dopo l'importazione da Musixmatch. I due allegati rimangono facoltativi e il salvataggio del testo non dipende dalla disponibilità di Deezer.

Aprendo la sezione Deezer, proporre una ricerca con titolo e artista già presenti. Usare album e durata per ordinare i candidati; usare l'ISRC soltanto quando effettivamente disponibile. La ricerca deve poter essere modificata liberamente, con una ricerca più ampia quando quella iniziale è troppo restrittiva.

Mostrare titolo, artista, album, durata e versione, evidenziando differenze come live, remix, radio edit e remaster. L'ordinamento è un suggerimento, senza associazione o download del primo risultato in automatico. Offrire anteprima, se disponibile e utilizzabile secondo le condizioni del provider, e collegamento alla pagina originale.

Annullare richieste superate quando cambiano query, brano o sessione; limitare frequenza e numero di risultati. Gli errori del provider non devono bloccare caricamento da PC, lettura e modifica del testo.

Conservare l'associazione Deezer separatamente dalla provenienza del testo e dagli identificativi Musixmatch. Associare un risultato non deve sovrascrivere titolo, artista, testo o cover. La durata editoriale del brano è stata rimossa dalla migrazione 008: card e totali usano esclusivamente la durata effettiva della traccia completa salvata. Conservare separatamente la durata effettiva di ciascun audio.

Quando il connettore di acquisizione sarà disponibile, la scelta esplicita di un risultato permetterà di avviare download e associazione alla versione con voce. Mostrare preparazione, avanzamento, annullamento ed errori; confermare il salvataggio soltanto dopo la persistenza del file e del collegamento.

## Modello dati e API

Mantenere JavaScript ESM, Vite, server Node e SQLite. Non incorporare il programma Python completo o la sua interfaccia. Un eventuale componente esterno necessario al connettore sarà una scelta motivata dopo la verifica del percorso di acquisizione.

Introdurre con una migrazione numerata due strutture relazionali:

| Struttura proposta | Contenuto |
| --- | --- |
| `audio_assets` | Proprietario, ID, chiave privata di storage, nome originale, MIME verificato, dimensione, hash SHA-256, durata, provenienza e data. |
| `song_audio` | Proprietario, ID del brano, ruolo `original` o `instrumental` e ID dell'allegato. Un allegato attivo per ciascun ruolo. |

Le chiavi esterne composte devono includere il proprietario. Deduplicare eventualmente per hash soltanto nello stesso account, mantenendo riferimenti distinti per ruolo. Nel workspace viaggiano metadati e riferimenti; i byte audio vengono richiesti al momento dell'ascolto.

Usare API specifiche per caricamento, associazione, sostituzione, rimozione e streaming. L'attuale client JSON e il limite ordinario di 2 MiB non sono adatti all'upload audio: aggiungere un percorso binario o multipart limitato, senza base64 nel workspace. Non leggere l'intero file in memoria per caricarlo o servirlo.

Le mutazioni mantengono sessione, origine, CSRF, revisione ETag/If-Match e operazioni serializzate. Il server deriva il proprietario dalla sessione e lo ricontrolla dopo le attese. Gestire l'esito incerto senza ripetere automaticamente operazioni di creazione o download.

Caricare inizialmente in un'area temporanea privata, validare i byte e rendere stabile il file prima di registrare il riferimento in transazione. Filesystem e SQLite non condividono una transazione: prevedere riconciliazione dei file orfani e cancellazione differita, con il precedente allegato conservato fino al completamento della sostituzione. Un fallimento mantiene l'input dell'utente e non lascia riferimenti a file incompleti.

## Storage locale e futuro deployment

Per l'installazione locale, usare questa struttura predefinita proposta:

```text
data/
  vocalsheet.sqlite
  media/
    audio/
    temporary/
```

Introdurre `VOCALSHEET_MEDIA_DIR`, con valore predefinito `data/media` risolto dalla radice del checkout. Consentire una directory assoluta su un altro disco e usare lo stesso percorso in sviluppo, preview, produzione e comandi amministrativi. Aggiornare insieme `.env.example`, configurazione Vite e documentazione, senza sovrascrivere `.env`.

Il caricamento dal PC crea una copia gestita da VocalSheet. L'originale non viene modificato e può essere rinominato o spostato. I nomi originali sono metadati; percorsi e nomi fisici derivano da identificativi generati dal server.

Escludere gli audio da Git e dall'accesso statico, compresi gli accessi Vite `@fs` e i percorsi personalizzati esterni a `data/`. Rifiutare destinazioni sotto `public/` o `dist/`. Ogni richiesta audio deve verificare il proprietario e supportare HTTP Range per l'avanzamento nella traccia.

| Ambiente | Destinazione persistente |
| --- | --- |
| PC locale | Directory privata sul disco configurato. L'ascolto funziona senza Internet con il server locale acceso. |
| Server con disco persistente | Volume privato permanente, separato dal codice e conservato durante aggiornamenti o ricreazioni del processo. |
| Hosting con disco temporaneo o più istanze | Object storage privato, per esempio compatibile S3, con riferimenti nel DB e accesso autenticato o URL firmati brevi. |

Definire fin dall'inizio poche operazioni di storage, come scrittura, lettura per intervallo e cancellazione, per poter cambiare destinazione senza modificare le associazioni ai brani. Non introdurre adesso un servizio cloud o una pubblicazione.

In un deployment remoto, selezionare un file dal PC ne carica una copia sul server o nello storage collegato. L'ascolto senza rete sul dispositivo richiederà una funzionalità esplicita di cache o download offline, esterna alla prima versione.

## Formati e occupazione

Per la prima versione proporre MP3 e WAV PCM, con verifica di MIME, struttura e riproducibilità nei browser supportati. Stabilire limiti configurabili per file, durata, quota per account e upload concorrenti. Definire i valori prima dell'implementazione; mostrare spazio usato e messaggi chiari per quota o disco esauriti.

Eventuali formati restituiti dal connettore Deezer richiedono una decisione esplicita tra riproduzione diretta e conversione. Non aumentare artificialmente il bitrate di una sorgente compressa. Valutare FFmpeg soltanto se necessario per formati, verifica o conversione, senza aggiungerlo come dipendenza obbligatoria del semplice player.

Stima per una traccia di quattro minuti, in MB decimali ed esclusi piccoli overhead:

| Formato | Dimensione indicativa |
| --- | --- |
| MP3 a 128 kbps | 3,8 MB |
| MP3 a 320 kbps | 9,6 MB |
| WAV PCM stereo a 44,1 kHz e 16 bit | 42,3 MB |

Con 500 brani e due audio MP3 a 320 kbps di quattro minuti per brano, lo spazio stimato è 9,6 GB, prima dei backup. In hosting vanno considerati anche traffico di ascolto e copie di sicurezza. Quote, limiti e politica di conservazione devono valere anche per i download.

## Player e modalità palco

Gestire un unico elemento audio persistente separato dalle porzioni di DOM ricreate durante il rendering. Cambiare pagina del medesimo brano non interrompe la riproduzione; selezionare un altro brano o un'altra versione arresta la traccia corrente e non avvia automaticamente la successiva. Logout, cambio account ed eliminazione dell'allegato attivo fermano il player e liberano risorse e URL temporanei.

Il lettore offre comandi accessibili da tastiera, posizione, durata e volume. Rispettare i controlli audio quando hanno focus e le scorciatoie attuali di lettura, dove lo spazio cambia pagina. Mostrare errori di formato, rete o sessione scaduta senza perdere il testo.

Il player resta visibile in modalità palco e sugli schermi stretti senza coprire il testo. Non entra in `paperHTML()`, stampa o PDF e non cambia la paginazione condivisa. Nessuna sincronizzazione parola per parola, trasposizione o generazione di basi è prevista nella prima versione.

## Backup e ripristino

Il backup attuale `vocalsheet-database-backup` versione 1 è JSON, contiene cover base64 e ha limite di 100 MiB. Non aggiungere gli audio a questo formato senza un nuovo contratto. Il limite attuale è controllato anche prima dei commit: va adattato al nuovo formato per non impedire salvataggi validi.

Progettare una versione 2 portabile in archivio con manifest, workspace e allegati binari separati, dotati di ID, dimensione, MIME e hash. Mantenere l'importazione dei backup versione 1, che producono brani senza audio; documentare che le versioni precedenti dell'app non leggono il nuovo formato. Un'eventuale esportazione senza audio deve dichiarare chiaramente la propria incompletezza e non lasciare riferimenti apparentemente ripristinabili.

Esportazione e importazione devono lavorare per flussi con limiti definiti, senza materializzare l'intera libreria audio nel browser o in un unico buffer Node. Verificare hash, proprietà, riferimenti, dimensioni e percorsi dell'archivio prima della sostituzione. Preparare i file in staging; una validazione o un commit falliti conservano il workspace precedente.

Aggiornare la copia di emergenza e il caricamento iniziale: oggi `src/main.js` richiede il backup all'accesso per mantenere le cover in memoria. Non estendere questo caricamento agli audio. La copia di emergenza deve indicare quali allegati sono confermati e quali upload sono ancora soltanto temporanei, senza dichiarare di includere byte assenti.

Gli snapshot amministrativi SQLite da soli non conterranno i file esterni. Aggiungere una procedura coerente di snapshot DB e media, con file immutabili e conservazione dei riferimenti durante la copia oppure sospensione delle scritture. Il ripristino deve poter recuperare insieme database e allegati su una destinazione vuota; una copia del solo DB va identificata come parziale.

## Parti del progetto coinvolte

| Parte | Intervento previsto |
| --- | --- |
| `src/model.js` | Validazione di riferimenti audio, ruoli, metadati provider e compatibilità backup. |
| `src/main.js` e CSS | Sezione Audio, ricerca, avanzamento upload/download e player in lettore/palco. |
| `src/api-client.js` | Richieste binarie, annullamento, coordinamento con revisioni e salvataggi. |
| Nuovi moduli audio | Gestione del player e del ciclo di vita delle risorse, separata dal rendering principale. |
| Nuovo client e servizio Deezer | Ricerca e metadati separati dal connettore di acquisizione. |
| `server/migrations/`, `server/db.mjs`, `server/app-api.mjs` | Tabelle, proprietà, API specifiche e transazioni. |
| Nuovo modulo storage | File temporanei, persistenza, letture Range, limiti e pulizia. |
| `server/backups.mjs` e CLI | Nuovo archivio portabile, compatibilità e snapshot coordinati. |
| `vite.config.js` e `.env.example` | Percorso media e blocco dell'accesso statico. |
| Test e documentazione | Fixture audio, DB temporanei, browser, procedure e decisioni effettivamente implementate. |

L'estensione Musixmatch conserva il proprio ruolo e i propri permessi. La sincronizzazione dei metadati del testo deve preservare allegati e associazione Deezer.

## Ordine di implementazione

1. Definire formati, limiti, modello degli allegati, contratto del backup e recupero dopo errori. In parallelo alla progettazione, approfondire il connettore Deezer, sessioni, disponibilità reale, condizioni di acquisizione e licenza del riferimento.
2. Implementare migrazione, storage locale privato, API di upload e streaming, pulizia e backup completo. Conservare i precedenti allegati durante sostituzioni fallite.
3. Integrare i due ruoli audio nell'aggiunta/modifica e il player persistente nel lettore e nel palco.
4. Aggiungere ricerca Deezer, suggerimenti e associazione facoltativa, indipendenti dal download.
5. Implementare il percorso di acquisizione Deezer definito nella verifica, con avanzamento, annullamento, quota e associazione soltanto al termine. Non considerare questa fase completata con la sola anteprima o il collegamento al catalogo.
6. Completare prove browser e ripristino su installazione vuota, aggiornare README, architettura e decisioni con il comportamento effettivo.

Le fasi con upload, player e backup possono essere verificate senza dipendere dal provider. La disponibilità del download Deezer ha un criterio di verifica separato.

## Criteri di verifica

- Caricamento, ascolto, sostituzione e rimozione indipendenti delle due versioni; originali sul PC invariati.
- Isolamento fra account, riferimenti composti, CSRF/origine, revisioni e conservazione dell'input nei conflitti.
- Errori di formato, superamento quote, disco esaurito, annullamento, logout e ripresa dell'app senza file incompleti referenziati.
- Streaming Range valido, intervalli non validi, accesso anonimo o estraneo negato, file non scaricabili come asset statici.
- Riproduzione continua al cambio pagina, comandi da tastiera, schermi stretti e palco; anteprima, stampa e PDF coerenti anche con testi lunghi e una/due colonne.
- Suggerimenti Deezer modificabili, versioni differenti distinguibili, nessuna associazione implicita e nessuna modifica automatica ai dati del testo.
- Backup completo e ripristino su DB e directory temporanei, compatibilità versione 1, hash errati, archivio incompleto, percorsi ostili e rollback.
- Per l'acquisizione: file completo riproducibile, formato e durata verificati, gestione dell'indisponibilità senza sostituire l'audio esistente; registrare separatamente una prova reale da una risposta simulata.

Durante l'implementazione eseguire `npm test`, `npm run build` e i controlli browser coinvolti tramite la suite esistente `npm run test:extension`, con fixture e profili temporanei. Non usare account o database personali per i test automatici. Le simulazioni di Deezer e Musixmatch non provano la disponibilità dei servizi reali.
