# Piano per testi sincronizzati, modalità karaoke e video

**Data:** 26 ottobre 2026; ricerca aggiornata il 27 ottobre. **Stato:** piano e scelte di prodotto confermati dall'utente, inclusi editor manuale, mappe originale/base, conferma al cambio pitch, conservazione della sincronizzazione dopo rimozione dell'originale e video esclusi dai backup portabili. Sessione 1 **incompleta, nessun allineatore scelto**. Alle [prime evidenze](../companion/audio/karaoke-session1.md) si aggiunge il [seguito su musica moderna](../companion/audio/karaoke-session1-followup.md): riferimenti manuali pubblicati per l'inglese, materiale italiano preparato ma ancora senza confini di parola. Nessuna integrazione applicativa. Modello, soglie operative e durata massima restano aperti; non richiedono di riaprire le decisioni funzionali già confermate. Ogni sessione è un incremento verificabile e può richiedere più turni di lavoro; non è una stima in ore.

## Obiettivo e impostazione confermata

Generare i tempi delle lyrics già salvate usando l'originale con voce e VocalSheet Audio in Python. Il backend riceve, valida e salva automaticamente il risultato, poi rende disponibile una notifica persistente. Nella scaletta, **Karaoke** sostituisce l'anteprima A4 con testo animato e controlli dell'unico player. L'originale basta per questa modalità; la base è necessaria solo per l'esportazione video. La modifica del testo avvisa prima del salvataggio e invalida sincronizzazione e video nella stessa transazione.

La tecnica da valutare è il **forced alignment**: audio più testo noto, senza dover prima ritrascrivere tutto il brano. Il testo fornito non garantisce però che il canto coincida con esso. Il primo percorso deve lavorare sull'originale, senza imporre la generazione MDX della base o di una voce isolata.

Conservare dati temporali strutturati per parola come sorgente canonica e un `.lrc` standard derivato per riga. Quando manca un dettaglio parola affidabile, evidenziare la riga se il suo intervallo è noto. Il solo timestamp iniziale di ogni riga non basta per conoscere inizio e fine delle parole, le pause interne o la fine della frase. Un riempimento uniforme della riga sarebbe un'approssimazione visiva. La sincronizzazione sillabica è esclusa dal primo rilascio.

L'editor manuale dei tempi fa parte del perimetro: deve permettere di correggere righe e parole, ascoltare il risultato e salvare le correzioni nel backend. La generazione continua a salvarsi automaticamente; le modifiche manuali hanno invece una bozza annullabile e un comando di salvataggio. Cambiare i tempi conserva le lyrics e invalida i video dipendenti.

Per i video usare un lavoro separato di VocalSheet Audio con FFmpeg, richiesto esplicitamente dall'utente. Il backend coordina, conserva e serve il risultato; il processo Node non esegue l'elaborazione pesante. Il salvataggio automatico dell'LRC non avvia automaticamente un video.

Quando esiste un video associato al brano nella scaletta e si tenta di salvare un pitch differente, una dialog deve avvisare che il video verrà eliminato. Soltanto la conferma salva il pitch e invalida il video nella stessa transazione. L'LRC rimane valido perché la trasposizione conserva il tempo. Provare il pitch senza salvarlo non elimina il video.

Eliminare soltanto l'allegato originale conserva tempi, correzioni e riferimenti storici. Se resta una base con mappa verificata, karaoke ed export continuano a usarla; senza audio disponibile i tempi rimangono conservati ma non sono riprodotti. Conservare hash, durata e riferimento storico dell'originale senza tenere i suoi byte o bloccarne la pulizia. La generazione di nuovi tempi richiede comunque una traccia con voce. Sostituire l'originale con contenuto diverso richiede invece verifica o rigenerazione prima di applicare i tempi a quella registrazione: il nuovo collegamento parte **Da verificare**, mentre il documento storico e le mappe delle basi già verificate restano conservati. Un'eventuale rigenerazione sostituisce il documento soltanto al completamento riuscito, secondo le normali regole di invalidazione.

## Punti di partenza verificati nel checkout

- [Lavori backend](../server/audio-jobs.mjs), [controller browser](../src/audio-jobs-client.js) e [supervisore Python](../companion/audio/vocalsheet_audio/delivery.py) implementano già presa in carico, consegna autonoma e recupero dopo chiusura della scheda. Riutilizzare questi confini, senza copiare le assunzioni specifiche MP3/MDX nei nuovi risultati.
- I lavori MDX producono bozze da confermare. La campanella conta soltanto `ready`, non `saved`: occorre una semantica distinta per notificare un LRC già salvato e mantenerlo visibile al successivo accesso.
- [audio-player.js](../src/audio-player.js) conserva un solo elemento audio; il cambio voce/base trasferisce già posizione e stato. Questo presume una timeline compatibile, che non è garantita per basi caricate a mano.
- Le revisioni del workspace sono globali per account. Un salvataggio LRC in background può rendere obsoleto l'ETag di un editor aperto anche se il testo non è cambiato: la riconciliazione va progettata, senza perdere input o mascherare modifiche concorrenti.
- Il componente ordinario è Windows/CPU, con un lavoro attivo per istanza; MDX ammette originali fino a cinque minuti/100 MiB. Questi sono limiti esistenti, non prestazioni o limiti già verificati dell'allineatore e del video.
- Il [worker MDX](../companion/audio/vocalsheet_audio/worker.py) verifica già lo scarto di durata dello stem prima della codifica entro 0,1 secondi; il backend ammette fino a tre secondi sul MP3. Questi controlli di integrità non verificano il posizionamento musicale, il ritardo del codec o la precisione karaoke: servirà una misura della timeline decodificata.
- I backup portabili sono `.vsb` v2, con importazione JSON v1 senza audio. [Contratto audio](audio.md), [architettura](architecture.md), [decisioni](decisions.md) e [protocollo](../companion/audio/protocol.md) descrivono il comportamento attuale, non le funzionalità ancora da implementare in questo piano.

## Contratto funzionale confermato

