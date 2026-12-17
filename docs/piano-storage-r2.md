# Piano per lo storage audio centralizzato con Cloudflare R2

**17 dicembre 2026 · Proposta da valutare.** VocalSheet resta locale. Questo piano non attiva servizi, non trasferisce dati e non introduce comandi o configurazioni utilizzabili oggi.

L'obiettivo è permettere a più cantanti di usare la stessa installazione web da dispositivi diversi, con librerie private e una quota audio per account. La prima versione manterrebbe **un backend Node, un database SQLite sul disco persistente del server e un bucket R2 privato per gli audio confermati**. L'installazione locale continuerebbe a funzionare anche senza Internet.

## Dove risiedono i dati

| Componente | Responsabilità nella versione centralizzata |
| --- | --- |
| Browser | Usa le API di VocalSheet. Mantiene il player, il pitch e la sincronizzazione karaoke. Non riceve credenziali R2. |
| Backend Node | Verifica sessione, proprietà e quota. Trasferisce i byte fra browser e R2 e coordina i salvataggi. |
| SQLite | Account, sessioni, brani, testi, scalette, preferenze, cover private, tempi e mappe karaoke. Per ogni audio conserva identità, chiave, formato, dimensione, durata, SHA-256, provenienza e legame con il brano. |
| R2 Standard | File immutabili confermati nei ruoli voce e base, incluse le basi generate che l'utente ha salvato. |
| Disco privato del server | Database, ricezioni temporanee, bozze MDX e cache limitata e ricostruibile. Occorre dimensionarlo anche per importazioni e ripristini. |

[Lo schema attuale](../server/migrations/001-initial.sql) separa già gli account tramite `user_id`. Il [modello audio](../server/migrations/002-audio.sql) distingue il file dal suo utilizzo nel brano. Una canzone presente in dieci scalette continua a usare una sola copia per traccia. Nessuna deduplicazione fra utenti.

L'accesso con Google resta [un progetto indipendente](piano-database-utenti.md#preparazione-al-futuro-accesso-google). Per la prima prova bastano gli account esistenti. Valutare PostgreSQL se le misure mostrano attese di scrittura incompatibili con l'uso o se servono più server applicativi. Il database SQLite e i suoi file WAL/SHM rimangono sullo stesso host di Node.

## Percorso di lavoro

| Fase | Intervento | Condizione per proseguire |
| --- | --- | --- |
| 1. Separare i file confermati | Introdurre un'interfaccia comune e usarla con il filesystem attuale. | Tutti i flussi locali funzionano senza credenziali né chiamate a R2. |
| 2. Simulare lo storage remoto | Provare scritture asincrone, letture parziali, errori, riavvio e pulizia. | Nessun guasto simulato perde la traccia precedente o rende leggibili file altrui. |
| 3. Collaudare R2 | Solo dopo autorizzazione, usare un bucket di prova isolato con audio sintetico. | Misurati integrità, tempi del player, richieste e costi per una scaletta completa. |
| 4. Provare la migrazione | Copiare un'installazione di prova su R2, modificarla e riportarla su disco. | Dati e hash coincidono anche dopo il ritorno, comprese le modifiche successive al passaggio. |
| 5. Decidere sul servizio web | Valutare costi, continuità sul palco e requisiti per l'accesso pubblico. | Decisione esplicita prima di coinvolgere dati reali o pubblicare il servizio. |

### 1. Separare i file confermati

Partire da [audio-storage.mjs](../server/audio-storage.mjs). Oggi `storeAudio()` sposta un file con un'operazione sincrona dentro la transazione SQLite. Uno scambio con R2 richiede attese di rete. Separare la preparazione dei byte dalla registrazione dei riferimenti nel database.

- Offrire operazioni asincrone per creare un oggetto immutabile, verificarlo, leggerlo per intero o per intervallo, elencare i candidati alla pulizia ed eliminare un orfano. Mantenere la validazione dei file temporanei su disco.
- Usare un solo archivio attivo per installazione. Una futura migrazione SQL numerata registrerà la destinazione attiva e il suo identificativo, senza segreti. Le installazioni esistenti partiranno in modalità locale. Conservare il legame fra `VOCALSHEET_DB` e `VOCALSHEET_MEDIA_DIR`.
- Sostituire gli accessi diretti al percorso degli audio confermati in [API](../server/app-api.mjs), [generazione](../server/generated-audio.mjs), [lavori MDX](../server/audio-jobs.mjs), [archivi portabili](../server/audio-backups.mjs) e [snapshot](../server/media-snapshots.mjs). Usare la stessa configurazione nella [CLI](../server/cli.mjs).

