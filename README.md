# VocalSheet

Uno studio essenziale per creare scalette, organizzare i brani e preparare fogli A4 per cantanti. Interfaccia in italiano, responsive e utilizzabile con tastiera.

Le viste occupano l’altezza della finestra: scorrono le liste e i contenuti interni, mentre navigazione e comandi restano raggiungibili. Nella scaletta lista brani e documento A4 scorrono indipendentemente; su mobile sono impilati. Per scorrere il documento con la rotella usa lo sfondo accanto al foglio: sopra il foglio la rotella conserva lo zoom. Le aree scorrevoli sono raggiungibili anche da tastiera. Il player aperto riserva il proprio spazio senza coprire la vista.

Il progetto viene sviluppato ed eseguito esclusivamente in locale. Non richiede un account ChatGPT, servizi di hosting o procedure di pubblicazione. I comandi npm non caricano il progetto su servizi esterni.

## Avvio

Il server richiede Node.js 22.9 o superiore; per l’intera suite di sviluppo le dipendenze jsdom richiedono Node 22.22.2+, 24.15+ oppure 26+. Verificato qui con Node 24.16 su Windows.

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run admin:init
npm run dev
```

La configurazione esistente non va sovrascritta. `admin:init` chiede email, nome e password nel terminale (password nascosta), ed è disponibile solo se non esiste ancora un amministratore. Nessuna credenziale predefinita. Apri l’app e accedi con questo account; non serve configurare chiavi Musixmatch.

Apri `http://127.0.0.1:5173`. Il server di sviluppo accetta connessioni soltanto dal tuo computer. La porta è fissa: se è occupata, Vite lo segnala invece di cambiarla automaticamente.

Per servire la build locale con le stesse API e lo stesso database:

```powershell
npm run build
npm start
```

Il server serve l’app e `/api` sulla stessa origine, normalmente `http://127.0.0.1:3000`, ed è accessibile soltanto dal tuo computer. La porta è configurabile con `PORT`.

Per controllare la build tramite Vite puoi anche usare `npm run preview`, su `http://127.0.0.1:4173`. Premi `Ctrl+C` nel terminale per fermare un server.

I tre server e i comandi amministrativi usano `VOCALSHEET_DB` (predefinito `data/vocalsheet.sqlite`) e `VOCALSHEET_MEDIA_DIR` (predefinito `data/media`), fuori da `dist/` ed esclusi da Git. Mantieni DB e media come coppia: ogni directory media è legata a una sola installazione. Il percorso relativo è risolto dalla radice del checkout. Vite legge la configurazione `.env` e le varianti del proprio modo; i comandi Node leggono `.env`. Per condividere l’istanza mantieni lo stesso percorso. Le sessioni sono cookie: cambiare hostname richiede un nuovo accesso. Tutti i server restano su `127.0.0.1`.

## Account e dati

Ogni account ha libreria, testi, cover, scalette e impostazioni privati in SQLite, più audio privati nella directory media. Il nuovo account parte vuoto. I valori LocalStorage esistenti sono ignorati senza leggerli, modificarli o cancellarli; i vecchi backup browser non vengono importati. Questo passaggio parte intenzionalmente da zero.

**Amministrazione**, visibile nella navigazione agli admin, apre la pagina dedicata **Gestione utenti** nella SPA. La pagina offre riepilogo degli account, ricerca per nome/email, filtri per stato e ruolo ed elenco alfabetico con pagine da 20 utenti, in tabella su desktop e schede su mobile. **Nuovo utente** apre la creazione; **Gestisci** raccoglie le azioni sul singolo account. Permette creazione di utenti ordinari, modifica nome, disabilitazione/riattivazione, reset password e revoca delle sessioni. Le password temporanee generate sono mostrate una sola volta e vanno cambiate al primo accesso. La consegna avviene fuori dall’app. Non ci sono registrazione pubblica, recupero via email o accesso Google. L’admin gestisce gli account e vede soltanto i propri contenuti; chi possiede la macchina e il file DB ha comunque accesso tecnico ai dati.

Se perdi la password amministrativa, ferma eventuali operazioni in corso ed esegui `npm run admin:recover`: inserisci email dell’admin e una nuova password nel terminale. Il comando riattiva l’account e revoca le sue sessioni. Non passare password negli argomenti della shell. Non è possibile disabilitare l’ultimo admin attivo dal pannello.

Le sessioni scadono dopo 24 ore di inattività o 7 giorni assoluti. I cookie sono `HttpOnly`, `SameSite=Lax`, senza `Domain`; `VOCALSHEET_SECURE_COOKIE=0` serve per HTTP locale. Un eventuale uso di rete richiede un progetto separato con HTTPS e cookie `Secure`, non è abilitato da questa configurazione.

L’indicatore **Salvataggio in corso** compare soltanto durante una scrittura e scompare dopo il commit; gli errori restano visibili con i comandi di recupero. Le scritture sono serializzate e inviano la revisione: una scheda obsoleta riceve un conflitto e mantiene l’input. Scarica la **Copia di emergenza** prima di ricaricare. Se manca il server, le modifiche restano in memoria; **Riprova** controlla prima che il database non sia cambiato. Non vengono ripetute automaticamente le creazioni. Dopo una risposta persa con esito incerto occorre conservare la copia e ricaricare, evitando duplicati. La copia di emergenza include le cover già caricate in memoria e segnala quelle non disponibili. Elenca gli audio confermati esclusi e i file ancora selezionati: i byte audio sono inclusi soltanto nel backup completo.

