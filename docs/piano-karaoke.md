# Piano per testi sincronizzati, modalità karaoke e video

**Data:** 26 ottobre 2026. **Stato:** proposta da discutere, senza implementazione né benchmark dei nuovi motori. Le scelte raccomandate sotto non sono decisioni già approvate. Ogni sessione è un incremento verificabile e può richiedere più turni di lavoro; non è una stima in ore.

## Obiettivo e impostazione consigliata

Generare i tempi delle lyrics già salvate usando l'originale con voce e VocalSheet Audio in Python. Il backend riceve, valida e salva automaticamente il risultato, poi rende disponibile una notifica persistente. Nella scaletta, **Karaoke** sostituisce l'anteprima A4 con testo animato e controlli dell'unico player. L'originale basta per questa modalità; la base è necessaria solo per l'esportazione video. La modifica del testo avvisa prima del salvataggio e invalida sincronizzazione e video nella stessa transazione.

La tecnica da valutare è il **forced alignment**: audio più testo noto, senza dover prima ritrascrivere tutto il brano. Il testo fornito non garantisce però che il canto coincida con esso. Il primo percorso deve lavorare sull'originale, senza imporre la generazione MDX della base o di una voce isolata.

Raccomando dati temporali strutturati per parola come sorgente canonica e un `.lrc` standard derivato per riga. Il solo timestamp iniziale di ogni riga non basta per conoscere inizio e fine delle parole, le pause interne o la fine della frase. Un riempimento uniforme della riga sarebbe un'approssimazione visiva. Il primo rilascio può evidenziare le parole senza promettere sincronizzazione sillabica.

Per i video raccomando un lavoro separato di VocalSheet Audio con FFmpeg, richiesto esplicitamente dall'utente. Il backend coordina, conserva e serve il risultato; il processo Node non esegue l'elaborazione pesante. Il salvataggio automatico dell'LRC non avvia automaticamente un video.

## Punti di partenza verificati nel checkout

- [Lavori backend](../server/audio-jobs.mjs), [controller browser](../src/audio-jobs-client.js) e [supervisore Python](../companion/audio/vocalsheet_audio/delivery.py) implementano già presa in carico, consegna autonoma e recupero dopo chiusura della scheda. Riutilizzare questi confini, senza copiare le assunzioni specifiche MP3/MDX nei nuovi risultati.
- I lavori MDX producono bozze da confermare. La campanella conta soltanto `ready`, non `saved`: occorre una semantica distinta per notificare un LRC già salvato e mantenerlo visibile al successivo accesso.
- [audio-player.js](../src/audio-player.js) conserva un solo elemento audio; il cambio voce/base trasferisce già posizione e stato. Questo presume una timeline compatibile, che non è garantita per basi caricate a mano.
- Le revisioni del workspace sono globali per account. Un salvataggio LRC in background può rendere obsoleto l'ETag di un editor aperto anche se il testo non è cambiato: la riconciliazione va progettata, senza perdere input o mascherare modifiche concorrenti.
- Il componente ordinario è Windows/CPU, con un lavoro attivo per istanza; MDX ammette originali fino a cinque minuti/100 MiB. Questi sono limiti esistenti, non prestazioni o limiti già verificati dell'allineatore e del video.
- I backup portabili sono `.vsb` v2, con importazione JSON v1 senza audio. [Contratto audio](audio.md), [architettura](architecture.md), [decisioni](decisions.md) e [protocollo](../companion/audio/protocol.md) descrivono il comportamento attuale, non queste proposte.

## Contratto funzionale proposto