| Situazione | Comportamento previsto |
| --- | --- |
| Testo salvato e originale con voce presenti | Abilitare **Genera sincronizzazione** se il modello e il componente sono pronti. |
| Solo base strumentale, nessun riferimento con voce | Non generare tempi dal silenzio vocale; spiegare che serve una traccia cantata corrispondente. |
| LRC valido e originale, nessuna base | Karaoke completo con originale; esportazione video disabilitata. |
| LRC e base compatibile presenti | Selettore **Con voce / Base** nel componente, con posizione e pausa/riproduzione conservate. |
| Originale rimosso e base con mappa verificata presente | Conservare sincronizzazione e video; karaoke ed export sulla base restano disponibili. La versione con voce risulta assente. |
| Originale rimosso e nessun altro audio presente | Conservare tempi, correzioni e riferimenti storici; riproduzione non disponibile e nuova generazione subordinata a una traccia cantata. |
| Originale sostituito con una registrazione differente | Segnalare la necessità di verifica o rigenerazione; non applicare automaticamente i tempi della registrazione precedente al nuovo originale. |
| Nessun LRC | Modalità accessibile con stato vuoto e azione di generazione; niente animazione presentata come sincronizzata. |
| Nessun audio riproducibile | Testo consultabile e requisiti espliciti; nessun timer autonomo presentato come sincronizzazione sonora. |
| Generazione conclusa e dipendenze ancora valide | Commit automatico e notifica **Sincronizzazione pronta e salvata**. Nessun pulsante di conferma. |
| Risultato parziale utilizzabile | Commit automatico e notifica **Sincronizzazione parziale salvata: da correggere**; lacune visibili, nessun tempo inventato e accesso all'editor. |
| Risultato fallito o ormai superato | Nessuna sostituzione del risultato valido precedente; stato di errore o superato, senza notifica di successo. |
| Rigenerazione con LRC valido esistente | Conservare il precedente fino al commit atomico del nuovo. Il nuovo successo invalida i video dipendenti. |
| Correzione manuale della sincronizzazione | Bozza con anteprima e annulla/ripristina; salvataggio esplicito di una nuova revisione, con invalidazione dei video interessati. |
| Pitch modificato solo in prova | Nessuna cancellazione di video o LRC. |
| Salvataggio di un pitch diverso con video presente | Dialog **Salva pitch ed elimina video** / **Annulla** prima del commit. Conservare LRC e video degli altri contesti. |
| Salvataggio dello stesso pitch o delle sole note | Nessun avviso o eliminazione video dovuti al pitch. |

LRC e tempi appartengono al brano condiviso. Il pitch continua ad appartenere alla coppia scaletta–brano. Il primo video previsto riguarda il singolo brano; un video dell'intera scaletta è un requisito ulteriore da stimare separatamente.

## Originale e base con durate diverse

La soluzione confermata separa i **tempi delle lyrics sull'originale** dalla **mappa tra originale e ciascuna base**. Non si ricava il fattore di correzione dal rapporto tra le durate totali: intro, code, silenzi e tagli lo renderebbero ingannevole. Non si allunga o accorcia automaticamente l'audio per far coincidere i file.

| Caso | Trattamento previsto |
| --- | --- |
| Stesso contenuto, solo silenzio o coda finale differente | I tempi delle parole restano uguali. Il video termina con la base; la parte finale senza lyrics rimane un intermezzo. Verificare che nessuna frase cantata venga tagliata. |
| Stessa esecuzione con inizio spostato | Offset costante verificato in più punti, correggibile nell'editor. Per esempio, con base anticipata di 2 secondi, una parola a 30 secondi dell'originale compare a 28 secondi della base. |
| Stessa struttura con velocità uniformemente diversa | Mappa `tempoBase = fattore × tempoOriginale + offset`, ottenuta da punti musicali corrispondenti, con controllo su ulteriori punti. Due punti determinano la trasformazione; almeno un terzo deve verificarla. |
| Variazioni locali di tempo, stesso ordine delle sezioni | Punti di ancoraggio e mappa a tratti monotona, da verificare e correggere manualmente. Limitare deformazioni e intervalli estrapolati; non comprimere intere frasi in un singolo punto. |
| Strofe tagliate, ritornelli aggiunti o ordine diverso | Segnalare sezioni senza corrispondenza. Non applicare una trasformazione globale o inventare tempi: richiedere un adattamento esplicito per quella versione oppure proporre una base generata dall'originale. Il primo rilascio non promette l'adattamento automatico di strutture differenti. |

Per una base nuova generata da VocalSheet, preservare la griglia temporale dello stesso originale già in fase di separazione: campioni, frequenza, padding e assenza di tagli. Misurare poi il ritardo della codifica/decodifica MP3 e salvarne l'eventuale correzione. Piccole differenze finali di padding non devono diventare un rallentamento di tutto il testo. La sola provenienza MDX, anche per basi storiche, non sostituisce la verifica.

Per basi esterne, prevedere un'analisi audio–audio nel componente Python su richiesta, distinta dal modello che allinea il canto al testo. Valutare caratteristiche musicali come chroma e onset, prima per uno sfasamento costante e poi per una mappa più complessa solo se necessario. DTW vincolato è un candidato da misurare, non una garanzia di corrispondenza: cori rimossi, arrangiamenti, tonalità di partenza diverse e ritornelli ripetuti possono produrre associazioni ambigue. Vincolare numero di frame, costo, RAM e durata dell'analisi; non assumere che una banda DTW limiti da sola tutte le allocazioni della libreria.

Cache per coppia di hash audio e versione dell'algoritmo, con punti verificabili e stato **Da verificare / Verificata / Incompatibile**. L'analisi non va ripetuta a ogni play e non deve rallentare la generazione LRC quando si usa soltanto l'originale. Senza componente resta possibile costruire/correggere gli ancoraggi manualmente nel browser. Nessuna chiamata cloud e nessuna nuova separazione MDX obbligatoria.

Il player converte il tempo della sorgente nella timeline canonica e usa la mappa inversa al cambio voce/base. Se il punto corrente non ha corrispondenza, mette in pausa e propone un punto valido, senza saltare automaticamente a un'altra strofa. Una versione più corta può restare ferma al proprio termine quando il limite è una semplice coda finale; un tratto cantato mancante deve invece risultare non coperto.

L'export usa la stessa mappa e richiede copertura verificata delle frasi da mostrare sulla base scelta. I casi incompatibili restano ascoltabili normalmente; l'interfaccia spiega perché la sincronizzazione o il video non sono disponibili. La correzione manuale dei tempi dell'originale è distinta dall'adattamento di una base: modificare quest'ultimo non deve sfasare il karaoke dell'originale o di altre basi.

## Consegna e prompt per la sessione successiva

