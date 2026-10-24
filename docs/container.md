# Pacchetto container: primo incremento cloud

Il pacchetto si costruisce e si collauda in locale. Non è una release cloud completa: non crea VM, account, DNS, registri o pipeline e non carica il progetto. Le decisioni di perimetro del [piano cloud](piano-cloud.md) restano aperte.

## Immagine e dati

Il Dockerfile usa Node 24.16.0 su Debian Bookworm slim, fissato anche per digest. Build e runtime condividono l'ABI Linux; `npm ci` usa il lockfile e lo stadio di build dispone dei compilatori per `better-sqlite3`. Il runtime contiene dipendenze di produzione, frontend compilato, server, migrazioni, moduli condivisi e file per lo ZIP dell'estensione. Non include compilatori, Python, yt-dlp, FFmpeg o il componente Windows.

I pacchetti dei compilatori arrivano dai repository Debian e il driver può usare un binario precompilato upstream: non si promette una build identica byte per byte. La promozione futura dovrà riusare il digest dell'immagine ottenuta e collaudata.

`.dockerignore` esclude tutto salvo una lista di sorgenti necessarie: `.env`, Git, database, media, snapshot, profili browser e artefatti del componente non entrano nel contesto. Non passare segreti come argomenti di build. La build non apre il database.

L'app gira come `node` (UID/GID 1000), con immagine in sola lettura nel Compose, `/tmp` effimero e volume privato `/var/lib/vocalsheet` per **entrambi** `workspace.sqlite` e `media/`. Il volume è separato per progetto Compose e non monta i dati personali del checkout. Mantieni una sola istanza applicativa per volume su filesystem locale: non scalare il servizio e non condividere WAL su storage di rete.

## Prova locale

Richiede Docker Engine Linux e Compose; l'override HTTPS richiede Compose 2.24.4+ per `!reset`. Comandi PowerShell dalla radice del checkout. Passa sempre `--env-file`: altrimenti Compose può leggere automaticamente `.env` del checkout per l'interpolazione. Nessun `env_file` del servizio carica quel file nel container.

```powershell
$containerDirectory = Join-Path $env:LOCALAPPDATA 'VocalSheet/containers'
New-Item -ItemType Directory -Force $containerDirectory | Out-Null
$containerEnv = Join-Path $containerDirectory 'local.env'
if (-not (Test-Path $containerEnv)) { Copy-Item deploy/local.env.example $containerEnv }
docker build -t vocalsheet:local .
docker compose --env-file $containerEnv -p vocalsheet-container -f compose.yaml up -d --no-build --wait
docker compose --env-file $containerEnv -p vocalsheet-container -f compose.yaml exec app node server/cli.mjs admin:init
```

Apri `http://127.0.0.1:3000`. L'installazione parte senza account, brani e scalette; la CLI chiede la password con input nascosto. Se la porta è occupata, identifica il processo senza fermarlo o cambiare origine automaticamente. Il binding `0.0.0.0` dell'app è interno al container; Compose pubblica soltanto su loopback.

```powershell
docker compose --env-file $containerEnv -p vocalsheet-container -f compose.yaml up -d --no-build --force-recreate --wait
docker compose --env-file $containerEnv -p vocalsheet-container -f compose.yaml down
```

Ricreazione e `down` conservano il volume. **`down --volumes` cancella i dati**: il collaudo lo usa soltanto sui propri progetti temporanei. L'immagine non contiene i dati del volume.

## Topologia HTTPS predisposta

`compose.https.yaml` rimuove la porta dell'app e aggiunge Caddy 2.10.2 fissato per digest, con certificati/configurazione persistenti. Solo il proxy pubblica 80 e 443, ancora su `127.0.0.1` per default. Riferimenti: [opzioni Docker Compose](https://docs.docker.com/reference/compose-file/services/), [Caddy reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

Copia `deploy/https.env.example` fuori dal checkout, in un file distinto per ambiente e con autorizzazioni private. Imposta l'immagine già costruita e l'origine HTTPS esatta, senza slash finale, sulla porta standard 443. Non inserire ARL personali nell'immagine o condividere credenziali fra ambienti. Il futuro rilascio dovrà promuovere il digest verificato, senza ricostruire il tag.

```powershell
docker compose --env-file PERCORSO_ENV_ESTERNO -p vocalsheet-quality -f compose.yaml -f compose.https.yaml config --quiet
```

Questo comando controlla la configurazione senza avviarla. L'avvio usa gli stessi file con `up -d --no-build --wait`. Un dominio pubblico richiede DNS, raggiungibilità ACME e una decisione esplicita di esposizione: `VOCALSHEET_PROXY_BIND=0.0.0.0` renderebbe pubbliche le porte del proxy. Nessuna esposizione o distribuzione esterna è stata eseguita. Il test usa soltanto `https://localhost` e la CA locale Caddy, senza provare Let's Encrypt o un dominio reale.

La rete dedicata usa `172.30.83.0/29`, configurabile con `VOCALSHEET_PROXY_SUBNET`: controlla le reti esistenti prima dell'avvio. Solo app e proxy devono collegarsi a questa rete, i cui indirizzi sono fidati per leggere `X-Forwarded-For`. Caddy sostituisce l'header con l'IP del client TCP e rimuove `Forwarded` e `X-Real-IP`. Altri container, proxy o CDN richiedono una revisione del modello di fiducia.