### 2. Salvare senza perdere la versione precedente

Applicare la stessa sequenza a upload, acquisizioni dai cataloghi, salvataggio delle basi generate e importazioni.

1. Verificare accesso, origine, CSRF, revisione e disponibilità di uno slot. Ricevere a flusso su disco privato, controllando formato, dimensione, durata e SHA-256. Conservare i [limiti audio](audio.md), oggi 100 MiB per file e 10 GiB per account di default.
2. Registrare un trasferimento in corso con chiave opaca, hash atteso e scadenza. Caricare il file con creazione condizionale e verificarne dimensione e SHA-256 fuori dalla transazione di salvataggio. Per il primo collaudo rileggere i byte a flusso. L'ETag di R2 non sostituisce l'hash del contenuto.
3. In una breve transazione SQLite ricontrollare sessione, proprietario, ruolo, `If-Match`, quota e budget del backup. Verificare anche la sorgente di una base generata. Confermare insieme asset, associazione, eventuali dati del catalogo, stato del trasferimento e revisione. Mostrare **Salvato** solo dopo il commit.
4. Se la verifica o il commit fallisce, conservare l'audio precedente, la bozza e gli input. In caso di timeout con esito incerto, controllare trasferimento, oggetto e associazione prima di ritentare. Una risposta persa dopo il commit non deve provocare una seconda sostituzione.

**Caso MDX.** Le bozze restano private sul server per la durata prevista. Al salvataggio copiare la base su R2 mantenendo la stessa chiave logica della bozza, così la quota la conta una volta sola. Conservare la ricevuta e la possibilità di ascolto fino alla scadenza. Lo scarto della bozza non deve cancellare l'asset confermato.

**Pulizia.** Proteggere trasferimenti, bozze valide e copie in corso con i rispettivi riferimenti e pin. Per gli oggetti orfani conservare almeno sette giorni di attesa, poi ricontrollare le protezioni nel DB prima della rimozione. Impedire che una chiave in eliminazione venga confermata nel frattempo. In caso di inventario incompleto, destinazione errata o DB indisponibile sospendere le cancellazioni. Evitare regole automatiche basate sulla sola età degli audio.

### 3. Collegare R2 e misurare la riproduzione

