# Piano per testi sincronizzati, modalità karaoke e video

**17 dicembre 2026 · Fasi 1–3 implementate.** Dalla scaletta si può cantare subito con la voce o con la base, completare i tempi online e crearli a mano. Per cantare con i dati salvati basta il server locale, anche senza Internet, Python o VocalSheet Audio. La prossima fase riguarda la valutazione degli allineatori. Nessun motore è approvato.

## Percorso di lavoro

| Fase | Cosa si potrà fare | Prova di completamento |
| --- | --- | --- |
| [1. Ricerca delle sincronizzazioni](#1-ricerca-delle-sincronizzazioni) | Confrontare in anteprima i tempi disponibili con il testo e l'audio scelti | Misure su 20–30 brani autorizzati e decisione per ciascun formato |
| [2. Salvataggio e recupero](#2-salvataggio-e-recupero) | Confermare i tempi una volta per tutte le scalette | Riapertura, modifiche concorrenti e ripristino senza perdita di dati |
| [3. Karaoke ed editor](#3-karaoke-ed-editor) | Cantare, creare e correggere i tempi a mano, usare una base compatibile | Un brano preparato online e uno preparato interamente a mano funzionano offline |
| [4. Generazione locale con AI](#4-generazione-locale-con-ai) | Proporre tempi quando mancano o sono inadeguati | Qualità misurata sul canto italiano e inglese prima di abilitare il salvataggio automatico |
| [5. Esportazione video](#5-esportazione-video) | Esportare un MP4 del brano con la base e il pitch della scaletta | File verificato sul pacchetto reale, download privato e invalidazione corretta |

Le prime tre fasi condividono un solo formato dei tempi e un solo player. Le fasi 4 e 5 aggiungono capacità indipendenti di VocalSheet Audio. Un video potrà usare anche tempi importati o manuali, senza richiedere un modello di allineamento. Ogni fase comprende il proprio collaudo e può richiedere più sessioni.

## Cosa vede chi canta

Dalla scaletta, il pulsante **Karaoke** a destra di **Solo lettura** apre la vista di canto. Se esiste già una sincronizzazione valida per l'audio scelto, si può iniziare subito. Altrimenti la vista propone due azioni.

- **Cerca sincronizzazione online** apre il confronto fra versioni. Si ascolta l'audio locale con il testo salvato, si controllano gli eventuali scarti e si sceglie **Salva sincronizzazione** oppure **Annulla**.
- **Crea o correggi manualmente** apre lo stesso editor sia su un brano privo di tempi sia su una sincronizzazione da rifinire. Funziona anche se i cataloghi sono irraggiungibili.

**Genera automaticamente con AI** si aggiungerà nella fase 4. **Esporta video** si aggiungerà nella fase 5. L'originale con voce basta per cantare. La base strumentale serve per il video e per chi desidera cantare senza voce guida. Senza audio riproducibile il testo rimane consultabile e i tempi salvati si conservano.

## 1. Ricerca delle sincronizzazioni

**Esito della [prova isolata su 27 brani](karaoke-fase1.md).** Su 108 ricerche LRCLIB ha fornito inizi di riga per 8 brani, senza fini né parole. Better Lyrics, QQ Music e KuGou hanno chiesto accesso su tutte le 81 ricerche. Un controllo tecnico separato ha confermato intervalli di riga e parola in TTML e QRC e soli inizi in KuGou. Nessuna versione del campione è pronta per il canto senza completamenti. Su Caruso lo scarto varia durante il brano. Restano da misurare la precisione delle parole online sulla stessa registrazione e il tempo effettivo di correzione.

**Aggiornamento LRCLIB.** La [sessione sui tempi di parola](karaoke-parole-lrclib.md) esamina anche `lyricsfile` su un campione diverso. Sono disponibili attacchi per 16 brani su 22 e intervalli espliciti di parola per uno. I dati della prima prova riguardavano il solo LRC.

**Confronto fra cataloghi.** La [Sessione 3 sulle parole](karaoke-cataloghi.md) aggiunge Unison e la ricerca per ID di Paxsenix. La disponibilità degli attacchi sullo stesso campione arriva a 22 brani su 22, con copertura parziale e versioni da verificare. YouLyPlus resta escluso per indisponibilità dei servizi.

**Decisione per le fasi 2 e 3.** Procedere anche da zero. Usare LRCLIB per proporre punti di ascolto. Offrire TTML e QRC come proposte da verificare quando disponibili, KuGou come ulteriore traccia per l'editor. Conservare estremità ignote e occorrenze ambigue. Nel confronto dei tempi online l’ascolto è facoltativo. Il [laboratorio](../tools/karaoke/probe.mjs) non introduce comandi nell'app, migrazioni o salvataggi.

### Cosa riusare

La [ricerca dei testi](architecture.md#ricerca-dei-testi) usa quattro fonti su due servizi HTTP. Il [pannello](../src/lyrics-search.js) gestisce scelta della fonte, annullamento, confronto e ripresa dell'ultima risposta. Il [risultato comune](../server/lyrics/common.mjs) contiene testo semplice. La richiesta esplicita dei tempi e il laboratorio condividono il [parser temporale](../server/lyrics/timing.mjs).

| Fonte | Punto di partenza | Cosa verificare nella risposta |
| --- | --- | --- |
| LRCLIB | [Client LRCLIB](../server/lyrics/lrclib.mjs) | Leggere `syncedLyrics` anche se esiste `plainLyrics`. Verificare inizi di riga, offset, ripetizioni e differenze fra le due trascrizioni. |
| Better Lyrics | [TTML](../server/lyrics/xml.mjs) | Verificare tempi di riga e di singoli frammenti. Un frammento può comprendere più parole o solo parte di una parola. |
| QQ Music | [QRC](../server/lyrics/timed-text.mjs) | Verificare inizio e durata di righe e unità di testo, spazi, accenti e corrispondenza con le parole. |
| KuGou | [LRC](../server/lyrics/timed-text.mjs) | Cercare gli inizi di riga e verificare separatamente gli eventuali marcatori interni. |

Mantenere invariato il comportamento di **Cerca testo** e di `POST /api/lyrics/search` per i client attuali. Prevedere un percorso esplicito per richiedere i tempi, riusando i [connettori](../server/lyrics/index.mjs), i parser e i controlli HTTP. Separare i dati temporali dalla conversione in testo semplice. Un errore nei tempi deve lasciare disponibile un testo altrimenti valido.

Una sola ricerca esplicita alla volta, anche su più servizi in parallelo, LRCLIB iniziale, annullamento e limiti per servizio. Better Lyrics, QQ Music e KuGou condividono il [secondo client](../server/lyrics/better-lyrics.mjs). Inviare solo i metadati necessari o l’ID ammesso per LRCLIB o Paxsenix. Audio, testo personale e crediti restano locali. Nessuna ricerca all'apertura del brano, chiave esterna, sessione di terzi o cache permanente delle risposte. Conservare limiti XML, dimensioni, timeout, validazione e rendering sicuro.

### Dal risultato all'anteprima

1. Partire dal testo **già salvato**. Se ci sono modifiche in bozza, conservarle e chiarire a quale versione si riferisce l'anteprima. Per usare il nuovo testo occorre prima salvarlo nell'editor del brano.
2. Confrontare localmente una copia normalizzata dei testi. Mantenere la corrispondenza con righe, caratteri e singole occorrenze originali. Considerare accenti, apostrofi, numeri, spazi, strofe vuote e intestazioni. Non espandere ritornelli abbreviati o spostare tempi fra ripetizioni ambigue.
3. Mostrare cosa è disponibile per ciascuna versione e dove ci sono lacune. Un tempo di inizio permette di raggiungere una riga. Per evidenziarla durante il canto serve anche una fine attendibile. Non usare l'inizio della riga successiva come fine certa durante una pausa e non distribuire la durata in parti uguali fra le parole.
4. Far ascoltare l'inizio, un punto centrale e il finale sulla registrazione effettiva. Includere ritornelli ripetuti e riprese dopo pause. Titolo, durata, album e ID aiutano la scelta, ma non provano che sia la stessa esecuzione. Una versione live con una strofa in meno deve far emergere il tratto senza corrispondenza.

La scelta riguarda solo i tempi. Il testo, le attribuzioni, `lyricsOrigin`, le associazioni audio e le correzioni precedenti rimangono intatti durante ricerca, ascolto e annullamento. Un ID LRCLIB già presente può aiutare a ritrovare una versione su richiesta. Il testo potrebbe essere stato modificato dopo l'importazione, quindi va sempre confrontato. Anche un brano scritto a mano può ricevere tempi da una fonte online. Se si desidera cambiare le parole, usare il normale flusso **Modifica → Cerca testo**.

### Prova su 20–30 brani

Usare registrazioni autorizzate fuori dal repository, in italiano e inglese. Includere versioni studio e live, intro lunghe, pause, ripetizioni, canto rapido, un testo modificato e almeno un abbinamento volutamente errato. Nel [collaudo della ricerca](piano-ricerca-testi.md#sessione-3--ricerca-online-confronto-e-salvataggio) le 18 anteprime pertinenti su 36 richieste riguardavano il testo di nove brani. Quel dato non misura la disponibilità di tempi.

- **Disponibilità.** Per fonte distinguere assenza di risultati, richiesta di chiave, errore di rete, formato illeggibile, solo testo, soli inizi, intervalli di riga e intervalli di parola. Contare anche i brani distinti coperti dall'insieme delle fonti e quelli aggiunti rispetto a LRCLIB.
- **Precisione.** Confrontare punti annotati a mano sulla stessa registrazione. Riportare numero di riferimenti, copertura, scarto mediano e 95° percentile di inizi e fini, con lacune e abbinamenti errati separati. Dove manca il riferimento, dichiarare la precisione non misurata.
- **Utilità.** Per ogni brano annotare se è pronto, richiede solo uno spostamento globale, richiede correzioni locali o va preparato a mano. Misurare il tempo di correzione rispetto alla marcatura manuale su un sottoinsieme comune.

**Uscita dalla fase.** Documentare quali formati usare subito, quali proporre solo come traccia per l'editor e quali escludere. Separare i test con risposte simulate dalle misure reali. Se nessuna fonte dà tempi utilizzabili, procedere con il percorso manuale delle fasi 2 e 3. Una prova simulata non chiude la verifica dei cataloghi.

## 2. Salvataggio e recupero

**Implementata il 17 dicembre 2026.** Il [contratto della fase 2](karaoke-fase2.md) descrive schema 010, API, conferme, mappe, LRC e ripristino. **Modifica brano → Sincronizzazione** usa il testo salvato e l’unico player. Tempi manuali e mappe sono già gestibili tramite API. I controlli interattivi per crearli e correggerli appartengono alla fase 3. Il collaudo usa fixture locali e lascia invariate le conclusioni musicali della fase 1.

**Un documento temporale per proprietario e brano condiviso.** I tempi possono provenire da una versione online, dall'editor o in futuro dall'AI. La provenienza dei tempi è distinta da quella del testo e degli audio. Mantenere il [contratto del brano](architecture.md#contratto-del-brano) e le [decisioni D24–D27](decisions.md#d24--ricerca-dei-testi-separata-dal-salvataggio). Non aggiungere marcatori alle lyrics o campi a `lyricsOrigin`.

Usare una nuova migrazione SQLite numerata. Conservare versione del formato, revisione e impronta del testo esatto, revisione dei tempi, riferimento storico dell'originale con hash e durata, provenienza e correzioni confermate. Identificare righe e parole per occorrenza. Esprimere i tempi in millisecondi interi e rappresentare esplicitamente le estremità ignote. Validare dimensioni, limiti dell'audio, ordine e sovrapposizioni. Tenere separata la mappa di ciascuna base con i due hash, ancoraggi, copertura, metodo di verifica e revisione.

Il workspace espone lo stato sintetico. Caricare il dettaglio del solo brano richiesto. Usare operazioni specifiche con proprietario da sessione, origine, CSRF, `ETag` e `If-Match`. Verificare dipendenze e revisioni in transazione anche se il testo è cambiato da A a B e poi di nuovo ad A. In caso di conflitto conservare l'input e offrire il confronto con la versione salvata. Mostrare il successo solo dopo il commit.

### Quando conservare o invalidare i dati

| Operazione | Effetto dopo la conferma |
| --- | --- |
| Importare o correggere i tempi | Salvare esplicitamente una nuova revisione. Conservare le parole e invalidare i video dipendenti. Avvisare prima di sostituire correzioni esistenti. |
| Cambiare il testo, compresi spazi o righe che modificano i riferimenti | Avvisare che si perderanno sincronizzazione e video in tutte le scalette. **Annulla** conserva la bozza. **Salva ed elimina sincronizzazione** lega la conferma alle revisioni viste. Testo, metadati, cover e invalidazione si salvano insieme. |
| Cambiare solo titolo, artista o crediti | Conservare i tempi. Invalidare solo i video che incorporano i dati modificati. Note e impaginazione non cambiano la sincronizzazione. |
| Rimuovere l'originale | Conservare tempi, correzioni, riferimento storico, mappe e video validi. Lasciare liberi i byte per la pulizia differita. Si può continuare a cantare sulla base con i tempi diretti o con l’adattamento verificato. |
| Collegare un originale diverso | Segnarlo **Da verificare**. Conservare il documento storico e le basi già verificate fino a verifica o rigenerazione riuscita. |
| Sostituire la base o correggerne la mappa | Invalidare i video che dipendono dalla vecchia versione. Una nuova base usa subito i tempi dell’originale nel karaoke. |
| Provare un pitch o cambiare solo le note | Conservare tempi e video. Il salvataggio di un pitch diverso con video presente segue la [fase 5](#5-esportazione-video). |

Controllare le stesse regole in tutti i percorsi di scrittura, inclusi eliminazione del brano e ripristino. Una modifica alle dipendenze deve annullare o rendere superati i lavori in corso. Una conferma precedente non autorizza la perdita di un risultato arrivato dopo l'apertura della finestra.

### Backup e LRC

Includere documento, correzioni e mappe confermate nel [backup portabile v2](audio.md#contratto-del-backup-versione-2). Verificare il budget del manifest, gli hash, la rimappatura dei riferimenti al ripristino e la compatibilità dei lettori prima di fissare l'estensione. Conservare l'importazione dei precedenti archivi e del JSON v1 senza audio. Un originale storico assente non deve impedire il ripristino della base verificata. Escludere bozze, lavori e video rigenerabili, dichiarandolo nell'interfaccia. Gestire separatamente gli snapshot amministrativi completi.

Derivare l'LRC UTF-8 per riga dal documento salvato. L’LRC originale vale anche per la base con i tempi diretti. Con una mappa verificata offrire l’esportazione separata della base. Documentare gli arrotondamenti e segnalare l'export parziale se mancano inizi attendibili. Il documento strutturato conserva anche fini, pause e parole che l'LRC standard non rappresenta.

**Uscita dalla fase.** Verificare su DB e media temporanei due proprietari, un brano condiviso fra scalette, due schede concorrenti, Unicode, annullamento, errore a metà scrittura e ripristino con e senza originale. Controllare che ricerca, modifica e stampa del solo testo continuino a funzionare anche senza tempi.

## 3. Karaoke ed editor

**Primo traguardo utilizzabile, 17 dicembre 2026.** La [guida della fase 3](karaoke-fase3.md) descrive i comandi e il collaudo in Chromium con due brani sintetici, una risposta LRCLIB simulata e una base verificata recuperata da backup senza originale. Le prove tecniche non misurano il tempo di preparazione umana o la precisione musicale sulle registrazioni dei cataloghi.

### Cantare dalla scaletta

La vista **Karaoke** sostituisce temporaneamente il foglio e conserva selezione, zoom e impaginazione per il ritorno. Mostrare poche righe leggibili, la parola corrente quando ha tempi attendibili, la riga quando è noto solo il suo intervallo e le righe successive. Durante pause, intermezzi o tratti scoperti sospendere l'evidenziazione. Lasciare il testo integrale consultabile. La sincronizzazione sillabica resta fuori dal primo rilascio.

Usare l'[unico player](../src/audio-player.js) per play, pausa, posizione, volume, pitch e scelta **Con voce / Base**. A ogni fotogramma leggere la posizione del media. Ricalcolare lo stato dopo spostamento, buffering, ritorno dalla scheda nascosta e fine traccia. Misurare la latenza del pitch AudioWorklet. La compensazione del dispositivo vale solo per l'ascolto e resta separata dai tempi del file e dall'export.

Conservare navigazione della scaletta, uscita con Esc, focus, contrasto e movimento ridotto. Evitare annunci del lettore di schermo a ogni parola e avvii automatici al cambio brano. Modalità palco, paginazione A4, stampa e PDF continuano a usare il testo normale.

### Preparare un brano anche senza cataloghi

1. Aprire **Crea o correggi manualmente** con l'originale e il testo salvato. Se mancano tempi, mostrare il testo senza marcatori. Se ci sono tempi parziali, mostrare subito i punti da completare.
2. Durante l'ascolto, usare **Spazio** per segnare l'inizio della riga e **Segna fine** per chiuderla, anche prima di una pausa lunga. Riservare la scorciatoia alla modalità di marcatura attiva, senza intercettare la digitazione o i normali controlli. Offrire pulsanti equivalenti su mobile.
3. Riascoltare una sezione in ciclo, espandere una riga e correggere inizio e fine di righe o parole. Consentire di anticipare o ritardare tutto il brano o una selezione conservando pause e distanze interne. Segnalare inversioni, sovrapposizioni e tempi fuori durata senza spostare altre parole in silenzio.
4. Tenere la bozza in memoria con **Annulla**, **Ripeti**, **Ripristina ultima versione salvata** e **Salva correzioni**. Avvisare prima di uscire con modifiche pendenti. Chiudendo l'editor, rilasciare la ripetizione del tratto. Per cambiare le parole si torna all'editor del testo.

Bastano ascolto, marcatori e campi numerici accessibili. Rinviare la forma d'onda avanzata con zoom e trascinamento. Un'eventuale implementazione successiva dovrà limitare il consumo di memoria e mantenere alternative da tastiera.

### Adattare una base senza spostare il testo dell'originale

Tutte le basi seguono automaticamente i tempi dell’originale. **Regola sincronizzazione base** permette di aggiungere, spostare e rimuovere coppie di punti musicali corrispondenti e riascoltare il risultato. L’utente può attivare l’adattamento dopo l’ascolto o conservare la proposta senza applicarla. **Ripristina sincronizzazione originale** elimina le regolazioni salvate.

| Differenza osservata | Correzione da provare |
| --- | --- |
| Solo silenzio o coda finale | Lasciare invariati i tempi e controllare che l'ultima frase sia completa. |
| Inizio spostato | Verificare lo stesso offset in più punti. Se la base anticipa di 2 secondi, una parola a 30 secondi dell'originale cade a 28 sulla base. |
| Velocità diversa ma costante | Ricavare scala e offset da due punti musicali e verificarli su almeno un terzo. |
| Variazioni locali nello stesso ordine | Usare ancoraggi crescenti su entrambe le tracce e una mappa a tratti invertibile solo negli intervalli coperti. |
| Strofa tagliata o ritornello aggiunto | Lasciare scoperta la sezione ambigua. Richiedere un adattamento esplicito o una base diversa. |

Usare la stessa posizione in millisecondi per basi caricate e generate con MDX. Evitare di ricavare il rapporto di velocità dalle durate totali o di deformare l’audio.

Durante il cambio versione conservare pausa o riproduzione. Solo con una mappa verificata convertire la posizione e, nelle lacune, mettere in pausa e proporre un punto valido. Una base dichiarata incompatibile resta disponibile per il solo ascolto. Se è stato rimosso l’originale, la base continua a usare i tempi salvati con l’eventuale adattamento.

**Primo traguardo utilizzabile.** In un browser reale preparare un brano da una risposta con tempi e un altro da zero. Se i cataloghi non sono disponibili, usare una risposta simulata e dichiararlo. Riaprire entrambi con il solo server locale attivo, correggere e recuperare i tempi da backup. Provare cambio versione, pause, ripetizioni, spostamenti ai confini, pitch, conflitti, tastiera e schermi stretti. Rimuovere l'originale su una copia di prova e verificare che una base già confermata resti utilizzabile anche dopo il ripristino. Verificare il ritorno al foglio, palco, A4 a una e due colonne, stampa con intervalli e PDF.

## 4. Generazione locale con AI

Questa fase riprende la **sessione 1 del piano di ottobre**, rimasta incompleta. Le [prime prove](../companion/audio/karaoke-session1.md) e il [seguito su musica moderna](../companion/audio/karaoke-session1-followup.md) restano evidenze sperimentali. Nei due controlli inglesi CTC ha assegnato tempi a tutte e dieci le parole estranee in ciascun caso. Qwen ne ha temporizzate tre in un caso e ha fallito l'allocazione nell'altro. Per i due brani italiani è stata confermata la corrispondenza fra testo e audio, ma mancano confini di parola indipendenti. **Nessun allineatore è approvato.**

### Prima della scelta del motore

- Riprendere il [protocollo di valutazione](../companion/audio/karaoke-evaluation.md). Usare l'originale con voce e il testo confermato, senza imporre separazione MDX o una nuova trascrizione. Confrontare i percorsi CTC/wav2vec2 e Qwen già esplorati, incluse le finestre necessarie per un testo integrale.
- Completare riferimenti italiani verificati sulla stessa registrazione, con incertezza d'ascolto. Misurare italiano e inglese, parole mancanti, intro, cori, ripetizioni e testo errato. Distinguere copertura, precisione e falsi abbinamenti. Verificare su brani separati la capacità di riconoscere errori senza disporre delle annotazioni durante l'uso.
- Fissare con le prove le soglie per risultati completi, parziali utilizzabili e falliti. Misurare su CPU Windows avvio a freddo e ripetizioni, RAM, disco, pesi, durata massima e trasferimenti. Verificare licenze, checkpoint, dipendenze e limiti di segmentazione. Evitare di ereditare i limiti MDX o di troncare i brani.

Se la qualità resta insufficiente, documentare i casi falliti e lasciare disattivata la generazione. Il karaoke delle prime tre fasi e il lavoro sul video possono proseguire.

### Se le prove consentono l'integrazione

Aggiungere un worker isolato con capacità distinta da MDX, catalogo firmato, installazione esplicita, limiti di risorse, annullamento e arresto dei processi figli. Nessuna rete nel worker o download implicito. Conservare il testo originale e la corrispondenza dei caratteri dopo la normalizzazione. Controllare le sovrapposizioni fra finestre, le vocali lunghe e i passaggi cantati a basso volume.

Riutilizzare i [lavori backend](../server/audio-jobs.mjs), il [controller](../src/audio-jobs-client.js) e il [supervisore](../companion/audio/vocalsheet_audio/delivery.py). Verificare gli hash di audio e testo alla presa in carico. Dopo l'accettazione, consegna autonoma con delega limitata al lavoro e ricevuta idempotente per lavoro e hash. Riprendere la consegna di un risultato completo, senza promettere la ripresa del calcolo interrotto. Nessun accesso diretto del componente a SQLite o alla directory media.

Avvisare **prima** di rigenerare se il successo sostituirà correzioni o video. Il backend ricontrolla in transazione proprietario, sessione, identificativo del lavoro corrente, audio, revisioni di testo e tempi e qualità del risultato. Un risultato superato o fallito lascia intatto il precedente. Un successo salva automaticamente e registra una notifica persistente, **Sincronizzazione pronta e salvata** oppure **Sincronizzazione parziale salvata: da correggere**. Il parziale mostra le lacune e apre l'editor. Distinguere queste notifiche dalle bozze MDX ancora da salvare.

Solo il commit finale aggiorna la revisione del workspace. La consegna delegata verifica le dipendenze specifiche del lavoro. Il browser mantiene `ETag` e `If-Match` e riconcilia gli aggiornamenti con [WorkspaceSaver](../src/api-client.js) senza perdere bozze o nascondere scritture concorrenti.

In questa fase si può valutare separatamente il suggerimento automatico degli ancoraggi delle basi. Misurare offset, padding MP3, variazioni di velocità e tagli con segnali noti e ascolto. Limitare costo e memoria dell'analisi audio–audio. Riutilizzare i risultati per coppia di hash e versione dell'algoritmo. Un'analisi tardiva non può sovrascrivere una correzione manuale.

**Uscita dalla fase.** Separare le prove del protocollo con dati simulati da quelle dell'allineatore reale. Verificare modello assente, errore di qualità, correzione durante il calcolo, doppia consegna, risposta persa, browser chiuso, servizio temporaneamente assente, ripristino, logout e revoca.

## 5. Esportazione video

**Esporta video** avvia su richiesta un lavoro per il singolo brano della scaletta. Servono una base confermata, una mappa verificata e tempi che coprano le frasi da mostrare. Evidenziare le lacune da correggere prima dell'export. Una base già verificata rimane utilizzabile anche dopo la rimozione dell'originale. Salvare i tempi non avvia un rendering.

- **Produzione.** Usare FFmpeg/libass nel componente Python con capacità indipendente dai modelli. Applicare la stessa mappa del player, tradurre i tempi in ASS preservando intervalli, pause e arrotondamenti. Gestire in sicurezza testo, Unicode, nomi, markup e font locali autorizzati. Niente shell o argomenti arbitrari. Includere le attribuzioni dovute e tutta la durata della base, comprese intro e coda.
- **Profilo da misurare.** Provare MP4 H.264, `yuv420p`, 1280×720 a 24 fps, AAC 96–128 kbit/s e CRF iniziale 28. Applicare il pitch salvato senza alterare la durata. Verificare latenza, resa, leggibilità, sincronizzazione, dimensioni, encoder e licenze nel binario effettivo. Il prototipo di ottobre non certifica il pacchetto finale.
- **Consegna.** Riutilizzare il [protocollo del componente](../companion/audio/protocol.md) con delega limitata, trasferimento a flusso, pin, staging, validazione, commit atomico e download autenticato. Prevedere avanzamento, annullamento, recupero dopo riapertura e **Scarica MP4**. Definire limiti, quota e pulizia propri dei video. Mantenere una sola elaborazione pesante alla volta per istanza.
- **Dipendenze.** Associare il video al proprietario e al brano nella scaletta. Identificare la variante con revisione dei tempi, hash della base, revisione della mappa, pitch, metadati incorporati, stile, renderizzatore e profilo. Rifiutare consegne superate. Limitare le varianti conservate e proteggere i file ancora referenziati, letti o copiati.

### Conferma al cambio di pitch

In **Impostazioni nella scaletta**, se cambia il pitch salvato ed esiste un video di quel contesto, mostrare brano, scaletta, variazione in semitoni e conseguenza. **Annulla** conserva pitch salvato, video, prova temporanea e input. **Salva pitch ed elimina video** salva pitch ed eventuali note insieme alla rimozione dell'associazione video in un'unica transazione.

Il server verifica che la conferma copra ancora gli stessi video. Se nel frattempo ne è arrivato uno nuovo, richiedere una conferma aggiornata. Conservare tempi, mappe e altre scalette. Nessuna eliminazione per prova temporanea, valore invariato o sole note. Tornare al pitch precedente non riassocia automaticamente un vecchio file. I download esterni restano fuori dal controllo dell'app.

**Uscita dalla fase.** Verificare con FFmpeg reale il file riprodotto e il pacchetto ricostruito. Provare due scalette con pitch diversi, annullamento, video arrivato a finestra aperta, consegna tardiva, file condiviso, spazio esaurito, pulizia differita e ripristino senza video. Separare le prove del pacchetto dalle verifiche di firma e installazione su Windows pulito.

## Verifiche e consegna per ogni fase

Seguire [AGENTS.md](../AGENTS.md) e, per il componente, le [istruzioni audio](../companion/audio/AGENTS.md). Usare SQLite, media, account e profili browser temporanei, con sorgenti isolati dall'ambiente personale e porte controllate su loopback. Non usare la libreria personale come corpus. Mantenere fuori da Git opere, registrazioni, pesi e risposte dei servizi.

Per codice applicativo eseguire `npm test` e `npm run build`. Per ricerca, interfaccia e riproduzione aggiungere `npm run test:browser`. Per modifiche al componente eseguire `python -m unittest discover -s tests -v` da `companion/audio`. Distinguere fixture, cataloghi reali, ascolto con riferimenti, inferenza e rendering effettivi. Per la sola documentazione verificare link, percorsi e comandi. Aggiornare le guide d'uso e i contratti quando il comportamento è implementato.

Alla fine di ogni sessione di implementazione riportare risultato, verifiche, limiti e commit locale Conventional Commits senza push. Fornire un **prompt pronto da copiare** per riprendere la fase incompleta o avviare la successiva. Includere numero, obiettivo, criterio di uscita, piano e istruzioni pertinenti, stato e commit, file e contratti, vincoli sui dati, attività residue, comandi e prove da distinguere. Chiedere di partire da `git status --short`, leggere i diff, verificare il lavoro, creare il commit e proseguire la consegna. A piano concluso riportare il risultato finale e i limiti residui.

## Riferimenti tecnici della ricerca di ottobre

I collegamenti seguenti documentano i percorsi esaminati il 26 ottobre 2026. Prima di scegliere un motore o un pacchetto verificarne di nuovo versioni, disponibilità e licenze.

- [WhisperX](https://github.com/m-bain/whisperX#python-usage-) e [implementazione dell'allineamento](https://github.com/m-bain/whisperX/blob/main/whisperx/alignment.py) per segmenti, finestre e modelli per lingua.
- [Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR#forcedaligner-usage) e [scheda dell'allineatore](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B) per il percorso audio più testo. Le misure sul parlato non certificano la resa sul canto.
- [SOFA](https://github.com/qiuqiao/SOFA) e [stable-ts](https://github.com/jianfch/stable-ts) fra le alternative esaminate. Restano da verificare modelli, dizionari e manutenzione prima di un eventuale uso.
- [Canvas captureStream](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream) e [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API) per il confronto storico con il rendering nel browser. Il piano prevede un solo esportatore nel componente audio.
- [Filtri FFmpeg](https://www.ffmpeg.org/ffmpeg-filters.html#ass) e [tag karaoke ASS](https://aegisub.org/docs/latest/ass_tags/#karaoke-effect) per rendering e durate in centesimi di secondo.
- [DTW con librosa](https://librosa.org/doc/0.11.0/generated/librosa.sequence.dtw.html) per gli esperimenti sulle basi. I vincoli sul percorso non garantiscono da soli una corrispondenza affidabile o un limite di memoria.