Il server valida `VOCALSHEET_PUBLIC_ORIGIN` all'avvio e impone il suo Host a pagine e API, incluse le rotte native. Le scritture conservano Origin esatto, controllo cross-site, CSRF e revisione. HTTPS richiede `VOCALSHEET_SECURE_COOKIE=1`; HTTP richiede 0. Gli header inoltrati non determinano protocollo o Host. I limiti login usano l'IP inoltrato solo da peer esplicitamente fidati e accettano un unico IP valido; catene e valori malformati ricadono sul peer. In npm queste opzioni sono facoltative e il binding predefinito resta `127.0.0.1`.

## Snapshot e recupero

Le CLI esistenti copiano insieme SQLite e audio immutabili con pin. Non copiare il solo SQLite aperto in WAL. La destinazione deve essere fuori da `/app`, senza snapshot precedente; conserva insieme `.sqlite` e directory adiacente `.sqlite.media` quando presente.

Esempio PowerShell con directory esterna già predisposta e scrivibile dall'UID 1000:

```powershell
$snapshotDirectory = 'D:/VocalSheet-backups'
docker compose --env-file $containerEnv -p vocalsheet-container -f compose.yaml run --rm --no-deps --volume "${snapshotDirectory}:/backups" app node server/cli.mjs db:backup /backups/installation.sqlite
```

Per recuperare usa un **nuovo progetto con volume vuoto**, a server di destinazione fermi:

```powershell
docker compose --env-file $containerEnv -p vocalsheet-restore -f compose.yaml run --rm --no-deps --volume "${snapshotDirectory}:/backups:ro" app node server/cli.mjs db:restore /backups/installation.sqlite
```

Avvia la destinazione soltanto quando la porta prevista è disponibile, oppure su una macchina isolata. Su Linux prepara la directory backup con proprietà UID/GID 1000 e permessi privati. Il mount `/backups` è limitato al comando e non viene servito dal web. Restore invalida le deleghe dei lavori; password/sessioni generali tornano allo snapshot e le scritture successive possono andare perse. Conservazione, cifratura, copie fuori VM, allarmi, revoche e RTO/RPO restano da definire.

## Salute, arresto e limiti

`GET /healthz` e `HEAD /healthz` sono pubblici e indipendenti dall'Host per le sonde interne: stato 200/503, solo `{ "ok": true/false }`, `Cache-Control: no-store`. Verificano il processo e una lettura SQLite, senza certificare spazio libero, integrità completa, media o provider.

SIGTERM/SIGINT fermano l'accettazione di connessioni e attendono anche gli handler asincroni dei client scollegati. Dopo 25 secondi chiudono le connessioni residue, con altri cinque secondi per l'annullamento. L'API/SQLite viene chiusa solo a handler conclusi. Se restano operazioni bloccate il processo termina con errore senza chiudere SQLite sotto un handler vivo; al riavvio resta la riconciliazione esistente. Compose concede 35 secondi.

Limiti iniziali app: 768 MiB, una CPU, 128 processi; Caddy: 128 MiB, mezza CPU, 64 processi. Log Docker ruotati in tre file da 10 MiB per servizio, senza access log HTTP abilitati. Sono impostazioni iniziali, non misure di capacità.

Restano esclusi: origini cloud Musixmatch, consegna HTTPS del componente Windows, scelta/abilitazione dei provider, strumenti Linux versionati yt-dlp/FFmpeg e UI delle funzioni rinviate. Lo ZIP è scaricabile ma l'estensione autorizza ancora solo le origini locali. L'immagine non è pronta per una prima release cloud completa.

## Collaudo ripetibile

```powershell
npm test
npm run build
docker build -t vocalsheet:cloud-local .
node tests/container-smoke.mjs
```

La prova richiede libere le porte 3000, 80 e 443 e la subnet indicata; non sceglie alternative. Usa progetti Compose casuali, configurazione/snapshot temporanei, account sintetico e WAV generati. Verifica avvio vuoto, UID non privilegiato, runtime senza dati personali/strumenti di sviluppo, login, persistenza dopo ricreazione, HTTPS locale, cookie Secure, CSRF, revisione, upload da 100 MiB in blocchi di 64 KiB, Range privati, export `.vsb`, ZIP estensione, snapshot/restore con hash integrale dell'audio e SIGTERM. Rimuove solo i propri container, reti, volumi e temporanei; conserva l'immagine. `VOCALSHEET_TEST_IMAGE` seleziona un'altra immagine locale già costruita.

Esito del 24 ottobre 2026: `npm test` **122/122**, build Vite e immagine Linux amd64 riuscite, collaudo container completo passato su Docker Desktop. Attraverso il vero Caddy locale sono stati verificati anche i limiti login contro header IP contraffatti. Il client di collaudo disabilita la verifica della CA soltanto per le proprie richieste a `https://localhost`; l'applicazione non disabilita verifiche TLS e non viene installata una CA nel profilo personale.

Le prove non attestano disponibilità di Musixmatch, Deezer o YouTube Music reali o download da IP cloud. Firma/licenze/Windows pulito del componente rimangono separati.