| Situazione | Comportamento raccomandato |
| --- | --- |
| Testo salvato e originale con voce presenti | Abilitare **Genera sincronizzazione** se il modello e il componente sono pronti. |
| Solo base strumentale, nessun riferimento con voce | Non generare tempi dal silenzio vocale; spiegare che serve una traccia cantata corrispondente. |
| LRC valido e originale, nessuna base | Karaoke completo con originale; esportazione video disabilitata. |
| LRC e base compatibile presenti | Selettore **Con voce / Base** nel componente, con posizione e pausa/riproduzione conservate. |
| Nessun LRC | Modalità accessibile con stato vuoto e azione di generazione; niente animazione presentata come sincronizzata. |
| Nessun audio riproducibile | Testo consultabile e requisiti espliciti; nessun timer autonomo presentato come sincronizzazione sonora. |
| Generazione conclusa e dipendenze ancora valide | Commit automatico e notifica **Sincronizzazione pronta e salvata**. Nessun pulsante di conferma. |
| Risultato fallito o ormai superato | Nessuna sostituzione del risultato valido precedente; stato di errore o superato, senza notifica di successo. |
| Rigenerazione con LRC valido esistente | Conservare il precedente fino al commit atomico del nuovo. Il nuovo successo invalida i video dipendenti. |

LRC e tempi appartengono al brano condiviso. Il pitch continua ad appartenere alla coppia scaletta–brano. Il primo video proposto riguarda il singolo brano; un video dell'intera scaletta è un requisito ulteriore da stimare separatamente.

## Sessioni di lavoro

### 1. Fattibilità, scelta dell'allineatore e misure

Confrontare al massimo due percorsi iniziali: un allineatore CTC/wav2vec2 di famiglia base per italiano e inglese, valutando il percorso di solo allineamento di WhisperX, e Qwen3-ForcedAligner-0.6B come confronto multilingue. Verificare checkpoint effettivamente disponibili, licenze dei singoli pesi, CPU Windows, dipendenze e compatibilità con il runtime del componente; non assumere che un modello nominato in una libreria sia ancora scaricabile o distribuibile.

WhisperX separa riconoscimento e allineamento, ma la sua API di allineamento riceve segmenti con intervalli: va misurato anche come ottenere finestre affidabili dal solo testo integrale, senza conoscere già i tempi delle righe. Qwen espone audio più testo direttamente; la documentazione dell'allineatore riguarda il parlato e gli esempi usano CUDA. Non dedurre velocità su CPU o qualità sul canto dai benchmark dell'ASR della stessa famiglia.

Usare un piccolo corpus musicale autorizzato fuori dal repository, con italiano/inglese, ritornelli ripetuti, intro/outro lunghe, canto lento e rapido, cori e testo parzialmente errato. Annotare alcuni confini manuali come riferimento. Misurare tempo totale, caricamento modello, inferenza, segmentazione, trasferimento, RAM massima, disco, dimensione pesi e copertura delle parole. Confrontare almeno avvio del processo e ripetizioni; la cache del sistema operativo non equivale a un modello residente.

Scegliere il percorso più rapido che supera soglie fissate sul corpus. Possibile obiettivo iniziale da validare: tempo totale entro metà della durata del brano su una CPU dichiarata, con errori delle righe entro poche centinaia di millisecondi; pubblicare mediane, percentili e casi falliti. Non promettere secondi fissi prima delle misure. Un punteggio del modello non è una probabilità calibrata di correttezza.

Provare anche un breve rendering FFmpeg con ASS: verificare filtri, encoder, font e gestione dei caratteri nel binario privato già incluso. Non scaricare modelli implicitamente né installare nuove dipendenze nel runtime personale.

**Esito:** motore/checkpoint e profilo scelti, soglie e lingue dichiarate, gestione dei casi insufficienti, prova minima del video e rischi del pacchetto. Se i candidati non raggiungono una qualità utile sul canto, fermare la scelta del motore e rivederla prima di costruirvi il resto.

### 2. Dati, dipendenze, invalidazione e backup

Progettare migrazioni SQL nuove, senza riscrivere quelle storiche. Separare il documento temporale confermato, i lavori e gli eventuali video. Il documento contiene versione dello schema, testo/hash e revisione delle lyrics, riferimento/hash audio, durata, lingua, motore/profilo/versioni, righe, parole con inizio/fine, mappa al testo originale e indicatori di qualità. Conservare tempi interi in millisecondi; derivare l'LRC UTF-8 solo all'esportazione, con arrotondamenti documentati.