Al termine di ogni sessione effettivamente completata, l'agente deve includere nella risposta finale, dopo risultato, verifiche, limiti e commit, un **Prompt per la sessione successiva** in un blocco di testo pronto da copiare. Il prompt deve essere autosufficiente per un agente che riparte in una nuova conversazione e aggiornato al lavoro realmente svolto.

Il prompt deve contenere:

- Numero, titolo, obiettivo, ambito e criterio di completamento della prossima sessione del piano.
- Riferimento a questo piano e agli `AGENTS.md` pertinenti, con richiesta di partire da `git status --short` e leggere i diff dei file coinvolti.
- Stato raggiunto, commit della sessione conclusa, file e contratti rilevanti, decisioni confermate e risultati tecnici da riutilizzare.
- Attività concrete da svolgere, dipendenze già disponibili, problemi residui e verifiche necessarie, distinguendo fixture simulate e prove reali.
- Vincoli locali e sui dati, comandi verificati ed eventuali prerequisiti ancora mancanti, senza credenziali, contenuti di `.env` o dati personali.
- Richiesta di completare la sessione indicata, eseguire le verifiche pertinenti, creare il commit senza push e fornire a sua volta il prompt per la sessione seguente.

Se una sessione è incompleta, dichiararlo e fornire un prompt per riprendere quella stessa sessione con le attività rimaste. Al termine dell'ultima sessione indicare la conclusione del piano ed eventuali limiti residui, senza inventare una sessione successiva.

## Sessioni di lavoro

### 1. Fattibilità, scelta dell'allineatore e misure

Confrontare al massimo due percorsi iniziali: un allineatore CTC/wav2vec2 di famiglia base per italiano e inglese, valutando il percorso di solo allineamento di WhisperX, e Qwen3-ForcedAligner-0.6B come confronto multilingue. Verificare checkpoint effettivamente disponibili, licenze dei singoli pesi, CPU Windows, dipendenze e compatibilità con il runtime del componente; non assumere che un modello nominato in una libreria sia ancora scaricabile o distribuibile.

WhisperX separa riconoscimento e allineamento, ma la sua API di allineamento riceve segmenti con intervalli: va misurato anche come ottenere finestre affidabili dal solo testo integrale, senza conoscere già i tempi delle righe. Qwen espone audio più testo direttamente; la documentazione dell'allineatore riguarda il parlato e gli esempi usano CUDA. Non dedurre velocità su CPU o qualità sul canto dai benchmark dell'ASR della stessa famiglia.

Usare un piccolo corpus musicale autorizzato fuori dal repository, con italiano/inglese, ritornelli ripetuti, intro/outro lunghe, canto lento e rapido, cori e testo parzialmente errato. Annotare alcuni confini manuali come riferimento. Misurare tempo totale, caricamento modello, inferenza, segmentazione, trasferimento, RAM massima, disco, dimensione pesi e copertura delle parole. Confrontare almeno avvio del processo e ripetizioni; la cache del sistema operativo non equivale a un modello residente.

Scegliere il percorso più rapido che supera soglie fissate sul corpus. Possibile obiettivo iniziale da validare: tempo totale entro metà della durata del brano su una CPU dichiarata, con errori delle righe entro poche centinaia di millisecondi; pubblicare mediane, percentili e casi falliti. Non promettere secondi fissi prima delle misure. Un punteggio del modello non è una probabilità calibrata di correttezza.

Provare anche un breve rendering FFmpeg con ASS: verificare filtri, encoder, font e gestione dei caratteri nel binario privato già incluso. Per la mappa originale/base, provare offset noti, padding MP3, velocità uniforme, variazioni locali e tagli, distinguendo basi MDX e basi esterne. Misurare falsi abbinamenti sui ritornelli e costo dell'analisi separatamente dall'LRC. Non scaricare modelli implicitamente né installare nuove dipendenze nel runtime personale.

**Esito:** motore/checkpoint e profilo scelti, soglie che distinguono risultati utilizzabili, parziali e falliti, misure per italiano e inglese, durata massima e budget dichiarati, prova minima del video e rischi del pacchetto. I cinque minuti/100 MiB del percorso MDX restano un riferimento per le prove, non diventano automaticamente il limite dell'allineatore. Se i candidati non raggiungono una qualità utile sul canto, fermare la scelta del motore e rivederla prima di costruirvi il resto.

**Ripresa del 27 ottobre:** il [seguito](../companion/audio/karaoke-session1-followup.md)
separa l'audit contro riferimenti manuali pubblicati dalla calibrazione di un gate
senza riferimenti. Le regioni trovate usando l'errore rispetto al riferimento sono
diagnostica dell'oracolo: non autorizzano il salvataggio automatico dei parziali.
Non usare il P95 delle sole parole disponibili per nascondere lacune o outlier,
né associare annotazioni di un'aria a una registrazione diversa. Servono ancora
confini IT verificati, incertezza d'ascolto e un rilevatore affidabile dei mismatch.

### 2. Dati, dipendenze, invalidazione e backup

**Prerequisito ancora aperto:** riprendere la sessione 1 dal suo
[resoconto iniziale](../companion/audio/karaoke-session1.md) e dal
[seguito](../companion/audio/karaoke-session1-followup.md). Nessun candidato è
approvato per il salvataggio automatico; sottotitoli grossolani e copertura non
calibrano il salvataggio automatico. Non fissare schema/limiti del motore da
queste sole prove o trattare il prototipo video come pacchetto collaudato.

Progettare migrazioni SQL nuove, senza riscrivere quelle storiche. Separare il documento temporale confermato, le mappe originale/base, i lavori e gli eventuali video. Il documento contiene versione dello schema, testo/hash e revisione delle lyrics, riferimento/hash audio, durata, lingua, motore/profilo/versioni, righe e parole identificabili con inizio/fine quando disponibili, mappa al testo originale e indicatori di qualità. Rappresentare esplicitamente le lacune e gli elementi da correggere, senza richiedere timestamp fittizi per completare lo schema. Aggiungere revisione della sincronizzazione e provenienza delle modifiche automatiche/manuali; ogni mappa audio ha hash delle due sorgenti, ancoraggi, intervalli coperti, stato di verifica e revisione propri. Conservare tempi interi in millisecondi; derivare l'LRC UTF-8 solo all'esportazione, con arrotondamenti documentati. Per la base, l'LRC esportato applica esplicitamente la mappa di quella versione; omettere le righe prive di un inizio affidabile e dichiarare quando l'export è parziale.

