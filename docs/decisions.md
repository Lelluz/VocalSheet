# Decisioni di progetto

Questo registro raccoglie i vincoli espliciti di sviluppo locale e le scelte osservabili nel codice. Le motivazioni tecniche sintetizzano l'implementazione e il README. Non attestano approvazioni storiche ulteriori.

Quando una richiesta cambia una di queste scelte, aggiorna la voce interessata con comportamento, motivazione, conseguenze e verifiche della nuova implementazione. Non trasformare dettagli temporanei in vincoli permanenti.

## D01 — Esecuzione locale

**Stato:** vincolo esplicito del progetto.

Il checkout si sviluppa con npm e server Node/Vite locali. Non registrare, sincronizzare, caricare, pubblicare o distribuire su ChatGPT Sites o altri servizi senza una richiesta esplicita dell'utente. Sviluppo, preview e server di produzione sono vincolati a `127.0.0.1` per impostazione predefinita.

Le porte Vite sono fisse per evitare cambi di origine e apparente perdita dei dati. `PORT` configura il server Node. L'esecuzione locale non significa assenza di rete: i cataloghi di testi e audio e Google Fonts possono richiederla.

**Riferimenti:** [AGENTS.md](../AGENTS.md), [package.json](../package.json), [server/index.mjs](../server/index.mjs).

## D02 — Database locale, account privati e nuovi backup

**Stato:** implementata con il [piano database](piano-database-utenti.md).

SQLite su disco locale, SQL parametrizzato e migrazioni numerate sostituiscono LocalStorage. Il passaggio parte da zero per richiesta esplicita: lo storage precedente non viene letto, modificato o cancellato, e i vecchi backup sono rifiutati. Il backup `vocalsheet-database-backup` versione 2 è un archivio `.vsb` a flusso, con cover base64 e audio binari con hash. Limite manifest 100 MiB verificato prima di ogni commit, audio entro quota dedicata. Resta importabile il JSON versione 1 senza audio. Gli snapshot completi usano l’API SQLite e una directory `.media` adiacente per gli audio, fuori dal repository; un DB con riferimenti audio copiato da solo è parziale. Vedi [contratto audio e backup](audio.md).

I contenuti sono privati per ID utente derivato dalla sessione; chiavi esterne composte impediscono riferimenti incrociati. L’admin gestisce account ma non impersona utenti né consulta librerie altrui. L’isolamento applicativo non cifra il file contro il proprietario della macchina. Il DB non è un asset statico: vietato in public/dist, download Vite bloccato anche via @fs.

**Riferimenti:** [db.mjs](../server/db.mjs), [migrations](../server/migrations/001-initial.sql), [backups.mjs](../server/backups.mjs), [database.test.mjs](../tests/database.test.mjs).

## D03 — Workspace vuoto e brani condivisi

**Stato:** implementata.

Ogni account nasce con libreria/scalette vuote e impostazioni predefinite. Non esiste più pulizia degli esempi all’avvio. Una scaletta contiene riferimenti ordinati ai brani dello stesso account: le modifiche al brano si riflettono in tutte le scalette che lo usano. Eliminare dalla libreria elimina i riferimenti; rimuovere dalla scaletta conserva il brano. Ordine, unicità e selezioni valide vengono conservati in transazione. Gli ID dei brani possono coincidere fra account indipendenti.

**Riferimenti:** [data.js](../src/data.js), [model.js](../src/model.js), [app-api.mjs](../server/app-api.mjs).

Il **+** sui brani della libreria richiede la scelta esplicita di una o più scalette, senza usare implicitamente quella attiva né preselezionarla. Le destinazioni che contengono già il brano sono indicate e disabilitate: la conferma aggiunge solo riferimenti mancanti, in coda, senza rimuovere quelli esistenti o cambiare vista. Annullamento e apertura non scrivono dati. I test browser verificano scelta multipla, duplicati, persistenza, conflitti, tastiera e schermi stretti con DB temporanei.

## D04 e D05 — Collegamento browser e proxy ritirati

Le decisioni D24–D27 sostituiscono i due percorsi storici. La ricerca passa solo dalla rotta autenticata di VocalSheet. Non richiede installazioni nel browser, schede dedicate o accessi esterni. Le API diagnostiche e di sincronizzazione e il pacchetto da scaricare sono stati rimossi.

## D06 — JavaScript vanilla e CSS personalizzato

**Stato:** implementata.

L'app usa moduli ESM, Vite, Lucide e jsPDF. L'interfaccia è resa con HTML e azioni delegate; la logica indipendente dal DOM è separata in moduli dedicati. Il CSS personalizzato gestisce stile, responsive e stampa precisa senza Tailwind.

Il tema dell’interfaccia può seguire il sistema oppure essere chiaro/scuro. La preferenza è privata per account in `user_settings`, inclusa nel backup come campo opzionale `settings.theme`, senza usare LocalStorage. I backup versione 1 precedenti restano validi e assumono il tema di sistema; i nuovi backup con tema richiedono l’app aggiornata. La pagina di accesso segue il dispositivo. Il foglio A4 resta bianco su schermo e in stampa/PDF, così la scelta estetica dell’interfaccia non cambia l’output. Verifica: compatibilità dei backup e persistenza, cambio tema da tastiera/mobile e colori del foglio in browser.

Lo stile dell’interfaccia usa Manrope, angoli contenuti e una palette calda sabbia/bronzo. Il tema scuro impiega fondi quasi neri e superfici distinte con bordi e ombre; i comandi principali hanno gradienti con testo scuro su sabbia nel tema scuro e testo chiaro su bronzo nel tema chiaro. I token condivisi risiedono in `src/theme.css` e si applicano solo su schermo, senza cambiare font e geometria dei fogli. Le verifiche browser controllano anche il contrasto di titoli, metadati e testo sui due estremi del gradiente dei pulsanti.

Le viste su schermo restano entro la viewport e affidano lo scorrimento alle aree interne, così liste lunghe e documenti non spostano navigazione e comandi. La scaletta usa due pannelli indipendenti, impilati su mobile; Solo lettura e palco dedicano lo spazio al documento. Libreria, elenco scalette, amministrazione, accesso, modali e pannello audio seguono lo stesso criterio. Il player riduce lo spazio disponibile; la posizione di scorrimento è temporanea e conservata nei rendering della stessa vista. Il documento mantiene zoom e trascinamento, con scorrimento nativo sullo sfondo o nella sua area da tastiera. Le regole di contenimento sono solo `@media screen`, senza cambiare A4, stampa o PDF. [Regressioni browser](../tests/browser/viewport-scroll.spec.mjs) con molti contenuti, tastiera e finestre strette/basse.

Mantieni queste convenzioni negli interventi ordinari. Una migrazione a framework, TypeScript o altra libreria grafica costituisce un cambiamento di architettura da motivare rispetto al compito, non una preparazione necessaria per lavorare con agenti.

**Riferimenti:** [package.json](../package.json), [src/main.js](../src/main.js), [src/style.css](../src/style.css).