Usare l'[API compatibile S3](https://developers.cloudflare.com/r2/api/s3/api/) dal backend con [credenziali limitate al bucket](https://developers.cloudflare.com/r2/api/tokens/), custodite nel solo `.env` non tracciato. Disabilitare l'accesso pubblico. Separare prova e produzione. Assegnare a ogni destinazione un prefisso esclusivo con marcatore di installazione, verificato prima di scrivere o ripulire. Per creare un oggetto usare [`If-None-Match: *`](https://developers.cloudflare.com/r2/reference/consistency/). Nessun titolo, nome file o indirizzo email nelle chiavi.

Il browser continuerà a usare `GET/HEAD /api/audio/:id` e `GET /api/audio/:id/index`. Ricavare l'utente dalla sessione e verificare che la traccia sia ancora associata, anche quando i byte sono in cache. Mantenere `no-store`, intervalli singoli, risposte 200/206/416 e annullamento alla disconnessione. Distinguere un'indisponibilità temporanea da un file mancante. Un errore di rete non deve rimuovere associazioni o impedire di aprire testi e scalette.

Il [player MP3](../src/audio-mp3.js) richiede blocchi fino a 64 KiB. Per 8 MiB di dati audio servono almeno 128 letture se ogni blocco arriva direttamente da R2. Calcolare l'indice durante la validazione locale, conservarlo come dato ricostruibile e rigenerarlo con una sola lettura sequenziale se manca. Provare una cache privata di intervalli più grandi, limitata per spazio e durata e separata per installazione, proprietario e versione del file.

Confrontare disco e R2 a cache vuota e calda. Misurare avvio, salti, passaggio voce/base, interruzioni, scarto del karaoke, richieste R2 e byte trasferiti. Provare MP3 e WAV, pitch diverso da zero, rete lenta e perdita di connessione. Una cache sul server non rende disponibile la scaletta offline sul dispositivo del cantante.

### 4. Backup, migrazione e ritorno al disco

**Backup per account.** Conservare l'[archivio `.vsb` versione 2](audio.md#contratto-del-backup-versione-2) con i byte effettivi degli audio, la provenienza e le sincronizzazioni. Escludere chiavi remote, credenziali, bozze e cache. Mantenere l'importazione JSON v1 senza audio. Durante il ripristino preparare e verificare tutti gli oggetti prima di sostituire il workspace in una sola transazione. Un file corrotto o mancante deve lasciare intatto l'account.

**Snapshot dell'installazione.** Adeguare `npm run db:backup` e `npm run db:restore` per conservare la coppia SQLite e directory `.media` con gli audio confermati. Proteggere con pin gli oggetti della copia coerente, interrompendo la copia se la protezione scade. Verificare il ripristino su disco in una destinazione vuota, senza accesso al bucket originale. La copia ripristinata deve partire in modalità locale e non poter ripulire il bucket di origine.

Per la prima migrazione scegliere una finestra di manutenzione con scritture e pulizia sospese.

1. Prima di aprire un database reale seguire la [procedura di recupero](conversione-brani.md). Verificare una copia ripristinabile indipendente e completare o sospendere i trasferimenti in corso.
2. Inventariare gli audio confermati per account, chiave, dimensione e SHA-256. Copiare a flusso nel nuovo archivio privato e registrare i progressi. Alla ripresa saltare solo le copie già verificate.
3. Confrontare tutti i riferimenti, i conteggi, i byte e gli hash. Al primo errore mantenere attiva la sorgente. Cambiare la destinazione in SQLite solo a verifica completa, senza modificare ID, provenienza o mappe karaoke.
4. Prima di riaprire le scritture provare ascolto ed esportazione. In questa fase si può tornare alla sorgente intatta. Conservare la sorgente fino al collaudo del ritorno.
5. Dopo nuove scritture sospendere di nuovo modifiche e pulizia. Ricopiare su disco gli asset correnti mancanti, verificare anche quelli già presenti e solo allora riattivare il disco con il DB aggiornato. Se R2 è irraggiungibile e mancano file, bloccare il passaggio e valutare l'ultimo snapshot completo indicando quali modifiche successive andrebbero perse.

### 5. Valutare costi e distribuzione

Esempio indicativo con 100 account, 200 brani ciascuno e due tracce da 8 MB decimali per brano. A occupazione costante sono **320 GB**. Con i primi 10 GB mensili gratuiti e la tariffa Standard annunciata per nuove sottoscrizioni dal 1° gennaio 2027, il solo spazio costerebbe circa **5,74 USD al mese**. Ricontrollare il [listino Cloudflare](https://developers.cloudflare.com/r2/pricing/) prima di decidere.

Misurare separatamente operazioni di lettura e scrittura, oggetti in attesa di pulizia, backup indipendenti, disco, server e traffico dal backend ai dispositivi. La quota per utente limita lo spazio logico. Impostare anche un budget complessivo e avvisi sui consumi reali.

Prima di un servizio pubblico valutare HTTPS, sessioni e recupero account, limiti contro gli abusi, trattamento e cancellazione dei dati, diritti sui contenuti e gestione dei connettori. Mantenere separati l'ARL personale Deezer e il componente Windows, che oggi accetta solo origini locali. Per l'uso sul palco progettare a parte il download esplicito di una scaletta completa e verificarla sul dispositivo senza rete.

## Verifiche previste

Usare copie isolate dei sorgenti, profili temporanei, SQLite e directory media di prova. Eseguire `npm test`, `npm run build` e `npm run test:browser` dopo le modifiche future. Aggiungere prove sui due archivi con gli stessi risultati attesi.

- Due account con ID brano coincidenti, accessi incrociati negati anche per indice, Range, cache e backup.
- Quota al limite, sessione revocata, modifica concorrente, risposta persa, arresto fra upload e commit, cancellazione concorrente con un'esportazione.
- Salvataggio e scadenza di una base MDX, sostituzione dell'originale e conservazione dei tempi storici.
- Ripristino incrociato disco/R2, archivio troncato, oggetto alterato, migrazione interrotta e ritorno dopo nuovi salvataggi.

Registrare separatamente esiti simulati, misure sul bucket di prova e verifiche dei cataloghi reali. Aggiornare [architettura](architecture.md), [decisioni](decisions.md), [contratto audio](audio.md) e [README](../README.md) quando cambierà il comportamento dell'app.
