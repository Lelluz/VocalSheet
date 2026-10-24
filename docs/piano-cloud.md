# Piano preliminare per la distribuzione cloud

Data: 24 ottobre 2026.

Stato: implementazione locale avviata, con un primo incremento della fase 2. Questo documento raccoglie il piano per quality e produzione; non avvia acquisti, caricamenti o distribuzioni. Il progetto continua a essere sviluppato ed eseguito in locale secondo [AGENTS.md](../AGENTS.md).

Sono predisposti Dockerfile, esclusioni di build, Compose locale/HTTPS, Caddy, volume privato DB/media, binding configurabile, origine/Host esatti, IP da proxy fidati, health check e arresto ordinato. La [procedura container](container.md) documenta comandi, collaudo e limiti. Non sono ancora completate la fase 1, tutte le garanzie operative della fase 2 o le integrazioni della fase 3; non è una release cloud pronta. Nessuna pipeline esterna, registro immagini o VM è stata attivata.

## 1. Obiettivo e proposta iniziale

Rendere VocalSheet distribuibile in modo ripetibile, con un ambiente di quality per il collaudo e uno di produzione per i dati reali, mantenendo la possibilità di cambiare provider.

La proposta iniziale è **Docker Compose su una VM Linux per ambiente**, con:

- reverse proxy HTTPS, per esempio Caddy;
- una sola istanza Node di VocalSheet per ambiente, che serve build frontend e API sulla stessa origine;
- SQLite e audio privati su un volume persistente collegato alla VM;
- backup coerenti di database e media, conservati anche fuori dalla VM;
- stessa immagine applicativa promossa da quality a produzione, con configurazioni e dati separati.

Docker rende ripetibile il pacchetto applicativo. La portabilità richiede anche configurazione documentata, esportazione dei dati e procedure di ripristino. Cambiare provider comporterà comunque predisporre VM, rete, DNS e storage sul nuovo servizio; non implica mantenere più cloud attivi contemporaneamente.

Compose supporta l'esecuzione su singolo server in produzione: [documentazione Docker](https://docs.docker.com/compose/how-tos/production/).

## 2. Architettura e separazione degli ambienti

```text
Browser
   |
   | HTTPS
   v
Reverse proxy
   |
   | Rete privata Docker
   v
VocalSheet: frontend compilato + API Node
   |
   +-- SQLite: utenti, sessioni, workspace e cover
   +-- Directory media: audio privati, staging e risultati
   |
   +-- Snapshot coerente DB/media --> backup fuori dalla VM
```

| Aspetto | Quality | Produzione |
| --- | --- | --- |
| Dominio di esempio | `quality.tuodominio.it` | `app.tuodominio.it` |
| Versione | Immagine candidata al rilascio | Stesso digest verificato in quality |
| Dati | Fixture e account di prova | Dati reali |
| Database e media | Coppia dedicata | Coppia dedicata |
| Credenziali e sessioni | Separate | Separate |
| Disponibilità | Può essere acceso quando serve | Normalmente continuativa |
| Accesso | Limitato ai collaudatori | Utenti abilitati dall'amministratore |
| Backup | Include prove di ripristino | Automatici, con conservazione e allarmi |

Due VM riducono l'impatto di guasti, test e saturazione delle risorse di quality sulla produzione. Una singola VM con due progetti Compose e volumi separati è un'alternativa economica, ma condivide macchina, risorse e punto di guasto. La scelta resta aperta.

Quality deve partire con dati sintetici: non copiare automaticamente database, credenziali o audio personali dalla produzione. Ogni ambiente ha un proprio amministratore iniziale, creato con la CLI interattiva esistente.

### Persistenza e disponibilità