## D07 — Paginazione condivisa e PDF raster

**Stato:** implementata.

La misura del testo via Canvas alimenta una paginazione comune a lettura, anteprima, stampa e PDF. L'impaginazione gestisce una/due colonne, Unicode, parole lunghe e intestazioni di sezione. Il PDF client incorpora immagini delle pagine disegnate a doppia risoluzione in jsPDF; il testo non è selezionabile. Il salvataggio tramite stampa del browser è l'alternativa prevista per testo selezionabile.

Una modifica di font, dimensioni o geometria va controllata nelle rappresentazioni DOM, CSS di stampa e Canvas. I test di logica e jsdom non dimostrano l'assenza di difetti visivi nel browser.

**Riferimenti:** [src/pagination.js](../src/pagination.js), [src/main.js](../src/main.js), [src/style.css](../src/style.css).

## D08 — Sessioni locali e revisioni di scrittura

**Stato:** implementata.

L’installazione non offre registrazione pubblica né bootstrap HTTP. Il primo admin e il recupero sono comandi interattivi con password nascosta. Scrypt asincrono evita una seconda dipendenza nativa; salt/parametri sono salvati nell’hash, le verifiche sono limitate e confrontate a tempo costante. I cookie opachi HttpOnly non entrano in LocalStorage; il DB conserva il loro hash. Durate iniziali: 24 ore inattive, 7 giorni assoluti. Il cambio obbligatorio è imposto dal server. Google resta una fase futura, con ID interno indipendente dall’email.

Tutte le mutazioni controllano origine e CSRF. Il workspace usa ETag/If-Match e revisione in transazione. Il frontend invia operazioni specifiche serializzate, ferma la coda dopo errori, conserva l’input e consente copia di emergenza/riprova. Un conflitto richiede ricaricamento esplicito. Non si ripetono automaticamente creazioni di esito incerto. Logout invalida code e risposte della sessione precedente.

**Riferimenti:** [auth.mjs](../server/auth.mjs), [cli.mjs](../server/cli.mjs), [api-client.js](../src/api-client.js).

## D09 — Cover private

Le immagini salvate funzionano anche senza cataloghi esterni. Durante l’importazione di un nuovo testo si cerca la cover su Deezer e, se necessario, su YouTube Music. Deezer fornisce la copertina dell’album e risponde senza avviare strumenti esterni. YouTube Music può offrire anche una miniatura video. La bozza mostra la proposta e lascia scegliere un’altra immagine o nessuna. Un abbinamento ambiguo richiede una scelta esplicita.

Il recupero in libreria e il download MP3 completano solo le cover mancanti. La sostituzione passa da **Salva cover**. Se il catalogo non risponde o l’immagine supera il limite del backup, il nuovo brano o l’audio possono essere salvati con il segnaposto. Gli URL temporanei restano separati dalle associazioni audio. Il server accetta una selezione di catalogo o un upload manuale, verifica firma, MIME e limite di 5 MiB e conserva i byte nel database privato.

