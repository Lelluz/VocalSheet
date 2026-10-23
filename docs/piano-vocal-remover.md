# Piano per generare basi con un componente Python locale

**Stato corrente dopo `f2f1578`:** percorso applicativo e collaudi nativi locali completati sul precedente bundle 0.4.0. L'obiettivo confermato resta anche **installer e distribuzione ad altri utenti**. Scelta dall'utente la licenza MIT del codice VocalSheet; ricostruito un nuovo bundle con quattro DLL da input ufficiali Visual Studio espliciti, senza dipendenze ambientali; acquisito Inno Setup 6.7.3 su autorizzazione esplicita e realmente compilato/installato/disinstallato l'installer in directory temporanee. Sul nuovo eseguibile installato passano continuità a browser chiuso, ascolto/salvataggio/backup e recupero DPAPI senza nuova inferenza. La ripetizione delle revoche sul nuovo artefatto non è superata; gli esiti positivi precedenti restano riferiti al bundle precedente. Il [dossier di rilascio](../companion/audio/benchmarks/package-release-review-2026-10-23.json) distingue artefatti, tentativi ed esiti. L'utente ha escluso firma e collaudo Windows pulito dal lavoro richiesto: restano NON ESEGUITI, inclusi upgrade/rollback nell'ambiente dedicato, senza ulteriori richieste di VM o certificati. La distribuibilità rimane sospesa per chiarimenti MDX, sorgenti corrispondenti/avvisi FFmpeg e componenti incorporati e condizioni applicabili di ridistribuzione Microsoft. Richiesta FFmpeg inviata; richiesta MDX autorizzata ma non inviata per il blocco del controllo browser. I resoconti precedenti sotto conservano il proprio ambito storico; `releaseReady: false`.

**Data:** 22 ottobre 2026. **Stato:** MDX scelto dall'utente per il primo rilascio locale, accettando i limiti qualitativi osservati. Implementati laboratorio, collegamento nativo della fase 2 e incremento della fase 3: servizio 0.3.0/protocollo 1, trasferimento limitato, vero worker MDX, stato, risultato temporaneo scaricabile, annullamento e pulizia. Implementato anche l'incremento fase 4: lettura Range dell'originale salvato, staging a blocchi, commit specifico, provenienza e backup. Implementata la fase 5: pannello Audio completo, onboarding e anteprima MediaSource MP3 con memoria limitata nell’unico player, senza estensioni del protocollo. Non occorrono nuovi confronti o approvazioni d'ascolto. Licenze e distribuzione restano aperte; Windows pulito è rinviato e non attestato. Gli esiti delle [prove reali](../companion/audio/benchmark.md) restano invariati.