Usare il testo esattamente salvato come riferimento; creare una copia normalizzata solo per il modello, con corrispondenza ai caratteri e alle righe originali. Non cambiare le lyrics per adattarle all'output del motore. Trattare titoli di sezione, righe vuote, apostrofi, accenti, numeri e ripetizioni esplicite. Limitare byte, numero di parole/segmenti e complessità: il massimo editoriale di 200.000 caratteri non è un budget ragionevole implicito per ogni inferenza.

Centralizzare l'invalidazione per ogni writer, comprese PATCH manuali, sincronizzazione Musixmatch, sostituzioni audio, rimozione del brano e restore. Una revisione delle lyrics e un identificativo della generazione corrente impediscono a un lavoro vecchio di tornare valido anche dopo una modifica e successivo ripristino del testo precedente.

Definire le API specifiche di stato, lettura, generazione, annullamento e download, senza inserire tutti i tempi di tutte le canzoni nel normale workspace. Includere LRC/dati canonici nei backup v2, validando hash e rimappando gli ID audio al restore; preservare backup precedenti e JSON v1 senza audio. Raccomandazione: i video sono cache rigenerabile, esclusa dal portabile con indicazione esplicita nell'interfaccia; gli snapshot amministrativi devono comunque gestire correttamente tutti i riferimenti ai file privati.

**Esito:** contratto e migrazioni verificati su DB/media temporanei; test di isolamento, rollback, Unicode, invalidazione e restore. La scelta di estendere il manifest v2 va verificata sui lettori attuali: un'app vecchia potrebbe ignorare i nuovi campi, non garantire la loro conservazione.

### 3. Worker di allineamento e capacità del componente

Integrare il motore dietro un worker dedicato, con input limitati e output canonico. Decodifica controllata, finestre con sovrapposizione se necessarie, ricomposizione senza parole duplicate e mantenimento degli offset della traccia completa. Un VAD pensato per il parlato non deve tagliare vocali lunghe o canto a basso volume; nessuna segmentazione basata soltanto sulle righe delle lyrics.

Estendere il catalogo firmato e la preparazione dei modelli nella GUI. Separare **modello MDX pronto** da **modello sincronizzazione pronto**: l'assenza di MDX non deve bloccare gli LRC. Nessun download automatico o rete nel worker; il supervisore mantiene i soli trasferimenti autorizzati.

Negoziare una capacità nuova, con nomi e versione da fissare nel contratto. I componenti vecchi continuano a generare basi e indicano l'aggiornamento richiesto per gli LRC. Preservare processo isolato, annullamento, timeout, budget RAM/disco/log e arresto effettivo dei figli. Non aggiungere un modello residente solo per risparmiare il caricamento prima di misurarne costo e impatto sull'isolamento.

**Esito:** test Python con fixture e prova reale distinta del nuovo motore; output riproducibile per struttura, annullamento e qualità insufficiente trattati esplicitamente. Nessun addestramento previsto.

### 4. Consegna autonoma, salvataggio immediato e notifiche

Estendere il flusso durevole esistente con tipi di lavoro e risultato espliciti. Il browser trasferisce audio e snapshot del testo; la presa in carico deve verificare entrambi gli hash. Dopo l'accettazione, il supervisore consegna direttamente al backend con delega limitata al lavoro, senza cookie, CSRF generali, DB o accesso alla directory media.

Il backend valida dimensioni, schema, testo/mappa, tempi finiti e nei limiti dell'audio, ordinamento e sovrapposizioni ammesse. Il validatore deve consentire pause e, solo se supportati dal contratto, voci sovrapposte; non rendere artificialmente contigue tutte le parole. In transazione ricontrolla proprietario/sessione, revisione del testo, riferimento audio e generazione corrente, poi conferma il documento, invalida il video precedente e registra un evento di notifica.

La consegna deve avere ricevuta idempotente per job e hash: una risposta persa non produce duplicati e non permette un secondo commit con byte diversi. Riprendere soltanto la consegna di un risultato completo; non promettere ripresa dell'inferenza dopo chiusura del componente. Restore, logout e revoche conservano il comportamento di invalidazione delle deleghe.

