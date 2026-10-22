# VocalSheet Audio — laboratorio e collegamento locale

Prototipo **Windows x64 / CPU**, separato dall'applicazione Node. Genera un MP3 locale con runtime Python e FFmpeg privati. Non legge SQLite, `.env`, directory media o profili browser, non cambia i brani. Il comando esplicito `serve` apre anche il servizio loopback della fase 2; il laboratorio senza argomenti non apre porte. L'utente ha scelto MDX per il primo rilascio locale pianificato; licenze e condizioni di distribuzione restano aperte.

Il [piano](../../docs/piano-vocal-remover.md) comprende ora il laboratorio della fase 1 e un incremento funzionante della fase 2: abbinamento, versione, scambio di un piccolo file e revoca dalle impostazioni VocalSheet. Worker collegato al servizio, API di salvataggio e pannello di generazione restano da implementare. Il sorgente è 0.2.0; i bundle 0.1.0 misurati in precedenza non vengono aggiornati automaticamente.

Il primo corpus musicale completo ha dato quattro successi tecnici MDX, ma un ascolto su quattro è non accettabile per fruscii nei passaggi vocali. RoFormer sulla prima traccia completa ha raggiunto il timeout di trenta minuti senza risultato. Le [evidenze e i giudizi](benchmark.md#primo-corpus-musicale-completo-autorizzato) restano invariati; l'utente accetta i limiti di MDX per iniziare l'integrazione locale senza altri confronti o approvazioni d'ascolto. Il piano prevede CPU, profilo MP3 stereo 44,1 kHz/256 kbit/s già provato, anteprima e salvataggio esplicito, con limite applicativo iniziale di cinque minuti ancora da implementare. Il laboratorio conserva per ora i dieci minuti sperimentali. Il collaudo su Windows pulito è rinviato, non superato; la distribuibilità non è approvata.

## Collegamento browser — fase 2

Con l'ambiente già installato, dalla radice del checkout:

```powershell
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py serve
```

`$audioDev` indica la directory esterna del proprio ambiente; quello precedente di sviluppo è `%TEMP%/vocalsheet-audio-development`. Il comando non usa `--root`, cache, SQLite, media o `.env` e non avvia download o inferenza. Apre **VocalSheet Audio — collegamenti locali** e HTTP su **127.0.0.1:47831**. Una porta occupata causa un errore visibile; nessun processo altrui viene fermato. La chiusura della finestra revoca tutto e arresta il servizio.

1. Apri VocalSheet su `http://127.0.0.1:5173`, `:4173` o `:3000`, accedi e apri **Impostazioni → VocalSheet Audio**.
2. Premi **Collega VocalSheet Audio**. Nella finestra nativa confronta origine esatta e codice di sei cifre e premi **Approva**; **Rifiuta** scarta la richiesta. Scade dopo 60 secondi.
3. Scegli un file di prova da 1 byte a 1 MiB. Il browser lo scambia in blocchi da 64 KiB, verifica tutti i byte restituiti e scarta il temporaneo. Non viene generata o salvata una base.
4. **Revoca collegamento audio** revoca la scheda corrente; **Revoca** nella finestra locale revoca il collegamento selezionato. La UI riceve la revoca al prossimo heartbeat (10 secondi) o richiesta. File e token non sono recuperabili da un altro collegamento.

Il controller vive fuori dalla modale. Token solo in memoria, lease 45 secondi, massimo un'ora assoluta e temporanei conservati al massimo cinque minuti. Logout e reload dimenticano i segreti e tentano la revoca; se la richiesta non arriva, interviene il lease. Non è promesso recupero del lavoro. Host/Origin/CORS, tentativi ripetuti, risorse e tutte le rotte sono fissati in [protocol.md](protocol.md). Sono ammessi soltanto i tre URL esatti sopra: niente `localhost`, altre porte o dominio cloud.

Le prove E2E sono nella suite npm esistente. Richiedono Python con Tk, senza installare dipendenze del motore; puoi indicare l'interprete già preparato. Eseguire con DB/media temporanei anche per il server Vite, e controllare eventuali porte occupate prima dell'avvio:

```powershell
$browserTest = Join-Path $env:TEMP ('vocalsheet-audio-browser-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $browserTest | Out-Null
$env:VOCALSHEET_DB = Join-Path $browserTest 'test.sqlite'
$env:VOCALSHEET_MEDIA_DIR = Join-Path $browserTest 'media'
$env:VOCALSHEET_AUDIO_PYTHON = "$audioDev/venv/Scripts/python.exe"
npm run test:extension -- companion.spec.mjs
# Per i browser installati, opzionale e senza download:
$env:VOCALSHEET_TEST_BROWSER = 'chrome' # oppure 'msedge'
npm run test:extension -- companion.spec.mjs
Remove-Item Env:VOCALSHEET_TEST_BROWSER
```

Le variabili valgono per quella sessione PowerShell; usare una sessione di test separata. I test impiegano profili temporanei, un backend HTTP/SQLite temporaneo e la vera finestra Tk nascosta, azionata dal solo harness tramite stdin. Errori di permesso/trasporto e versione incompatibile sono simulati; non dimostrano una revoca reale del permesso browser. Non sono inferenze, prove HTTPS/cloud o di Windows pulito. Nessun nuovo bundle/installer è attestato dalla sola suite di collegamento. Esiti nel [benchmark](benchmark.md#collegamento-browser--incremento-fase-2).

## Prova senza Python installato

La build produce una cartella `VocalSheetAudioProbe` con interprete, librerie e convertitore inclusi. Apri `VocalSheet Audio.exe`: scegli un originale, un candidato e **Installa candidato…**. La finestra mostra dimensione e stato delle licenze prima del consenso. **Genera una base di prova** avvia un processo separato; **Annulla elaborazione** lo termina con i figli. **Salva copia della base…** crea un nuovo file, senza sovrascrivere l'originale. Aprilo nel lettore preferito per la valutazione d'ascolto.

Programma e modelli sono distinti. La cache verificata risiede in `%LOCALAPPDATA%/VocalSheet/Audio/probe-v1/models`, i temporanei in `runs`, i risultati desktop in `results`. La GUI del laboratorio conserva questi risultati per la valutazione: il lease del collegamento browser non si applica a questi file. I temporanei vengono rimossi a fine lavoro; dopo un crash, il successivo avvio di un lavoro pulisce soltanto le directory riconosciute dal proprio marcatore e con lock libero, senza seguire collegamenti. Dopo l'installazione del candidato il worker non può aprire connessioni e la separazione è offline. Nessun avvio automatico o privilegio amministrativo. Il pacchetto cartella è un artefatto di sviluppo; l'installer finale e la firma Windows non sono ancora collaudati.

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

La configurazione `packaging/installer.iss` descrive un installer Inno Setup per utente, senza avvio automatico e senza modificare la cache dei modelli. Richiede un compilatore Inno Setup installato esplicitamente per produrre l'installer; non lo installa né lo esegue da sé. La firma e il collaudo su Windows pulito rimangono condizioni di rilascio. La [revisione delle fonti upstream](THIRD_PARTY.md#verifica-upstream-del-22-ottobre-2026) identifica precisamente le conferme mancanti sui pesi e i materiali mancanti del pacchetto.

Consulta [THIRD_PARTY.md](THIRD_PARTY.md) prima di distribuire alcun artefatto: le licenze dei pesi non sono deducibili dalla sola licenza MIT del wrapper. Il progetto non scarica automaticamente modelli all'avvio.