Usare il testo esattamente salvato come riferimento; creare una copia normalizzata solo per il modello, con corrispondenza ai caratteri e alle righe originali. Non cambiare le lyrics per adattarle all'output del motore. Trattare titoli di sezione, righe vuote, apostrofi, accenti, numeri e ripetizioni esplicite. Limitare byte, numero di parole/segmenti e complessità: il massimo editoriale di 200.000 caratteri non è un budget ragionevole implicito per ogni inferenza.

Centralizzare l'invalidazione per ogni writer, comprese PATCH manuali, sincronizzazione Musixmatch, sostituzioni audio, rimozione del brano e restore. Una revisione delle lyrics e un identificativo della generazione corrente impediscono a un lavoro vecchio di tornare valido anche dopo una modifica e successivo ripristino del testo precedente. La consegna deve controllare anche la revisione della sincronizzazione presente all'avvio: una correzione manuale salvata durante il calcolo non può essere sovrascritta da quel lavoro. Lo stesso vale per analisi delle basi e ancoraggi manuali.

Distinguere il riferimento storico del documento dall'allegato attualmente nel ruolo `original`: niente cancellazione a cascata dei tempi o delle mappe quando si rimuove quel file. Conservare ID storico, hash e durata senza foreign key che obblighi a tenere l'asset o i suoi byte. Rimozione/sostituzione interrompe o rende superati i lavori in corso su quel file, preservando il documento già confermato. Un originale diverso non eredita la verifica della registrazione storica; una base sostituita perde la propria mappa e i relativi video, conservando i tempi canonici. Ripristino e nuova associazione non possono attestare la compatibilità sulla sola durata.

Prevedere mutazioni specifiche per correzioni dei tempi e mappe audio con sessione, CSRF, ETag/If-Match e controllo delle revisioni nella transazione. Aggiungere al salvataggio del pitch una precondizione di conferma legata al contesto e alle versioni dei video da invalidare. Pitch, eventuali note e invalidazione dei soli video coinvolti sono atomici; LRC e mappa audio restano validi. Non basta un booleano generico che autorizzi anche la cancellazione di un nuovo video comparso dopo la dialog.

Definire le API specifiche di stato, lettura, generazione, annullamento e download, senza inserire tutti i tempi di tutte le canzoni nel normale workspace. Includere LRC/dati canonici, correzioni confermate e mappe audio nei backup v2, validando hash e rimappando gli ID audio presenti al restore; non esportare bozze dell'editor. Accettare riferimenti storici all'originale assente e conservare le mappe delle basi incluse e verificate, senza richiedere byte che l'utente ha eliminato. Preservare backup precedenti e JSON v1 senza audio. I video sono cache rigenerabile, esclusa dal portabile con indicazione esplicita nell'interfaccia; gli snapshot amministrativi devono comunque gestire correttamente tutti i riferimenti ai file privati.

**Esito:** contratto e migrazioni verificati su DB/media temporanei; test di isolamento, rollback, Unicode, invalidazione e restore. La scelta di estendere il manifest v2 va verificata sui lettori attuali: un'app vecchia potrebbe ignorare i nuovi campi, non garantire la loro conservazione.

### 3. Worker di allineamento e capacità del componente

Integrare il motore dietro un worker dedicato, con input limitati e output canonico. Decodifica controllata, finestre con sovrapposizione se necessarie, ricomposizione senza parole duplicate e mantenimento degli offset della traccia completa. Un VAD pensato per il parlato non deve tagliare vocali lunghe o canto a basso volume; nessuna segmentazione basata soltanto sulle righe delle lyrics.

Estendere il catalogo firmato e la preparazione dei modelli nella GUI. Separare **modello MDX pronto** da **modello sincronizzazione pronto**: l'assenza di MDX non deve bloccare gli LRC. Nessun download automatico o rete nel worker; il supervisore mantiene i soli trasferimenti autorizzati.

Negoziare una capacità nuova, con nomi e versione da fissare nel contratto. I componenti vecchi continuano a generare basi e indicano l'aggiornamento richiesto per gli LRC. Preservare processo isolato, annullamento, timeout, budget RAM/disco/log e arresto effettivo dei figli. Non aggiungere un modello residente solo per risparmiare il caricamento prima di misurarne costo e impatto sull'isolamento.

**Esito:** test Python con fixture e prova reale distinta del nuovo motore; output riproducibile per struttura, annullamento e qualità insufficiente trattati esplicitamente. Nessun addestramento previsto.

### 4. Consegna autonoma, salvataggio immediato e notifiche

Estendere il flusso durevole esistente con tipi di lavoro e risultato espliciti. Il browser trasferisce audio e snapshot del testo; la presa in carico deve verificare entrambi gli hash. Dopo l'accettazione, il supervisore consegna direttamente al backend con delega limitata al lavoro, senza cookie, CSRF generali, DB o accesso alla directory media.

Il backend valida dimensioni, schema, testo/mappa, tempi disponibili finiti e nei limiti dell'audio, ordinamento e sovrapposizioni ammesse. Il validatore deve consentire lacune marcate esplicitamente, pause e, solo se supportati dal contratto, voci sovrapposte; non rendere artificialmente contigue tutte le parole. Applicare le soglie della sessione 1: un risultato parziale utilizzabile viene salvato automaticamente con stato parziale e punti da correggere; un risultato complessivamente inaffidabile fallisce conservando il precedente. In transazione ricontrolla proprietario/sessione, revisioni del testo e della sincronizzazione, riferimento audio e generazione corrente, poi conferma il documento, invalida il video precedente e registra un evento di notifica. Una correzione manuale concorrente rende superato il risultato automatico precedente.

La consegna deve avere ricevuta idempotente per job e hash: una risposta persa non produce duplicati e non permette un secondo commit con byte diversi. Riprendere soltanto la consegna di un risultato completo; non promettere ripresa dell'inferenza dopo chiusura del componente. Restore, logout e revoche conservano il comportamento di invalidazione delle deleghe.

Distinguere notifiche **salvato** dalle bozze MDX **da salvare**, con stato letto/archiviato e conservazione limitata. Per i parziali usare **Sincronizzazione parziale salvata: da correggere**, con apertura dell'editor e nessuna conferma di salvataggio aggiuntiva. Il polling backend esistente basta inizialmente: non serve introdurre WebSocket. Mostrare successo soltanto dopo il commit, anche se il frontend viene riaperto più tardi.