**Riferimenti:** [architettura](architecture.md#copertine-e-crediti), [controlli del catalogo](../server/catalog-covers.mjs), [test browser](../tests/browser/catalog-covers.spec.mjs).


## D10 — Audio privati, lettore persistente e catalogo Deezer

**Stato:** implementata la prima versione locale del [piano audio](piano-audio.md), incluso il connettore Deezer richiesto il 22 ottobre 2026; verifica del download reale ancora aperta.

Ogni brano può avere una traccia con voce e una base, condivise fra le scalette per ID del brano. File immutabili esterni a SQLite evitano base64 e caricamento dell’intera libreria audio in memoria. `VOCALSHEET_MEDIA_DIR` è privato, escluso dagli statici e legato all’identità del DB per impedire pulizie su media di un’altra installazione. Upload e restore a flusso, staging verificato, rename e transazione con revisione; vecchio collegamento conservato fino al successo. Gli orfani vengono puliti dopo sette giorni e i pin proteggono le copie. Non c’è deduplicazione audio. Formati iniziali MP3 e WAV PCM 8/16 bit, limiti configurabili, nessuna dipendenza FFmpeg.

Un solo elemento audio resta montato fuori dal rendering. Le card offrono Play diretto nella barra fissa in basso e un’azione Audio separata per il pannello laterale di upload/catalogo. L’editor del testo rimane dedicato ai metadati e alle parole; anche le prove audio usano la barra, senza dialog di riproduzione. La barra si apre solo su richiesta esplicita e continua durante ricerca/cambio vista o chiusura del pannello; nessun autoplay al cambio di testo. Il cambio esplicito voce/base conserva il secondo corrente e lo stato di riproduzione o pausa, mantenendo il pitch. La ripresa attende i metadati e viene annullata da chiusura o cambio contesto; se il punto supera la durata della nuova versione, questa resta alla fine. La barra scorre dal basso in ingresso e verso il basso in uscita, con dissolvenza breve e preferenza di movimento ridotto rispettata. Il rework visivo mantiene le stesse funzioni con pulsanti e cursori HTML accessibili, sincronizzati con l’elemento audio nascosto, cover privata e metadati già disponibili. La barra compatta segue il tema e si dispone su due righe su mobile. Il player riserva spazio in lettura e sul palco, conserva l’uso da tastiera e resta escluso da A4/PDF. I backup v2 sono completi, i JSON v1 restano importabili senza audio, la copia di emergenza dichiara gli allegati esclusi.

Ricerca pubblica Deezer e associazione facoltativa sono separate dall’acquisizione. Suggerimenti ordinati senza selezione implicita, metadati del testo preservati, anteprime transitorie da CDN esatto. Il download completo usa un connettore Node del protocollo Deezer analizzato in OnTheSpot, con l’ARL del proprio account nel `.env`; niente account pubblici o acquisizione di cookie dal browser VocalSheet. Una sessione per installazione comporta download riservato agli amministratori, sempre nel proprio workspace. MP3 evita nuove transcodifiche e riusa validazione, quote, storage e backup; la libreria MIT `egoroof-blowfish` supporta la decifratura a flusso senza Python, FFmpeg o flag OpenSSL legacy. Audio e associazione sono salvati insieme soltanto dopo validazione di identità, completezza e durata. L’avanzamento NDJSON non anticipa il commit; conflitti e connessioni di esito incerto preservano l’input e richiedono ricaricamento, mentre i rifiuti definitivi permettono altre operazioni. La disponibilità reale del download non è attestata da anteprime o fixture. Test su DB/media e profili temporanei, con acquisizione simulata e riproduzione MP3 effettiva in Chromium; prova reale limitata alla risposta del catalogo pubblico.

**Riferimenti:** [audio.md](audio.md), [audio-storage.mjs](../server/audio-storage.mjs), [audio-backups.mjs](../server/audio-backups.mjs), [audio-player.js](../src/audio-player.js), [audio.test.mjs](../tests/audio.test.mjs), [audio.spec.mjs](../tests/browser/audio.spec.mjs).

## D11 — Scelta esplicita fra Deezer e YouTube Music

**Stato:** implementata su richiesta dell’utente del 22 ottobre 2026.

Il selettore nel pannello Audio controlla ricerca e download; le associazioni dei due provider restano separate e un unico audio è attivo per ruolo. L’origine dell’asset identifica il download effettivo. Cambiare servizio non modifica file o metadati del testo. Un handler e un client comuni preservano coda, avanzamento, salvataggio atomico, quota e revisione senza duplicare la gestione della persistenza.

Il pannello mantiene YouTube Music predefinito a ogni apertura. La riorganizzazione del 23 ottobre 2026 separa File salvati (scheda iniziale), Cerca e scarica e Crea una base per distinguere ascolto/upload, acquisizione e generazione. Le schede conservano il DOM e le operazioni pendenti; navigazione con frecce/Home/End, collegamenti rapidi dai ruoli e avviso per le mutazioni nascoste preservano accessibilità e continuità. Il riepilogo dei lavori apre la scheda di generazione. Quota/formati restano comuni; requisiti e durata delle bozze sono espandibili. Per mantenere allineati i risultati, le icone per associare il brano e aprirlo sul servizio affiancano **Scarica MP3**. Spazio e associazione corrente restano espandibili. I risultati usano le cover restituite dal provider, con CDN HTTPS esatti e segnaposto in caso di errore. Questi URL sono temporanei e non entrano nelle associazioni salvate o nei backup, preservando la cover privata editoriale del brano.

YouTube Music usa yt-dlp ufficiale e FFmpeg come eseguibili locali configurabili, mantenendo lo stack Node/ESM e il validatore MP3 esistente. La conversione a MP3 è limitata a questo connettore; upload e Deezer non dipendono da FFmpeg. Pipe con backpressure e limite byte evitano file intermedi di dimensione incontrollata; annullamento e timeout terminano i processi avviati. Configurazioni, plugin, cookie e credenziali personali non sono ereditati da yt-dlp. Il percorso senza login è disponibile a tutti gli utenti autenticati; Deezer conserva il vincolo admin per l’unica sessione ARL dell’installazione.

I nuovi metadati richiedono aggiornamento dei validatori e conservazione nel backup, senza una migrazione SQL o un nuovo contenitore `.vsb`. Un’app precedente può rifiutare un backup con il nuovo provider; resta l’importazione dei backup precedenti. Le prove simulate verificano integrità e isolamento; una prova reale separata ha verificato ricerca e acquisizione dell’audio pubblico Blender `YE7VzlLtp-4`, senza credenziali o dati personali. Non si deduce da questa prova la disponibilità di tutto il catalogo.

**Riferimenti:** [youtube-music.mjs](../server/youtube-music.mjs), [audio.md](audio.md#youtube-music), [youtube-music.test.mjs](../tests/youtube-music.test.mjs).

## D12 — Laboratorio separato e scelta MDX per il primo rilascio locale

**Stato:** laboratorio della fase 1 e scelta MDX del 22 ottobre 2026. Il passaggio alle fasi 2–5 del [piano](piano-vocal-remover.md) è autorizzato; implementati collegamento locale, lavori MDX effimeri e persistenza della base (D13–D15).

Python rimane in `companion/audio/`, con ambiente e bundle propri; Node non esegue inferenza e non riceve dipendenze Python. La finestra di prova lavora su file espliciti e crea nuovi MP3, senza leggere DB/media o avviare un servizio locale. Il catalogo di prototipo incluso è firmato Ed25519; download con consenso, dimensione/hash, attivazione completa e blocco della rete del worker impediscono configurazioni e scaricamenti impliciti della libreria. Il laboratorio conserva due candidati per il confronto; l'utente ha scelto il solo `mdx-karaoke` su CPU, con il profilo già provato, per il primo rilascio locale. Questa scelta non costituisce approvazione alla distribuzione.

La qualità variabile, inclusi fruscii vocali e strumenti attenuati, è accettata come limite iniziale: tre ascolti erano utili con compromessi e uno non accettabile. Il flusso previsto rende disponibile l'anteprima e salva soltanto su azione esplicita; altri confronti, rifiniture e rework non sono prerequisiti dell'integrazione locale. Non occorrono addestramento o nuove approvazioni d'ascolto a ogni generazione. Il servizio applica il limite iniziale di cinque minuti; il laboratorio conserva dieci minuti. Licenze e materiali del pacchetto restano da verificare prima della distribuzione, mentre Windows pulito è rinviato, non attestato.

Un processo isolato e un Job Object Windows consentono annullamento, timeout e limite memoria effettivi anche sui figli FFmpeg. Budget disco/log campionati, ambiente dei figli ristretto, CPU esplicita e FFmpeg privato rendono le prove riproducibili senza usare strumenti o credenziali del server. Nessun nuovo contratto di backup, migrazione SQL, API generata o modifica al pannello in questa fase. Qualità musicale, diritti dei pesi e collaudo su Windows pulito restano verifiche distinte; i test simulati non le sostituiscono.

Il collaudo successivo può misurare input completi e ripetizioni seriali, con report atomici anonimi e misure anche per timeout/annullamento. Ogni ripetizione crea un worker nuovo, senza promettere una cache di sistema fredda. L'arresto aspetta tutti i processi del Job Object prima della pulizia dei file: il solo invio della terminazione non garantiva il rilascio immediato degli handle su Windows.

**Riferimenti:** [laboratorio](../companion/audio/README.md), [benchmark](../companion/audio/benchmark.md), [licenze](../companion/audio/THIRD_PARTY.md).

## D13 — Collegamento browser con approvazione locale e autorizzazioni effimere

**Stato:** implementato l'incremento locale della fase 2 il 22 ottobre 2026, versione componente 0.2.0 / protocollo 1.

`entry.py serve` apre esplicitamente la finestra nativa e il servizio `127.0.0.1:47831`. Host e origini esatti (HTTP `127.0.0.1:5173`, `:4173`, `:3000`), CORS senza credenziali e client separato da ApiClient impediscono di inoltrare la sessione applicativa. Non c'è fallback di porta, proxy Node o servizio cloud. Il componente non accede a DB/media e non riceve percorsi, URL da aprire, cookie o CSRF.

L'approvazione è solo nativa, dopo confronto di codice e origine. Il claim è monouso e legato a un segreto da 256 bit, poi sostituito da un token distinto; hash nel servizio e segreti solo in memoria del controller browser, senza recupero dopo reload. Scadenza abbinamento 60 secondi, lease 45 secondi, heartbeat ogni 10 e scadenza assoluta un'ora. Quattro richieste/collegamenti complessivi e limiti per origine/globali evitano code e tentativi ripetuti illimitati. Revoca nativa o browser chiude i temporanei; logout/401/pagehide dimenticano i token e tentano la revoca remota, altrimenti interviene il lease. Ogni scheda deve abbinarsi autonomamente e non può leggere i file altrui.

Nelle impostazioni si prova un file fino a 1 MiB, in blocchi sequenziali da 64 KiB e download Range dello stesso limite, verificato per blocchi senza raccogliere il file in memoria. Un temporaneo delete-on-close per collegamento, scadenza cinque minuti, timeout richiesta cinque secondi e concorrenza HTTP limitata. Questo echo resta uno scambio di byte; il worker è collegato separatamente in D14. Fetch può riportare lo stesso errore per servizio assente e permesso locale negato: il messaggio comunica entrambe le possibilità; non viene inventata una diagnosi certa.

Verifiche: HTTP e Tk reali con file sintetici e clock controllato nei test Python; race del controller nei test Node; browser con backend/profili temporanei e veri pulsanti della finestra Tk nascosta tramite harness stdin. Permesso negato e versione incompatibile sono simulati. Nessun nuovo collaudo di inferenza o bundle, né attestazione di HTTPS/cloud o Windows pulito.

**Riferimenti:** [protocollo](../companion/audio/protocol.md), [servizio](../companion/audio/vocalsheet_audio/service.py), [client](../src/audio-companion-client.js), [prove](../companion/audio/benchmark.md#collegamento-browser--incremento-fase-2).

## D14 — Lavori MDX effimeri nel servizio locale

**Stato:** incremento fase 3 implementato nel sorgente 0.3.0/protocollo 1 il 22 ottobre 2026. Nessuna persistenza generata o modifica al pannello Audio.

La capacità negoziata `mdx-jobs` riusa Runner, isolamento Windows, rete negata e cache firmata/verificata. Solo MDX/CPU con il profilo MP3 stereo 44,1 kHz/256 kbit/s già approvato; download esclusivamente dal comando del laboratorio su consenso. Il limite di 300 secondi è passato al worker per i lavori browser; i comandi sperimentali restano a 600. Decodifica rigorosa, limite sorgente 100 MiB e hash integrale prima del worker impediscono inferenza su copie incomplete o riduzione silenziosa dei file fuori durata.

Un posto globale rimane prenotato durante upload, elaborazione e arresto, senza coda. Deadline separate di cinque minuti per upload, trenta per elaborazione e cinque dal completamento per risultato, subordinate al lease del collegamento. Ogni collegamento conserva al massimo un risultato da 32 MiB. Revoca/lease/timeout/chiusura segnalano annullamento, attendono worker e figli, poi eliminano i propri temporanei con marcatore/lock. I budget di memoria/intermedi/log del laboratorio sono preservati.

Il controller usa SHA-256 incrementale, blocchi e Range da 64 KiB; conferma la copia nel writable soltanto a digest corretto. Generazioni separate per collegamento e lavoro impediscono alle risposte tardive di agire dopo annullamento o logout. La prova nelle impostazioni legge un file locale e consente download a flusso con File System Access su Chrome/Edge. Nei test il selettore/writable è un sink controllato; ciò non attesta la finestra di salvataggio nativa. Il controller rimane riapribile nella stessa scheda, senza recupero dopo reload o collegamenti nuovi.

Fixture verificano errori, concorrenza, scadenze, revoca durante il calcolo e pulizia dei figli; un E2E opt-in usa il vero MDX su tono sintetico con cache temporanea. Nessun nuovo ascolto musicale, confronto fra modelli, bundle aggiornato, installer o Windows pulito. Lettura dell'originale salvato, API generata, provenienza e backup sono i prossimi incrementi.

**Riferimenti:** [lavori](../companion/audio/vocalsheet_audio/jobs.py), [protocollo](../companion/audio/protocol.md#lavori-mdx--incremento-fase-3), [prove](../companion/audio/benchmark.md#lavori-mdx-dal-browser--incremento-fase-3).

## D15 — Persistenza generata mediata dal browser

**Stato:** incremento fase 4 nel checkout locale il 22 ottobre 2026; sorgente Python ancora 0.3.0/protocollo 1. Il pannello completo della fase 5 è descritto in D16.

Range autenticati e SHA-256 incrementale conservano identità/hash dell'originale senza buffer dell'intero file. Il salvataggio esplicito usa staging a blocchi applicativo, con sessione precisa, scadenza cinque minuti, slot/pin e commit dedicato. Riusa storage, quota, backup budget e transazione con revisione; verifica autonomamente MP3/profilo/durata e hash dei byte della sorgente. Nessun accesso del componente a DB/media o credenziali. La base precedente resta collegata fino al commit.

La migrazione 004 aggiunge `provenance` e `source: generated`; campi esatti e modello/profilo fissati escludono percorsi e segreti. È una dichiarazione validata, non un'attestazione del calcolo. ID/hash sorgente sono storici: backup e ascolto della base non dipendono dalla presenza dell'originale. Il v2 confronta esplicitamente tutti i metadati; v2 precedenti e JSON v1 restano importabili. Provider e testo restano indipendenti.

Il risultato Python non viene scartato sui rifiuti o conflitti applicativi. Dopo risposta persa al commit, altri salvataggi del risultato sono bloccati fino a ricaricamento. Generazioni di lavoro/sessione e abort proteggono dalle risposte tardive; una revoca nativa non ancora osservata dal browser non è attestabile dal backend. Interfaccia circoscritta alle impostazioni, nessuna nuova dipendenza, pacchetto o distribuzione.

**Riferimenti:** [contratto](audio.md#persistenza-mdx--incremento-fase-4), [staging](../server/generated-audio.mjs), [regressioni](../tests/generated-audio.test.mjs).

## D16 — Anteprima MP3 limitata e lavoro indipendente dal pannello

**Stato:** fase 5 implementata nel checkout locale, senza estensioni del protocollo 1 o nuove dipendenze.

Il pannello Audio riusa controller e binding delle impostazioni; il risultato conserva brano e sorgente storici, senza adottare l'identità del pannello riaperto. Ascolto e salvataggio del risultato sono disponibili nel pannello del suo brano. Originale cambiato: stop dell'anteprima e salvataggio bloccato, download esplicito del risultato pronto ancora disponibile. Le verifiche transazionali della fase 4 restano autoritative per i cambiamenti non osservati dal workspace corrente. Errori e incertezza del commit vivono nel controller, senza retry automatici.

Il player unico riceve un MediaSource MP3 alimentato da Range autenticati limitati a 64 KiB. Questo evita token nei media URL, credenziali applicative al componente, service worker, proxy e copie integrali in memoria. La finestra mobile mantiene circa 20 secondi avanti/10 indietro con budget conservativo di 1 MiB di MP3; non limita la memoria del decoder. Il seek riguarda la finestra disponibile e la riapertura riparte dall'inizio senza autoplay. Il digest integrale si verifica solo alla fine della lettura; download e persistenza continuano a richiederlo prima della conferma.

Player e controller condividono una risorsa abortibile: chiusura/cambio sorgente rilasciano l'anteprima senza scartare il lavoro; scarto, revoca/scadenza osservata, logout e chiusura scheda la invalidano e liberano letture, listener e object URL. La chiusura del solo pannello conserva lavoro e ascolto. Non si promette recupero dopo reload o revoca. Browser senza MediaSource MP3 ricevono un messaggio e possono usare download/upload; non esiste un fallback Blob illimitato. Motore, catalogo firmato, isolamento e licenze non cambiano.

**Riferimenti:** [contratto](audio.md#anteprima-mdx-e-pannello-audio--fase-5), [anteprima](../src/audio-generated-preview.js), [regressioni](../tests/audio-preview.test.mjs).

## D17 — Bundle locale aggiornato, rilascio ancora aperto

**Stato:** incremento della fase 6 nel checkout locale, 0.3.0/protocollo 1.

L'eseguibile senza argomenti avvia il servizio con approvazione nativa; `lab` conserva il laboratorio esplicito. Il percorso principale porta al pannello Audio e alle fasi 2–5 già implementate. Gli artefatti rimangono esterni al repository, senza pesi, dati personali o download impliciti. Il nome cartella, AppId e percorso di installazione precedenti restano per continuità; la versione installer è generata dalla stessa versione del componente. Non viene dichiarato verificato l'upgrade soltanto perché questi identificativi restano invariati.

Inventario dell'ambiente, file binari effettivi, avvisi e metadati disponibili hanno hash e ambiti espliciti; le lacune sono elencate e `releaseReady` resta falso. La verifica del bundle confronta file, input della build e sorgenti congelati, con vera inferenza sintetica su copia temporanea della cache MDX. Il percorso browser opt-in attende approvazione nella finestra del vero eseguibile, senza endpoint o harness privilegiato nel pacchetto. Windows pulito, installer, firme e licenze restano verifiche distinte: la procedura futura non è un esito positivo.

Il collaudo ha evidenziato una corsa nel Runner: dopo l'uscita del worker va riletto lo stato finale atomico, perché la lettura precedente può risalire alla conversione e causare lo scarto di un risultato valido. La regressione usa un worker di fixture che completa precisamente fra osservazione e controllo dell'uscita; il bundle finale include la correzione.

Il seguito da `6282850` aggiunge avvisi upstream con hash, raccolti offline e associati alla versione esatta, e riconciliazione separata del bundle storico tramite TOC, byte dei file e nomi dei moduli congelati. Individua 48 DLL provenienti dal PATH di build: il successo con PATH ripulito in esecuzione non dimostra input di build controllati o diritti di ridistribuzione. Recuperare il sorgente FFmpeg indicato da Gyan non completa automaticamente sorgenti, script, patch e avvisi delle librerie statiche. Il bundle precedente resta invariato; non sono ricompilati eseguibili o installer. Diritti MDX e condizioni di rilascio restano aperti.

Il backend ora offre il download autenticato dell’installer locale già preparato, senza ricompilazione o pubblicazione. Configurazione server e percorso utente esterno al checkout sostituiscono riferimenti ai temporanei della build; il file può essere aggiornato senza cambiare la UI. Il link è visibile solo quando il pacchetto è disponibile. Stream e HEAD evitano copie integrali in memoria; il controllo MZ è soltanto di disponibilità. La consegna del pacchetto di sviluppo non chiude i punti di firma, licenze e Windows pulito e non modifica `releaseReady: false`.

**Riferimenti:** [confezionamento](../companion/audio/README.md#verifica-degli-artefatti-aggiornati), [materiali](../companion/audio/THIRD_PARTY.md), [Windows pulito non eseguito](../companion/audio/packaging/windows-clean.md), [evidenze](../companion/audio/benchmark.md#confezionamento-locale--fase-6).

## D18 — Lavoro autorizzato nel backend, collegamento della scheda separato

**Stato:** fase 5-bis implementata nel sorgente 0.4.0 / protocollo 1 con capacità `durable-mdx-v1`, dal riferimento `ec88e95`. I report e bundle storici restano invariati. Il confezionamento della fase 6 e `releaseReady: false` restano separati.

Aumentare il lease non risolve reload o chiusura del browser. Il backend registra lavori e bozze private con proprietario derivato dalla sessione e identità storica dell’originale. La delega casuale del singolo lavoro, conservata solo con hash nel backend e DPAPI sul PC se persistita, autorizza accettazione/stato/consegna; non autorizza libreria, sorgenti o commit audio. Il browser può promettere la chiusura solo dopo input completo verificato e presa in carico registrata nel backend. Le API native dedicate non indeboliscono sessione, Origin, CSRF o revisione delle API browser.

Il supervisore può contattare solo la medesima origine locale autorizzata, con rotte/metodi fissati, senza cookie/CSRF, redirect o proxy personali. Il worker resta senza rete e mantiene MDX/CPU, catalogo e budget. Una scheda scollegata non cancella i lavori accettati; annullamento backend, revoca nativa e revoche della sessione sono espliciti. La sessione originaria non viene rinnovata dalla delega e il backend rifiuta consegne tardive. Un backend temporaneamente assente non permette di osservare subito una revoca, senza ampliare scadenze o autorizzazioni.

Consegna a blocchi con fsync, ricevute offset/hash, riconciliazione prima di ripetere e finalizzazione idempotente impediscono duplicati dopo risposte perse. La copia locale completa può riprendere la sola consegna dopo riavvio: nessuna promessa di checkpoint o ripresa dell’inferenza. La bozza backend resta 24 ore e conta nella quota insieme alla base precedente; solo il commit esplicito con conferma/revisione/sorgente corrente cambia il ruolo. Originale sostituito e brano eliminato non cancellano per cascata il risultato storico. Restore invalida autorizzazioni e riferimenti temporanei; il backup portabile conserva solo audio confermati/provenienza. Le prove effimere da file restano compatibili e dichiarate tali; un vecchio componente non abilita la generazione dal brano persistente.

**Riferimenti:** [contratto](audio.md#lavori-persistenti-e-bozze--fase-5-bis), [supervisore](../companion/audio/vocalsheet_audio/delivery.py), [evidenze](../companion/audio/benchmark.md#continuità-e-consegna-autonoma--fase-5-bis).

Il confezionamento successivo ricostruisce 0.4.0 con input espliciti e controlla i moduli congelati dei due EXE contro il checkout, compresi supervisore/DPAPI. PATH di build CPython/System32, profilo/cache PyInstaller dedicati; gli input nativi vengono riconciliati per byte senza dedurne diritti. Il collaudo del pacchetto usa backend/DB/media e profili temporanei, vera approvazione nativa e browser interamente chiuso oltre il lease. Sola consegna di risultati completi al riavvio, nessun endpoint privilegiato nel prodotto. Avvisi e snapshot FFmpeg già acquisiti sono verificati offline; licenze e Windows pulito restano condizioni separate. [Evidenze fase 6 aggiornate](../companion/audio/benchmark.md#bundle-040-dopo-la-fase-5-bis), `releaseReady: false`.

## D19 — Pitch a flusso e variazione per scaletta

**Stato:** implementazione locale del 23 ottobre 2026; l’utente rinvia il giudizio musicale alla prova dell’interfaccia completa.

La variazione intera −12…+12 appartiene alla coppia scaletta–brano, separata dai metadati dei provider e dagli audio immutabili. `song.key` è stato successivamente dismesso in D20. Una sola variazione vale per voce/base; libreria e anteprime partono da zero e restano temporanee. Il contesto di avvio conserva l’ID della scaletta anche quando si cambia vista: niente salvataggi impliciti o destinazioni dedotte dalla sola selezione attiva. Il comando esplicito usa la mutazione dell’elemento con proprietà/sessione/CSRF/revisione in transazione e la coda esistente. Conflitti preservano prova e valore confermato. Migrazione 006, mappa opzionale `pitchOffsets` nel workspace e nei backup; le vecchie app possono ignorarla e perderla nel restore, per cui la conservazione richiede l’app aggiornata.

SoundTouchJS 2.1.1/MPL-2.0 elabora blocchi sul thread audio, senza decodifica integrale applicativa. Dopo valutazione del candidato AudioWorklet si usa la sua stessa base DSP (`worklet-base`, core e Lanczos), con adattatore locale per terminazione del processore e metriche: l’interfaccia upstream non espone un arresto. Vite distribuisce il worklet localmente. Il solo elemento persistente mantiene un’unica sorgente Web Audio; a zero il processore viene escluso, il volume resta sull’elemento e il gain serve alle transizioni. Il processore viene ricreato dopo seek/cambio sorgente per scartare tutta la storia. Il contesto viene sospeso al reset e riusato, evitando di associare di nuovo lo stesso elemento. Errori o assenza di supporto bloccano un pitch richiesto e consentono l’originale soltanto per scelta esplicita.

Le misure acquisiscono l’uscita reale su toni sintetici, con soglie di frequenza, durata, buffer e costo dichiarate nel contratto. Non certificano qualità su voce, armonie o percussioni; l’utente la verifica nell’interfaccia senza mettere a disposizione file personali. Compatibilità dei browser, anteprime CORS, MediaSource e build sono verificate separatamente dai servizi dei provider e dalla separazione MDX.

Il rework UI mantiene il pitch sulla riga del selettore audio a icone. Il salvataggio e i futuri metadati dell’associazione hanno un pannello dedicato, aperto dalle card della scaletta e da PITCH nel player. Audio del brano è accessibile direttamente dalle icone delle card in libreria e nelle scalette. Il pannello può salvare senza avviare l’audio; la prova corrente viene adottata soltanto se brano e scaletta coincidono. Schema e contratti API restano quelli della migrazione 006.

**Riferimenti:** [contratto e misure](audio.md#cambio-di-tonalità-nel-player), [motore](../src/audio-pitch.js), [processore](../src/audio-pitch-processor.js), [regressioni](../tests/pitch.test.mjs), [browser](../tests/browser/pitch.spec.mjs).

## D20 — Impaginazione per scaletta e note per singolo live

**Stato:** implementazione locale del 23 ottobre 2026.

Carattere, dimensione, colonne e visibilità delle note appartengono alla scaletta (`layout`); soltanto il tema resta generale. Le note live appartengono alla coppia scaletta–brano (`liveNotes` nel workspace), accanto al pitch audio già esistente. Cambiare testo o metadati in libreria continua ad aggiornare lo stesso brano in tutte le scalette; cambiare una nota, il pitch o l’impaginazione riguarda solo il live scelto. Nuove scalette usano i valori iniziali; duplicazione copia i valori, riordino li conserva, rimozione/riaggiunta riparte senza note e con pitch zero.

La migrazione 007 copia i valori generali in tutte le scalette esistenti e le vecchie note in ogni riferimento, quindi rimuove dai dati condivisi `notes` e il metadato dismesso `key`. Le note di brani senza scalette vengono eliminate. Incrementa le revisioni degli utenti per proteggere dalle schede rimaste aperte. Non si riscrivono migrazioni storiche o backup già esportati. Il normalizzatore converte i precedenti backup v1/v2, preservando i campi attuali quando presenti. Le versioni precedenti possono perdere i nuovi campi nel ripristino: occorre l’app aggiornata.

L’editor condiviso non espone note o tonalità. Il pannello del brano in scaletta salva note e/o pitch con la mutazione specifica, sessione, CSRF, proprietà e revisione nella stessa transazione; i conflitti conservano gli input. L’impaginazione usa la PATCH della scaletta. Nessuna trasposizione del documento: sulle card compare soltanto l’offset audio confermato diverso da zero. Le righe di piè di pagina mantengono attribuzione e nota abbreviata in anteprima, stampa e PDF, senza togliere l’attribuzione quando le note sono nascoste.

**Riferimenti:** [migrazione](../server/migrations/007-setlist-layout-notes.sql), [regressioni dati](../tests/setlist-preferences.test.mjs), [browser A4 e note](../tests/browser/setlist-preferences.spec.mjs).

## D21 — Durate dalle tracce complete, senza metadati BPM/durata

**Stato:** implementazione locale del 23 ottobre 2026.

BPM e durata editoriale sono eliminati dal brano condiviso, dall’editor e dai risultati della ricerca testi. Anteprima A4, stampa e PDF non mostrano questi valori. La migrazione 008 bonifica i JSON esistenti di tutti gli utenti e incrementa le revisioni interessate; i writer e il normalizzatore impediscono di reintrodurli da vecchi client o backup v1/v2. Migrazioni storiche e backup già esportati restano invariati.

Le card e i totali delle scalette derivano la durata soltanto dall’asset confermato nel ruolo `original`, usando i secondi verificati dai byte. Senza originale la card mostra **—** e il contributo al totale è zero, anche se esiste una base o un’associazione al catalogo. Il totale arrotonda solo dopo la somma; caricamento, sostituzione e rimozione si riflettono dopo commit. I metadati di durata degli asset e dei cataloghi Deezer/YouTube Music rimangono necessari per completezza dei download, player e backup; non sostituiscono un file completo salvato.

Verifiche: `npm test` 112/112 e build locale riuscita; regressioni browser su upload/sostituzione/rimozione, sole basi, assenza di audio, durate frazionarie, tastiera/mobile, testi lunghi a una/due colonne, stampa e PDF passate. La suite browser generale registra 29 passati, 8 saltati e 16 falliti: 15 avvii del componente con `psutil` assente nell’interprete predefinito e un test pitch che attende il vecchio comportamento del pulsante di aggiunta alla scaletta. Il componente personale già attivo non è stato fermato. La ricerca dei testi era simulata. Nessuna nuova verifica del sito o dei download reali.

**Riferimenti:** [migrazione](../server/migrations/008-remove-song-timing.sql), [modello](../src/model.js), [regressioni](../tests/song-timing.test.mjs), [browser](../tests/browser/song-timing.spec.mjs).

## D22 — Preparazione e gestione audio nella stessa finestra

**Stato:** componente 0.4.1, 25 ottobre 2026, protocollo 1 invariato.

Il percorso ordinario dell'installer deve offrire tutto ciò che serve alla generazione: stato MDX, consenso al download, avanzamento/annullamento, verifica della cache, collegamenti e lavori. Il laboratorio separato aveva reso inaccessibile la preparazione del modello agli utenti della finestra principale. Ora `ModelSetup` esegue controlli e download in background, con snapshot limitati e un solo task alla volta; la chiusura annulla e attende la pulizia. Il laboratorio resta uno strumento di sviluppo senza collegamento nel menu Start. L'upgrade rimuove soltanto il suo vecchio `.lnk`, preservando cache e risultati.

La capacità opzionale `model-status-v1` espone lo stato tramite info/heartbeat, senza percorsi, log o installazione via HTTP. Browser e servizio bloccano nuovi lavori quando MDX non è pronto, senza cambiare autorizzazioni o salvataggio delle basi. Nessun download automatico: catalogo firmato e consenso nativo restano obbligatori; il Runner riconferma gli hash. La versione del pacchetto e dell'installer deriva dalla stessa costante del componente. Licenze, firma e Windows pulito conservano gli ambiti precedenti.

## D23 — Notifiche delle basi pronte nell’header

Il riepilogo dei lavori sotto la barra superiore è sostituito da una campanella con contatore delle sole bozze pronte non ancora salvate. Il pannello elenca tutti i risultati `ready` recuperati dal backend dell’account, anche quando più lavori appartengono allo stesso brano. Aprire una voce seleziona quel lavoro e mostra **Audio del brano → Crea una base**; il salvataggio resta esplicito. Le notifiche rimangono dopo l’apertura e scompaiono soltanto dopo salvataggio confermato, scarto o scadenza. I lavori in corso restano consultabili nel pannello Audio. Nessuna nuova persistenza, migrazione o API.

Ogni notifica mostra la copertina privata corrente del brano, usando il componente condiviso e il suo segnaposto quando manca, non è caricabile o il brano è stato eliminato. Il polling conserva focus e scorrimento dell’elenco. Esc e chiusura ripristinano il focus sulla campanella, anche dopo un salvataggio che ricrea l’header. Il pannello usa i temi esistenti, si adatta agli schermi stretti ed è escluso dalla stampa. Le regressioni browser usano consegne MDX simulate con API, database e media temporanei; non verificano il motore reale.

**Riferimenti:** [interfaccia](../src/main.js), [regressione browser](../tests/browser/audio-notifications.spec.mjs).

La selezione del controller segue il brano aperto e non impedisce nuovi lavori quando il precedente è pronto. Le bozze restano indipendenti nelle notifiche; il polling conserva il contesto, senza riproporre il risultato di un altro brano. Nuove generazioni richiedono il collegamento nativo attivo e rispettano una generazione in corso e 20 basi pronte non ancora salvate per account. La soglia è condivisa fra backend e frontend; i lavori `saved` sono esclusi dal conteggio, così il commit riuscito libera subito uno slot senza cancellare la ricevuta o anticipare la pulizia dei file. Quota, scadenze, protezione degli audio confermati e limite di un lavoro attivo restano invariati. Nessuna migrazione necessaria per le bozze già salvate. Il risultato pronto offre anche **Genera un’altra base**. Errori, salvataggi in corso, sorgente cambiata ed esiti incerti restano associati al singolo lavoro durante i cambi di selezione; risposte tardive non spostano il pannello su un altro brano. Le regressioni provano due avvii consecutivi dall’interfaccia, blocco dell’avvio parallelo e commit distinti, con trasporto/inferenza simulati e backend reale temporaneo.

## D24 — Ricerca dei testi separata dal salvataggio

Dal 15 dicembre 2026 il backend espone [una ricerca autenticata](architecture.md#ricerca-dei-testi) con LRCLIB, Better Lyrics, QQ Music e KuGou.

La POST trasporta solo i parametri ammessi, con origine e CSRF anche se non modifica il workspace. La ricerca restituisce le versioni già disponibili senza richiedere ogni dettaglio. Fonte, ID esterno facoltativo e metadati della risposta sono distinti dai criteri inviati. Così un album richiesto non diventa un’attribuzione e una durata di catalogo non modifica i totali delle scalette. Nessuna selezione automatica o memorizzazione dei tempi.

Il limite è condiviso nel processo per servizio HTTP, perché più utenti locali possono uscire dallo stesso indirizzo. I rifiuti di accesso del fornitore restano distinti dal 401 che chiuderebbe la sessione dell’app. [Test automatici](../tests/lyrics.test.mjs) e [prove reali](piano-ricerca-testi.md#sessione-1--inventario-e-fondamenta) coprono separatamente questi vincoli e la disponibilità osservata.

## D25 — Conversione dei testi sul server

Better Lyrics, QQ Music e KuGou condividono il secondo client HTTP. Anche QQ e KuGou hanno chiesto una chiave su ricerche reali. Nessun tentativo di autenticazione esterna. Un rifiuto lascia disponibili la sessione locale e LRCLIB. Ogni ricerca può restituire una versione senza identità verificabile o con un album diverso. L’anteprima distingue i criteri dai dati attestati e richiede una scelta esplicita.

Per TTML e QRC si usa `saxes` con limiti espliciti. Era già nel lockfile di sviluppo e ora è dichiarato a runtime. Le prove con `@braccato/parsers` hanno mostrato tolleranza di XML corrotto, perdita di crediti e separatori di strofa. La conversione locale conserva questi dati ed evita il modello temporale e le righe sintetiche per il karaoke. [Valutazione e limiti](piano-ricerca-testi.md#sessione-2--better-lyrics-qq-music-e-kugou) e [regressioni](../tests/better-lyrics.test.mjs).

## D26 — Scelta della versione e salvataggio condiviso

L’ultima ricerca riuscita di ogni fonte rimane nel pannello finché serve al confronto. Cambiare i criteri nasconde i risultati non pertinenti. **Rivedi** ripristina i criteri associati alla risposta. Il cambio di fonte non avvia traffico. Nessuna selezione implicita neppure con una sola versione. Una risposta priva di metadati può fornire un testo utile, perciò l’editor propone i dati cercati solo per compilare un nuovo brano e chiede conferma.

Per il brano esistente la ricerca lascia l’editor montato. La sostituzione richiede prima una scelta della versione e poi il salvataggio della bozza. Si conservano per impostazione iniziale i crediti personali, con possibilità di usare quelli della fonte o combinarli entro il limite esistente. L’attribuzione scelta segue i fogli. La provenienza dell’importazione non certifica l’autore né l’esattezza delle modifiche successive.

Il [contratto facoltativo](architecture.md#contratto-del-brano) usa il JSON del singolo brano e un ID locale indipendente. Sono sufficienti la POST transazionale con scaletta opzionale e la PATCH sul brano condiviso. Nessuna nuova tabella o conversione implicita al caricamento. [Prove sui dati](../tests/lyrics-save.test.mjs) e [prove browser](../tests/browser/lyrics.spec.mjs).

## D27 — Identità locale e conversione in transazione

La [009](conversione-brani.md) sostituisce l’identità tecnica storica. L’UPDATE sul posto con vincoli differiti preserva il rowid di ogni brano ed evita le cancellazioni a cascata. La mappa temporanea per account include anche le sorgenti orfane dei lavori. La revisione aumenta una volta per account coinvolto. Le modifiche precedenti al commit vengono annullate insieme in caso di errore.

Il riconoscimento usa struttura e identità, senza deduzioni dal testo o dai crediti. Il ripiego automatico era una scelta di rendering. Non si può dedurre che una dicitura salvata sia eliminabile. La compatibilità è limitata alla conversione. Le impronte esatte dei prefissi e del valore storico di `source` permettono di rifiutare provenienze e percorsi arbitrari senza conservare indirizzi operativi. La provenienza del testo valida resta indipendente da entrambi i cataloghi audio.

La conversione v1/v2 verifica il grafo originale prima della normalizzazione e il modello corrente dopo la trasformazione. Il formato binario rimane compatibile. Le [regressioni](../tests/song-conversion.test.mjs) usano fixture. Il ritiro del codice è separato dalla conversione personale e dalla bonifica fisica e storica.

## D28 — Tempi condivisi e registrazione storica

La [fase 2](karaoke-fase2.md) conserva un documento per proprietario e brano. Una generazione locale distingue ricreazioni e ripristini. I contatori di testo, tempi e mappa rendono obsolete le operazioni precedenti anche dopo un ritorno allo stesso hash. Le modifiche alle parole richiedono una conferma riferita al riepilogo visto. Il backend controlla di nuovo tutto nella transazione.

Le occorrenze puntano al testo esatto. Estremi sconosciuti, lacune e ripetizioni ambigue restano espliciti. La verifica di una registrazione segue i byte. La mappa della base lega due impronte e copre solo i tratti dichiarati. Questo consente di rimuovere l’originale e liberarne lo spazio senza perdere una base verificata. Il pitch della scaletta è indipendente.

L’estensione v2 è facoltativa e con hash. Il lettore precedente rifiuta le chiavi sconosciute, evitando ripristini apparentemente riusciti con perdita dei tempi. LRC è una proiezione degli inizi di riga. Il documento strutturato rimane la fonte per correzioni, canto e futuri video.

## D29 — Karaoke sul player della scaletta

La [vista di canto](karaoke-fase3.md) tiene un cursore temporaneo nella scaletta. Il ritorno conserva pagina, selezione e zoom. Il player mantiene l’origine dell’ascolto e il pitch della coppia brano–scaletta. La conversione di posizione ha la durata della vista. All’esterno continua il cambio di versione ordinario.

I marcatori sono tempi del file. Il ritardo del documento è condiviso, la compensazione di ascolto è effimera. La base segue direttamente l’originale, come descritto in D33. L’editor può provare una proposta localmente e richiede un nuovo ascolto dopo ogni modifica degli ancoraggi per attivarli. Una lacuna interrompe l’interpolazione anche quando gli estremi sono vicini o le durate coincidono. Le bozze restano in memoria fino al salvataggio o allo scarto.

## D30 — Tempi di parola LRCLIB

Nella [verifica su 22 brani](karaoke-parole-lrclib.md) Lyricsfile e LRC dello stesso ID presentano talvolta trascrizioni e tempi diversi. Si confrontano separatamente sul testo salvato. Il flag del catalogo non sostituisce la convalida dei marcatori. Le parole intere richiedono un abbinamento per occorrenza. Le sillabe restano frammenti e le associazioni ambigue rimangono scoperte.

La maggior parte degli attacchi osservati non ha una fine. L'indice usato in anteprima e nel canto può limitare il colore al marcatore adiacente entro lo stesso verso, se vicino. Il documento v1 e il backup v2 conservano gli estremi espliciti, i valori ignoti e le correzioni. Nessuna migrazione e nessun nuovo attacco stimato.

## D31 — Guida al canto e tempi stimati

Nella [seconda sessione sulle parole](karaoke-canto.md), la modalità predefinita **Parole automatiche** completa le lacune solo nell’indice del canto. **Parole precise** conserva la regola di D30 sugli attacchi. **Frasi** richiede entrambi gli estremi della riga. I marcatori e le correzioni restano vincolanti. Le ripetizioni mantengono gli indici del testo salvato. L’anteprima di importazione e i conteggi continuano a descrivere la fonte effettiva.

L’account conserva la preferenza facoltativa in SQLite, inclusa nel backup del workspace. Questo permette di cambiare visualizzazione per tutte le scalette senza scrivere nel documento condiviso. La progressione segue il media a ogni fotogramma, così un salto o una pausa interrompe subito l’avanzamento. La riduzione del movimento mantiene un segno statico. Le verifiche con segnali sintetici distinguono la risposta del browser dall’accuratezza musicale.

## D32 — Confronto delle sincronizzazioni

Nella [terza sessione sulle parole](karaoke-cataloghi.md) la ricerca esplicita comprende Unison con attribuzione e Paxsenix con il solo ID pubblico del brano Apple Music. La ricerca per nome di Paxsenix ha negato l’accesso e le istanze disponibili di YouLyPlus non hanno restituito documenti. Le fonti del testo rimangono invariate.

LRCLIB resta iniziale. Il confronto tra servizi è facoltativo e ammette risposte parziali. La scelta si basa sui tempi trasferibili al testo salvato. Una sequenza di almeno tre parole consecutive e univoche può conservare marcatori interni anche quando cambiano gli a capo. Le frasi restano prive di estremi se manca il riscontro integrale. Ogni versione ha un proprio asse temporale. Solo una conferma esplicita sostituisce il documento. Le attribuzioni dei tempi viaggiano con esso anche offline.

## D33 — Tempi condivisi fra voce e base

La rimozione della voce conserva normalmente la struttura musicale. Per tutte le basi, indipendentemente dalla provenienza, il [karaoke](karaoke-fase3.md#adattare-una-base) legge quindi lo stesso documento allo stesso millisecondo. Una differenza di durata può dipendere dalla coda del file e non determina una variazione di velocità. Le correzioni si riflettono su entrambe le versioni senza duplicazioni o mappe generate.

Un adattamento verificato prevale sui tempi diretti e conserva le lacune. La scelta esplicita **Incompatibile** consente solo l’ascolto. Negli altri casi, comprese le proposte salvate senza verifica, si usano i tempi originali. **Ripristina sincronizzazione originale** elimina la sola mappa. La regola si applica in lettura anche a brani e backup esistenti, senza migrazioni. Resta separato il controllo sull’impronta di una traccia con voce sostituita.
