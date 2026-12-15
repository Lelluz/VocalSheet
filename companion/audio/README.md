# VocalSheet Audio — laboratorio e collegamento locale

I file [catalog.json](vocalsheet_audio/assets/catalog.json) e [catalog.sig](vocalsheet_audio/assets/catalog.sig) vanno copiati senza modificare i byte. Le [regole Git](vocalsheet_audio/assets/.gitattributes) impediscono la conversione automatica dei fine riga nel checkout Windows. Non rigenerare la firma per compensare una copia alterata.

## Finestra unica — versione 0.4.1

L'avvio ordinario apre **VocalSheet Audio** con tre passi nella stessa finestra: **1. Prepara il modello**, **2. Collega VocalSheet**, **3. Gestisci le generazioni**. Il modello MDX viene verificato in background all'apertura. Se manca, **Installa modello** chiede il consenso al download di circa 50,3 MiB e mostra avanzamento e **Annulla download**. **Verifica modello** ricontrolla una cache già presente, senza rete. Download, controlli e annullamento non bloccano il collegamento; chiudere il programma annulla il download e attende la pulizia dei suoi temporanei.

Non servono il laboratorio o PowerShell per preparare l'uso normale. L'installer crea un solo collegamento al programma principale e rimuove il vecchio collegamento del laboratorio durante l'aggiornamento, conservando AppId, directory, cache e risultati. Il laboratorio `lab` resta disponibile soltanto come strumento di sviluppo da riga di comando. Le sezioni storiche sotto descrivono anche versioni precedenti.

La capacità aggiuntiva `model-status-v1` comunica lo stato limitato del modello tramite identificazione e heartbeat, senza percorsi o log e senza rotte HTTP di installazione. Il browser spiega quale passo completare e disabilita la generazione finché il modello non è pronto; **Aggiorna stato modello** forza una rilettura senza attendere il successivo heartbeat. Anche il servizio rifiuta nuovi lavori se il modello non è pronto. I componenti precedenti restano compatibili col protocollo 1, ma richiedono l'installer aggiornato per la finestra unica. Catalogo firmato, consenso, hash, limiti, worker senza rete e salvataggio esplicito restano invariati.

Prototipo **Windows x64 / CPU**, separato dall'applicazione Node. Genera un MP3 locale con runtime Python e FFmpeg privati. Non legge SQLite, `.env`, directory media o profili browser. L'avvio senza argomenti (oppure `serve`) apre la finestra di collegamento nativo e il servizio loopback 0.4.1/protocollo 1, capacità `durable-mdx-v1` e `model-status-v1`. Il laboratorio separato richiede `lab` e non apre porte. Il browser salva nel brano soltanto su azione esplicita; il componente scambia solo byte e metadati. Licenze e condizioni di distribuzione restano aperte.

Il [piano](../../docs/piano-vocal-remover.md) comprende il laboratorio, il collegamento della fase 2 e un incremento della fase 3: trasferimento audio, worker MDX, stato, risultato scaricabile, annullamento e pulizia dalle impostazioni. La fase 4 aggiunge nelle impostazioni lettura degli originali salvati e salvataggio esplicito della base con provenienza e backup; la fase 5 integra il percorso nel pannello Audio con onboarding, anteprima a memoria limitata e stato riapribile. Il sorgente è 0.4.1/protocollo 1; la fase 5-bis aggiunge lavori persistenti nel backend e consegna autonoma dopo la presa in carico; i bundle 0.1.0 precedenti non contengono questo servizio aggiornato.