Gli avanzamenti non cambiano la revisione del workspace; il commit finale sì. Progettare recupero di metadati ed ETag con `WorkspaceSaver`, senza rimpiazzare form aperti né aggiornare ciecamente l'ETag nascondendo scritture di altre schede. La consegna delegata usa precondizioni specifiche del lavoro verificate in transazione, non un If-Match globale catturato minuti prima; le scritture browser conservano ETag/If-Match.

**Esito:** test backend/Python/client su consegna duplicata, crash, backend assente, ripresa, revoca, risultato superato e salvataggio mentre un editor è aperto.

### 5. Generazione nell'interfaccia e protezione delle modifiche

Aggiungere un percorso **Sincronizza testo** nel pannello Audio, con requisiti, avvio, avanzamento, annullamento, rigenerazione e accesso al risultato salvato. Il comando usa le lyrics confermate: se l'editor contiene modifiche non salvate, indicare quale testo verrà usato e richiederne prima il normale salvataggio. Non creare un'altra bozza da confermare alla fine.

Mostrare i risultati parziali con avviso e collegamento ai punti da correggere, conservando il testo integrale. Non presentare come sincronizzate parole prive di tempi; se è noto l'intervallo della riga, usare l'evidenziazione della riga. Una parte senza riferimenti temporali rimane consultabile nell'editor e non riceve tempi interpolati soltanto per completare l'animazione.

Prima di salvare un testo differente, mostrare **Salvando il nuovo testo eliminerai la sincronizzazione e gli eventuali video karaoke del brano in tutte le scalette**. **Annulla** conserva interamente l'input; **Salva ed elimina sincronizzazione** autorizza la singola mutazione. Se una generazione è in corso, avvisare anche che verrà annullata o resa superata. Nessun avviso per un salvataggio senza cambiamenti reali delle lyrics.

L'API deve richiedere un'esplicita precondizione di invalidazione quando esistono derivati o lavori dipendenti: la sola modale non protegge da vecchie schede o da un LRC apparso tra controllo e commit. Alla sincronizzazione Musixmatch confrontare prima il testo proposto, poi chiedere conferma della perdita quando serve, mantenendo l'atomicità di testo, metadati e cover. Errori o annullamento conservano i dati precedenti.

Nel pannello **Impostazioni nella scaletta**, al comando di salvataggio confrontare pitch richiesto e confermato. Se differiscono ed esiste un video del contesto, aprire una dialog che mostri scaletta, brano e cambio di semitoni: **Salvando il nuovo pitch verrà eliminato il video karaoke generato per questo brano in questa scaletta. Il testo sincronizzato sarà conservato.** Pulsanti **Annulla** e **Salva pitch ed elimina video**. Annullare mantiene il pitch salvato e il video; conserva la prova temporanea e gli input per poterli rivedere. Prove live, ritorno al pitch già salvato e modifiche alle sole note non attivano la cancellazione. Nessun ritiro di MP4 già scaricati.

**Esito:** flussi italiani completi, tastiera/focus, schermi stretti, errori e conflitti con input preservato; nessuna conferma aggiuntiva del risultato LRC.

### 6. Editor manuale della sincronizzazione

Realizzare un editor dedicato con righe espandibili nelle singole parole, tempi iniziali/finali modificabili, selezione e riproduzione del tratto. Offrire comandi per segnare inizio/fine alla posizione corrente, anticipare o ritardare parola/riga/selezione e correggere l'offset generale. Conservare pause e distanze interne quando si sposta una selezione; mostrare errori per limiti dell'audio, inversioni e sovrapposizioni non consentite senza spostare altre parole silenziosamente.

Visualizzare una timeline con zoom e, se sostenibile, forma d'onda da picchi precalcolati a risoluzione limitata. Misurare costo e memoria dei picchi e servirli in porzioni: non richiedere al browser di decodificare tutto l'audio in RAM. Trascinamento dei bordi e ancoraggi deve avere alternative equivalenti con campi numerici e tastiera. Usare il player persistente anche per loop e anteprime, con rilascio del loop all'uscita e gestione dei normali comandi play/seek.

Mantenere una bozza solo in memoria con **Annulla/ripeti**, **Ripristina ultima versione salvata**, **Salva correzioni** e avviso prima di uscire perdendo modifiche. Il testo delle parole è consultabile nell'editor dei tempi; modificarne il contenuto passa dall'editor lyrics e dal relativo avviso di invalidazione. Salvare i tempi non cambia le lyrics né richiede una nuova inferenza. Se esistono video dipendenti, avvisarne l'eliminazione prima del salvataggio manuale; tempi e invalidazione vengono confermati insieme.

Distinguere visibilmente **Tempi sull'originale** da **Adattamento della base**. I tempi canonici dell'originale aggiornano tutte le scalette che usano il brano; gli ancoraggi della base riguardano solo quella coppia di asset. La sessione successiva completa i controlli per questi ancoraggi. Non spostare i tempi dell'originale per compensare una base diversa. Le correzioni del ritardo del dispositivo restano separate da entrambe le modifiche.

Una rigenerazione deve avvisare all'avvio che, se riuscita, sostituirà anche le correzioni manuali e invaliderà i video; il commit automatico finale rimane senza conferma. Un fallimento conserva il documento corretto precedente. Su conflitti o lyrics cambiate da un'altra scheda, mantenere la bozza per consultazione/copia, bloccare il salvataggio incoerente e offrire ricaricamento esplicito.

**Esito:** correzioni per riga e parola salvate nel backend, anteprima immediata, annulla/ripeti, tastiera/mobile e backup/restore delle modifiche. Regressioni su generazione in corso, input conservato e invalidazione dei video.

### 7. Compatibilità delle basi e mappe temporali

Implementare il percorso descritto in **Originale e base con durate diverse**. Per le basi generate nuove, verificare campioni dello stem e timeline MP3 decodificata con segnali di riferimento; non usare la tolleranza backend di tre secondi come soglia karaoke. Per le basi esterne, aggiungere analisi limitata nel componente, trasferimenti/delega di sola lettura dei due asset necessari, stato recuperabile e cache; nessun accesso diretto a media/SQLite o nuovi privilegi generali.

Nell'editor permettere di scegliere punti musicali corrispondenti su originale e base, aggiungerli/spostarli/rimuoverli e riascoltare inizio, centro e fine dei tratti. Partire dal modello più semplice che spiega i punti: offset, trasformazione uniforme oppure mappa a tratti. Gli ancoraggi devono essere ordinati su entrambe le sorgenti e produrre una trasformazione invertibile negli intervalli coperti. Segnalare segmenti ambigui, fuori copertura o con deformazione eccessiva; le regioni tagliate non si risolvono interpolando attraverso il vuoto.