## Impostazioni

Il componente Windows **VocalSheet Audio 0.4.1** riunisce preparazione MDX, collegamenti e lavori nella stessa finestra. Al primo avvio premi **Installa modello** nel passo 1 e conferma il download; quando compare **Modello MDX pronto**, collega il browser dal pannello Audio. Non servono il laboratorio o comandi PowerShell. Se il passo 1 manca, aggiorna il componente con il nuovo installer. [Procedura e diagnostica](companion/audio/README.md#finestra-unica--versione-041).

La finestra **Impostazioni** dispone di una barra laterale con cinque categorie: **Aspetto**, **Musixmatch**, **Audio locale**, **Dati e backup** e **Account**. Su schermi stretti le categorie compaiono sopra al contenuto. I comandi di backup si trovano in **Dati e backup**; il componente VocalSheet Audio in **Audio locale**. Da **Account → Cambia password**, **Torna alle impostazioni** annulla il cambio volontario senza uscire dall’account. Il cambio della password temporanea al primo accesso resta obbligatorio.

**Una pagina fatta per te** si apre dai comandi **Impostazioni di impaginazione** o **A4 verticale** nell’anteprima della scaletta e modifica soltanto la scaletta selezionata: carattere, dimensione, colonne e visibilità delle note restano indipendenti fra live. Le nuove scalette partono da 17 px, DM Sans, una colonna e note visibili; una duplicazione copia anche impaginazione, note e pitch. Il tema resta una preferenza generale dell’account.

**Note per il live** si trova in **Impostazioni nella scaletta**, insieme al pitch audio. Lo stesso brano può avere note diverse in ogni scaletta. Il foglio mostra una riga abbreviata, mantenendo anche l’attribuzione Musixmatch; la nota completa resta nel pannello.

Al primo avvio del server aggiornato la migrazione 007 copia l’impaginazione generale in ogni scaletta esistente, sposta le vecchie note in tutte le scalette che contengono il brano e rimuove `key` e `notes` dai dati condivisi del brano. Le note dei brani senza riferimenti in scaletta vengono eliminate. La stessa conversione si applica ai precedenti backup JSON v1 e `.vsb` v2. I nuovi backup conservano `layout` e `liveNotes` per scaletta: per ripristinarli senza perdere queste informazioni serve l’app aggiornata. I backup già esportati non vengono modificati.

### Backup

Nelle impostazioni, **Esporta backup** scarica a flusso i dati confermati del solo account in un archivio **.vsb**, formato `vocalsheet-database-backup` versione 2: workspace, cover e audio binari con hash SHA-256. **Importa backup** richiede conferma e valida tutti gli allegati prima di sostituire il workspace; credenziali e altri account restano invariati. Limite manifest: **100 MiB**, cover **5 MiB** ciascuna; gli audio rispettano i limiti configurati. Restano importabili i JSON versione 1, che ripristinano brani senza audio. Le vecchie versioni dell’app non leggono `.vsb`; i vecchi JSON LocalStorage restano rifiutati. Contratto e gestione degli errori in [docs/audio.md](docs/audio.md#contratto-del-backup-versione-2).

Il backup dell’installazione include tutti gli utenti, hash password, sessioni, BLOB e audio. Conserva insieme il file SQLite e la directory adiacente `<snapshot>.media` creata se sono presenti audio: il solo DB sarebbe una copia parziale. Conservalo in una cartella privata **fuori dal repository**, con autorizzazioni del solo proprietario (ACL su Windows). Il comando usa l’API snapshot SQLite anche con WAL attivo e rifiuta destinazioni già esistenti:

```powershell
npm run db:backup -- C:\VocalSheet-backups\istanza-2026-10-21.sqlite
```

Per ripristinare l’installazione:

1. Ferma **tutti** i server Vite/Node e i comandi che usano il DB.
2. Conserva in una cartella privata il database corrente e gli eventuali file `-wal` e `-shm`, senza separarli mentre un server è attivo. Il comando di ripristino rifiuta una destinazione esistente; non sovrascrive i dati.
3. Configura `VOCALSHEET_DB` come destinazione assente e `VOCALSHEET_MEDIA_DIR` come directory vuota per gli audio; conserva lo snapshot con la sua directory `.media`. Esegui `npm run db:restore -- C:\VocalSheet-backups\istanza-2026-10-21.sqlite`. Il comando verifica integrità e hash, copia gli allegati e rende definitivo il DB solo al termine.
4. Riavvia il server e accedi. Un ripristino dell’intera installazione riporta anche password e sessioni al momento dello snapshot; usa `admin:recover` se serve revocare quelle dell’admin.

Non copiare soltanto il file principale di un database aperto in WAL. Il ripristino completo, gli hash audio e il confronto dei BLOB sono coperti dai test con database e media temporanei.

## Musixmatch

La ricerca e il recupero dei testi usano una piccola estensione locale per Brave, Chrome o Edge. L’estensione apre una scheda Musixmatch nel browser che usi già: accedi normalmente sul sito e torna a VocalSheet. Non servono una chiave API, cookie copiati nel `.env` o credenziali Google nell’app.

### Installazione dell’estensione

Premi **Scarica estensione ZIP** in **Come installare l’estensione** nell’app (dopo l’accesso), quindi estrai l’archivio in una cartella stabile sul PC. Non serve avere il progetto.

1. Apri `brave://extensions`, `chrome://extensions` oppure `edge://extensions` nello stesso browser in cui usi VocalSheet e Musixmatch.
2. Attiva **Modalità sviluppatore** e scegli **Carica estensione non pacchettizzata** (il nome può variare leggermente tra browser).
3. Seleziona la cartella estratta `vocalsheet-musixmatch`, che contiene `manifest.json`. Per lo sviluppo puoi ancora selezionare `extension/musixmatch` nel checkout. Conserva la cartella dopo l’installazione.
4. Ricarica VocalSheet e apri **Impostazioni → Musixmatch**, oppure premi **Gestisci collegamento** nell’avviso della scheda Musixmatch nella finestra **Aggiungi brano**.
5. Premi **Collega Musixmatch**. Completa eventuali richieste di login nella scheda aperta, poi torna a VocalSheet e cerca il brano.

L’installazione avviene sul tuo computer senza pubblicare l’estensione o il progetto. Puoi anche consultare **Come installare l’estensione** direttamente nell’app.

In **Aggiungi brano → Musixmatch** il collegamento viene verificato automaticamente all’apertura della scheda e quando torni alla finestra VocalSheet. Se è attivo, compaiono direttamente i campi di ricerca. Se manca l’estensione, la scheda non è collegata o serve il login, un avviso **Gestisci collegamento** apre i comandi dedicati. **Torna alla ricerca** (oppure Esc) conserva campi e risultati già presenti.

Il collegamento usa una scheda Musixmatch dedicata per ciascuna scheda VocalSheet. Durante ricerca e importazione questa scheda naviga sulle pagine richieste: lasciala aperta. Puoi continuare a usare altre schede Musixmatch. Dopo un ricaricamento di VocalSheet il collegamento alla scheda viene ritrovato; dopo il riavvio del browser o dell’estensione può essere necessario premere nuovamente **Collega Musixmatch**. La sessione del sito continua a essere gestita dal browser. Quando Musixmatch richiede un nuovo accesso, lo completi nella scheda e riprovi l’operazione, senza modificare file.

**Scollega** rimuove il collegamento della scheda VocalSheet, mantenendo aperta la scheda Musixmatch e la sua sessione. Non equivale al logout sul sito. Dopo ogni aggiornamento dei file dell’estensione premi **Ricarica** nella gestione estensioni e ricarica anche VocalSheet.

### Come funziona

L’app comunica con il content script locale dell’estensione; il service worker naviga la scheda del sito su `/search?query=...` e `/lyrics/{artist_id}/{commontrack_id}`. La ricerca unisce titolo e artista e include il risultato migliore più i brani, eliminando i duplicati. Il parser legge il JSON `__NEXT_DATA__` e importa `trackInfo.data.lyrics.body`, mantenendo interruzioni di riga e attribuzione. Accetta anche il reindirizzamento alla pagina canonica `/lyrics/Artista/Brano`, solo se i dati confermano lo stesso ID Musixmatch (o la stessa coppia artista/commontrack). Una pagina di un altro brano viene rifiutata.

Solo i metadati normalizzati dei brani e il testo richiesto tornano a VocalSheet. L’estensione non richiede il permesso `cookies`, non legge le pagine Google o la pagina di autenticazione e non passa cookie, token, password o l’intera risposta Musixmatch a Node o alla pagina locale. In memoria di sessione conserva soltanto gli identificativi delle schede collegate. I permessi coprono le pagine `https://www.musixmatch.com/*` e un content script sulle pagine HTTP di `127.0.0.1` e `localhost`; il ponte si attiva soltanto sulle pagine con il marcatore VocalSheet, nel frame principale. Non usare l’app locale su indirizzi di rete diversi.

La ricerca dell’interfaccia non passa più dal proxy Node `/api/search` o `/api/lyrics`. Gli endpoint del proxy diagnostico sono disabilitati per impostazione predefinita. Se imposti `VOCALSHEET_DIAGNOSTICS=1`, richiedono un admin autenticato; non condividono la sessione Musixmatch del browser. Un’eventuale vecchia `MUSIXMATCH_API_KEY` in `.env` viene ignorata, e `VITE_API_BASE` non viene più usata dall’interfaccia.

Se manca l’estensione, il collegamento è interrotto, il sito richiede il login o la pagina cambia formato, l’app mostra un messaggio. Se fallisce il recupero del testo dopo aver trovato un risultato, il brano non viene salvato automaticamente vuoto: il messaggio rimane accanto al risultato, con **Riprova** e la scelta esplicita **Aggiungi senza testo**. Puoi quindi inserirlo manualmente o recuperarlo con la sincronizzazione. La disponibilità dipende da ciò che Musixmatch mostra nella scheda: l’estensione non aggira verifiche o restrizioni del sito e non garantisce che ogni risposta `403` scompaia. Puoi modificare il testo usando contenuti che hai il diritto di utilizzare.

### Origine e sincronizzazione manuale

Nell’editor del brano, **Crediti / copyright** permette di vedere e modificare l’attribuzione mostrata sul foglio A4, in stampa e nel PDF, anche per i brani manuali. È il campo `copyright` già conservato nel database e nei backup, non un campo autore separato. Se lasciato vuoto per un brano Musixmatch, il foglio mostra **Lyrics powered by Musixmatch**. La sincronizzazione manuale sostituisce anche questi crediti con quelli restituiti dal sito.

Nell’anteprima A4, il pulsante rotondo con la matita sul bordo del foglio apre **Modifica testo**, anche per i brani inseriti manualmente. Il comando è escluso da modalità palco, stampa e PDF; l’attribuzione resta nel foglio e l’origine è consultabile nell’editor.

Nell’anteprima e in **Solo lettura**, la rotella sopra il foglio regola lo zoom dal 50% al 300% della vista iniziale, mantenendo fermo il punto sotto il cursore. Trascina il foglio con il tasto sinistro per spostarlo. Dopo una modifica della vista compare **Ricentra foglio**, discreto in alto al centro: ripristina posizione e zoom con un’animazione breve, disabilitata se preferisci movimento ridotto. Con il focus sull’anteprima puoi usare **+ / −**, le **frecce** e **Home** per ripristinare. Zoom e posizione restano in memoria nella scheda e non modificano impaginazione, stampa, PDF o modalità palco.

I brani importati conservano fonte, ID Musixmatch, percorso e collegamento originale nel database e nel backup, anche dopo modifiche manuali. Nell’editor trovi l’origine e il link al sito. **Sincronizza con Musixmatch** è disponibile nella scheda del brano in libreria e nel menu del brano nella scaletta, quando esiste un collegamento originale valido.

Non viene effettuato alcun controllo automatico. La finestra chiede conferma prima di interrogare il brano originale: **Controlla e aggiorna** sostituisce testo e attribuzione e aggiorna titolo, artista, album e cover quando presenti nella risposta. Anche un testo modificato a mano viene sostituito; ID locale e riferimenti nelle scalette restano conservati. Note live e pitch appartengono alle scalette e non vengono modificati dalla sincronizzazione. I campi non forniti e la cover assente nella risposta mantengono il valore precedente. L’aggiornamento vale per tutte le scalette che usano il brano.

Se il testo non è disponibile, l’identità non corrisponde o il download della nuova cover fallisce, nessuna modifica viene applicata. Il server verifica sessione e revisione e salva brano e BLOB insieme; se non cambia nulla, segnala **Il brano è già aggiornato** senza incrementare la revisione. Con una vecchia estensione che restituisce solo testo vengono aggiornati solo testo e attribuzione: ricarica l’estensione e VocalSheet per ottenere anche i metadati.

**Modifica cover**, disponibile in libreria e nel menu Opzioni della scaletta, permette di caricare JPEG, PNG o WebP fino a 5 MiB e di rimuovere la copertina. La modifica riguarda il brano condiviso e si riflette in tutte le scalette, nel player e nei fogli. Le immagini sono BLOB privati inclusi nei backup; un errore conserva la cover precedente. Senza cover compare un simbolo musicale su sfondo con i colori del tema; A4, stampa e PDF mantengono colori fissi. Una sincronizzazione Musixmatch può sostituire anche una cover personalizzata.

Dopo l’importazione il server salva anche la cover pubblica come BLOB; anteprima, stampa e PDF usano `/api/covers/:id`, autenticato. È consentito soltanto il CDN HTTPS `s.mxmcdn.net`, senza redirect, credenziali o porte arbitrarie, con DNS pubblico vincolato alla connessione e verifica di firma/MIME JPEG, PNG o WebP. Se la cover non è disponibile l’importazione non scrive dati: puoi riprovare o scegliere esplicitamente **Salva senza cover**. I risultati non ancora salvati possono mostrare immagini remote.

La ricerca Musixmatch richiede Internet anche quando l’app viene eseguita in locale. Libreria, scalette, modifica dei testi ed esportazione PDF non richiedono Musixmatch.

## Audio, Deezer e YouTube Music

BPM e durata non sono più metadati del brano e non compaiono nell’editor, nei fogli A4, in stampa o nel PDF. La migrazione 008 li elimina dai brani già salvati; i vecchi backup JSON v1 e `.vsb` v2 restano importabili scartando questi due campi. I backup già esportati restano invariati.

Le durate delle card e i totali delle scalette usano esclusivamente la durata verificata del file audio completo salvato come **Traccia con voce**. Basi, anteprime e durate dichiarate nei cataloghi non contribuiscono. Senza traccia completa la card mostra **—** e il brano contribuisce zero al totale; caricamento, sostituzione e rimozione aggiornano subito il conteggio dopo il commit.

Dalle card della libreria, **Audio** apre un pannello laterale dedicato; nelle scalette si trova in **Opzioni → Audio del brano**, subito sotto **Modifica brano**. Il pannello è separato dall’editor del testo, con una **Traccia con voce** e una **Base senza voce**. Per un nuovo brano salva prima il testo, poi apri Audio dalla libreria o dal menu Opzioni della scaletta. La selezione del file avvia il caricamento; puoi ascoltarlo, sostituirlo e rimuoverlo. Gli originali sul PC restano invariati e tutte le scalette usano gli stessi allegati del brano.

Sono supportati **MP3** e **WAV PCM mono/stereo a 8/16 bit**. Valori iniziali: **100 MiB per file**, **due ore**, **10 GiB per account**, **due upload contemporanei per account**. Le variabili `VOCALSHEET_AUDIO_*` in [.env.example](.env.example) permettono di modificarli; non sovrascrivere `.env`. La sezione mostra quota usata, nome, durata e dimensione. La pulizia fisica dei file non più referenziati avviene all’avvio dopo sette giorni: lo spazio su disco può superare temporaneamente la quota degli allegati attivi.

**Play** direttamente sulla card avvia la traccia nella barra fissa in basso, senza dialog. Se manca un audio, Play è disabilitato. La barra offre versione, play/pausa, posizione, volume e chiusura, anche sul palco mobile. Cercare in libreria, cambiare vista o pagina dello stesso brano conserva l’ascolto; selezionare un altro testo lo ferma senza autoplay. Passare fra voce e base conserva la posizione e continua l’ascolto se era in corso; in pausa conserva anche la pausa. Se la nuova versione è più corta del punto raggiunto, resta ferma alla fine. La barra entra dal basso e scende alla chiusura con una breve dissolvenza; con movimento ridotto le transizioni sono immediate. Anche l’ascolto dal pannello Audio usa la barra fissa e continua quando chiudi il pannello. I controlli mantengono le proprie scorciatoie quando hanno focus. Player e pannello sono esclusi da A4, stampa e PDF. L’ascolto locale funziona senza Internet con il server acceso.

Nella barra, **−** e **+** cambiano la tonalità da **−12 a +12 semitoni**, mantenendo velocità e durata: due semitoni sono un tono. Il controllo compatto **PITCH**, accanto al selettore della versione a icone (microfono per la voce, nota musicale per la base), mostra il numero al centro: premilo per tornare a zero. Il pitch resta sulla stessa riga e mantiene l’altezza del player. L’ascolto dalla scaletta parte dalla variazione confermata. L’icona **Impostazioni nella scaletta** sulla card apre il pannello dedicato al brano in quella scaletta, dove **Salva nella scaletta** conferma la variazione per voce e base. Anche la piccola etichetta PITCH apre quel pannello quando l’ascolto proviene da una scaletta; un puntino segnala una prova non salvata. Nel pannello trovi destinazione, valore salvato e stato del salvataggio. Dalla libreria e nelle anteprime la variazione è temporanea e parte da zero. I file originali, testi e accordi non cambiano. Nelle card della scaletta compare la variazione confermata (per esempio **+1**); il pitch non compare nei fogli o nel PDF. Il metadato Tonalità del brano è stato rimosso. Serve un browser con Web Audio/AudioWorklet (Chrome, Edge o Brave aggiornati): se una variazione richiesta non è applicabile, il player resta fermo e permette di scegliere esplicitamente l’originale. Gli spostamenti ampi possono alterare timbro e qualità; la valutazione musicale resta all’ascolto nell’interfaccia.

I backup conservano le variazioni delle scalette. Per mantenerle nel ripristino usa l’app aggiornata: le versioni precedenti possono ignorare `pitchOffsets` e perderle, pur leggendo il resto del backup v2. I backup precedenti senza il campo restano importabili e partono da zero. [Contratto e verifiche](docs/audio.md#cambio-di-tonalità-nel-player).

Il pannello Audio è organizzato in tre schede: **File salvati** (aperta inizialmente, con ascolto e upload di traccia con voce e base), **Cerca e scarica** (catalogo e download) e **Crea una base** (collegamento locale, generazione e salvataggio della base). I file offrono collegamenti rapidi alla ricerca e alla generazione. Cambiare scheda conserva ricerca, file selezionati e lavori; durante upload o download un avviso permette di ritrovare l’operazione. Le schede si navigano anche con frecce, Home ed End; su mobile i file si dispongono in verticale. Formati e spazio restano consultabili in fondo a ogni scheda. Requisiti e durata delle bozze sono espandibili nella generazione. **YouTube Music** è il servizio predefinito a ogni apertura, anche per i brani già associati a Deezer. **Servizio audio** permette di passare a Deezer. Nella scheda **Cerca e scarica**, la ricerca è precompilata con titolo e artista: premi **Cerca**, oppure Invio, e scegli fra candidati ordinati per corrispondenza, album e durata. Ogni risultato mostra la cover restituita dal provider, con un segnaposto se assente, e **Scarica MP3** acquisisce e associa la versione nella traccia con voce. In **Altre opzioni** trovi **Associa senza scaricare**, il collegamento al servizio e l’anteprima Deezer quando disponibile. **Collegamento al catalogo** raccoglie l’associazione corrente e i comandi per scaricarla o rimuoverla; **Formati e spazio disponibile** mostra quota e limiti.

Il salvataggio è atomico con l’associazione del servizio scelto e conserva i dati editoriali del testo, l’eventuale base e l’associazione all’altro provider. Le cover dei risultati sono temporanee e non sostituiscono la cover del brano. Cambiare servizio o rimuovere un’associazione non sostituisce l’audio. Il pannello indica l’origine del file salvato; un fallimento conserva quello precedente.

Il download richiede la sessione del proprio account Deezer: aggiungi `VOCALSHEET_DEEZER_ARL=valore_del_cookie_arl` al `.env` esistente e riavvia il server. Non servono Python o FFmpeg. La sessione è unica per l’installazione e utilizzabile soltanto dagli amministratori locali; ricerca e anteprime funzionano senza credenziali. Il connettore usa endpoint interni e decifratura a flusso come il percorso di OnTheSpot; l’effettiva disponibilità dipende da account, territorio, catalogo e provider. **Flusso verificato con Deezer simulato; download sul servizio reale ancora da verificare.** Configurazione, limiti e contratto dei backup in [docs/audio.md](docs/audio.md#download-completo-da-deezer).

**YouTube Music** usa yt-dlp versione **2026.10.21 o successiva** e FFmpeg, disponibili agli utenti autenticati senza cookie YouTube. Il server cerca prima gli strumenti locali in `%LOCALAPPDATA%/VocalSheet/tools/yt-dlp/yt-dlp.exe` e `tools/ffmpeg/ffmpeg.exe`, poi nel `PATH`; su altri sistemi usa `~/.local/share/vocalsheet/tools/`. Puoi indicare percorsi diversi con `VOCALSHEET_YTDLP_PATH` e `VOCALSHEET_FFMPEG_PATH` nel `.env`, senza argomenti aggiuntivi. yt-dlp e FFmpeg lavorano a flusso nello storage privato, senza file intermedi di download né modifiche al `PATH`. Le ricerche mostrano fino a sei candidati con dettagli, senza selezione automatica. È stato verificato anche un download reale di prova, separato dai test simulati: dettagli e limiti in [docs/audio.md](docs/audio.md#youtube-music).

## Laboratorio per basi senza voce

La scheda **Crea una base** indica il passaggio corrente: **Collega → Genera → Ascolta e salva**. Il blocco espandibile **VocalSheet Audio** raccoglie collegamento, installer e preparazione del modello; si richiude quando il componente è pronto o viene recuperato un lavoro. La scheda centrale mostra sorgente, stato e azioni: ascolto e salvataggio in evidenza, download e scarto separati sotto. Requisiti e durata della bozza sono raccolti in un unico approfondimento espandibile.

Nel pannello **Audio → Crea una base** puoi collegare il [componente Windows locale](companion/audio/README.md), generare dall'originale salvato entro cinque minuti e 100 MiB e ascoltare il risultato. Solo MDX su CPU, MP3 stereo 44,1 kHz/256 kbit/s: possono restare voce, fruscii o strumenti attenuati. **Ascolta base generata** prepara l'anteprima senza autoplay: premi Riproduci nel player. La finestra audio è limitata; per ripartire dall'inizio riapri l'anteprima. **Salva base nel brano** conferma un'eventuale sostituzione e conserva provenienza e backup. Puoi anche scaricare o scartare la base. Con il componente 0.4.0, attendi **Generazione avviata: puoi chiudere la pagina**: prima di quel messaggio serve la scheda per trasferire l’originale. Dopo la presa in carico il componente prosegue e consegna direttamente una bozza privata al backend anche a browser chiuso. La campanella nell’header mostra il numero di basi pronte non ancora salvate, anche dopo la riapertura dello stesso account. Aprila e scegli una notifica per accedere ad **Audio del brano → Crea una base**, quindi premi **Salva base nel brano**. Aprire una notifica non la rimuove: rimane finché salvi, scarti o scade la bozza. I lavori in corso restano consultabili nel pannello Audio. La bozza dura **24 ore dalla ricezione**; si ascolta e scarica senza riabbinare il componente. Lascia il componente in esecuzione: la sua chiusura interrompe il calcolo, senza checkpoint; solo la consegna di un risultato completo può riprendere al riavvio. Logout/revoca della sessione invalidano la delega. Lavori e bozze sono esclusi dal backup finché non salvi la base. Upload e ascolto degli audio salvati funzionano anche senza componente.

Puoi generare basi in successione senza salvare o scartare quella precedente: apri **Audio → Crea una base** del nuovo brano. Il pannello mostra il lavoro di quel brano, mentre le altre bozze restano nella campanella. **Genera un’altra base** permette anche di ripetere la generazione sullo stesso brano. Resta ammessa una sola generazione attiva e un massimo di 20 basi pronte non ancora salvate per account. Ogni salvataggio confermato libera subito uno slot: le basi già salvate non rientrano nel limite, anche se la loro bozza temporanea è ancora disponibile. La quota audio continua ad applicarsi. Il pannello indica quando uno di questi limiti impedisce un nuovo avvio; un componente scollegato va ricollegato per generare, senza perdere le bozze recuperate.

Le fasi 5 e 5-bis del [piano](docs/piano-vocal-remover.md) sono implementate nel checkout, con capacità `durable-mdx-v1` in **0.4.0/protocollo 1**. Il confezionamento della fase 6 produce ora il bundle di sviluppo aggiornato: runtime e FFmpeg inclusi, avvio predefinito del servizio nativo, deleghe DPAPI e consegna autonoma; pesi separati e nessun download implicito. Le prove echo e file locale restano nelle impostazioni. I bundle storici 0.3.0 restano invariati e richiedono aggiornamento per generare dal brano. Licenze, firma e collaudo dell’installer su Windows pulito restano aperti; il [collaudo Windows pulito](companion/audio/packaging/windows-clean.md) è preparato separatamente e **non eseguito**. `releaseReady` resta false. [Artefatti e prove aggiornate](companion/audio/benchmark.md#bundle-040-dopo-la-fase-5-bis).

La [revisione della fase 6](companion/audio/THIRD_PARTY.md#bundle-di-sviluppo-040-input-controllati) distingue avvisi disponibili, provenienza tecnica e autorizzazione alla distribuzione. La build aggiornata esclude ImageMagick e Windows Performance Toolkit dal PATH; rimangono quattro DLL da System32 con diritti da verificare. Include gli avvisi fissati e lo snapshot FFmpeg già acquisito, senza dichiararlo sorgente corrispondente completo della build statica. I diritti sul preciso hash MDX restano aperti; è disponibile un installer di sviluppo locale, senza approvazione alla distribuzione.

In **Impostazioni → Audio locale** e **Audio del brano → Crea una base**, **Scarica installer Windows** scarica il pacchetto locale per Windows x64 quando disponibile. Installa e avvia VocalSheet Audio, poi premi **Collega VocalSheet Audio**. Il modello MDX si installa separatamente con consenso esplicito; il download dell’installer non avvia programmi o scarica modelli.

Il backend serve a flusso il solo file selezionato dall’amministratore tramite `VOCALSHEET_AUDIO_INSTALLER` (percorso assoluto oppure relativo al checkout). Se vuoto, su Windows cerca `%LOCALAPPDATA%/VocalSheet/downloads/VocalSheetAudio-setup.exe`; senza `LOCALAPPDATA` usa `~/.vocalsheet/downloads/VocalSheetAudio-setup.exe`. Conserva il pacchetto fuori dal repository e da `public/`/`dist/`. Sostituisci il file per aggiornare il download; se cambi la variabile, riavvia il server. Non è prevista ricerca online della versione più recente. La rotta `GET /api/downloads/audio-installer` supporta anche HEAD e richiede un account autenticato dopo il cambio password obbligatorio. Senza file valido restituisce 503; la UI mostra che l’installer non è disponibile. Il pacchetto attuale è una build di sviluppo 0.4.0: questo collegamento non cambia `releaseReady: false` o gli esiti dei collaudi documentati.

Per provare il collegamento, usa l'ambiente Python già preparato (senza reinstallare dipendenze o scaricare pesi):

```powershell
$audioDev = Join-Path $env:TEMP 'vocalsheet-audio-development'
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py --root "$audioDev/runtime" serve
```

Lascia aperta la finestra **VocalSheet Audio — collegamenti locali**. In **Impostazioni → Audio locale**, premi **Collega VocalSheet Audio**, confronta origine e codice e premi **Approva** nella finestra locale. La prova di scambio fino a **1 MiB** resta disponibile. **Prova separazione MDX** usa il modello già installato nella cache scelta: nessun download implicito. **Scarica base temporanea** salva a flusso tramite il selettore file di Chrome/Edge; **Annulla e scarta lavoro** arresta il motore e scarta i temporanei. Il risultato scade cinque minuti dopo il completamento. Revoca, logout, lease scaduto e chiusura nativa fermano worker e figli prima della pulizia. La generazione e il download sul computer non modificano il brano; soltanto **Salva base nel brano** richiede il commit applicativo. Conflitti e rifiuti conservano il risultato temporaneo entro la scadenza; un commit incerto richiede ricaricamento senza ripetizioni automatiche. Il backup ripristina la base anche senza originale o componente. [Contratto](docs/audio.md#persistenza-mdx--incremento-fase-4).

Il servizio usa solo `127.0.0.1:47831` e ammette esattamente le origini HTTP `127.0.0.1:5173`, `:4173`, `:3000`. Se la porta è occupata, segnala l'errore senza sceglierne un'altra. Token soltanto in memoria, lease 45 secondi, abbinamento 60 secondi e scadenza assoluta un'ora. Reload/logout richiedono un nuovo abbinamento. Nel bundle aggiornato basta aprire **VocalSheet Audio.exe**; senza argomenti si avvia il servizio, mentre `lab` apre il laboratorio separato. Comandi, limiti e verifiche nel [README del componente](companion/audio/README.md#collegamento-browser--fase-2) e nel [protocollo locale](companion/audio/protocol.md).

## Funzionalità

**Le mie scalette** apre l’elenco con ricerca per nome e descrizione, ordinamento per nome (A–Z/Z–A) o numero di brani e pagine da 20 risultati. La barra laterale mantiene fino a cinque collegamenti rapidi, includendo la scaletta attiva. Aprendo una scaletta, il percorso nell’header diventa **Le mie scalette → Nome scaletta**: premi **Le mie scalette** per tornare all’elenco conservando ricerca, ordinamento e pagina nella sessione corrente. Ricerca e ordinamento non modificano i dati salvati o l’ordine dei brani. All’accesso viene riaperta la scaletta attiva, se presente.

- Tema chiaro o scuro, con pulsante rapido nella barra superiore e scelta **Sistema / Chiaro / Scuro** in **Impostazioni → Aspetto**. La preferenza è privata per account e salvata in SQLite; di default segue il dispositivo. All’accesso si usa il tema di sistema. I fogli A4 restano bianchi in anteprima, stampa e PDF.
- Creazione, modifica, duplicazione ed eliminazione delle scalette, con nome e descrizione facoltativa.
- Libreria locale con ricerca per titolo, artista e album; creazione e modifica dei brani.
- Drag & drop dei brani, con alternative accessibili “Sposta verso l’alto” e “Sposta verso il basso”.
- Editor di testo con sezioni `[STROFA]`, `[RITORNELLO]`, `[BRIDGE]`; note per il live nelle impostazioni del brano in scaletta.
- Anteprima A4 con impaginazione automatica a una o due colonne, intestazione su ogni pagina e indicazione delle continuazioni.
- Carattere e dimensione del testo configurabili.
- PDF lato client dell’intera scaletta, della pagina visibile o di intervalli come `1-3, 5`.
- Stampa A4 con la stessa selezione di pagine e regole `@media print`.
- Modalità palco con navigazione tramite frecce, Page Up/Down e barra spaziatrice; Esc per uscire.
- SQLite con workspace privati, account amministrati, audio privati e backup completo `.vsb` con ripristino transazionale.
- Gestione di liste vuote, errori del server, conflitti tra schede e copertine mancanti.

Le modifiche ai brani della libreria si riflettono in tutte le scalette che li contengono. I dati restano sul disco della macchina che esegue il server, separati per account: usa il backup per trasferirli o conservarli. La prima visita carica i caratteri da Google Fonts; senza rete vengono utilizzati i caratteri di sistema. Per l’uso locale senza Internet mantieni il server avviato. Non è una PWA con service worker.

Dalla libreria, il pulsante **+** apre **Aggiungi alle scalette**: scegli una o più destinazioni e conferma. Nessuna scaletta viene preselezionata; quelle che contengono già il brano sono indicate come **Già presente** e non vengono duplicate. Annullare non modifica le scalette.

## PDF e impaginazione

Il motore usa misure del testo effettive via Canvas. Suddivide le righe rispettando la larghezza della colonna, gestisce parole molto lunghe, sposta i titoli delle sezioni per mantenerli con le prime righe ed evita overflow verticali. Il PDF è generato da Canvas a doppia risoluzione e incorporato in jsPDF: supporta i caratteri disponibili nel browser, le copertine e l’impaginazione a due colonne. Il PDF è raster e il testo non è selezionabile. Per un PDF con testo selezionabile usa **Stampa → Salva come PDF**.

## Verifica

```powershell
npm test
npm run build
npx playwright install chromium
npm run test:extension
npm audit
```

I test comprendono intervalli PDF, paginazione lunga e Unicode, riordino, isolamento DB/API, sessioni, CSRF, revisioni, backup con BLOB, rollback simulato, contratti del proxy Musixmatch con risposte simulate e interazioni DOM per creazione scalette, aggiunta/modifica brani, lettura, ricerca, impostazioni e salvataggio. I test DOM non sostituiscono una verifica visiva in un browser reale. I test browser verificano anche accesso, gestione utenti, conflitti, mobile/tastiera, cover offline, stampa e download PDF. Le API sono inoltrate a server HTTP/SQLite temporanei, senza account di prova nel database Vite riusato. Caricano realmente l’estensione in un profilo Chromium temporaneo e simulano il sito per verificare login richiesto, scadenza, importazione e riconnessione. Non usano né modificano il tuo profilo personale. La verifica sul sito reale richiede l’installazione dell’estensione e l’accesso a Musixmatch nel tuo browser; i test simulati non la sostituiscono.

## Struttura

```text
src/main.js         Interfaccia, flussi, lettore, PDF e backup
src/style.css       Design responsive e stampa A4
src/model.js        Validazione, riordino e intervalli di pagine
src/pagination.js   Suddivisione testi in pagine e colonne
src/data.js         Stato iniziale vuoto
src/api-client.js   HTTP, CSRF, revisione e coda di operazioni specifiche
src/musixmatch-client.js  Collegamento dell’app all’estensione
extension/musixmatch/     Estensione locale caricabile nel browser
server/db.mjs       SQLite e migrazioni numerate in server/migrations/
server/auth.mjs     Password scrypt, sessioni, CSRF e utenti
server/app-api.mjs  API del workspace e gestione utenti
server/covers.mjs   Download CDN limitato e BLOB
server/backups.mjs  Backup portabili con hash e ripristino
server/cli.mjs      Setup/recupero admin e snapshot installazione
server/api.mjs      Proxy diagnostico Musixmatch, disabilitato di default
server/index.mjs    Server di produzione e asset statici
public/covers/      Copertine originali SVG
tests/             Test di logica, API e interazione DOM
```

Stack: JavaScript vanilla, Vite, CSS personalizzato, Lucide, jsPDF, SQLite tramite `better-sqlite3` (versione esatta nel lockfile). Verificato su Windows con Node 24.16; il driver dichiara Node >=22, il progetto richiede >=22.9. Il CSS personalizzato permette un design coerente e una stampa precisa senza una dipendenza aggiuntiva da Tailwind.

## Sviluppo con agenti

[AGENTS.md](AGENTS.md) contiene le istruzioni operative, i vincoli e le verifiche da scegliere in base alla modifica. La [mappa dell'architettura](docs/architecture.md) descrive moduli e flussi; il [registro delle decisioni](docs/decisions.md) raccoglie le scelte attuali da preservare. Per interventi sull'estensione si applicano anche le [istruzioni dedicate](extension/musixmatch/AGENTS.md).

Il [piano per tracce audio e integrazione Deezer](docs/piano-audio.md) è implementato per upload, player, storage privato, backup, catalogo e connettore di download con sessione personale. [docs/audio.md](docs/audio.md) documenta il comportamento effettivo e distingue le prove simulate dalla verifica del download Deezer reale, ancora da eseguire.

## Licenza

Il codice originale di VocalSheet è disponibile sotto [licenza MIT](LICENSE). Librerie, runtime, codec e modelli conservano le proprie licenze e attribuzioni: la MIT del progetto non concede diritti sui pesi MDX o sui componenti di terzi. Per il componente audio e i materiali necessari alla distribuzione consultare [companion/audio/THIRD_PARTY.md](companion/audio/THIRD_PARTY.md).