**Aggiornamento del 23 ottobre 2026:** implementata nel sorgente la **fase 5-bis**, versione componente **0.4.0/protocollo 1**, capacità `durable-mdx-v1`: lavori/deleghe/bozze nel backend, presa in carico verificata, supervisore indipendente dalla scheda, consegna diretta e recupero dopo reload/riapertura. Il vecchio percorso da file nelle impostazioni resta effimero. Il seguito della **fase 6** ricostruisce il bundle 0.4.0 con input controllati e collaudi dedicati alla consegna autonoma; artefatti ed esiti distinti nel [benchmark aggiornato](../companion/audio/benchmark.md#bundle-040-dopo-la-fase-5-bis). I report e il bundle storico 0.3.0 restano invariati. La fase 6 non è conclusa: licenze, installer, firme, upgrade/rollback e Windows pulito rimangono condizioni aperte; `releaseReady: false`.

## Decisione per il primo rilascio locale

Integrare il modello preaddestrato **UVR MDX Karaoke 2** già provato. Non sono previsti addestramento, fine-tuning o una nuova selezione del motore per questa versione. La qualità può variare fra brani: fruscii nei passaggi vocali, residui della voce e attenuazione di strumenti sono limiti noti, da comunicare prima della generazione. Il caso 002 resta giudicato non accettabile; non viene riclassificato come riuscito all'ascolto. L'utente accetta comunque MDX come punto di partenza per la funzionalità.

Il flusso deve rendere disponibile l'anteprima e richiedere un salvataggio esplicito, lasciando all'utente la scelta di conservare o scartare il risultato. Non richiedere valutazioni, questionari o conferme di qualità a ogni generazione. Rifiniture, confronti con altri strumenti ed eventuale rework sono successivi al primo rilascio, senza bloccarne l'implementazione locale.

La verifica dei diritti di programma, runtime, codec e pesi precede l'eventuale distribuzione ad altri utenti, non lo sviluppo dell'integrazione nel checkout. La scelta MDX non dichiara risolte le licenze e non autorizza redistribuzione dei pesi, pubblicazione o hosting. Catalogo autenticato, hash e consenso al download restano obbligatori; i flag di distribuibilità del laboratorio non vanno dichiarati approvati sulla sola base di questa scelta.

## Obiettivo e perimetro

Consentire di generare una base senza voce dalla traccia con voce già salvata nel brano. La separazione viene eseguita sul computer dell'utente da un'applicazione Python distribuita con il proprio runtime. L'utente non deve installare Python, usare pip o aprire un terminale.

La generazione è facoltativa e affianca il caricamento di una base già pronta. L'originale resta invariato; l'ascolto del risultato non modifica il brano. Solo **Salva base nel brano** associa il risultato al ruolo `instrumental`, con conferma se sostituisce una base esistente.

Il progetto continua a funzionare in locale con Node/Vite. Il collegamento viene progettato anche per un eventuale frontend HTTPS nel cloud, ma questo piano non comprende né autorizza pubblicazione, hosting o modifica dei binding attuali. Il backend applicativo non esegue inferenza e non richiede Python.

Prima versione destinata a Windows x64 e browser Chrome/Edge desktop. Altri browser, sistemi operativi e acceleratori saranno dichiarati supportati solo dopo verifica. Sul telefono rimangono disponibili upload e ascolto; il componente sul PC non viene esposto in LAN.

## Vincoli e punti di integrazione

Il contratto attuale è descritto in [audio.md](audio.md), [architecture.md](architecture.md) e [decisions.md](decisions.md). In particolare:

- Un brano ha un solo asset attivo per ciascun ruolo `original` e `instrumental`; gli stessi riferimenti sono usati da tutte le scalette.
- MP3 e WAV PCM 8/16 bit sono i formati accettati. Limiti iniziali attuali: 100 MiB per file, due ore e 10 GiB per account, configurabili. La generazione può avere limiti più restrittivi senza ridurre quelli dell'upload manuale.
- Il backend deriva il proprietario dalla sessione, valida i byte e salva tramite staging, file immutabili, quota e transazione con revisione.
- Il backup portabile è `.vsb` versione 2; i JSON versione 1 restano importabili senza audio.
- Nessuna lettura o scrittura del vecchio LocalStorage, nessuna modifica a credenziali o `.env`, nessun accesso al DB personale nelle prove.
- Associazioni Deezer/YouTube Music, provenienza del testo e origine dell'audio restano indipendenti. La generazione non contatta i provider e non amplia i permessi dell'estensione Musixmatch.

## Architettura attuale e incremento previsto

Il percorso implementato nelle fasi 2–5 è il seguente:

```text
Backend Node / futuro backend cloud
          | API autenticate: lettura originale e salvataggio base
          v
Frontend VocalSheet nel browser
          | API locale con abbinamento e token dedicato
          v
VocalSheet Audio: supervisore Python su 127.0.0.1
          | processo separato per singolo lavoro
          v
Separatore + modello locale + conversione audio
```

Il browser è il ponte fra i due servizi. Il componente non riceve cookie, CSRF, password, ARL o altre credenziali dell'applicazione; non apre SQLite e non legge la directory media del server. Riceve soltanto i byte della traccia selezionata e restituisce audio e metadati del lavoro.

Con la fase 5-bis il browser avvia e autorizza il lavoro, trasferisce l'originale e recupera lo stato dal backend. Dopo la presa in carico, il supervisore Windows invia avanzamenti e risultato direttamente al backend con un'autorizzazione limitata a quel lavoro. Il worker di inferenza conserva il blocco della rete. Il componente continua a non aprire SQLite/media del server e non riceve credenziali generali dell'account. La bozza ricevuta dal backend diventa base del brano soltanto con il salvataggio esplicito dell'utente.

Nel futuro scenario cloud rimangono costi di distribuzione di programma/modello, storage, backup e traffico audio. L'inferenza rimane locale; non viene promesso un costo totale nullo. Il componente non richiede un servizio cloud di coordinamento sempre attivo.

### Motore e distribuzione

Usare Python sia per il supervisore sia per il worker. Adottare `audio-separator` **0.47.1** e il solo modello applicativo `mdx-karaoke`, con configurazione e hash del catalogo firmato già verificato. Il laboratorio conserva i candidati per le prove storiche; RoFormer non è incluso nel flusso del primo rilascio e non viene avviato come ripiego. Non costruire un selettore di modelli o un motore Rust.

| Scelta per il primo rilascio | Specifica da implementare |
| --- | --- |
| Pesi | `UVR_MDXNET_KARA_2.onnx`, 52.786.726 byte (circa 50,3 MiB), SHA-256 `bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4`. |
| Configurazione MDX | Quella del catalogo corrente: `compensate: 1.065`, dimensioni frequenza/tempo 2048/8, FFT 5120, stem `Instrumental`, `is_karaoke: true`. Nessun denoise o altro post-processing aggiuntivo. |
| Esecuzione | CPU, profilo `cpu-fp32-mp3-256k-v1`, un solo lavoro attivo, nessuna coda illimitata o accelerazione automatica. |
| Risultato | MP3 stereo 44,1 kHz, 256 kbit/s, prodotto con FFmpeg privato; originale invariato. |
| Limiti applicativi iniziali | Massimo **5 minuti** e **100 MiB** per originale; rifiutare gli input fuori limite senza troncarli. Timeout di elaborazione **30 minuti**. |
| Budget del worker | Conservare limite memoria aggregata 8 GiB, intermedi 512 MiB, risultato 32 MiB, log 1 MiB e controllo dello spazio libero del laboratorio. |
| Controlli utente | Genera, annulla, ascolta anteprima senza autoplay, salva nel brano, scarica o scarta. Nessuna regolazione avanzata del modello nel primo rilascio. |

I cinque minuti sono il limite prudenziale implementato nel servizio/UI, vicino alle tracce complete già misurate (fino a 290,1 secondi); non una promessa di prestazioni. Il laboratorio attuale mantiene il proprio limite sperimentale di dieci minuti finché il codice non viene aggiornato. I limiti di upload manuale dell'applicazione restano invariati. Le dipendenze restano fissate nel lock Windows/CPU esistente.

CPU come percorso di riferimento da verificare; eventuale accelerazione NVIDIA come pacchetto o capacità aggiuntiva soltanto dopo prova reale. Rilevare le capacità effettive e mostrarle all'utente; non considerare sufficiente la sola presenza di una GPU. Un errore di accelerazione non deve avviare una seconda elaborazione pesante senza spiegazione.

Preparare un installer per utente con runtime incluso, valutando PyInstaller in modalità cartella. Il pacchetto deve essere provato su Windows senza Python e FFmpeg nel PATH. Se il motore richiede FFmpeg, includerlo o installarlo come dipendenza privata verificata del componente, con argomenti controllati e licenza documentata; non dipendere dagli strumenti del server VocalSheet.

I pesi vengono scaricati al primo utilizzo con consenso e indicazione di dimensione e spazio necessario. Il manifest delle versioni deve essere autenticato da una firma verificabile rispetto a una chiave inclusa nell'applicazione; gli hash dei file non devono provenire da un manifest non autenticato. Download a flusso, limiti, file temporaneo e attivazione atomica dopo verifica. Nessun codice o modello arbitrario indicato dalla pagina web. Verificare separatamente licenze del programma, runtime, codec e pesi prima della distribuzione.

Programma, modelli e temporanei risiedono in directory dedicate sotto il profilo dell'utente, per esempio `%LOCALAPPDATA%/VocalSheet/Audio/`, distinte da `VOCALSHEET_MEDIA_DIR`, `public/`, `dist/` e repository. Il download iniziale può essere piccolo, ma runtime e pesi hanno un peso distinto da misurare e dichiarare. Dopo l'installazione completa la separazione deve funzionare offline.

## Collegamento e sicurezza del servizio locale

Prevedere un endpoint fisso su `127.0.0.1`, con porta da scegliere e documentare durante il prototipo. Se occupata, verificare l'identità/versione del componente; se risponde un altro processo, mostrare un errore. Non fermarlo, cambiare porta automaticamente o cercare servizi su intervalli di porte.

Il programma presenta una piccola finestra locale per stato, abbinamento, annullamento, scollegamento e uscita. Il browser non può eseguire automaticamente un file appena scaricato. L'avvio è manuale nella prima versione, senza privilegi amministrativi o avvio automatico obbligatorio.

Abbinamento proposto:

1. L'utente apre il componente e abilita una breve finestra di collegamento, ottenendo un codice monouso casuale.
2. Nel frontend sceglie **Collega componente locale** e inserisce il codice; non viene trasmesso nei parametri URL.
3. Il componente verifica codice e origine e mostra nella propria finestra l'origine richiedente per l'approvazione locale.
4. Dopo l'approvazione emette un token crittograficamente casuale, limitato a origine e collegamento, che il frontend conserva solo in memoria. Il codice non consente di leggere dati o creare lavori prima dell'approvazione.
5. Nel percorso effimero attuale token e lavori vengono revocati su scollegamento, scadenza e riavvio del componente. La fase 5-bis separa il collegamento della scheda dall'autorizzazione del lavoro già preso in carico: perdere il primo non annulla il secondo. Logout, revoca esplicita del lavoro e disabilitazione dell'account mantengono effetti distinti, descritti sotto.

L'abbinamento usa tentativi limitati, scadenza breve e nessun token nei log. Le origini di sviluppo/preview/produzione locale sono voci esatte e distinte; l'eventuale dominio cloud viene aggiunto esplicitamente. Non accettare automaticamente qualunque sito che dichiari di essere VocalSheet.

Ogni rotta operativa verifica token, origine e `Host` atteso. CORS concede soltanto l'origine ammessa, mai `*`; rifiutare origini `null`, form semplici usati per mutazioni e richieste non autenticate. Le preflight non eseguono operazioni. Job ID e nomi dei file non costituiscono autorizzazione. La risposta pubblica di riconoscimento, se necessaria, espone solo protocollo/versione, senza lavori, hardware o percorsi personali.

I permessi del browser per accesso locale vanno verificati separatamente da CORS, provando concessione, rifiuto e revoca nelle origini locali del primo rilascio. Per un eventuale frontend HTTPS pubblico servirà una verifica aggiuntiva verso loopback, inizialmente con un harness temporaneo e poi sul dominio reale: riguarda il futuro uso cloud e non è prerequisito dell'integrazione locale. Non chiedere di disabilitare protezioni del browser o installare certificati locali come soluzione ordinaria.

Se il collegamento diretto non risulta affidabile nei browser obiettivo, rivalutare un'estensione dedicata con Native Messaging prima della distribuzione. È un'alternativa da decidere sulla base delle prove, non un ampliamento implicito dell'estensione Musixmatch.

## Flusso utente e ciclo di vita

Nel pannello Audio, sotto **Base senza voce**, mantenere il controllo di upload e aggiungere **Genera dalla traccia con voce**. Richiedere un brano e un originale già salvati; se mancano, spiegare come aggiungerli. L'installazione del componente non blocca le altre funzioni.

Prima di iniziare mostrare sorgente, CPU, limiti e spazio locale richiesto, con un avviso breve: **La base può contenere residui vocali, fruscii o strumenti attenuati. Ascoltala prima di salvarla.** Applicare il profilo e i limiti iniziali fissati sopra: cinque minuti, 100 MiB e timeout di elaborazione trenta minuti; risultato MP3 stereo a 256 kbit/s. Gli intermedi hanno un budget separato. Non promettere un tempo di completamento sulla base della sola durata.

Stati distinti: **Componente non collegato**, **Modello da installare**, **Trasferimento traccia**, **Preparazione**, **Separazione**, **Conversione**, **Base pronta**, **Salvataggio**, **Salvato**, **Annullato**, **Errore**. Mostrare percentuali soltanto se misurabili; non simulare una stima precisa del tempo residuo.

Il controller diagnostico effimero vive fuori dal rendering del pannello. Chiudere il pannello o cambiare vista conserva il lavoro nella stessa scheda; ricaricarla o chiuderla revoca il collegamento oppure ne fa scadere il lease. La sola presenza della scheda aperta non garantisce continuità quando il browser sospende le sue richieste. Nella fase 5-bis il backend è la fonte dello stato recuperabile dell'account e il lavoro preso in carico non dipende più da heartbeat o timer del browser. Il componente mantiene timeout e budget propri, anche con interfaccia chiusa.

Alla fine offrire **Ascolta base generata**, **Salva base nel brano**, **Scarica base sul computer** e **Scarta**. L'anteprima riusa il player persistente tramite sorgente temporanea, senza autoplay. Se esiste una base salvata, la conferma di sostituzione avviene prima del salvataggio, non solo prima del calcolo.

Nel percorso diagnostico effimero il risultato è conservato sui conflitti entro la scadenza del collegamento; logout/401 revocano il collegamento e impediscono il recupero successivo. La fase 5-bis conserva bozze private recuperabili dal medesimo account entro una scadenza dichiarata. Logout continua a interrompere richieste e ascolto della scheda e revoca le deleghe attive; le bozze già ricevute restano private e recuperabili dopo un nuovo accesso dello stesso proprietario. Nessuna risposta tardiva può adottare il lavoro nell'account subentrato.

Interfaccia e messaggi sono in italiano. Gestire focus, tastiera, stato `aria-live`, annullamento e layout ristretto; non modificare A4, stampa e PDF. Prevedere messaggi distinti per componente assente, permesso browser negato, protocollo incompatibile, modello incompleto, memoria/spazio insufficienti e processo interrotto.

## Protocollo locale e gestione delle risorse

Il [protocollo locale](../companion/audio/protocol.md) implementa identificazione, abbinamento, echo e lavori MDX su HTTP `127.0.0.1:47831`. Fissa origini esatte, autorizzazioni effimere e blocchi da 64 KiB. Contratto effettivo dell'incremento fase 3:

| Operazione | Contratto implementato |
| --- | --- |
| Identificazione e abbinamento | Versione minima del protocollo, apertura controllata dell'abbinamento e rilascio/revoca token. |
| `POST /v1/jobs` | Crea un lavoro con identificatore opaco, dimensione, hash e formato della sorgente; nessun percorso o URL da aprire. |
| `PUT /v1/jobs/:id/chunks/:index` | Blocchi binari limitati con indice/ordine e hash della ricevuta; niente base64. |
| `POST /v1/jobs/:id/start` | Verifica ricezione completa e hash, poi avvia il worker. |
| `GET /v1/jobs/:id` | Stato, fase, progresso disponibile e metadati del risultato, senza percorsi locali. |
| `GET /v1/jobs/:id/result` | Range privato singolo fino a 64 KiB; MIME, dimensione e hash nello stato. HEAD non implementato. |
| `DELETE /v1/jobs/:id` | Richiede annullamento/scarto; posto occupato fino all'arresto del Runner/figli e pulizia. ID scartato: 404. |

La prova attuale legge un `File` locale a blocchi, calcola SHA-256 incrementale e trasferisce verso il componente. Blocchi ripetuti identici sono accettabili, salti e contenuti diversi vengono rifiutati. Il risultato viene scaricato a blocchi in un writable con hash integrale, senza Blob dell'intero audio. La fase 4 legge anche l'originale tramite Range autenticati e trasferisce il risultato al backend a blocchi con unico commit finale, senza buffer dell'intero audio.

Il componente ricalcola l'hash della sorgente e valida struttura/durata prima dell'inferenza. Un unico lavoro attivo per istanza nella prima versione, senza coda illimitata. Imporre limiti di input, durata, output, intermedi, log e conservazione; liberare il worker e i temporanei dopo completamento, annullamento o timeout. Misurare il picco RAM/VRAM e applicare i limiti effettivamente supportati dalla piattaforma.

Usare un processo worker isolato per terminare davvero il calcolo, inclusi eventuali figli FFmpeg. Nessuna shell, comando, argomento libero o configurazione personale proveniente dal browser. Ripulire l'ambiente dei figli. Al riavvio marcare le inferenze incomplete come interrotte e rimuovere solo i propri temporanei identificati, senza seguire link a directory esterne. Nella fase 5-bis la copia verificata di un risultato completo in attesa di consegna ha uno stato separato: la pulizia dei lavori interrotti non la elimina prima della sua scadenza.

## Salvataggio, provenienza e backup

La generazione non incrementa la revisione del workspace e non mantiene aperta una transazione SQLite. Il browser fotografa ID/hash dell'originale e identità del collegamento/sessione. Se l'originale viene sostituito o il brano eliminato durante il trasferimento, la lettura deve fallire senza produrre un input misto; il componente rifiuta un hash diverso. Nella prima versione non occorre mantenere un pin per tutta l'inferenza: al suo avvio la copia locale è completa.

Il salvataggio usa `POST /api/songs/:id/audio/generated` con metadati entro 2048 byte, seguito da staging a blocchi da 64 KiB e POST di commit, riutilizzando storage/quota/revisione dell'upload. Il browser non simula un download da provider e non invia un corpo audio intero in memoria. Il contratto finale è in [audio.md](audio.md#persistenza-mdx--incremento-fase-4).

Questo è il contratto implementato della fase 4. La fase 5-bis aggiunge ricezione di bozze dal componente e successivo salvataggio dal backend, mantenendo i validatori e il commit atomico sottostanti. Il caricamento automatico della bozza non sostituisce il ruolo `instrumental` e non incrementa la revisione del workspace. La revisione da usare nel salvataggio esplicito è quella corrente alla conferma, non quella congelata prima di una lunga inferenza.

Al commit il backend applica questi controlli:

- Verificare sessione, Origin, CSRF, proprietario e `If-Match` nella stessa transazione del collegamento finale.
- Controllare che l'asset originale attuale abbia ancora ID e hash attesi. Una sorgente cambiata richiede una nuova decisione; nessuna associazione automatica del risultato superato.
- Validare autonomamente byte, MIME/firme, durata, dimensione, hash e quota del risultato; applicare una tolleranza documentata sulla durata rispetto alla sorgente.
- Stabilizzare il file e registrare nuovo asset, ruolo `instrumental` e provenienza in modo atomico, conservando la base precedente in caso di errore.
- Controllare il budget backup e restituire workspace/ETag soltanto dopo il commit. Mantenere input e risultato sui conflitti; nessuna ripetizione automatica di un salvataggio con esito di rete incerto.

Il backend può verificare integrità e identità della sorgente, ma non dimostrare che la separazione sia stata eseguita dal modello dichiarato: i metadati del componente restano dichiarazioni validate, non un'attestazione affidabile del calcolo.

Il contratto implementato usa `source: generated` con `provenance`: modello e hash fissati, profilo CPU fissato, versione componente, ID e SHA-256 della sorgente. I sei campi sono esatti e validati (vedi [audio.md](audio.md#contratto-del-backup-versione-2)), senza percorsi, token o fingerprint hardware. L'ID sorgente è storico e non una foreign key: eliminare l'originale conserva base e ripristinabilità del backup.

La migrazione SQL 004 aggiunge la provenienza JSON nullable conservando le chiavi composte per proprietario. Lettura asset e validatori la richiedono soltanto per `source: generated`; il `.vsb` v2 la conserva in manifest e workspace e il restore confronta esplicitamente presenza e tutti i sei campi. Restano importabili i v2 precedenti e JSON v1 senza audio; vecchie app possono rifiutare la nuova provenienza.

Backup e snapshot includono il file audio finale e la provenienza, non runtime, pesi o lavori temporanei. Ascoltare/ripristinare una base già generata non deve richiedere l'installazione del componente. La pulizia degli asset server conserva staging, pin delle copie e cancellazione differita attuali.

## Parti del repository coinvolte

| Area | Intervento previsto |
| --- | --- |
| Nuova directory `companion/audio/` | Supervisore/worker Python, dipendenze fissate, protocollo, test, configurazione del packaging e istruzioni specifiche del componente. |
| Nuovo `src/audio-companion-client.js` | Abbinamento, token in memoria, protocollo, trasferimenti, avanzamento e annullamento. |
| `src/audio-editor.js`, `src/main.js`, `src/audio-player.js` | Azioni di generazione, controller indipendente dal pannello, anteprima e gestione sessione/focus. |
| `src/api-client.js`, `server/app-api.mjs` | Salvataggio generato specifico con coda di mutazioni, revisione e gestione degli esiti incerti. |
| `src/model.js`, `server/audio-storage.mjs`, `server/migrations/` | Provenienza, validazione e persistenza della derivazione. |
| `server/audio-backups.mjs` e test backup | Manifest, confronto dei metadati e compatibilità del ripristino. |
| Test Node/browser e test Python | Protocollo ostile, risorse, sessioni, transazioni, UI e motore reale separati. |
| README, `docs/audio.md`, architettura e decisioni | Documentare il comportamento effettivamente implementato, installazione, limiti e prove reali. |

La fase 5-bis estende queste aree con migrazioni numerate per lavori/deleghe e bozze private nel backend, gestione delle consegne nel supervisore Python, recupero dell'elenco lavori nell'interfaccia e prove di interruzione del browser. Non introduce inferenza nel backend, accesso diretto del componente al DB/media o nuovi formati di backup portabile.

Non aggiungere dipendenze Python al backend Node. Eventuali script npm devono essere introdotti soltanto insieme all'implementazione relativa e documentati; i comandi attuali non avviano o installano il componente.

## Sequenza di implementazione e condizioni di avanzamento

### 1. Prova del motore e scelta iniziale — sufficiente per l'integrazione locale

Sono disponibili prove sintetiche, quattro tracce musicali complete autorizzate e ascoltate, inferenze reali e un bundle con runtime/FFmpeg privati verificato con PATH ripulito. L'utente sceglie MDX per il primo rilascio locale sulla base di queste evidenze e dei limiti noti. La condizione di avanzamento per le fasi 2–5 è soddisfatta per decisione esplicita di perimetro: non si richiede qualità perfetta su ogni brano, un altro modello o un nuovo ciclo di ascolti.

Misure a cache fredda, ampliamento del corpus, altri motori e acceleratori restano approfondimenti successivi, non prerequisiti dell'integrazione locale. Licenze e materiali di distribuzione passano alle condizioni della fase 6. Il collaudo su Windows pulito è rinviato dall'utente: non è stato eseguito e la prova con PATH ripulito non lo sostituisce. Nessuna soglia prestazionale viene promessa senza misure.

**Laboratorio implementato:** il benchmark accetta più input autorizzati completi, ripetizioni seriali e report atomici anche sui fallimenti/interruzioni, con misure dei timeout del worker. Il supervisore attende l'arresto dell'intero albero Windows prima di pulire i file. Gli strumenti esistenti sono sufficienti per il proseguimento: non occorre aggiungere altri strumenti di benchmark. Comandi e significato dei report nel [README del laboratorio](../companion/audio/README.md#misure-corpus-e-confezionamento).

**Condizioni di distribuzione ancora aperte:** la [revisione upstream del 22 ottobre](../companion/audio/THIRD_PARTY.md#verifica-upstream-del-22-ottobre-2026) distingue la dichiarazione MIT sui modelli UVR dalla conferma sul file MDX specifico e dalla licenza ancora assente dei pesi ViperX. Sono corrette le omissioni degli avvisi `LICENCE` e Python nel confezionamento; versione/configurazione e dichiarazione del FFmpeg confezionato sono registrate con hash, senza considerarle prova di conformità completa. Le conferme applicabili a MDX e i materiali sorgente/avvisi dei binari restano da completare prima della distribuzione. ViperX è escluso dal primo rilascio. Queste verifiche non sono dichiarate superate e non bloccano lo sviluppo locale.

**Corpus disponibile e misurato:** quattro MP3 completi autorizzati, di 227,8–290,1 secondi, hanno completato MDX in 152,5–189,7 secondi ciascuno, in serie e senza altre build/inferenze dell'agente. Il [report anonimo](../companion/audio/benchmarks/music-full-mdx-2026-10-22.json) conserva hash e misure; originali e risultati restano fuori dal repository. Tre ascolti sono accettabili per l'utente con attenuazione di strumenti o fruscii vocali; il caso 002 è rifiutato per fruscii fastidiosi nelle parti vocali. Questi esiti restano invariati: la scelta MDX accetta un limite noto del primo rilascio, senza dichiarare tutti i risultati soddisfacenti o richiedere ulteriori approvazioni d'ascolto.

**Limite RoFormer misurato:** sulla stessa traccia completa del caso 001, RoFormer raggiunge il timeout reale di trenta minuti senza produrre un risultato. Il [report di fallimento](../companion/audio/benchmarks/music-full-roformer-2026-10-22.json) conserva i picchi di risorse; dopo l'arresto sono verificati uscita dei processi identificati, pulizia e originale invariato. RoFormer resta una prova del laboratorio ed è escluso dal primo rilascio. L'eventuale confronto futuro sui fruscii del caso 002 non blocca le fasi successive; nuovi pesi richiederanno comunque catalogo autenticato e consenso.

### 2. Prova del collegamento browser

**Incremento locale implementato:** servizio 0.2.0/protocollo 1, identificazione e versione, richiesta con codice e approvazione soltanto dalla finestra Tk, claim monouso, file di prova da massimo 1 MiB trasferito e restituito a blocchi da 64 KiB, confronto byte e scarto, revoca da finestra locale e browser. Disponibile in **Impostazioni → VocalSheet Audio**, avvio esplicito `entry.py serve`. Non viene avviato il worker e non vengono modificati i brani.

Il [contratto implementato](../companion/audio/protocol.md) fissa porta 47831 e origini esatte HTTP `127.0.0.1:5173`, `:4173`, `:3000`, token solo in memoria, Host/Origin/CORS senza credenziali, scadenza abbinamento 60 secondi, lease 45 secondi, heartbeat 10 secondi, limite assoluto un'ora, temporanei cinque minuti e tentativi/concorrenza limitati. Controller indipendente dalla modale, isolamento fra collegamenti e pulizia alla revoca/scadenza. Nessun dominio remoto, fallback di porta o download implicito.

Test HTTP/Python e browser con dati/profili temporanei coprono questi flussi; esiti e browser effettivamente provati nel [benchmark](../companion/audio/benchmark.md#collegamento-browser--incremento-fase-2). I pulsanti Tk sono azionati dal solo harness di test in finestra nascosta; permesso/rete negati e protocollo incompatibile sono simulati, non attestazioni della policy su HTTPS. Fetch non distingue in modo affidabile servizio assente e permesso negato, perciò il messaggio espone entrambe le possibilità.

**Incremento successivo realizzato:** il worker è ora collegato come descritto sotto. L'echo resta una prova separata. HTTPS/cloud resta un eventuale uso futuro fuori dal rilascio locale.

### 3. Componente completo

**Incremento funzionante implementato:** servizio 0.3.0/protocollo 1, solo MDX/CPU tramite Runner e Job Object esistenti. Un upload/elaborazione attivo, 100 MiB e cinque minuti decodificati, timeout trenta minuti. Upload cinque minuti, risultato cinque minuti dal completamento, distinti e subordinati a lease/autorizzazione. Stato riapribile nelle impostazioni, download a flusso verificato e scarto. Revoca/lease/logout/chiusura fermano il calcolo e i figli prima della pulizia. Il laboratorio conserva dieci minuti. Nessun download implicito: il catalogo e l'installazione esplicita su consenso rimangono quelli del laboratorio.

Test di fixture coprono concorrenza, hash, risposte tardive, spazio insufficiente/scrittura fallita, arresto dei figli, timeout e pulizia degli interrotti. La prova browser opt-in usa il vero MDX con input sintetico e cache copiata in directory temporanea, inclusi rifiuti di WAV malformato/troncato e 301 secondi. [Evidenze](../companion/audio/benchmark.md#lavori-mdx-dal-browser--incremento-fase-3). Nessun collaudo GPU è richiesto o attestato per questo percorso CPU.

**Incremento successivo realizzato:** lettura Range e persistenza della fase 4 descritte sotto; prossimo passo anteprima e pannello Audio completo. Il componente continua a non aprire DB/media. Restano distinti il confezionamento aggiornato e i controlli prima della distribuzione.

### 4. Persistenza applicativa

**Incremento funzionante implementato:** migrazione 004, `source: generated` con sei campi di provenienza validati, lettura Range autenticata dell’originale, staging a blocchi e commit dedicato. Sessione precisa, CSRF/Origin, If-Match iniziale, sorgente e hash dei file ricontrollati; MP3/profilo/durata, quota, budget backup e sostituzione atomica. Staging Node cinque minuti con slot/pin; risultato Python distinto e conservato sui rifiuti entro le proprie scadenze. Risposte tardive ignorate e salvataggi bloccati dopo commit incerto. Il v2 confronta tutti i metadati e ripristina la base senza originale/componente; v2 precedenti e JSON v1 restano importabili. L’interfaccia iniziale nelle impostazioni è ora affiancata dal pannello e dall’anteprima della fase 5. Contratto definitivo in [audio.md](audio.md#persistenza-mdx--incremento-fase-4); prove con DB/media e profili temporanei nel [benchmark](../companion/audio/benchmark.md#persistenza-applicativa--incremento-fase-4).

### 5. Interfaccia completa

**Implementata nel checkout locale:** onboarding, generazione, stato e identità storica riapribili, annullamento/scarto, download e salvataggio espliciti con conferma della sostituzione. L’unico player riceve MP3 via MediaSource, Range autenticati da 64 KiB, backpressure circa 20 secondi avanti/10 indietro e budget conservativo 1 MiB di MP3. Nessun autoplay, Blob integrale, token negli URL o credenziale applicativa al componente. Seek nella finestra disponibile; riaprire riparte dall’inizio. Invalidazioni fermano e rilasciano le risorse; chiudere il pannello conserva lavoro e ascolto. Sorgente cambiata: preview e salvataggio bloccati, risultato pronto scaricabile. Conflitti ed esiti incerti restano leggibili alla riapertura, senza retry automatici. Upload, provider, testo e persistenza esistenti riusati. [Contratto](audio.md#anteprima-mdx-e-pannello-audio--fase-5), [prove](../companion/audio/benchmark.md#pannello-audio-e-anteprima--fase-5). La fase 5-bis seguente aggiunge il percorso persistente; la fase 6 conserva i propri blocchi di distribuzione.

### 5-bis. Lavori indipendenti dalla scheda e consegna al backend — IMPLEMENTATA NEL SORGENTE

**Implementazione:** migrazione 005, API browser/native, deleghe e bozze private, supervisore 0.4.0 con DPAPI e worker invariato, controller recuperabile e indicatore fuori dal pannello. Il contratto seguente resta la specifica di accettazione; le prove effettivamente eseguite e i limiti residui sono elencati nel benchmark, senza estendere gli esiti al bundle storico o a Windows pulito.

**Decisione del 23 ottobre 2026:** sostituire la dipendenza del lavoro applicativo dal lease della scheda con una presa in carico autonoma del componente Windows. L'utente ha segnalato perdita del collegamento passando ad altre applicazioni con la scheda aperta; la causa del singolo episodio non è ancora riprodotta. Il percorso effimero rinnova il lease ogni dieci secondi, lo fa scadere dopo 45 secondi e perde il collegamento anche su errore di una singola richiesta. Il nuovo requisito comprende scheda nascosta, ricaricata, chiusa o riaperta; aumentare il solo timeout non costituisce il criterio di completamento.

#### Flusso e confine della presa in carico

1. **Avvio autenticato:** dal brano con originale salvato il browser crea un lavoro nel backend con sessione, Origin e CSRF. Il backend deriva il proprietario dalla sessione e fotografa brano, ID/hash dell'originale e profilo MDX fissato. Non modifica la base esistente o la revisione del workspace.
2. **Trasferimento e accettazione:** il browser abbinato trasferisce l'originale e la delega del lavoro al componente, sempre a blocchi con verifica integrale. Il componente completa copia, verifica hash e registra la presa in carico anche nel backend. Solo dopo la conferma di entrambe le parti la UI mostra **Generazione avviata: puoi chiudere la pagina**. Prima di quel punto la scheda serve ancora al trasferimento; un'interruzione non deve lasciare un lavoro falsamente accettato o avviare due inferenze.
3. **Calcolo autonomo:** il supervisore gestisce lavoro e aggiornamenti al backend senza dipendere dal collegamento del browser. Rimangono MDX/CPU, cinque minuti/100 MiB, un solo lavoro attivo per istanza, timeout trenta minuti, isolamento e budget già previsti. La perdita del collegamento della scheda interrompe soltanto le sue richieste e l'anteprima; non equivale a un annullamento del lavoro accettato.
4. **Consegna diretta:** il supervisore carica il risultato nel backend a flusso, con hash e provenienza, in una bozza privata del proprietario. Il backend verifica autonomamente formato, profilo, durata, dimensione, integrità, quota e budget disco prima di dichiararla **Pronta da ascoltare e salvare**. Ricevere la bozza non modifica il brano.
5. **Ritorno nell'app:** dopo reload, riapertura o accesso da un'altra scheda dello stesso account, il browser legge dal backend lavori e bozze autorizzati, senza recuperare segreti da LocalStorage o riabbinare il componente per ascoltare una bozza già ricevuta. Mostra stato e identità della sorgente anche fuori dal pannello Audio, con indicatore persistente e notifica interna quando osserva il completamento. Le notifiche native/push a browser chiuso restano fuori da questo incremento.
6. **Conferma finale:** anteprima e download della bozza sono autenticati e a memoria limitata. **Salva base nel brano** richiede sessione corrente, Origin, CSRF, `If-Match` corrente e conferma di sostituzione, poi ricontrolla l'originale e applica il commit atomico esistente. Conflitto, brano eliminato o sorgente cambiata conservano il risultato scaricabile entro la scadenza, senza sostituzioni automatiche.

#### Autorizzazione e compatibilità

La delega è un token casuale specifico per lavoro, conservato con hash nel backend e distinto dal token di abbinamento della scheda. Autorizza soltanto presa in carico, avanzamenti, consegna a blocchi e lettura dello stato di quel lavoro; non permette lettura della libreria o conferma del ruolo audio. Proprietario, sorgente, modello/profilo, limiti, destinazione e scadenza sono fissati dal backend. Nessun cookie, password, CSRF o credenziale generale dell'account al componente; segreti solo negli header, esclusi da URL, log e backup. Per le rotte native dedicate la delega è l'autenticazione: non indebolire i controlli delle API browser esistenti.

Il supervisore può contattare soltanto l'origine backend esatta selezionata fra quelle locali già ammesse (`127.0.0.1:5173`, `:4173`, `:3000`), con percorsi e metodi fissati e senza redirect, proxy/configurazioni personali o URL liberi ricevuti dal browser. È un'autorizzazione di rete del solo supervisore; il worker resta senza rete. Host/Origin/CORS e approvazione nativa del collegamento browser restano in vigore. Nessun ampliamento LAN/cloud o accesso diretto a SQLite/media.

Separare **Scollega questa scheda**, che non cancella i lavori accettati, da **Annulla lavoro** e dalla revoca esplicita nella finestra nativa. Logout, revoca amministrativa delle sessioni, disabilitazione dell'account e scadenza della sessione che ha creato la delega la invalidano nel backend. Il supervisore controlla la validità direttamente, senza rinnovare la sessione utente: una revoca osservata arresta inferenza/figli o consegna e rimuove i dati locali del lavoro. Se il backend è irraggiungibile non può conoscere subito la revoca; non amplia la scadenza, conserva solo nei limiti previsti e il backend rifiuta ogni consegna tardiva non autorizzata. Le bozze già ricevute rimangono private del proprietario e accessibili solo dopo un'autenticazione valida.

Le semantiche dei lavori effimeri del protocollo 1 restano dichiarate come tali. Negoziare versione/capacità per il nuovo percorso e rifiutare un componente incompatibile con messaggio di aggiornamento; non promettere continuità con un vecchio bundle. Nessun endpoint privilegiato di test nel programma distribuito e nessun download implicito di modelli o strumenti.

#### Stato persistente, consegne e conservazione

Il backend conserva lavori e metadati delle bozze in tabelle con migrazioni SQL numerate e chiavi composte per proprietario, e i byte in storage privato escluso dagli statici/Vite; gli stati tecnici non riscrivono l'intero workspace o la sua revisione. Conservare identità e caratteristiche validate della sorgente come dati storici del lavoro: eliminare il brano o sostituire l'originale non deve cancellare una bozza ricevuta mediante una cascata SQL, mentre resta vietata la sua associazione automatica. Distinguere almeno trasferimento, accettato, elaborazione, consegna in attesa, ricezione, pronto, salvataggio confermato, annullato, interrotto, errore e scaduto. Gli avanzamenti possono diventare obsoleti senza significare fallimento: dopo una disconnessione mostrare l'ultimo aggiornamento e riconciliare lo stato del componente al suo ritorno. Un'altra scheda/account non deve adottare un lavoro leggendo soltanto il suo ID.

Parametri iniziali implementati (prove e limiti nel benchmark): presa in carico entro cinque minuti dalla creazione; delega con scadenza assoluta massima 24 ore e comunque entro la validità della sessione originaria; conservazione della copia locale completa fino a 24 ore dal completamento, entro la scadenza della delega; bozza ricevuta nel backend per 24 ore dal completamento della ricezione. Queste durate sostituiscono i cinque minuti del risultato effimero per il solo nuovo percorso e sono mostrate all’utente. Massimo un lavoro attivo per istanza e per account e quattro risultati in attesa per istanza/account; al raggiungimento del limite richiedere scarto/consegna, senza crescita illimitata. Bozze e ricezioni contano nelle quote e nei budget disco; non scontare la base precedente prima della sua effettiva sostituzione.

Il supervisore registra atomicamente metadati minimi e hash dei risultati completi in una directory privata separata dai temporanei di inferenza. Se occorre conservare la delega per riprendere una consegna dopo riavvio, proteggerla con DPAPI legata all'utente Windows, senza segreti in chiaro nei manifest. Una copia completa in attesa di invio si ricontrolla prima della ripresa. Un'inferenza interrotta dalla chiusura del programma, da un crash o da un riavvio del PC resta interrotta: non promettere ripresa del calcolo dal punto raggiunto o riavvio automatico. La continuità a browser chiuso richiede componente in esecuzione; la sospensione del PC può sospendere il calcolo.

La consegna diretta usa ID e stato persistenti, blocchi da 64 KiB e conferme dell'offset/hash ricevuto, con ripetizioni idempotenti degli stessi byte e rifiuto di contenuti diversi. Dopo una risposta persa il mittente interroga lo stato per accertare l'esito prima di riprovare. Applicare attese crescenti limitate e fermare i tentativi alla scadenza o revoca. La finalizzazione della bozza è idempotente per lavoro: un crash o una risposta persa non devono duplicare risultato, addebito quota o associazioni. Il salvataggio esplicito nel brano rimane separato, senza ripetizione automatica di un commit incerto.

Mantenere a flusso upload, letture, pin durante le copie, staging e pulizia differita. La consegna non richiede una transazione SQLite aperta per la durata dell'inferenza e non mantiene il pin dell'originale dopo la copia completa. Riavvio del backend: riconciliare metadati/file, ricevute, prenotazioni e bozze senza perdere un risultato già confermato; una ricezione parziale deve essere recuperabile o riavviabile in modo esplicito e idempotente. Scadenza/scarto e guasti lasciano coerenti DB, quota e storage, senza seguire link a file esterni.

Il backup portabile v2 continua a includere soltanto le basi confermate e la provenienza, senza lavori, deleghe o bozze temporanee; l'interfaccia deve dichiararne l'esclusione. Il ripristino del workspace o dell'installazione invalida le deleghe e riconcilia i lavori come interrotti senza riferimenti attivi a bozze mancanti: gli snapshot amministrativi non devono riattivare autorizzazioni o consegne del passato. Modelli e audio personali restano esclusi dalle fixture e dagli artefatti di sviluppo.

#### Ordine di implementazione e verifiche

Procedere in questo ordine: contratto e migrazioni di lavori/deleghe/bozze; API backend e autorizzazioni; presa in carico e consegna del supervisore con worker invariato; recupero UI e anteprima autenticata della bozza; prove end-to-end; ricostruzione e verifica del bundle nella fase 6. Definire gli endpoint e gli stati effettivi nei contratti insieme al relativo incremento, senza documentare rotte future come già disponibili. Le prove storiche del protocollo 1 restano distinte.

| Prova richiesta | Risultato necessario per chiudere la fase 5-bis |
| --- | --- |
| Background Windows e browser | Dopo presa in carico, usare altre applicazioni, minimizzare il browser e sospendere le richieste della pagina oltre il vecchio lease: inferenza/consegna continuano. Provare realmente Chrome ed Edge senza flag che disabilitano le protezioni; distinguere la sospensione simulata dal comportamento osservato del browser. |
| Reload e chiusura completa del browser | Chiudere il pannello, ricaricare, chiudere la scheda e il browser durante un lavoro accettato; il componente consegna senza richieste della pagina. Riaprire con lo stesso account e ritrovare stato e bozza corretti. |
| Confine del trasferimento iniziale | Interrompere prima/durante la presa in carico e perdere la risposta finale: nessuna falsa promessa di continuità, inferenza duplicata o lavoro orfano non annullabile. |
| Backend temporaneamente assente e riavviato | Conservazione locale verificata, ripresa a blocchi o riavvio esplicito della ricezione, risposta persa dopo finalizzazione, nessun duplicato o cancellazione prematura. Verificare anche consegna pendente dopo riavvio del componente. |
| Autorizzazione e isolamento | Token errato/scaduto, destinazione ostile, redirect, altre sessioni/account, logout/revoca/disabilitazione prima e durante consegna e commit, revoca mentre il backend è assente e successivo ritorno: nessuna esposizione o scrittura non autorizzata. |
| Stato, conflitti e salvataggio | Indicatore fuori dal pannello, nuovo accesso, due schede, sorgente cambiata/eliminata, conferma sostituzione e revisione modificata durante il calcolo: bozza recuperabile e base precedente intatta fino al commit. |
| Limiti, pulizia e compatibilità | Quote, massimo lavori/bozze, scadenze, disco pieno, crash nei passaggi fra stato e file, arresto figli, ripristino backup e componente protocollo 1: errori espliciti, nessun segreto persistente in chiaro e upload manuale utilizzabile. |
| Percorso reale completo | MDX già scelto con cache verificata e input sintetico: presa in carico, browser chiuso, bozza nel backend, riapertura, ascolto, salvataggio e backup/restore della base. Nessun nuovo confronto o ascolto musicale richiesto. |

Le suite Python, `npm test`, `npm run build` e `npm run test:extension` sono state applicate agli incrementi con dati/profili temporanei; comandi ed esiti sono nel benchmark. Sono distinti backend e worker di fixture, inferenza MDX reale e browser effettivamente provati. Il nuovo percorso non dipende più dal lease della scheda dopo la presa in carico; i casi di collaudo non eseguiti e il bundle precedente non sono dichiarati superati per effetto di questa modifica.

### 6. Confezionamento per la distribuzione

**Incremento di sviluppo locale:** confezionamento aggiornato al servizio 0.3.0/protocollo 1 e al percorso delle fasi 2–5. L'eseguibile senza argomenti apre il servizio nativo, `lab` conserva il laboratorio separato; installer per utente allineato alla versione generata nella build, senza compilarlo o firmarlo automaticamente. Inventari e hash includono materiali di licenza disponibili, metadati dell'ambiente e file binari effettivi, con lacune esplicite. Le verifiche del bundle e del percorso browser sono riportate nel [benchmark](../companion/audio/benchmark.md#confezionamento-locale--fase-6). La [procedura Windows pulito](../companion/audio/packaging/windows-clean.md) è preparata separatamente e NON ESEGUITA. Questo incremento non conclude la fase 6 e non autorizza distribuzione o nuovi confronti tra modelli.

**Seguito locale da `6282850`:** [dossier aggiornato](../companion/audio/THIRD_PARTY.md#seguito-della-revisione-del-23-ottobre-2026) con fonti primarie, dieci materiali upstream fissati e raccolta offline verificata. Recuperati avvisi Cython/flatbuffers/samplerate e GPL/README Gyan; acquisito fuori dal repository il sorgente FFmpeg del commit indicato, senza equipararlo al sorgente corrispondente completo della build statica. I diritti sull'hash MDX restano non confermati. Riconciliati 325 file nativi con TOC e byte locali: 247 da distribuzioni, 28 dall'installazione Python, 2 generati e 48 DLL da ImageMagick/Windows Performance Toolkit nel PATH di build, con provenienza di ridistribuzione da risolvere. Il bundle storico non è modificato; nuova raccolta materiali collaudata separatamente, senza ricompilazione degli eseguibili. Nessun compilatore Inno trovato nei percorsi controllati, nessun installer compilato. Firme, Windows pulito e upgrade/rollback restano NON ESEGUITI. Questo seguito non chiude la fase 6.

Prima dell'eventuale distribuzione ad altri utenti, completare le verifiche di licenza del modello MDX, programma, runtime e codec, includendo sorgenti corrispondenti e avvisi necessari. Preparare installer per utente, disinstallazione, firme e inventario licenze. Verificare upgrade/rollback, cache modello corrotta e convivenza fra versioni del protocollo. Il collaudo su Windows pulito resta rinviato per il primo uso locale e andrà affrontato prima di dichiarare il supporto di un installer distribuito senza prerequisiti. Nella prima versione gli aggiornamenti del programma possono essere manuali e verificati; non serve subito un updater automatico. Produrre e collaudare gli artefatti in locale; l'eventuale upload per distribuirli richiede una richiesta separata.

**Seguito dopo 5-bis da `12379d0`:** build 0.4.0 con capacità nel manifest, confronto del codice congelato di entrambi gli EXE (compresi consegna e DPAPI), profilo/cache PyInstaller dedicati e PATH CPython/System32. Avvisi upstream e snapshot FFmpeg già documentato verificati e inclusi offline; quest'ultimo resta materiale parziale. Inventario per byte degli input nativi, con quattro DLL da System32 ancora prive di autorizzazione di ridistribuzione attestata. Il collaudo opt-in del pacchetto passa al backend sulla porta ammessa 3000: presa in carico, browser chiuso oltre il vecchio lease, consegna e recupero, ascolto, salvataggio esplicito e backup/restore. Casi separati per backend assente, riavvio con risultato completo, revoche e componente storico reale. [Evidenze e limiti](../companion/audio/benchmark.md#bundle-040-dopo-la-fase-5-bis).

**Esito parziale effettivo:** bundle finale prodotto, smoke CLI MDX e sorgenti congelati verificati; Python 59/59, npm 102/102, build e suite browser dal sorgente 33 passati/4 saltati. I nuovi casi nativi sono predisposti ma **NON ESEGUITI** sul bundle 0.4.0. Il tentativo di compatibilità 0.3.0 è stato interrotto fermando Computer Use prima dell'approvazione e non è un successo. Hash, percorsi e stati nel [report dedicato](../companion/audio/benchmarks/package-durable-development-2026-10-23.json). Il prossimo incremento deve completare questi collaudi, senza equiparare lo smoke CLI alla fase 5-bis.

La chiusura della fase 6 richiede ancora installazione, disinstallazione, upgrade/rollback, firme e collaudo di questi stessi contratti su Windows pulito, oltre alle licenze irrisolte. Senza compilatore esplicitamente disponibile e VM dedicata tali casi restano NON ESEGUITI. Una prova sul computer di sviluppo con PATH ripulito non li sostituisce; un'eventuale pubblicazione richiede sempre una richiesta separata.

**Collaudo nativo successivo a `787f2fa`:** riusato il bundle finale 0.4.0, manifest SHA-256 `933428e9c93b018105100df49f6b4e8df7d13ca7e00294c92e85446bdba82537`, dopo verifica integrale di manifest, input, sorgenti congelati dei due EXE, lock, catalogo firmato, cache MDX e strumenti. Passati sul vero EXE: approvazione nella finestra nativa; MDX sintetico con browser completamente chiuso per 50,575 secondi, consegna, recupero senza nuovo abbinamento, riproduzione, salvataggio esplicito e backup/restore; listener backend realmente assente, risultato completo, riavvio del componente, recupero DPAPI e sola consegna dello stesso hash con zero nuove inferenze osservate; cinque revoche durante `separate` (nativa, annullamento backend, revoca sessioni, disabilitazione, logout), con arresto figli e pulizia; vero bundle storico 0.3.0 con aggiornamento richiesto e upload manuale disponibile. Corrette soltanto le prove esterne: riuso del profilo temporaneo al riavvio e attese coerenti con il messaggio di aggiornamento, senza modifiche al componente o ricostruzione. [Nuovo report](../companion/audio/benchmarks/package-durable-native-2026-10-23.json) e [ambito delle prove](../companion/audio/benchmark.md#collaudo-nativo-del-bundle-040--seguito-della-fase-6); report storici invariati. Sono prove sul computer di sviluppo con Chromium, non su Windows pulito. Licenze, installer, firme e collaudi nell'ambiente dedicato restano aperti; `releaseReady: false`, fase 6 ancora non conclusa.

## Verifiche e criteri di accettazione

Per l'implementazione applicativa eseguire `npm test`, `npm run build` e `npm run test:extension`, che comprende i flussi browser esistenti. Controllare prima l'eventuale server sulla porta 5173 e usare DB/media e profili temporanei. Aggiungere i test Python appropriati con comando riproducibile scelto insieme al package del componente.

Separare tre livelli di evidenza: worker simulato per errori e transazioni; motore reale per qualità e consumo risorse; installer reale su macchina pulita per usabilità e dipendenze. Un test simulato non dimostra qualità della separazione, accelerazione GPU o compatibilità con un futuro dominio cloud.

Per il primo rilascio locale verificare automaticamente e in browser i flussi coinvolti, poi una prova completa con il motore reale già scelto: generazione, anteprima, salvataggio e ripristino su dati temporanei. Gli ascolti già raccolti restano l'evidenza dei limiti qualitativi; non è richiesto un altro ciclo di approvazioni dell'utente, salvo una regressione specifica o un futuro cambio di modello/profilo. Non usare una valutazione artistica di ogni base come condizione per implementare o salvare.

Il primo rilascio locale è accettabile quando:

- Il componente con runtime e FFmpeg privati permette di collegare, generare con MDX, ascoltare e salvare una base; dopo il download iniziale verificato può separare offline. Non richiede Python/FFmpeg nel PATH; il collaudo di installazione su Windows pulito resta distinto nella fase 6.
- L'interfaccia comunica la qualità variabile e i limiti iniziali di cinque minuti/100 MiB, offre anteprima, download e scarto, e salva soltanto su azione esplicita. Non espone scelta del modello o regolazioni avanzate.
- L'assenza del componente, un permesso negato o un errore del modello lasciano funzionante l'upload manuale.
- Una base esistente resta intatta fino al commit esplicitamente richiesto; originale, testo, cover e associazioni provider sono conservati.
- Annullamento e timeout fermano il calcolo e liberano risorse. Logout, origine ostile e un altro collegamento non possono accedere a lavori o risultati precedenti.
- I conflitti non sovrascrivono aggiornamenti altrui e il risultato resta scaricabile nel collegamento corrente; dopo esiti incerti non viene ripetuto il salvataggio automaticamente.
- Backup/ripristino conservano byte e provenienza della base senza dipendere dal modello installato; i backup precedenti restano importabili.
- Dimensioni, requisiti hardware, tempi misurati e browser effettivamente verificati sono documentati, insieme alle limitazioni della qualità audio.

Per il nuovo requisito della fase 5-bis, l'accettazione richiede anche continuità dopo la presa in carico con browser nascosto/chiuso, risultato consegnato e recuperabile dal backend, avviso di completamento nell'app riaperta e salvataggio esplicito senza dipendere dalla vecchia scheda. La sola riuscita del percorso effimero delle fasi 2–5 o una prova con heartbeat mantenuti artificialmente non soddisfa questi criteri.

## Riferimenti tecnici da verificare durante l'implementazione

Le dipendenze e le policy browser possono cambiare; questi link orientano le prove e non fissano da soli una versione utilizzabile.

- [Audio Separator](https://github.com/nomadkaraoke/python-audio-separator): interfaccia Python/CLI per più famiglie di separatori; candidato per il motore locale.
- [PyInstaller: funzionamento e distribuzione](https://pyinstaller.org/en/stable/operating-mode.html): bundle con interprete incluso e build specifiche per piattaforma.
- [Chrome: Local Network Access](https://developer.chrome.com/blog/local-network-access): autorizzazioni per collegamenti dal sito alla rete locale/loopback.
- [Chrome: Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging): alternativa con estensione e host nativo registrato.
- [ONNX Runtime: execution provider](https://onnxruntime.ai/docs/execution-providers/): dipendenze dell'accelerazione dall'hardware e dal runtime; non costituisce una promessa di supporto del modello scelto.