Salvare mappa, copertura e metodo di verifica come revisione distinta. Per le basi generate e controllate sulla stessa griglia la verifica può essere automatica; per gli ancoraggi manuali registrare la conferma dell'ascolto, che attesta la scelta dell'utente. Invalidare soltanto i video che usano quella base e la mappa precedente; la sincronizzazione dell'originale resta valida. Le analisi non devono sovrascrivere correzioni intervenute dopo l'avvio.

**Esito:** casi controllati di offset, coda diversa, drift uniforme, variazione locale, sezione mancante e ritornelli ambigui; nessuna dichiarazione di compatibilità basata sulla sola durata. Resta esplicito il limite su arrangiamenti o strutture diverse.

### 8. Modalità karaoke nella scaletta

Aggiungere **Karaoke** accanto a **Modalità palco**, come vista alternativa che sostituisce il foglio e ne conserva selezione, zoom e impaginazione per il ritorno. Tenere separati paginazione A4 e rendering temporale; stampa/PDF continuano a usare le lyrics normali.

Il componente mostra poche righe leggibili, parola corrente, righe successive e pause/intermezzi. Si sottoscrive allo stesso player persistente, esponendo play/pausa, seek, volume, pitch e selettore originale/base; non crea un secondo elemento audio né due sorgenti udibili. Usare il clock del media per ogni aggiornamento, con frame di animazione per la fluidità, senza accumulare timer per parola. Su seek, buffering, pausa, fine traccia e ritorno da scheda nascosta ricalcolare sempre lo stato.

Integrare timeline canonica e mappe della sessione 7. Il cambio trasferisce il tempo musicale comune usando le trasformazioni diretta/inversa, non sempre lo stesso secondo grezzo; senza corrispondenza mette in pausa e spiega il punto da scegliere. Mostrare stato di compatibilità e accesso all'editor per correggere tempi o adattamento della base. Nessuna analisi pesante nel ciclo di rendering.

Misurare anche la latenza del pitch AudioWorklet, affinché il testo segua ciò che si ascolta e non soltanto `currentTime`. Prevedere una piccola correzione della sincronizzazione, distinguendo offset del file da ritardo del dispositivo; quest'ultimo non deve essere incorporato nel video. Le correzioni salvate ai tempi o alla mappa invalidano i video interessati; la compensazione del dispositivo riguarda soltanto l'ascolto.

Conservare navigazione della scaletta, niente autoplay al cambio brano, Esc, focus, fullscreen facoltativo, contrasto e movimento ridotto. Evitare annunci screen reader per ogni parola. Senza base il karaoke con l'originale resta pienamente utilizzabile.

**Esito:** browser reale con fixture a tempi noti, seek/versioni/pitch, testi lunghi, pausa e intermezzi, desktop/mobile e nessuna regressione palco/A4/PDF. La prova musicale del risultato del modello resta separata.

### 9. Esportatore video nell'Audio Studio

Implementare un tipo di worker video: dati canonici più **base confermata e compatibile**, mappa temporale verificata, stile fissato e pitch scelto. Applicare la mappa ai tempi delle lyrics per la base scelta, convertire i tempi in ASS e renderizzare con FFmpeg/libass. L'effetto karaoke ASS supporta il riempimento progressivo; occorre tradurre anche pause tra parole, arrotondamenti e fine riga. Testo, nomi e markup ASS devono essere escapati; nessuna interpolazione in shell o opzioni arbitrarie. Font locali inclusi e autorizzati, senza dipendere da Google Fonts o dai font personali.

Profilo iniziale da misurare: MP4 H.264, `yuv420p`, 1280×720, 24 fps, sfondo uniforme, AAC 96–128 kbit/s, qualità variabile con CRF indicativamente 28 e preset da confrontare. Privilegiare testo leggibile e compatibilità; 480p può essere un profilo compatto successivo. Non promettere una dimensione fissa dal solo CRF. AV1/HEVC non sono la prima scelta se aumentano tempi o riducono compatibilità sui dispositivi di destinazione.

Condividere le regole di suddivisione e i tempi con la UI, fissando il layout video e provando differenze Canvas/DOM/libass, Unicode e righe troppo lunghe. Inserire crediti/attribuzione necessari. Il video usa la durata completa della base, comprese intro e coda, senza troncare l'audio all'ultima parola.

Il pitch del browser non arriva automaticamente al file: l'export dalla scaletta propone il pitch salvato, lo mostra chiaramente e lo applica offline senza cambiare durata. Misurare il filtro scelto, la sua disponibilità e le differenze rispetto al player; non usare una semplice variazione di sample rate che altera il tempo. Le lacune di sincronizzazione che impediscono la copertura richiesta sulla base vanno corrette e verificate nell'editor prima dell'export; un salvataggio parziale non dichiara automaticamente il risultato pronto per il video.

**Esito:** video riproducibile e sincronizzato, tempi/dimensioni/RAM misurati, annullamento e limiti reali. Verifica distinta della build FFmpeg, degli encoder/libass, dei font e dei relativi materiali di licenza.

### 10. Consegna, cache e interfaccia dei video

Collegare l'export al flusso durevole: snapshot della base e dei tempi, delega limitata, input/risultati a flusso, pin, staging e commit atomico dopo validazione. Negoziare una capacità video indipendente dalla presenza dei modelli. Il tipo video richiede limiti, MIME, validazione e quote propri: non allargare silenziosamente i limiti dell'audio né pubblicare la directory media.

La chiave della cache include proprietario/brano, versione dei tempi, hash/identità della base, revisione della mappa temporale, pitch, stile/renderizzatore e profilo. L'associazione del video include il contesto scaletta–brano; lo stesso brano può richiedere video diversi per due scalette con pitch diversi. Mettere a disposizione **Esporta video**, avanzamento, annullamento e **Scarica MP4**, con notifica dopo ricezione e commit. Non mostrare come attuale un risultato con dipendenze cambiate durante il rendering.

Collegare la dialog della sessione 5 al commit del pitch. Il backend ricontrolla in transazione quali video sono associati al contesto e se la conferma li copre ancora: se un nuovo video è arrivato nel frattempo, restituire conflitto e richiedere una conferma aggiornata, conservando l'input. La conferma salva pitch ed eventuali note e rimuove i riferimenti video interessati; errore o rollback conservano entrambi i valori precedenti. Una prova temporanea non invalida file. Un rendering iniziato con il vecchio pitch viene annullato o marcato superato e non può riassociare il suo risultato dopo il salvataggio.