SQLite può restare nella prima fase, senza introdurre subito un database gestito. La proposta prevede una sola istanza applicativa attiva per ambiente e disco persistente con semantica di filesystem locale. Il WAL non va condiviso tra macchine tramite filesystem di rete: [documentazione SQLite](https://www.sqlite.org/wal.html).

DB e media restano fuori dall'immagine e dagli asset pubblici. La ricreazione del container deve preservarli; la cancellazione della VM richiede una politica esplicita per conservare il volume. Le cover restano BLOB privati nel database e gli audio vengono serviti dalle API autenticate, mantenendo Range, quote, staging e pulizia differita.

Questa architettura offre semplicità e portabilità, ma non alta disponibilità automatica: guasto della VM o manutenzione possono interrompere il servizio. Per usare l'app cloud serve connettività verso il server; l'app attuale non offre una modalità offline autonoma.

PostgreSQL, object storage per gli audio e più repliche diventano una seconda fase se carico, disponibilità richiesta o gestione operativa lo giustificano. L'object storage può invece essere usato fin dall'inizio come destinazione dei backup, senza cambiare il player.

## 3. Adattamenti richiesti dal codice attuale

Il riferimento per il comportamento implementato rimane [architecture.md](architecture.md), insieme a [decisions.md](decisions.md), [audio.md](audio.md) e al [README](../README.md).

### Server, container e HTTPS

- Preparare Dockerfile con build frontend e runtime Node compatibile con `package.json`, verificando anche `better-sqlite3` su Linux. Usare il lockfile, versionare gli strumenti e mantenere il runtime senza privilegi amministrativi.
- Includere nel runtime server, migrazioni, moduli condivisi e file dell'estensione necessari alle rotte di download, oltre a `dist/`.
- Escludere dal contesto di build `.env`, database, media, backup, profili browser e artefatti personali. Iniettare segreti separati per ambiente, senza inserirli nell'immagine o nei log.
- Rendere configurabile il binding del server per la rete interna Docker, preservando `127.0.0.1` come impostazione predefinita locale. Esporre pubblicamente il reverse proxy; limitare l'accesso amministrativo alla VM.
- Impostare `VOCALSHEET_SECURE_COOKIE=1` dietro HTTPS e verificare Host, origine pubblica e CSRF. Il proxy deve accettare soltanto i domini configurati.
- Gestire l'IP client solo tramite proxy fidati: oggi il limite dei login usa `req.socket.remoteAddress`, che dietro proxy identificherebbe il proxy stesso. Non fidarsi di header inoltrati da connessioni arbitrarie.
- Verificare upload da 100 MiB, streaming, Range, backup e timeout attraverso il proxy, preservando `Cache-Control: no-store` sulle risposte personali.
- Aggiungere controlli di salute senza dati sensibili, arresto ordinato, limiti delle risorse e rotazione dei log. Mantenere disabilitato il proxy diagnostico Musixmatch.

Punti principali: [server/index.mjs](../server/index.mjs), [server/http-server.mjs](../server/http-server.mjs), [server/request-policy.mjs](../server/request-policy.mjs), [server/auth.mjs](../server/auth.mjs), [server/app-api.mjs](../server/app-api.mjs) e [.env.example](../.env.example). Il primo [pacchetto locale Docker/Compose](container.md) è implementato; hardening operativo e collaudo sulla destinazione reale restano da completare.

### Musixmatch

L'estensione oggi accetta soltanto pagine HTTP su `127.0.0.1` e `localhost`. Per il cloud occorre aggiornare manifest, ponte e policy con le origini HTTPS esatte di quality e produzione, mantenendo controlli su frame, marcatore, mittente e destinazioni. Non introdurre wildcard generiche o trasferimento di cookie al server.

La sessione Musixmatch rimane nel browser dell'utente. Il proxy Node resta diagnostico, senza diventare un fallback. Va definita anche la procedura di aggiornamento e distribuzione dell'estensione; pubblicarla su uno store non è un prerequisito tecnico di questo piano.

Riferimenti: [manifest](../extension/musixmatch/manifest.json), [policy](../extension/musixmatch/policy.js), [bridge](../extension/musixmatch/bridge.js) e [istruzioni dedicate](../extension/musixmatch/AGENTS.md). Le prove simulate non dimostrano la disponibilità del sito reale.

### Generazione delle basi

Il componente Windows attuale autorizza soltanto origini locali e consegna autonomamente i risultati a un backend locale. Containerizzare il server non rende questo percorso compatibile con il cloud.

Sono da valutare due alternative:

| Alternativa | Intervento | Effetto sui costi |
| --- | --- | --- |
| Calcolo sul PC dell'utente | Adattare abbinamento e origini autorizzate; aggiungere consegna HTTPS al backend cloud; verificare accesso browser al servizio loopback e isolamento fra ambienti | Nessuna GPU cloud; restano installazione e risorse sul PC |
| Calcolo nel cloud | Progettare worker, trasporto dei file, coda, quote, annullamento, recupero dei lavori e autorizzazioni; verificare portabilità del motore | CPU/GPU, storage temporaneo e traffico da dimensionare separatamente |

La scelta non è ancora presa. Se la funzione viene rinviata, la prima release cloud deve dichiararlo e gestirne esplicitamente l'indisponibilità nell'interfaccia.

Il protocollo è documentato in [companion/audio/protocol.md](../companion/audio/protocol.md). Le verifiche di distribuzione di modelli e componenti sono ancora aperte: [THIRD_PARTY.md](../companion/audio/THIRD_PARTY.md). Il piano non considera il pacchetto già pronto per la distribuzione.

### Deezer e YouTube Music

YouTube Music richiede yt-dlp e FFmpeg esterni, da installare e versionare nell'immagine se la funzione viene inclusa. Conservare argomenti controllati, assenza di cookie e configurazioni personali, pipe limitate e arresto dei processi su annullamento o timeout.

Il download Deezer usa l'ARL personale dell'amministratore. Non trattarlo come credenziale condivisibile fra utenti o ambienti; decidere se includere questa funzione nella prima release e verificarne condizioni d'uso e sostenibilità.

Le fixture non garantiscono che i download reali funzionino dagli IP del cloud. Ricerca, anteprima e acquisizione completa vanno collaudate e riportate separatamente; il caricamento di file da parte dell'utente resta un percorso indipendente.

## 4. Servizi e costi

### Necessari, gratuiti e facoltativi

| Voce | Necessità iniziale | Indicazione economica |
| --- | --- | --- |
| VM Linux | Una per ambiente nella proposta consigliata | Normalmente a pagamento |
| Disco persistente | SQLite e audio | Incluso nel piano VM o fatturato a parte |
| Backup fuori dalla VM | Previsto per produzione e ripristino | Costo secondo volume, conservazione e trasferimenti |
| Traffico Internet | Applicazione, ascolti e download | Quota inclusa oppure consumo |
| Dominio | Consigliato per gli indirizzi HTTPS | Costo annuale se non già disponibile |
| DNS | Necessario per i domini | Può essere incluso nel dominio; un DNS gestito può avere costi separati |
| HTTPS | Necessario | Certificati gratuiti con Let's Encrypt |
| Docker Engine su Linux e Compose | Runtime proposto | Nessun servizio commerciale Docker necessario per il server |
| CI e registro immagini | Utili per rilasci ripetibili | Possibile uso di quote gratuite |
| Monitoraggio e log | Controlli di disponibilità, spazio, backup ed errori | Avvio semplice senza abbonamento dedicato; costi se si usano servizi gestiti |
| Database gestito, CDN, load balancer, Kubernetes | Non previsti nella prima fase | Da introdurre solo con una necessità misurata |
| Email transazionali e identità esterna | Non richieste dal flusso attuale di account amministrati | Eventuali funzionalità future |
| API AI, servizio PDF o GPU | Non richiesti per il funzionamento di base | Il calcolo delle basi nel cloud avrebbe un budget separato |

Account e sessioni sono già gestiti dall'app. PDF e pitch sono elaborati nel browser. L'integrazione Musixmatch attuale non richiede una chiave API a pagamento, ma dipende dall'estensione e dal sito; un'API commerciale sarebbe una diversa integrazione da valutare. Questo piano non certifica diritti sui contenuti o condizioni commerciali dei provider audio.

Riferimenti: [Let's Encrypt](https://letsencrypt.org/getting-started/), [HTTPS automatico di Caddy](https://caddyserver.com/docs/automatic-https), [Docker Engine](https://docs.docker.com/engine/install/), [quote GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage) e [GitHub Packages / Container Registry](https://docs.github.com/en/billing/concepts/product-billing/github-packages). Le quote gratuite e le politiche del registro devono essere ricontrollate prima dell'adozione.

### Esempio indicativo: AWS Lightsail

Prezzi consultati durante la discussione del 24 ottobre 2026, da riconfermare per regione e condizioni effettive:

| Ambiente | RAM | SSD incluso | Prezzo mensile di riferimento |
| --- | --- | --- | --- |
| Quality | 2 GB | 60 GB | 12 USD |
| Produzione | 4 GB | 80 GB | 24 USD |
| Totale delle due VM | | | **36 USD/mese** |

I piani Linux di riferimento includono IPv4 pubblico e una quota di traffico. Il totale non include dominio, backup, imposte, storage aggiuntivo, eccedenze o elaborazione delle basi nel cloud. Le taglie sono ipotesi iniziali da verificare con misure, non una capacità garantita per un numero di utenti. Fonte: [listino Lightsail](https://aws.amazon.com/lightsail/pricing/).

Su GCP la stessa architettura può usare Compute Engine, sommando VM, disco, IPv4 e traffico. Il free tier comprende una piccola VM in determinate regioni USA, con limiti di disco e trasferimento: non equivale a due ambienti gratuiti adatti all'audio. Fonti: [free tier GCP](https://docs.cloud.google.com/free/docs/free-cloud-features) e [costi di rete](https://cloud.google.com/vpc/network-pricing).

Il preventivo finale dipenderà soprattutto dagli audio. Il limite attuale di 10 GiB per account è una quota applicativa, non spazio prenotato sul provider. Il disco deve coprire contenuti effettivi, staging, bozze, pulizia differita, database e margine operativo; i backup richiedono ulteriore capacità. Gli ascolti e gli export generano traffico in uscita.

## 5. Fasi e criteri di completamento

### Fase 1 — Definire il perimetro

Concordare utenti totali e simultanei, audio medi per account, ore di ascolto, crescita prevista, regione, budget, disponibilità e perdita dati massima accettabile. Decidere dove generare le basi e quali integrazioni includere. Confermare se usare una o due VM.

Esito: perimetro della prima release e stima economica basata su ipotesi esplicite, con obiettivi di tempo di ripristino (RTO) e perdita dati (RPO).

### Fase 2 — Preparare e verificare il pacchetto in locale

Creare Dockerfile, esclusioni di build, Compose, configurazione proxy e istruzioni operative; predisporre volumi persistenti, health check, segreti separati e snapshot. Usare soltanto database, media e profili temporanei nelle verifiche.

Esito: un'installazione nuova parte vuota, la ricreazione del container conserva i dati e il ripristino su destinazione vuota recupera database e media insieme. Nessun dato privato finisce nell'immagine o negli asset pubblici.

### Fase 3 — Adattare e collaudare le integrazioni

Implementare origini HTTPS per Musixmatch e il percorso scelto per le basi. Verificare strumenti e acquisizione dei provider audio su Linux, compatibilità fra versioni di app/estensione/componente e isolamento fra quality e produzione.

Esito: funzionalità incluse collaudate, con esiti distinti per fixture, browser e servizi reali; indisponibilità delle altre funzioni gestita chiaramente nell'interfaccia.

### Fase 4 — Automatizzare build e rilascio in quality

La pipeline deve riusare `npm test`, `npm run build` e `npm run test:extension` secondo l'area modificata, usando fixture e profili temporanei. Le verifiche del componente Windows e del bundle richiedono un ambiente Windows dedicato: non si considerano eseguite dalla sola build Linux.

Costruire un'immagine identificata dal commit e dal digest, distribuirla in quality e verificare login, utenti, CSRF, conflitti, upload/Range, backup/ripristino, UI mobile/tastiera, A4, stampa e PDF. Verificare HTTPS e persistenza sul server di destinazione.

Esito: candidato riproducibile con controlli superati e limiti documentati. Prima di attivare pipeline esterne, registro immagini o VM occorre una richiesta operativa specifica: questo documento autorizza soltanto la pianificazione.

### Fase 5 — Promuovere in produzione e verificare il recupero

Promuovere lo stesso digest verificato in quality, senza ricostruire l'immagine. Preparare snapshot coerente prima delle migrazioni, finestra di manutenzione e controlli successivi al rilascio.

Definire una politica di backup automatico con conservazione, cifratura, accessi limitati, destinazione fuori dalla VM e allarmi sui fallimenti. Riutilizzare le CLI `db:backup` e `db:restore` e le garanzie del formato esistente. Non copiare soltanto il file principale di SQLite aperto in WAL. Provare periodicamente il ripristino completo su un'installazione isolata.

Il ritorno alla vecchia immagine non è sufficiente se lo schema è cambiato: il rollback richiede una strategia verificata di compatibilità o ripristino della coppia DB/media. Un ripristino può perdere scritture successive allo snapshot e riportare password/sessioni al momento del backup: documentare conseguenze e gestione delle revoche.

Esito: rilascio ripetibile e procedura di recupero provata entro RTO/RPO concordati. L'amministrazione ordinaria comprende aggiornamenti di sicurezza della VM e delle immagini, controllo dello spazio, allarmi e manutenzione dei backup.

## 6. Decisioni ancora aperte

1. Quanti utenti e quante sessioni contemporanee sono previsti all'avvio?
2. Quanti audio e quanto spazio medio serviranno per account? Quanto ascolto mensile è previsto?
3. La creazione delle basi deve funzionare senza installare un componente sul PC?
4. Quali integrazioni devono essere disponibili nella prima release cloud?
5. Quali budget, regione, disponibilità, RTO e RPO sono accettabili?
6. Quality deve restare sempre acceso? È accettabile condividere inizialmente la VM?
7. Esistono già un dominio, un account cloud e preferenze per CI e registro immagini?

La scelta del provider e il preventivo definitivo seguiranno queste risposte. L'implementazione cloud aggiornerà la documentazione del comportamento effettivo quando sarà realizzata, preservando l'avvio locale predefinito.