Il primo corpus musicale completo ha dato quattro successi tecnici MDX, ma un ascolto su quattro è non accettabile per fruscii nei passaggi vocali. RoFormer sulla prima traccia completa ha raggiunto il timeout di trenta minuti senza risultato. Le [evidenze e i giudizi](benchmark.md#primo-corpus-musicale-completo-autorizzato) restano invariati; l'utente accetta i limiti di MDX senza altri confronti o approvazioni d'ascolto. Il servizio usa solo MDX/CPU, MP3 stereo 44,1 kHz/256 kbit/s e limite applicativo cinque minuti. Il laboratorio conserva dieci minuti sperimentali. L’anteprima della fase 5 usa lo stesso player browser, senza cambiare motore o protocollo. Windows pulito è rinviato, non superato; la distribuibilità non è approvata.

## Collegamento browser — fase 2

Con l'ambiente già installato, dalla radice del checkout:

```powershell
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py --root "$audioDev/runtime" serve
```

`$audioDev` indica la directory esterna del proprio ambiente; quello precedente è `%TEMP%/vocalsheet-audio-development`. `--root` sceglie cache e temporanei del componente, mai DB/media dell'app. Senza `--root` usa la directory privata del laboratorio. L'avvio non scarica modelli né avvia inferenze: apre **VocalSheet Audio** e HTTP su **127.0.0.1:47831**. Una porta occupata causa errore visibile senza fermare processi altrui. Chiudere la finestra arresta il calcolo e pulisce i suoi temporanei; i risultati completi già conservati possono riprendere la sola consegna, come descritto nella fase 5-bis.

1. Apri VocalSheet su `http://127.0.0.1:5173`, `:4173` o `:3000`, accedi e apri **Impostazioni → Audio locale**.
2. Premi **Collega VocalSheet Audio**. Nella finestra nativa confronta origine esatta e codice di sei cifre e premi **Approva**; **Rifiuta** scarta la richiesta. Scade dopo 60 secondi.
3. Scegli un file di prova da 1 byte a 1 MiB. Il browser lo scambia in blocchi da 64 KiB, verifica tutti i byte restituiti e scarta il temporaneo. Non viene generata o salvata una base.
4. **Scollega questa scheda** rimuove il collegamento corrente, conservando i lavori autonomi accettati; **Revoca** nella finestra locale revoca il collegamento selezionato. La UI riceve la revoca al prossimo heartbeat (10 secondi) o richiesta. File e token non sono recuperabili da un altro collegamento.

### Prova MDX — incremento fase 3

Dopo l'abbinamento, **Prova separazione MDX** trasferisce un MP3/WAV scelto dal computer, entro **100 MiB e cinque minuti**. Il controllo della durata avviene sulla decodifica reale, prima di caricare il modello; file malformati/troncati falliscono. Occorre la cache MDX verificata: se manca, il lavoro fallisce con `CONSENT`, senza rete. Per installarla premi **Installa modello** nel passo 1 della finestra principale e conferma il download.

Un solo lavoro attivo nell'istanza, senza coda. Trasferimento massimo cinque minuti, elaborazione massimo trenta minuti, risultato conservato cinque minuti **dal completamento**, sempre entro lease e autorizzazione assoluta. Le fasi compaiono nelle impostazioni e rimangono riapribili nella stessa scheda. **Scarica base temporanea** usa un writable del selettore file Chrome/Edge, verifica hash e intervalli prima di confermare la copia, senza raccogliere l'audio in un Blob. Nei browser senza questo selettore la prova comunica il limite. **Annulla e scarta lavoro** elimina sorgente e risultato dopo l'arresto reale del worker/figli; il posto resta occupato durante l'arresto. Scadenza, revoca, logout e chiusura hanno la stessa pulizia. Nessun recupero dopo reload.

Le sorgenti e i risultati sono in `browser-runs`, con marcatore e lock per la pulizia degli interrotti al successivo lavoro. I temporanei del motore restano in `runs`, con i budget esistenti di 8 GiB RAM aggregata, 512 MiB intermedi, 32 MiB risultato e 1 MiB log. L'avvio del trasferimento richiede 868 MiB liberi, il Runner ricontrolla il proprio minimo di 768 MiB. Non vengono letti DB/media o accettati percorsi/URL dal browser. La fase 4 permette anche **Brano con traccia salvata → Genera dalla traccia salvata → Salva base nel brano**, con conferma della sostituzione. Nel percorso storico il browser trasferiva il risultato allo staging Node a blocchi. Per gli originali salvati il percorso corrente usa invece lavori persistenti e consegna delegata, descritti sotto; il componente continua a non conoscere DB/media o credenziali generali. Rifiuti e conflitti conservano il risultato temporaneo entro le scadenze; un commit incerto richiede ricaricamento senza ripetizioni automatiche. Backup e ascolto della base confermata non richiedono originale o componente. [Contratto applicativo](../../docs/audio.md#persistenza-mdx--incremento-fase-4). Nel pannello **Audio → Base senza voce** lo stesso percorso comprende collegamento, generazione e **Ascolta base generata**: anteprima MediaSource MP3 senza autoplay, finestra limitata e seek solo nei dati disponibili. **Riproduci** avvia l’ascolto; riaprire l’anteprima riparte dall’inizio. Il controller conserva identità e messaggi alla chiusura del pannello; scarto/revoca/logout liberano player e letture. Cambiare originale blocca il salvataggio del risultato precedente, ancora scaricabile se pronto. [Contratto fase 5](../../docs/audio.md#anteprima-mdx-e-pannello-audio--fase-5).

Le scadenze e le revoche effimere descritte in questa sezione si applicano alle prove da file delle impostazioni. Per il percorso dal brano vale la sezione seguente. Il controller diagnostico vive fuori dalla modale. Token solo in memoria, lease 45 secondi, massimo un'ora assoluta; le scadenze di upload, elaborazione e risultato sono distinte come sopra. Logout e reload dimenticano i segreti e tentano la revoca; se non arriva, interviene il lease. Non è promesso recupero del lavoro. Host/Origin/CORS, tentativi, risorse e rotte in [protocol.md](protocol.md). Solo i tre URL esatti sopra: niente `localhost`, altre porte o cloud.

Le prove E2E sono nella suite npm esistente. Richiedono l'ambiente Python già preparato con Tk e le dipendenze fissate; non installano nulla. Eseguire con DB/media temporanei anche per Vite e controllare le porte occupate prima dell'avvio:

```powershell
$browserTest = Join-Path $env:TEMP ('vocalsheet-audio-browser-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $browserTest | Out-Null
$env:VOCALSHEET_DB = Join-Path $browserTest 'test.sqlite'
$env:VOCALSHEET_MEDIA_DIR = Join-Path $browserTest 'media'
$env:VOCALSHEET_AUDIO_PYTHON = "$audioDev/venv/Scripts/python.exe"
npm run test:browser -- companion.spec.mjs
# Prova aggiuntiva esplicita del vero MDX, con copia temporanea di cache già verificata:
$env:VOCALSHEET_AUDIO_TEST_RUNTIME = "$audioDev/runtime"
npm run test:browser -- companion.spec.mjs --grep 'MDX reale|base persistente \(real\)'
Remove-Item Env:VOCALSHEET_AUDIO_TEST_RUNTIME
# Per i browser installati, opzionale e senza download:
$env:VOCALSHEET_TEST_BROWSER = 'chrome' # oppure 'msedge'
npm run test:browser -- companion.spec.mjs
Remove-Item Env:VOCALSHEET_TEST_BROWSER
```

Le variabili valgono per quella sessione PowerShell; usare una sessione di test separata. Profili e backend HTTP/SQLite sono temporanei; la vera finestra Tk nascosta viene azionata dall'harness via stdin. La suite ordinaria usa worker di fixture; il test `MDX reale` opt-in copia e verifica una cache esistente e compie vera inferenza sintetica, senza download. Permesso/trasporto e versione incompatibile sono simulati. Non sono prove HTTPS/cloud, installer, Windows pulito o di qualità musicale. [Esiti fase 2](benchmark.md#collegamento-browser--incremento-fase-2) e [fase 3](benchmark.md#lavori-mdx-dal-browser--incremento-fase-3).

## Lavori autonomi dal brano — fase 5-bis

Avvia il sorgente **0.4.0** con il comando `entry.py --root ... serve` sopra: i bundle storici 0.3.0 restano invariati e non implementano questa capacità. Il primo trasferimento richiede un collegamento approvato. Solo quando compare **Generazione avviata: puoi chiudere la pagina**, input completo e delega sono stati accettati e registrati anche nel backend. A quel punto reload, scheda nascosta o chiusura del browser non annullano il lavoro. Rimangono necessari componente e backend locali; la sospensione del PC può sospendere il calcolo.

Il supervisore contatta soltanto l’origine backend del collegamento fra le tre ammesse, senza cookie/CSRF/password, proxy o redirect. Il worker rimane senza rete. Controlla direttamente la sessione originaria circa ogni cinque secondi durante il calcolo, senza rinnovarla; logout, revoche amministrative, disabilitazione o scadenza lo arrestano quando osservati. Un backend assente non prolunga la delega. Le bozze già ricevute restano accessibili soltanto al proprietario autenticato, anche con una nuova sessione.

Un solo calcolo/upload per istanza, un lavoro attivo per account, quattro risultati in attesa per istanza/account. L’input va preso in carico entro cinque minuti. La delega dura al massimo 24 ore ed entro la validità della sessione originaria. Un risultato completo viene conservato localmente entro tale scadenza (quindi mai oltre 24 ore dal completamento), in `deliveries`, distinto da `runs` e `browser-runs`: manifest atomico, hash verificato e delega separata cifrata con DPAPI CurrentUser. Nessun token in chiaro nei manifest/log. La consegna verifica sempre lo stato prima di ripetere blocchi/finalizzazione dopo risposte perse; retry 1–30 secondi. Al riavvio si riprende soltanto una consegna completa, ricontrollando hash e scadenza. Un manifest di calcolo interrotto viene riconciliato come interrotto, senza nuova inferenza automatica.

La bozza nel backend dura **24 ore dalla ricezione**, conta nella quota insieme a ricezioni e base precedente e non modifica il brano. Indicatore sotto la barra superiore, anteprima MP3 a finestra limitata, download a blocchi e **Salva base nel brano** funzionano senza il vecchio abbinamento. Scarto e annullamento sono espliciti; conflitti, originale cambiato o brano eliminato conservano la bozza scaricabile entro la scadenza. L’esito incerto del commit richiede ricaricamento, senza retry automatico. Backup portabile: solo audio confermati; restore interrompe i lavori e invalida le deleghe. Contratti: [API](../../docs/audio.md#lavori-persistenti-e-bozze--fase-5-bis), [supervisore](protocol.md#consegna-autonoma--fase-5-bis).

La finestra nativa distingue collegamenti e lavori autonomi e offre **Revoca lavoro** anche per consegne recuperate. Chiudere la finestra interrompe il calcolo e conserva solo i risultati già completi in attesa di consegna. Non sono previsti avvio automatico con Windows, notifiche push o ripresa dell’inferenza.

## Bundle locale con runtime incluso — fase 6, sviluppo 0.4.1

La build produce una cartella `VocalSheetAudioProbe` con interprete, librerie e convertitore inclusi; il nome della cartella resta compatibile con gli artefatti precedenti. Apri **VocalSheet Audio.exe**: si avvia il servizio **0.4.1/protocollo 1**, capacità `durable-mdx-v1` e `model-status-v1`, senza console, download o inferenza automatica. Nel pannello **Audio → Base senza voce** collega, confronta codice/origine nella finestra nativa e approva. Dopo **Generazione avviata: puoi chiudere la pagina**, il supervisore continua senza browser e consegna la bozza privata al backend locale con delega limitata, protetta su disco da DPAPI CurrentUser. Alla riapertura ascolta l'anteprima e scegli **Salva base nel brano**, con conferma per la sostituzione. Il componente non conosce DB/media. Chiudere la finestra interrompe il calcolo; al riavvio riprende soltanto la consegna dei risultati già completi, entro la delega. I bundle storici 0.3.0 e i loro report restano invariati e non offrono queste funzioni.

Per il laboratorio separato esegui `& './VocalSheet Audio.exe' lab`: conserva selettore dei candidati, installazione con consenso e risultati desktop. Per installare soltanto MDX nella cache privata, dopo consenso esplicito: `& './VocalSheet Audio Probe.exe' install-model --model mdx-karaoke --consent`. Non eseguire questi comandi di installazione durante prove offline che riusano una cache verificata. Il servizio senza cache valida restituisce `CONSENT` e non scarica nulla.

Programma e modelli sono distinti. La cache verificata risiede in `%LOCALAPPDATA%/VocalSheet/Audio/probe-v1/models`, i temporanei in `runs`, i risultati desktop in `results`. La GUI del laboratorio conserva questi risultati per la valutazione: il lease del collegamento browser non si applica a questi file. I temporanei vengono rimossi a fine lavoro; dopo un crash, il successivo avvio di un lavoro pulisce soltanto le directory riconosciute dal proprio marcatore e con lock libero, senza seguire collegamenti. Dopo l'installazione del candidato il worker non può aprire connessioni e la separazione è offline. Nessun avvio automatico o privilegio amministrativo. Il pacchetto cartella è un artefatto di sviluppo; l'installer finale e la firma Windows non sono ancora collaudati.

### Generazione non riuscita dopo l'installazione Windows

L'installer include il programma e il convertitore, ma **non il modello MDX**. Anche con il componente collegato, la generazione non può iniziare finché il modello non è installato nella cache dello stesso utente Windows. Il Runner restituisce `CONSENT` prima di avviare il worker se il modello manca o non supera la verifica. Nei lavori autonomi dal brano il backend conserva soltanto lo stato finale `error`: il messaggio **Elaborazione non riuscita. Controlla modello, formato e risorse nel componente** non identifica la causa. Nelle prove temporanee delle impostazioni, invece, il client distingue `CONSENT`. Il messaggio generico da solo non prova che manchi il modello.

Per installare MDX con la versione 0.4.1:

1. Dal menu Start apri **VocalSheet Audio**. Se manca il passo **1. Prepara il modello**, aggiorna il programma con il nuovo installer.
2. Premi **Installa modello** e conferma il download di circa **50,3 MiB**. Attendi **Modello MDX pronto**. Il download richiede Internet; non parte automaticamente dall'installer o dalla generazione.
3. Torna a VocalSheet, premi **Aggiorna stato modello** se necessario e avvia una nuova generazione. Il lavoro già fallito non riparte automaticamente. La finestra principale deve restare aperta.

In alternativa, da PowerShell, questo comando esprime il consenso al download e verifica il modello prima di attivarlo:

```powershell
& "$env:LOCALAPPDATA\Programs\VocalSheet Audio Probe\VocalSheet Audio Probe.exe" install-model --model mdx-karaoke --consent
```

Se hai scelto una cartella di installazione diversa, usa gli eseguibili in quella cartella. Non passare `--root` per l'uso ordinario: una root di test diversa non installa il modello nella cache usata dal componente avviato dal menu Start. Se l'errore persiste con cache verificata, controlla il limite di cinque minuti e il log locale `%LOCALAPPDATA%/VocalSheet/Audio/probe-v1/last-engine-error.log`, quando presente; il log può contenere percorsi personali e non va condiviso integralmente.

I limiti **sperimentali** sono 100 MiB, 10 minuti, 30 minuti complessivi, 8 GiB di memoria aggregata del worker e figli, 512 MiB di temporanei, 32 MiB di risultato e 1 MiB di log. Servono almeno 768 MiB liberi per iniziare. Il supervisore campiona uso disco/RSS ogni 100 ms: il limite disco è controllato periodicamente, non è una quota di filesystem. Il limite memoria è un Job Object Windows. Questi valori non costituiscono requisiti prestazionali approvati.

## Sviluppo riproducibile

Python **3.13 x64** per lo sviluppo, mai per il backend Node. Dalla radice del checkout, in PowerShell, usare una nuova directory esterna:

```powershell
$audioDev = Join-Path $env:TEMP 'vocalsheet-audio-dev'
python -m venv "$audioDev/venv"
& "$audioDev/venv/Scripts/python.exe" -m pip install -r companion/audio/requirements-win-cpu.lock
& "$audioDev/venv/Scripts/python.exe" -m pip check
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py info
```

Il lock fissa anche le dipendenze transitive; è specifico per Windows x64/Python 3.13. `audioread` è esplicita perché il motore la importa direttamente ma Librosa 1 non la installa più. Non usare un ambiente Python globale o ereditare configurazioni FFmpeg dal server. L'installazione delle dipendenze richiede rete; il worker no.

Da `companion/audio`, con lo stesso interprete:

```powershell
& "$audioDev/venv/Scripts/python.exe" -m unittest discover -s tests -v
```

I test veloci usano directory temporanee e processi di fixture. La prova reale è separata:

```powershell
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py --root "$audioDev/runtime" install-model --model mdx-karaoke --consent
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py --root "$audioDev/runtime" separate 'C:/audio/autorizzato.wav' "$audioDev/base.mp3" --model mdx-karaoke --report "$audioDev/report.json"
```

Il candidato alternativo è `bs-roformer`. Il selettore del laboratorio serve al confronto; non è il selettore di modelli dell'applicazione previsto fuori dal MVP. Gli URL e le configurazioni sono esclusivamente quelli del catalogo incluso, firmato Ed25519 con chiave pubblica fissata nel codice. Dimensione e SHA-256 sono ricontrollati prima dell'uso, con attivazione della cache solo dopo il download completo. Una cache corrotta richiede consenso a riscaricare. Nessun manifest remoto o modello fornito da una pagina web. Il catalogo è di prototipo e non equivale alla firma di un installer.

`tools/prepare-catalog.py` firma un catalogo con una chiave privata esterna. Non genera né distribuisce chiavi private. Per un cambio di chiave pubblica serve revisione del programma; non è accettata una chiave dentro il manifest.

## Misure, corpus e confezionamento

Per la ricerca su testi sincronizzati usare il [protocollo karaoke](karaoke-evaluation.md)
e il [resoconto della sessione 1](karaoke-session1.md). Gli strumenti
`tools/benchmark_karaoke.py`, `tools/prepare_karaoke_corpus.py` e
`tools/benchmark_karaoke_controls.py` sono prototipi CLI separati: non aggiungono
funzioni al servizio o al pacchetto installato. Il catalogo sperimentale,
firmato con chiave distinta, non modifica i due modelli del catalogo ordinario.
Ambiente, cache, input e risultati devono restare esterni al checkout.

Il [seguito della ricerca karaoke](karaoke-session1-followup.md) aggiunge
`tools/prepare_karaoke_jamendo.py`: cache pubbliche fissate nei cataloghi
`tools/karaoke-assets/jamendo-sources.json` e `italian-sources.json`, hash
obbligatori e acquisizione soltanto con `--download-sources`. Questi sono
cataloghi di corpus, separati dal catalogo firmato dei tre checkpoint; non
installano pesi. Il comando ordinario usa solo file già presenti. Per ogni
traccia prepara anche un CSV privato vuoto per la revisione umana indipendente.
`tools/audit_karaoke.py` valuta report già calcolati: le regioni ricavate dai
riferimenti non sono un rilevatore operativo di qualità. Riproduzione e
attività rimaste nel resoconto; nessuna capacità karaoke nel servizio 0.4.1.

`tools/benchmark.py` prepara un corpus sintetico deterministico e accetta, separatamente, un file reale autorizzato. I report non contengono il suo percorso o nome. Non aggiungere i file personali al repository o ai pacchetti. I risultati non attestano la qualità su altri brani. Le misure e i limiti delle prove sono in [benchmark.md](benchmark.md).

```powershell
& "$audioDev/venv/Scripts/python.exe" companion/audio/tools/benchmark.py "$audioDev/misure" --runtime "$audioDev/runtime" --consent
& "$audioDev/venv/Scripts/python.exe" companion/audio/tools/build.py "$audioDev/pacchetto"
& "$audioDev/venv/Scripts/python.exe" companion/audio/tools/check-bundle.py "$audioDev/pacchetto/dist/VocalSheetAudioProbe" --runtime "$audioDev/runtime" --report "$audioDev/bundle-check.json"
```

Il benchmark richiede entrambi i candidati se non si limita `--models`; `--consent` autorizza soltanto i download mancanti. Per aggiungere una prova reale si passa `--input 'C:/audio/autorizzato.mp3'`: viene usato un estratto di 20 secondi dal secondo 30, configurabile entro 60 secondi. Il test del bundle usa un tono sintetico, una cache MDX già verificata e un ambiente figlio senza Python o FFmpeg nel `PATH`. Non sostituisce una VM priva degli strumenti di sviluppo né la prova musicale.

Per misurare tracce **intere**, senza estrarre o troncare l'input, usa `--full`. Puoi ripetere `--input` fino a 20 file autorizzati e `--repeat` da 1 a 5; ogni coppia modello/input viene elaborata serialmente, con un processo nuovo per ripetizione. `--skip-synthetic` esclude i quattro casi sintetici brevi. Restano applicati i limiti sperimentali del worker, inclusi dieci minuti, 100 MiB e trenta minuti di timeout: una traccia fuori limite fallisce, senza essere ridotta a un estratto. `--full` non si combina con valori personalizzati di `--start` o `--seconds`.

```powershell
& "$audioDev/venv/Scripts/python.exe" companion/audio/tools/benchmark.py "$audioDev/tracce-complete" --runtime "$audioDev/runtime" --input 'C:/audio/autorizzato-1.mp3' --input 'C:/audio/autorizzato-2.wav' --full --skip-synthetic --repeat 2 --models bs-roformer
```

Usa una directory di output nuova, esterna al repository; input, pesi e cache devono restare esterni. Gli input sono solo letti e le basi ricevono nomi anonimi e numerati. Anche nel report gli input sono identificati soltanto da numero d'ordine, hash e caratteristiche audio; conserva fuori dal repository la corrispondenza e le valutazioni d'ascolto. La cartella di output contiene audio, quindi non va versionata o condivisa automaticamente.

`benchmark.json` usa un contratto di report `reportVersion: 2` distinto dai backup dell'app. È aggiornato con sostituzione atomica prima e dopo ogni prova: `preparing`/`running` indicano una sessione incompleta, `complete` che tutte le prove pianificate sono riuscite, `failed` almeno un errore e `interrupted` l'annullamento con Ctrl+C. I risultati precedenti sono conservati. Timeout e annullamenti durante il worker riportano anche i picchi campionati disponibili; gli errori prima del suo avvio possono non avere misure. I messaggi d'eccezione e i log del motore sono esclusi dal report. Il codice d'uscita è 0 solo per `complete`, 1 per fallimenti, 2 per configurazione non valida e 130 per interruzione. Un arresto forzato può lasciare `running`: non equivale al successo e non viene ripreso automaticamente.

Il supervisore attende l'uscita di tutti i processi del Job Object prima della pulizia, anche su Ctrl+C; per il rilascio ritardato degli handle Windows ritenta per massimo tre secondi soltanto gli errori di condivisione/lock. Le misure restano relative alla macchina corrente: la serializzazione riguarda i lavori del benchmark, non impedisce ad altri programmi di consumare CPU. Per un confronto controllato evita altre build/elaborazioni. Le ripetizioni non svuotano la cache del sistema e non attestano avvio a freddo, qualità musicale, disponibilità GPU o collaudo su Windows pulito.

`tools/build.py` crea il bundle PyInstaller cartella in una directory esterna, con inventario delle dipendenze/licenze e hash dei file del pacchetto. Conserva anche gli avvisi chiamati `LICENCE` e il `LICENSE.txt` del runtime Python, che non appartiene all'inventario pip; se manca quest'ultimo, rifiuta la build prima di avviarla. `binary-inventory.json` registra patch Python e provenienza delle evidenze FFmpeg: versione/configurazione e dichiarazione `-L` vengono estratte dal codec confezionato, dopo il controllo dell'hash. La dichiarazione `-L` non sostituisce testo integrale GPL, sorgenti corrispondenti o avvisi delle librerie collegate; `releaseReady` resta falso.

La build raccoglie anche i [materiali upstream fissati](packaging/notices/sources.json): Cython, flatbuffers, wrapper samplerate e testi GPL/FFmpeg/Gyan. Li verifica per dimensione e SHA-256 e li copia offline in `licenses/upstream`, senza scaricare nulla. I supplementi pip valgono solo per nome/versione esatti; `environmentWithoutLicenseFiles` conserva le omissioni dell'ambiente, `withoutLicenseFiles` quelle rimaste dopo la raccolta. Zero omissioni testuali non significa conformità dei binari, dei pesi o dei sorgenti corrispondenti. Il bundle storico non è stato riscritto.

Il processo PyInstaller usa un ambiente dedicato: PATH limitato a CPython e System32, profilo e cache PyInstaller nuovi nella destinazione esterna, senza ereditare PYTHONPATH, proxy o configurazioni del codec. `build-environment.json` registra la policy; `native-inputs.json` riconcilia per byte ogni file nativo con TOC, RECORD pip e installazione Python. Le eventuali DLL di sistema restano input tecnici locali con diritti di ridistribuzione non attestati: ripulire il PATH non produce un SDK di ridistribuzione verificato.

Per usare gli input ufficiali Microsoft già presenti, aggiungere `--msvc-redist-dir <Visual-Studio/VC/Redist/MSVC/versione>`. La build richiede le tre DLL CRT `msvcp140.dll`, `msvcp140_1.dll`, `msvcp140_atomic_wait.dll` e OpenMP `vcomp140.dll` nelle rispettive directory x64; le include esplicitamente e registra percorso relativo, dimensione/hash e provenienza `explicit-msvc-redistributable`. Non scarica runtime, non eredita questa scelta dall'ambiente e non attesta l'abilitazione del distributore alla licenza Visual Studio. Il nuovo bundle include anche `LICENSE.txt` MIT del codice VocalSheet, verificato contro `LICENSE` del checkout mediante un input con scope `repository`; le licenze delle dipendenze restano separate.

Per includere lo snapshot FFmpeg **già acquisito**, aggiungere a `tools/build.py` l'opzione `--ffmpeg-source <archivio-locale>`. Accetta soltanto i 15.900.622 byte con SHA-256 `02fa6d9827da3b6786e4df821218cc036db2b4481e7f48267c2dcda695633afc`, copiandoli offline in `licenses/source` con una revisione che dichiara la corrispondenza completa **non verificata**. Non scarica l'archivio e non lo considera sufficiente per script, patch e tutte le librerie della build statica. Provenienza, testi disponibili e autorizzazione alla distribuzione sono verifiche separate.

La configurazione `packaging/installer.iss` descrive un installer Inno Setup per utente, senza avvio automatico e senza modificare la cache dei modelli. Richiede un compilatore Inno Setup installato esplicitamente per produrre l'installer; non lo installa né lo esegue da sé. La firma e il collaudo su Windows pulito rimangono condizioni di rilascio. La [revisione delle fonti upstream](THIRD_PARTY.md#verifica-upstream-del-22-ottobre-2026) identifica precisamente le conferme mancanti sui pesi e i materiali mancanti del pacchetto.

### Verifica degli artefatti aggiornati

Il bundle include `component-version.iss` (versione unica per l'installer), `build-inputs.json` (hash dei sorgenti/configurazioni, incluso il verificatore), `packaged-binaries.json` (DLL/PYD/EXE effettivamente presenti), inventari delle dipendenze e `license-review.json` con le lacune. Il manifest registra versione, protocollo e capacità. Gli avvisi disponibili e i METADATA sono conservati con hash. La raccolta dell'ambiente pip include strumenti di build: non dimostra l'inclusione di ogni pacchetto nel binario. Nessuno di questi inventari dichiara `releaseReady: true`.

`check-bundle.py` richiede la versione corrente 0.4.1/protocollo 1 e `durable-mdx-v1`, rifiuta file alterati, mancanti, duplicati o aggiunti, confronta tutti i moduli congelati dei due EXE con il sorgente corrente (compresa consegna autonoma/DPAPI) e verifica firma/hash della cache MDX. La vera inferenza CLI usa una **copia temporanea** della sola cache MDX; non modifica la cache originale, non scarica pesi e non usa file personali. Il report comprende SHA-256 del manifest, numero e dimensione dei file. Il PATH del processo contiene solo System32; non è un collaudo su Windows pulito. Questo smoke CLI non dimostra la continuità del lavoro dal browser.

Il percorso opt-in corrente è `audio-jobs.spec.mjs --grep 'lavoro autonomo \(bundle\)'`. Impostare `VOCALSHEET_AUDIO_BUNDLE` alla cartella verificata, `VOCALSHEET_AUDIO_TEST_RUNTIME` alla cache già verificata e `VOCALSHEET_AUDIO_PYTHON` al venv esistente, poi usare `npm run test:browser -- audio-jobs.spec.mjs --grep 'lavoro autonomo \(bundle\)'`. Il vecchio test `base persistente (bundle)` è sostituito: l'inoltro browser verso un backend su porta casuale non esercita la nuova consegna diretta. Il nuovo caso serve la build `dist/` e un backend con DB/media temporanei sulla porta fissa **127.0.0.1:3000**, senza mock del trasporto nativo. Verifica presa in carico, reload, browser interamente chiuso oltre il vecchio lease, consegna, riapertura, ascolto senza autoplay, salvataggio esplicito e backup/restore.

`npm run test:browser -- audio-bundle.spec.mjs` aggiunge assenza reale del listener backend durante MDX, risultato completo locale, riavvio del vero EXE dalla stessa root, recupero DPAPI e sola consegna; revoca nativa del lavoro, annullamento backend, revoca amministrativa delle sessioni, disabilitazione e logout durante il worker; compatibilità con un eseguibile storico indicato esplicitamente in `VOCALSHEET_AUDIO_LEGACY_BUNDLE`. Il solo harness esterno prepara cache/profili temporanei, avvia `VocalSheet Audio.exe --root <root-temporanea>` senza comando e con PATH ripulito e verifica il proprietario del listener. Approvazione e chiusura avvengono nella **vera finestra nativa**, senza endpoint privilegiati o flag di approvazione nel pacchetto. Confrontare codice/origine riportati nel terminale; premere **Revoca lavoro** per l'ID indicato durante `separate` quando richiesto, e chiudere la finestra entro 30 secondi alla richiesta di chiusura. Il test di recupero richiede una chiusura intermedia e una finale; riusa il solo profilo temporaneo e campiona i processi worker ogni 100 ms, verificando zero nuove inferenze nell'istanza riavviata. Nei cinque casi di revoca il lease è rinnovato prima di ciascun nuovo trasferimento, senza heartbeat durante il worker; il test di continuità a browser chiuso resta separato. L'harness richiede uscita zero e pulisce solo i propri temporanei. Senza variabili esplicite i casi sono saltati. Eseguire le suite sulla porta 47831 **in serie**. [Collaudo effettivo sul bundle](benchmark.md#collaudo-nativo-del-bundle-040--seguito-della-fase-6).

Installer, firma, upgrade/rollback e disinstallazione su macchina pulita hanno una [procedura separata, NON ESEGUITA](packaging/windows-clean.md). Il mantenimento di AppId/percorso/cache nella configurazione non sostituisce quel collaudo.

Per compilare un **installer di sviluppo**, con un compilatore Inno già acquisito e verificato esplicitamente, usare `tools/build-installer.py <bundle> <nuova-directory-esterna> --compiler <percorso-ISCC.exe> --compiler-sha256 <hash-del-compilatore>`. L'hash richiesto è quello di **ISCC.exe**, distinto dall'hash dell'installer di Inno. Il comando non cerca o installa strumenti: verifica manifest e versione del bundle, compila la configurazione del checkout in ambiente temporaneo e ricontrolla che gli input non siano cambiati. Conserva `compile.log`, l'EXE e `installer-build.json` con hash di compilatore, script, manifest e risultato. Rifiuta directory esistenti o nel checkout/bundle, e non sovrascrive artefatti. Non firma o installa il risultato e mantiene `releaseReady: false`; compilazione, conformità e collaudo su Windows pulito restano verifiche distinte.

Inno 6 richiede percorsi inferiori a MAX_PATH per tutti gli input: se necessario copiare il bundle integro in una directory temporanea corta, ricontrollando il manifest; lo strumento rifiuta preventivamente percorsi troppo lunghi. L'installer di sviluppo ora compilato con Inno 6.7.3 verificato include la schermata MIT e può evitare i collegamenti con `/NOICONS`. Il [dossier del nuovo artefatto](benchmarks/package-release-review-2026-10-23.json) distingue compilazione e prove effettive sul computer di sviluppo dai casi Windows pulito ancora NON ESEGUITI. Nessun aggiornamento degli artefatti o dei report storici.

Per riconciliare un bundle esistente, conservare i TOC della **stessa build** e riusare il suo ambiente fissato:

```powershell
& "$audioDev/venv/Scripts/python.exe" companion/audio/tools/reconcile-bundle.py "$audioDev/pacchetto/dist/VocalSheetAudioProbe" --build-dir "$audioDev/pacchetto/build/probe" --report "$audioDev/riconciliazione.json"
```

Il comando è offline e non esegue inferenze o modifiche al pacchetto; il report deve essere nuovo ed esterno al checkout/bundle. Verifica manifest, inventario nativo, byte delle sorgenti locali di DLL/PYD/EXE e nomi PYZ dei due eseguibili rispetto ai TOC. Distingue distribuzioni pip, installazione Python, eseguibili generati e file dal PATH della build. Non autentica i TOC o le wheel, non rileva tutte le dipendenze incorporate e non concede diritti. La [revisione del bundle storico](THIRD_PARTY.md#seguito-della-revisione-del-23-ottobre-2026) ha individuato **48 DLL da installazioni della macchina di build**: prima del rilascio servono input di ridistribuzione verificati o una nuova build controllata. La sola prova di esecuzione con PATH ripulito non risolve la provenienza.

Consulta [THIRD_PARTY.md](THIRD_PARTY.md) prima di distribuire alcun artefatto: le licenze dei pesi non sono deducibili dalla sola licenza MIT del wrapper. Il progetto non scarica automaticamente modelli all'avvio.