Distinguere notifiche **salvato** dalle bozze MDX **da salvare**, con stato letto/archiviato e conservazione limitata. Il polling backend esistente basta inizialmente: non serve introdurre WebSocket. Mostrare successo soltanto dopo il commit, anche se il frontend viene riaperto più tardi.

Gli avanzamenti non cambiano la revisione del workspace; il commit finale sì. Progettare recupero di metadati ed ETag con `WorkspaceSaver`, senza rimpiazzare form aperti né aggiornare ciecamente l'ETag nascondendo scritture di altre schede. La consegna delegata usa precondizioni specifiche del lavoro verificate in transazione, non un If-Match globale catturato minuti prima; le scritture browser conservano ETag/If-Match.

**Esito:** test backend/Python/client su consegna duplicata, crash, backend assente, ripresa, revoca, risultato superato e salvataggio mentre un editor è aperto.

### 5. Generazione nell'interfaccia e protezione delle modifiche

Aggiungere un percorso **Sincronizza testo** nel pannello Audio, con requisiti, avvio, avanzamento, annullamento, rigenerazione e accesso al risultato salvato. Il comando usa le lyrics confermate: se l'editor contiene modifiche non salvate, indicare quale testo verrà usato e richiederne prima il normale salvataggio. Non creare un'altra bozza da confermare alla fine.

Prima di salvare un testo differente, mostrare **Salvando il nuovo testo eliminerai la sincronizzazione e gli eventuali video karaoke del brano in tutte le scalette**. **Annulla** conserva interamente l'input; **Salva ed elimina sincronizzazione** autorizza la singola mutazione. Se una generazione è in corso, avvisare anche che verrà annullata o resa superata. Nessun avviso per un salvataggio senza cambiamenti reali delle lyrics.

L'API deve richiedere un'esplicita precondizione di invalidazione quando esistono derivati o lavori dipendenti: la sola modale non protegge da vecchie schede o da un LRC apparso tra controllo e commit. Alla sincronizzazione Musixmatch confrontare prima il testo proposto, poi chiedere conferma della perdita quando serve, mantenendo l'atomicità di testo, metadati e cover. Errori o annullamento conservano i dati precedenti.

**Esito:** flussi italiani completi, tastiera/focus, schermi stretti, errori e conflitti con input preservato; nessuna conferma aggiuntiva del risultato LRC.

### 6. Modalità karaoke nella scaletta

Aggiungere **Karaoke** accanto a **Modalità palco**, come vista alternativa che sostituisce il foglio e ne conserva selezione, zoom e impaginazione per il ritorno. Tenere separati paginazione A4 e rendering temporale; stampa/PDF continuano a usare le lyrics normali.

Il componente mostra poche righe leggibili, parola corrente, righe successive e pause/intermezzi. Si sottoscrive allo stesso player persistente, esponendo play/pausa, seek, volume, pitch e selettore originale/base; non crea un secondo elemento audio né due sorgenti udibili. Usare il clock del media per ogni aggiornamento, con frame di animazione per la fluidità, senza accumulare timer per parola. Su seek, buffering, pausa, fine traccia e ritorno da scheda nascosta ricalcolare sempre lo stato.

Definire timeline canonica e offset per ciascun asset. Un offset corregge un'introduzione diversa, non versioni con tagli o variazioni di tempo. Per basi prodotte dall'originale usare provenienza e misure per verificare la compatibilità, compresi ritardi MP3; durata simile da sola non basta. Per basi esterne offrire verifica/correzione dell'offset e dichiarare non compatibili le altre strutture. Il cambio trasferisce il tempo musicale comune, non sempre lo stesso secondo grezzo.

Misurare anche la latenza del pitch AudioWorklet, affinché il testo segua ciò che si ascolta e non soltanto `currentTime`. Prevedere una piccola correzione della sincronizzazione, distinguendo offset del file da ritardo del dispositivo; quest'ultimo non deve essere incorporato nel video. Le correzioni salvate invalidano i video interessati.

Conservare navigazione della scaletta, niente autoplay al cambio brano, Esc, focus, fullscreen facoltativo, contrasto e movimento ridotto. Evitare annunci screen reader per ogni parola. Senza base il karaoke con l'originale resta pienamente utilizzabile.