Non eliminare i video delle altre scalette né l'LRC. Un eventuale file fisico condiviso dalla cache resta protetto se ancora referenziato altrove; per il contesto modificato il video risulta eliminato subito dopo il commit, mentre la cancellazione fisica segue pin e pulizia differita. Non riassociare automaticamente una vecchia variante quando il pitch viene successivamente riportato al valore precedente.

Raccomando una sola elaborazione pesante complessiva tra MDX, LRC e video per istanza, senza coda illimitata; la UI deve dirlo chiaramente. Definire quota privata video, massimo file/durata, spazio temporaneo, numero di varianti e politica di pulizia; mostrare il peso effettivo. Per la prima versione conservare solo un insieme limitato di varianti utili, non ogni esportazione storica.

**Esito:** export disponibile solo con base e sincronizzazione compatibili, download autenticato, recupero dopo reload, casi quota/disco pieno e cache invalidata correttamente.

### 11. Collaudo completo, pacchetto e documentazione

Eseguire `npm test`, `npm run build`, test Python con `python -m unittest discover -s tests -v` da `companion/audio` e `npm run test:extension`, dopo controllo di server/porte e interprete. Usare DB, media e profili temporanei; niente `.env`, workspace personale, vecchio LocalStorage o account di prova nel DB quotidiano. Aggiornare README, contratto audio, protocollo, architettura e decisioni soltanto per il comportamento effettivamente implementato.

Copertura indispensabile: testo o audio cambiati durante calcolo/consegna; modifica A→B→A; due schede; notifica mentre si modifica; doppio complete; esito di rete incerto; cancellazione brano/restore; revoca; consegna completa ripresa; modello assente; basi incompatibili; pause/cori/parole non allineate; cambio versione con pitch; invalidazione mentre un video viene letto o copiato per un backup. Aggiungere editor con annulla/ripeti, correzione manuale durante generazione, restore dei tempi corretti, mappe con punti incrociati o fuori durata, seek ai confini e audio senza corrispondenza. Verificare anche salvataggio/notifica di un risultato parziale, conservazione del precedente in caso di qualità insufficiente, rimozione dell'originale con karaoke/video su base verificata, pulizia effettiva dei suoi byte, backup/restore senza originale e video esclusi dal portabile, nuova registrazione marcata da verificare. Per il pitch verificare conferma/annullamento, valore invariato, prova senza salvataggio, note sole, video arrivato dopo apertura dialog, rendering vecchio in consegna, file cache condiviso e indipendenza delle altre scalette. Verificare salvataggio e messaggi dopo commit, senza scritture applicative parziali.

Separare quattro evidenze: fixture simulate per il protocollo, browser con tempi controllati, vero allineatore su musica autorizzata e vero FFmpeg sul pacchetto ricostruito. Provare l'eseguibile installato e l'aggiornamento preservando cache/dati. Firme e Windows pulito restano attività distinte da concordare se richieste, senza riclassificare come svolti i limiti attuali del companion.

**Esito:** integrazione completa e documentata, commit Conventional Commits senza push e limiti residui espliciti. Nessun hosting o distribuzione è compreso nel piano.

## Decisioni di prodotto confermate

Le scelte sotto sono state confermate dall'utente e guidano schema dati, API e interfaccia. I valori quantitativi dipendenti dal motore restano nella sezione successiva.

| Punto | Decisione |
| --- | --- |
| Precisione del karaoke | Tempi per parola, con evidenziazione della riga quando manca il dettaglio parola ma il suo intervallo è noto. LRC standard come export per riga. Sincronizzazione sillabica fuori dal primo rilascio. |
| Testo diverso dal canto | Conservare il testo salvato, segnalare parole o sezioni problematiche e consentire la correzione manuale. Non espandere ritornelli abbreviati, riscrivere le lyrics o inventare tempi per far coincidere registrazioni differenti. |
| Risultato incompleto | Salvare automaticamente i parziali utilizzabili, con notifica distinta e lacune esplicite da correggere. Fallire e conservare il precedente quando l'allineamento è complessivamente inaffidabile. Le soglie operative si misurano nella sessione 1. |
| Editor manuale | Correzioni per riga e parola, bozza annullabile, anteprima e salvataggio nel backend. Separare tempi canonici e adattamento della base; invalidare i video dipendenti al salvataggio. I risultati automatici precedenti non possono sovrascrivere le correzioni. |
| Rigenerazione dopo correzioni | Avvisare all'avvio che un successo sostituirà le correzioni manuali e invaliderà i video; conservare tutto fino al completamento riuscito. Nessuna conferma aggiuntiva dopo la generazione. |
| Differenze originale/base | Mappa per coppia di asset con offset, scala temporale o ancoraggi a tratti, verificata su più punti. Tagli di parti cantate e strutture differenti richiedono un adattamento esplicito o una base generata dallo stesso originale. L'algoritmo per suggerire i punti resta da misurare. |
| Rimozione dell'originale | Conservare sincronizzazione, correzioni e riferimenti storici senza mantenere i byte dell'allegato. Con una base e mappa verificate, karaoke ed export restano disponibili; senza audio conservare i tempi come dati non riproducibili. Interrompere i lavori ancora in corso su quell'originale. |
| Sostituzione dell'originale | Una registrazione differente parte da verificare rispetto alla timeline storica; richiede verifica o rigenerazione prima di applicarvi i tempi. Conservare nel frattempo il documento storico e l'uso delle basi già verificate. |
| Sostituzione della base | Conservare i tempi canonici, invalidare mappa e video della vecchia base. La nuova base non eredita la verifica o l'offset precedente. |
| Modifica testo e metadati | Avviso prima di salvare un testo diverso, poi invalidazione di sincronizzazione e video in transazione. Anche spazi o righe che cambiano la mappa rientrano nella modifica. Titolo/artista/crediti invalidano solo il video se incorporati; note e impaginazione della scaletta non cambiano l'LRC. |
| Pitch ed export | Conferma prima di salvare un pitch diverso se esiste un video del contesto. Conferma: salva pitch ed elimina quel video in transazione. Annulla: conserva pitch salvato e video. LRC e altre scalette restano indipendenti; una prova live non elimina file. |
| Backup portabili | Includere tempi, correzioni manuali e mappe confermate, anche con originale storico assente. Escludere i video come cache rigenerabile e dichiararlo nell'interfaccia. Snapshot amministrativi completi e backup portabili restano distinti. |
| Lingue iniziali | Italiano e inglese come obiettivo di supporto verificato del primo rilascio. Dichiarare altre lingue solo dopo prove dedicate; code-switching e voci simultanee non sono implicitamente coperti. |
| File già esportati | La cancellazione riguarda i derivati gestiti da VocalSheet. Download, backup già creati o copie esterne non possono essere ritirati o aggiornati dall'app. La rimozione fisica dei file privati resta differita e protetta da pin. |