**Esito:** browser reale con fixture a tempi noti, seek/versioni/pitch, testi lunghi, pausa e intermezzi, desktop/mobile e nessuna regressione palco/A4/PDF. La prova musicale del risultato del modello resta separata.

### 7. Esportatore video nell'Audio Studio

Implementare un secondo tipo di worker: dati canonici più **base confermata e compatibile**, stile fissato e pitch scelto. Convertire i tempi in ASS e renderizzare con FFmpeg/libass. L'effetto karaoke ASS supporta il riempimento progressivo; occorre tradurre anche pause tra parole, arrotondamenti e fine riga. Testo, nomi e markup ASS devono essere escapati; nessuna interpolazione in shell o opzioni arbitrarie. Font locali inclusi e autorizzati, senza dipendere da Google Fonts o dai font personali.

Profilo iniziale da misurare: MP4 H.264, `yuv420p`, 1280×720, 24 fps, sfondo uniforme, AAC 96–128 kbit/s, qualità variabile con CRF indicativamente 28 e preset da confrontare. Privilegiare testo leggibile e compatibilità; 480p può essere un profilo compatto successivo. Non promettere una dimensione fissa dal solo CRF. AV1/HEVC non sono la prima scelta se aumentano tempi o riducono compatibilità sui dispositivi di destinazione.

Condividere le regole di suddivisione e i tempi con la UI, fissando il layout video e provando differenze Canvas/DOM/libass, Unicode e righe troppo lunghe. Inserire crediti/attribuzione necessari. Il video usa la durata completa della base, comprese intro e coda, senza troncare l'audio all'ultima parola.

Il pitch del browser non arriva automaticamente al file: raccomando che l'export dalla scaletta proponga il pitch salvato, lo mostri chiaramente e lo applichi offline senza cambiare durata. Misurare il filtro scelto, la sua disponibilità e le differenze rispetto al player; non usare una semplice variazione di sample rate che altera il tempo.

**Esito:** video riproducibile e sincronizzato, tempi/dimensioni/RAM misurati, annullamento e limiti reali. Verifica distinta della build FFmpeg, degli encoder/libass, dei font e dei relativi materiali di licenza.

### 8. Consegna, cache e interfaccia dei video

Collegare l'export al flusso durevole: snapshot della base e dei tempi, delega limitata, input/risultati a flusso, pin, staging e commit atomico dopo validazione. Negoziare una capacità video indipendente dalla presenza dei modelli. Il tipo video richiede limiti, MIME, validazione e quote propri: non allargare silenziosamente i limiti dell'audio né pubblicare la directory media.

La chiave della cache include proprietario/brano, versione dei tempi, hash/identità della base, offset, pitch, stile/renderizzatore e profilo. Lo stesso brano può richiedere video diversi per due scalette con pitch diversi. Mettere a disposizione **Esporta video**, avanzamento, annullamento e **Scarica MP4**, con notifica dopo ricezione e commit. Non mostrare come attuale un risultato con dipendenze cambiate durante il rendering.

Raccomando una sola elaborazione pesante complessiva tra MDX, LRC e video per istanza, senza coda illimitata; la UI deve dirlo chiaramente. Definire quota privata video, massimo file/durata, spazio temporaneo, numero di varianti e politica di pulizia; mostrare il peso effettivo. Per la prima versione conservare solo un insieme limitato di varianti utili, non ogni esportazione storica.

**Esito:** export disponibile solo con base e sincronizzazione compatibili, download autenticato, recupero dopo reload, casi quota/disco pieno e cache invalidata correttamente.

### 9. Collaudo completo, pacchetto e documentazione

Eseguire `npm test`, `npm run build`, test Python con `python -m unittest discover -s tests -v` da `companion/audio` e `npm run test:extension`, dopo controllo di server/porte e interprete. Usare DB, media e profili temporanei; niente `.env`, workspace personale, vecchio LocalStorage o account di prova nel DB quotidiano. Aggiornare README, contratto audio, protocollo, architettura e decisioni soltanto per il comportamento effettivamente implementato.