## Verifiche tecniche della sessione 1

Queste voci richiedono misure prima di fissare il contratto tecnico definitivo. Ogni esito deve riportare ambiente, corpus, versione e limiti, distinguendo fixture da musica e motore reali.

| Verifica | Esito da registrare |
| --- | --- |
| Modello e checkpoint | Scegliere motore e pesi per italiano/inglese, verificando qualità sul canto, disponibilità, compatibilità CPU Windows, dipendenze e licenze. |
| Prestazioni e risorse | Misurare tempo totale, caricamento, inferenza, trasferimenti, RAM e spazio; scegliere budget e timeout senza promettere secondi fissi. |
| Qualità e risultati parziali | Definire soglie di copertura e scarto temporale per risultati utilizzabili, parziali e falliti. Un punteggio del modello non basta da solo a certificare la correttezza. |
| Durata massima | Stabilire il massimo supportato dopo le prove e verificare eventuale chunking; rispettare i limiti degli allegati. Non ereditare automaticamente i cinque minuti MDX e non troncare brani fuori limite. |
| Adattamento delle basi | Misurare affidabilità e costo del suggerimento automatico, inclusi falsi abbinamenti sui ritornelli e intervalli senza corrispondenza. La mappa correggibile a mano è già una scelta confermata. |
| Profilo video | Verificare FFmpeg/libass, encoder, font e pitch offline; misurare risoluzione, qualità, bitrate, dimensione e tempo prima di fissare il profilo e i limiti della cache. |

Pesi, dipendenze Torch/Transformers, caricamento e possibile estrazione vocale possono pesare più dell'allineamento. Il worker attuale non conserva uno stem vocale riutilizzabile: non considerarlo disponibile perché esiste la base MDX. Conservare attribuzione e verifiche dei diritti sui contenuti e sui componenti prima di eventuale condivisione/distribuzione. Il piano non prevede un caricamento automatico online.

## Browser oppure Audio Studio per il video

| Soluzione | Vantaggi | Costi e limiti per questo progetto |
| --- | --- | --- |
| Canvas + MediaRecorder | Prototipo rapido, riuso della grafica browser. | Nel percorso semplice registra durante la riproduzione e richiede tempo vicino alla durata; scheda attiva, clock, codec e salvataggio a flusso vanno verificati. |
| WebCodecs + worker | Controllo dei frame e possibile codifica accelerata senza riproduzione realtime. | Richiede demux/mux, gestione dell'audio, code limitate e verifica dei codec/browser. La sola API non produce un MP4 completo. È una possibile ottimizzazione futura, non un fallback gratuito. |
| FFmpeg nel componente Python | Elaborazione indipendente dalla scheda e profili di uscita controllati, coerenti con l'Audio Studio esistente. | Serve il componente avviato, una build con funzionalità verificate e trasferimento/storage del video. Il tempo reale va misurato; non è automaticamente più veloce su ogni PC. |

La scelta confermata è **FFmpeg nell'Audio Studio**. La sessione 1 verifica funzionalità del binario e profilo di uscita; non è prevista una seconda pipeline completa nel browser nel primo rilascio. Le alternative nella tabella documentano il confronto che ha portato alla scelta.

## Fonti tecniche e limiti della ricerca

Consultate il 26 ottobre 2026; documentano API e vincoli dei candidati, non benchmark già eseguiti in VocalSheet.

- [WhisperX: uso Python e limiti](https://github.com/m-bain/whisperX#python-usage-): allineamento separato, modelli per lingua, parole non rappresentabili e sovrapposizioni problematiche. [Implementazione dell'allineamento](https://github.com/m-bain/whisperX/blob/main/whisperx/alignment.py): segmenti, modelli e finestre da verificare sulla versione fissata.
- [Qwen3-ASR: uso diretto del ForcedAligner](https://github.com/QwenLM/Qwen3-ASR#forcedaligner-usage) e [scheda Qwen3-ForcedAligner-0.6B](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B): italiano incluso, input audio/testo e limite dichiarato di cinque minuti di parlato. Questo non certifica canto, CPU Windows o prestazioni del pacchetto VocalSheet.
- [SOFA](https://github.com/qiuqiao/SOFA): specializzato nel canto, ma richiede verifica dei modelli/dizionari per le lingue desiderate; non è una sostituzione già pronta da dare per acquisita.
- [stable-ts](https://github.com/jianfch/stable-ts): documenta l'allineamento da testo fornito, ma risulta archiviato e con sviluppo sospeso; non lo raccomando come nuova dipendenza principale senza una motivazione specifica.
- [Canvas captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream) e [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API): cattura realtime e codifica a basso livello; la gestione del contenitore resta un compito distinto.
- [FFmpeg, filtri ASS e subtitles](https://www.ffmpeg.org/ffmpeg-filters.html#ass) e [tag karaoke ASS di Aegisub](https://aegisub.org/docs/latest/ass_tags/#karaoke-effect): rendering con libass, durate in centesimi e riempimento progressivo da tradurre dai tempi canonici.
- [librosa, DTW su caratteristiche audio](https://librosa.org/doc/0.11.0/generated/librosa.sequence.dtw.html): supporta sequenze come chroma e vincoli al percorso. È un riferimento per il prototipo di confronto originale/base; non dimostra affidabilità su basi esterne, memoria limitata dell'intera pipeline o adattamento automatico delle sezioni mancanti.

Ordine consigliato: sessioni 1–8 per un primo traguardo con editor e karaoke utilizzabile con originale o base compatibile, collaudato con le verifiche pertinenti della sessione 11; sessioni 9–10 e collaudo video per completare l'esportazione e la conferma di eliminazione al cambio pitch. Le due nuove sessioni dedicate all'editor e alle mappe temporali portano il piano da nove a undici incrementi. Questa divisione consente di valutare la sincronizzazione prima di investire nella codifica dei video, senza togliere il video dal perimetro richiesto.