Copertura indispensabile: testo o audio cambiati durante calcolo/consegna; modifica A→B→A; due schede; notifica mentre si modifica; doppio complete; esito di rete incerto; cancellazione brano/restore; revoca; consegna completa ripresa; modello assente; basi incompatibili; pause/cori/parole non allineate; cambio versione con pitch; invalidazione mentre un video viene letto o copiato per un backup. Verificare salvataggio e messaggi dopo commit, senza modifiche parziali.

Separare quattro evidenze: fixture simulate per il protocollo, browser con tempi controllati, vero allineatore su musica autorizzata e vero FFmpeg sul pacchetto ricostruito. Provare l'eseguibile installato e l'aggiornamento preservando cache/dati. Firme e Windows pulito restano attività distinte da concordare se richieste, senza riclassificare come svolti i limiti attuali del companion.

**Esito:** integrazione completa e documentata, commit Conventional Commits senza push e limiti residui espliciti. Nessun hosting o distribuzione è compreso nel piano.

## Dubbi e problemi da decidere

| Punto | Rischio e scelta raccomandata |
| --- | --- |
| Righe, parole o sillabe? | Raccomando parole con fallback dichiarato alla riga; i tempi sillabici accurati sono un requisito ulteriore. LRC standard è l'export compatibile, non l'unico dato interno. |
| Testo diverso dal canto | Un aligner può forzare parole mai cantate. Ritornelli abbreviati con “×2”, ad-lib, censura, live e versioni radio richiedono segnalazioni e spesso correzione del testo. Non espandere o riscrivere automaticamente il testo condiviso. |
| Risultato incompleto | Salvare automaticamente solo risultati che superano controlli minimi; lacune ammesse devono essere visibili e senza tempi inventati. Con qualità troppo bassa, fallire e conservare il precedente. Le soglie vanno scelte nella sessione 1. |
| Correzioni manuali | Consiglio almeno offset e rigenerazione iniziali; un editor parola per parola è lavoro aggiuntivo da esplicitare. Senza alcuna correzione, piccoli errori del modello rendono il karaoke meno utilizzabile. |
| Originale/base di versioni diverse | Il cambio audio “agevole” non rende le timeline equivalenti. Un offset fisso risolve solo uno sfasamento costante. Per video, richiedere compatibilità; non allineare le lyrics alla sola base senza voce. |
| Sostituzione/rimozione originale | Proposta prudenziale: invalida LRC e video legati a quel riferimento. Impedisce però di cancellare l'originale mantenendo karaoke sulla base derivata; se questo caso serve, conservare una timeline verificata indipendente dall'allegato prima di implementare l'invalidazione. |
| Limiti dei brani | Proposta iniziale: cinque minuti/100 MiB come il flusso MDX, da confermare con il motore. Non troncare tracce lunghe; supportarle richiede chunking e prove aggiuntive. |
| Lingue | Italiano e inglese come primo corpus; dichiarare ogni altra lingua solo dopo verifica. Code-switching e voci simultanee richiedono prove specifiche. |
| Modifica testo e metadati | Qualsiasi cambiamento del testo salvato invalida, inclusi spazi/righe che cambiano la mappa. Titolo/artista/crediti non invalidano i tempi; invalidano il video se vi sono incorporati. Note, impaginazione e ordine delle scalette non cambiano l'LRC. |
| Modifica base | Conserva l'LRC dell'originale, invalida il video della vecchia base e azzera la sua attestazione di compatibilità/offset. Una nuova base non eredita ciecamente la sincronizzazione. |
| Pitch ed export | Proposta: usare il pitch salvato nella scaletta e includerlo nella chiave video. Il modello non deve riallineare per ogni trasposizione che preserva il tempo. Il ritardo del dispositivo di ascolto non appartiene all'export. |
| File già esportati | La cancellazione riguarda i derivati gestiti da VocalSheet. Download, backup già creati o copie esterne non possono essere ritirati o aggiornati dall'app. La rimozione fisica dei file privati resta differita e protetta da pin. |
| Video nei backup | Raccomando cache video esclusa dal portabile, LRC/dati canonici inclusi. Se il video è un bene da conservare senza rigenerazione, occorrono invece backup, quota e retention espliciti. |
| Costi nascosti | Pesi, dipendenze Torch/Transformers, caricamento e possibile estrazione vocale possono pesare più dell'allineamento. Il worker attuale non conserva uno stem vocale riutilizzabile: non considerarlo disponibile perché esiste la base MDX. |
| Uso dei contenuti | L'esportazione con testo impresso e audio è diversa dalla prova locale; conservare attribuzione e verificare i diritti dei contenuti e dei componenti prima di eventuale condivisione/distribuzione. Non è previsto un caricamento automatico online. |

## Browser oppure Audio Studio per il video

| Soluzione | Vantaggi | Costi e limiti per questo progetto |
| --- | --- | --- |
| Canvas + MediaRecorder | Prototipo rapido, riuso della grafica browser. | Nel percorso semplice registra durante la riproduzione e richiede tempo vicino alla durata; scheda attiva, clock, codec e salvataggio a flusso vanno verificati. |
| WebCodecs + worker | Controllo dei frame e possibile codifica accelerata senza riproduzione realtime. | Richiede demux/mux, gestione dell'audio, code limitate e verifica dei codec/browser. La sola API non produce un MP4 completo. È una possibile ottimizzazione futura, non un fallback gratuito. |
| FFmpeg nel componente Python | Elaborazione indipendente dalla scheda e profili di uscita controllati, coerenti con l'Audio Studio esistente. | Serve il componente avviato, una build con funzionalità verificate e trasferimento/storage del video. Il tempo reale va misurato; non è automaticamente più veloce su ogni PC. |

La scelta raccomandata è **FFmpeg nell'Audio Studio**, subordinata al prototipo della sessione 1. Eviterei due pipeline complete di export nel primo rilascio. Un backend FFmpeg separato resta possibile, ma aggiungerebbe un secondo ambiente di elaborazione e toglierebbe al companion la responsabilità prevista dall'utente.

## Fonti tecniche e limiti della ricerca

Consultate il 26 ottobre 2026; documentano API e vincoli dei candidati, non benchmark già eseguiti in VocalSheet.

- [WhisperX: uso Python e limiti](https://github.com/m-bain/whisperX#python-usage-): allineamento separato, modelli per lingua, parole non rappresentabili e sovrapposizioni problematiche. [Implementazione dell'allineamento](https://github.com/m-bain/whisperX/blob/main/whisperx/alignment.py): segmenti, modelli e finestre da verificare sulla versione fissata.
- [Qwen3-ASR: uso diretto del ForcedAligner](https://github.com/QwenLM/Qwen3-ASR#forcedaligner-usage) e [scheda Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B): italiano incluso, input audio/testo e limite dichiarato di cinque minuti di parlato. Questo non certifica canto, CPU Windows o prestazioni del pacchetto VocalSheet.
- [SOFA](https://github.com/qiuqiao/SOFA): specializzato nel canto, ma richiede verifica dei modelli/dizionari per le lingue desiderate; non è una sostituzione già pronta da dare per acquisita.
- [stable-ts](https://github.com/jianfch/stable-ts): documenta l'allineamento da testo fornito, ma risulta archiviato e con sviluppo sospeso; non lo raccomando come nuova dipendenza principale senza una motivazione specifica.
- [Canvas captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream) e [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API): cattura realtime e codifica a basso livello; la gestione del contenitore resta un compito distinto.
- [FFmpeg, filtri ASS e subtitles](https://www.ffmpeg.org/ffmpeg-filters.html#ass) e [tag karaoke ASS di Aegisub](https://aegisub.org/docs/latest/ass_tags/#karaoke-effect): rendering con libass, durate in centesimi e riempimento progressivo da tradurre dai tempi canonici.

Ordine consigliato: sessioni 1–6 per un primo traguardo utilizzabile con originale o base, collaudato con le verifiche pertinenti della sessione 9; sessioni 7–8 e collaudo video per completare l'esportazione. Questa divisione consente di valutare la sincronizzazione prima di investire nella codifica dei video, senza togliere il video dal perimetro richiesto.
