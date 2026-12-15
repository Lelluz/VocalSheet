# Piano per la ricerca dei testi e la rimozione dell’integrazione precedente

**15 dicembre 2026 · Piano approvato, in corso.** Il nome del servizio uscente e le sue sigle sono omessi anche dal piano, dai nuovi messaggi Git e dalle fixture. La rimozione completa richiede un intervento sui dati e uno sulla storia Git, separati dal lavoro sui connettori.

## Sessione 1 — Inventario e fondamenta

**Completata il 15 dicembre 2026.** Una delle quattro fonti è operativa nel backend. La [rotta di sola lettura](architecture.md#ricerca-dei-testi) e i [moduli condivisi](../server/lyrics/) gestiscono ricerca, dettaglio, normalizzazione, limiti, annullamento ed errori. Nessuna dipendenza aggiunta. Restano invariati interfaccia, percorso di importazione attuale, schema e backup.

### Inventario prima del commit

- **Git.** Alla partenza 84 commit raggiungibili dalle ref locali, un worktree, due rami, quattro ref di strumenti, nessuno stash, tag o nota rilevati. Il remoto espone gli stessi due rami senza tag. `main` era avanti di 10 commit rispetto al remoto. Otto file già alla radice contengono il nome o la sigla, quattro messaggi Git corrispondono alla ricerca storica. Ripetere il censimento di ref e oggetti nella sessione finale.
- **Sorgenti.** Scansione senza distinzione di maiuscole con dizionario temporaneo in memoria, incluse varianti codificate. I marcatori principali individuano 54 file tracciati su `main` e 59 sul ramo container. Comprendono manifest, permessi, ponte, schede, parser, marcatore HTML, client, modello, azioni, impostazioni, stili e crediti automatici condivisi dai fogli. Nel server riguardano anche proxy, importazione, sincronizzazione, CDN e ZIP. Controllare le opzioni Vite e di esempio, i test di audio e cover, il comando browser e i suoi chiamanti nei documenti e benchmark del componente. Rimuovere a tempo debito la dipendenza diretta da `fflate` usata per lo ZIP, tenendo conto dell’uso transitivo da parte di jsPDF. Sul secondo ramo controllare anche esclusioni, Dockerfile, Compose, documenti e test di avvio.
- **Residui.** Tre file generati in `dist/` (HTML, CSS, JS). Corrispondenze casuali nelle mappe Vite di terzi. Presenti anche screenshot di test e cache Python da ricontrollare. Nessuna immagine Docker locale identificata dal nome del progetto. Nessun pacchetto browser dedicato identificato al primo livello delle cartelle locali controllate. Installazioni nei browser, copie altrove, contenuti personali, allegati remoti e oggetti irraggiungibili restano non verificati. Il file non tracciato `docs/wip.txt` ha una corrispondenza da classificare ed è rimasto escluso. Profili, dati personali e configurazione privata non ispezionati. Nessuna eliminazione o riscrittura.

### Punti di attenzione per la conversione

| Superficie | Verifica sul codice |
| --- | --- |
| Brani e selezioni | [db.mjs](../server/db.mjs) legge i brani per `rowid`. Ricreare solo alcuni record può alterare l’ordine. Preservare proprietario, ID nella chiave e in `songs.data`, `cover_id` e `user_settings.data.selectedSongId`. |
| Scaletta e audio | `setlist_items` e `song_audio` hanno cancellazione a cascata. Spostare i riferimenti prima della rimozione, conservando posizione, note, pitch e ruoli. Il layout appartiene alla scaletta. Cover, asset, provenienza e collegamenti ai cataloghi restano indipendenti. |
| Lavori | [audio-jobs.mjs](../server/audio-jobs.mjs) legge `audio_jobs.source.songId` nel JSON anche dopo eliminazione del brano. Mappare anche le sorgenti orfane per proprietario. Mantenere ID e hash degli asset, ricevute e bozze. |
| Ripristino | Il browser prevalida il JSON v1. [backups.mjs](../server/backups.mjs) e [audio-backups.mjs](../server/audio-backups.mjs) validano prima di normalizzare. Prevedere la conversione in tutti i passaggi, incluse mappe di note e pitch. Il v2 confronta anche manifest, riferimenti, hash e provenienza degli audio. I lavori restano esclusi dal portabile. |

### Verifiche ed esiti

- **Fixture e infrastruttura locale.** `npm test` 130/130, inclusi [10 casi nuovi](../tests/lyrics.test.mjs), ripristini v1/v2 e snapshot DB/media. `npm run build` riuscita. Tre casi mirati con `npm run test:extension` in Chromium, tutti superati (importazione con estensione reale su sito simulato, copertina e ripristino portabile, archivio con audio). Server della build su `127.0.0.1:3000` con pagina 200, anonimo 401, fonte errata 400 e dettaglio reale 200. Copie di lavoro temporanee senza file di ambiente personale, account, DB, media e profili di prova isolati.
- **LRCLIB reale.** Richieste sequenziali dalla nuova API con account ordinario temporaneo. Per ogni brano, confronto di titolo e artista senza distinzione di maiuscole, due riscontri lessicali e controllo dei tempi nel testo. In tutti e sei i casi un dettaglio per ID ha restituito lo stesso risultato della ricerca. Nessun cambiamento a workspace o revisione. Nessun testo conservato.

| Brano pubblico | Candidati | Titolo, artista e riscontri positivi | ID verificato |
| --- | ---: | ---: | ---: |
| Albachiara · Vasco Rossi | 20 | 20 | 8003070 |
| La cura · Franco Battiato | 20 | 20 | 7357009 |
| Volare · Domenico Modugno | 20 | 19 | 4566450 |
| Imagine · John Lennon | 20 | 18 | 7070568 |
| Yellow · Coldplay | 20 | 20 | 7242265 |
| Hello · Adele | 20 | 17 | 7758456 |

Sei candidati su 120 non avevano titolo e artista entrambi esatti. Nessun errore di rete nel campione. Questi controlli non certificano la trascrizione integrale o l’edizione musicale. La [specifica LRCLIB](https://lrclib.net/docs.txt) descrive accesso, identificazione e limiti. Restano da chiarire provenienza a monte e permessi per conservazione, modifica, stampa e PDF delle singole opere.

## Sessione 2 — Better Lyrics, QQ Music e KuGou

**Completata il 15 dicembre 2026.** Il [backend di sola lettura](architecture.md#ricerca-dei-testi) gestisce le quattro fonti su due servizi HTTP. Interfaccia, dati personali, salvataggio, audio e backup invariati. Nessuna riscrittura Git.

### Contratto e accesso

Il [secondo connettore](../server/lyrics/better-lyrics.mjs) usa i tre [endpoint documentati](https://docs.betterlyrics.org/docs/providers) e i parametri della [specifica OpenAPI](https://api.betterlyrics.org/openapi.json). Titolo e artista sono obbligatori nell’app. Se disponibili si inviano anche album e durata in secondi interi. Entrambi possono cambiare la chiave della [cache remota](https://docs.betterlyrics.org/docs/caching). Nessuna durata viene salvata.

La [guida di accesso](https://docs.betterlyrics.org/docs/authentication) dichiara sospesa l’emissione di chiavi e limita la richiesta di chiave alle letture TTML fuori cache. Il [gestore pubblico delle richieste](https://github.com/better-lyrics/api/blob/adcc05580540af47993a9f67b7acbce57f571039/internal/httpapi/lyrics.go) prevede un controllo anche sulle altre fonti. Le prove hanno rilevato 401 con richiesta di chiave e `MISS` per tutte e tre. La rotta locale risponde 502 `LYRICS_AUTH` e la sessione rimane valida. Non vengono inviate chiavi né avviati tentativi alternativi. I [limiti per IP](https://docs.betterlyrics.org/docs/rate-limiting) variano su due livelli, con accesso ristretto alla cache nel secondo. Il client comune applica il limite locale e rispetta `Retry-After` per tutte e tre le fonti. LRCLIB resta indipendente.

### Valutazione dei parser

- Provato [@braccato/parsers](https://docs.betterlyrics.org/braccato/parsers) 0.4.3 con import ESM su Node 24.16 in una directory temporanea. TTML, QRC e LRC letti senza DOM del browser. Pacchetto di 35807 byte non compressi, 10 pacchetti MIT inclusi `@braccato/types` e `fast-xml-parser` 5.12.1, circa 1,99 MB installati. Nessun avviso npm nella prova isolata.
- Con fixture originali ha restituito versi anche con una chiusura TTML errata e QRC troncato, espanso un’entità interna e accettato TTML di oltre 2 MiB. Ha scartato un credito QRC, perso separazioni fra strofe e generato righe per pause musicali. Per questo caso d’uso servirebbe comunque una seconda validazione.
- Scelto [saxes](https://github.com/lddubeau/saxes) 6.0.0 (ISC, unica dipendenza `xmlchars` 2.2.0 MIT), già presente con jsdom, dichiarato tramite npm per l’uso diretto solo nel server. Nessuna nuova versione nel lockfile. [Lettura XML](../server/lyrics/xml.mjs) e [conversione delle righe](../server/lyrics/timed-text.mjs) limitate, senza DTD o risoluzione esterna. Restano significativi gli spazi tra le sillabe [TTML](https://docs.betterlyrics.org/docs/response-format) e i ritorni a capo dell’attributo [QRC](https://docs.betterlyrics.org/docs/qrc-format). Le etichette di credito conservano il ruolo dichiarato. Il tag `by` può indicare il curatore del file. Nessuna attribuzione dedotta da nome dell’interprete, titolo richiesto o pause.

### Verifiche reali

Richieste sequenziali senza credenziali esterne dal server compilato con account ordinario temporaneo. Per le prime sei righe solo titolo e artista. Per le altre tre anche album e secondi indicati, solo verso Better Lyrics. LRCLIB ricontrollato per titolo e artista su tutte e nove. Le prove preliminari dirette degli endpoint hanno verificato stato HTTP e formato. La tabella conta una sola ricerca applicativa per brano e fonte.

| Brano · artista | LRCLIB | Better Lyrics TTML | QQ Music QRC | KuGou LRC |
| --- | --- | --- | --- | --- |
| Albachiara · Vasco Rossi | 200 | 401 | 401 | 401 |
| La cura · Franco Battiato | 200 | 401 | 401 | 401 |
| Volare · Domenico Modugno | 200 | 401 | 401 | 401 |
| Imagine · John Lennon | 200 | 200 | 401 | 401 |
| Yellow · Coldplay | 200 | 200 | 401 | 401 |
| Hello · Adele | 200 | 401 | 401 | 401 |
| Wanderlust · The Weeknd · Kiss Land (Deluxe), 307 s | 200 | 200 | 200 | 401 |
| Bohemian Rhapsody · Queen · A Night at the Opera, 354 s | 200 | 200 | 200 | 200 |
| E85 · Don Toliver · OCTANE, 154 s | 200 | 200 | 200 | 401 |

| Fonte | Testi pertinenti su 9 brani | 401 | Assenti o vuoti | Brani aggiunti oltre a LRCLIB |
| --- | ---: | ---: | ---: | ---: |
| LRCLIB | 9 | 0 | 0 | — |
| Better Lyrics | 5 | 4 | 0 | 0 |
| QQ Music | 3 | 6 | 0 | 0 |
| KuGou | 1 | 8 | 0 | 0 |

**Come leggere i dati.** Per ogni 200 sono stati trovati due riscontri lessicali. LRCLIB ha fornito 20 candidati per ricerca, con almeno un candidato pertinente. Per le nuove fonti sono stati confrontati anche i vocaboli con quelli dei candidati LRCLIB in memoria e controllata l’assenza di tempi e marcatori nel testo. Nessuna opera palesemente diversa, nessun altro errore HTTP o di rete. Un 401 non dimostra l’assenza di un testo. Il campione era già coperto da LRCLIB e non misura il vantaggio su brani che vi mancano. Nessun testo reale conservato.

**Edizioni.** I cinque TTML riportano durata, senza titolo e artista confermati. Quattro hanno autori espliciti. KuGou non ha identificato l’edizione. QQ riporta per Wanderlust l’album senza indicazione Deluxe, per Bohemian Rhapsody una rimasterizzazione 2011 dalla colonna sonora e per E85 la versione Explicit. Sono testi pertinenti all’opera con edizione diversa o da confermare. Nessuna certificazione di completezza, esattezza integrale o corrispondenza all’audio.

### Provenienza e diritti

Il [codice pubblico dei connettori](https://github.com/better-lyrics/api/tree/adcc05580540af47993a9f67b7acbce57f571039/services/providers) indica Apple Music per TTML e i rispettivi cataloghi per QQ e KuGou. Nessun passaggio esplicito dal servizio escluso è emerso nei percorsi esaminati. Si interrogano solo i tre percorsi approvati. La versione in esercizio, le singole copie in cache e la filiera a monte delle trascrizioni non sono dimostrabili dalle risposte.

La guida tecnica suggerisce la [cache lato client](https://docs.betterlyrics.org/docs/best-practices). Non è stata individuata un’autorizzazione generale per conservare le opere in libreria, modificarle, stamparle o distribuirle in PDF. I termini di [Apple](https://www.apple.com/legal/internet-services/itunes/it/terms.html), [QQ Music](https://y.qq.com/i/user_terms.html) e [KuGou](https://m.kugou.com/html/service.html) pongono limiti alla riproduzione o alla modifica. Anche [LRCLIB](https://lrclib.net/terms) rimanda ai diritti di terzi. Le licenze del software riguardano il codice. Usare solo materiale per cui si dispone dei diritti necessari e conservare le attribuzioni dovute.

### Fixture e infrastruttura locale

- [10 nuovi test](../tests/better-lyrics.test.mjs), 20/20 mirati, `npm test` 140/140 e `npm run build` riuscita nella copia isolata senza ambiente personale. `npm audit` segnala una vulnerabilità alta preesistente in DOMPurify 3.4.17 tramite jsPDF, nessuna segnalazione per la catena XML. Nessuna correzione automatica.
- Server compilato in ascolto su `127.0.0.1:3000`. Pagina 200, anonimo 401, fonte errata 400, CSRF assente 403. Workspace ed ETag invariati dopo le ricerche. Vite di prova su `127.0.0.1:5173`. DB, media e profili temporanei. Rimossa la directory di prova della Sessione 1 dopo aver scollegato la sola junction e verificato l’assenza di altri reparse point.
- Chromium, due file di test esistenti, 5/7 al primo passaggio. Il test dell’estensione reale su sito simulato è passato invariato al secondo tentativo dopo un timeout. Il controllo A4 legge `src` sul contenitore `.paper-cover`. Con `.paper-cover img` nella sola copia temporanea sono passati cover offline, colonne, stampa, PDF e palco. Il selettore nel checkout resta da aggiornare con i test UI. Nessuna prova del vecchio sito reale.

## Sessione 3 — Ricerca online, confronto e salvataggio

**15 dicembre 2026.** Completati i punti 5 e 6 della sezione 3. [Cerca online](../src/lyrics-search.js) e **Modifica → Cerca testo** usano la rotta autenticata. LRCLIB iniziale, una sola ricerca esplicita, annullamento al cambio dei criteri, attesa per servizio, ultima risposta riuscita per fonte in memoria. **Rivedi** richiama i criteri della ricerca precedente. Nessuna selezione automatica. Restano disponibili libreria, inserimento manuale e percorso storico separato.

### Decisioni e contratti

- L’anteprima distingue i dati confermati dai criteri, mostra l’intero testo normalizzato e i crediti. Un nuovo brano passa dall’editor per confermare o completare i dati. Nessuna immagine remota. Aggiunta alla scaletta attiva facoltativa nella transazione di creazione.
- L’editor esistente conserva la bozza durante il confronto. **Sostituisci nell’editor** applica la versione scelta e mantiene i crediti personali salvo scelta esplicita. **Salva modifiche** aggiorna il brano condiviso. Un salvataggio di esito incerto richiede il confronto della revisione prima di riprovare.
- [Contratto del brano](architecture.md#contratto-del-brano) con ID locale opaco e `lyricsOrigin` facoltativa, separata da crediti, dati storici e audio. Il modello condiviso valida anche JSON v1 e manifest v2 senza cambiare il contenitore. Nessuna nuova dipendenza, migrazione o conversione personale. I dati tecnici preesistenti restano fino alla conversione.
- Corretto il rendering anticipato al caricamento dei font che poteva aprire l’elenco anziché la scaletta attiva al reload. La verifica della cover controlla ora URL privato e caricamento dell’immagine interna. Allineati due controlli browser al pannello del brano corrente e all’apertura delle bozze dalla campanella.

### Prove reali tramite interfaccia

Chromium senza estensione, account ordinario temporaneo, build locale su `127.0.0.1:3000`. Pagina 200, anonimo 401, origine errata e CSRF mancante 403, fonte non valida 400. Stessi nove brani e criteri della Sessione 2. Le ultime tre ricerche sul secondo servizio hanno usato album e durata da associazioni di prova. Per ciascuna risposta con testo controllata l’uguaglianza integrale fra un’anteprima scelta e il campo normalizzato dell’API. Workspace ed ETag invariati. Nessun testo reale salvato nel repository.

| Fonte | Brani con anteprima pertinente | Chiave richiesta | Nessun risultato | Nuovi brani oltre a LRCLIB |
| --- | ---: | ---: | ---: | ---: |
| LRCLIB | 9 | 0 | 0 | — |
| Better Lyrics | 5 | 4 | 0 | 0 |
| QQ Music | 3 | 6 | 0 | 0 |
| KuGou | 1 | 7 | 1 | 0 |

Le 18 anteprime su 36 ricerche hanno coperto gli stessi abbinamenti della Sessione 2. KuGou su Wanderlust ha restituito elenco vuoto, confermato al ricontrollo. Gli altri 17 rifiuti locali 502 `LYRICS_AUTH` indicano una richiesta di chiave. Non equivalgono a testi assenti. I ricontrolli sono esclusi dai conteggi.

Riscontri lessicali su otto brani, incluso un secondo controllo per Albachiara. Per E85 i primi termini di prova non erano discriminanti. Ricontrollati titolo, artista, album OCTANE e durata LRCLIB di 153 s, con ampia concordanza lessicale tra le tre anteprime e durata TTML di circa 153 s. Sei candidati LRCLIB differivano per titolo o artista normalizzato. QQ ha indicato edizioni differenti, tra cui colonna sonora per Queen, album senza dicitura Deluxe per Wanderlust ed Explicit per E85. Nessuna certificazione dell’edizione esatta, dell’integrità della trascrizione o dei diritti d’uso. Conservare le attribuzioni dovute e utilizzare materiale autorizzato.

### Prove simulate e ripristino

[Regressioni SQLite e backup](../tests/lyrics-save.test.mjs), [flussi Chromium](../tests/browser/lyrics.spec.mjs) e [crediti sui fogli](../tests/browser/song-credits.spec.mjs). Controllati omonimi, Unicode e spazi, dati assenti, annullamento, risposte tardive, logout, errori e limiti, salvataggio atomico, sostituzione, copia di emergenza dopo risposta persa, isolamento, rollback, v1/v2 con cover, entrambi gli audio, cataloghi, riferimenti, note, pitch e bozze. Riapertura senza provider con server locale attivo.

Prove in copie isolate senza file di ambiente personale. 27/27 mirati, `npm test` 143/143 e `npm run build` riuscita. Primo passaggio Node 142/143 durante prove concorrenti, poi superato invariato il test della finestra di un secondo del catalogo audio. Per il browser usare l’ambiente Python già predisposto nel [componente audio](../companion/audio/README.md) e preservare i byte del catalogo firmato, anche i terminatori di riga. Riservare la porta 3000 ai test che la richiedono. Vite di prova su `127.0.0.1:5173`. Nessun collaudo del sito storico reale.

Con `npm run test:extension` il primo passaggio sugli 82 casi esistenti ha dato 54 successi, 20 errori e 8 prove opzionali escluse. I problemi comprendevano ambiente Python incompleto, sovrapposizione con la porta del collaudo reale, terminatori alterati nella copia del catalogo firmato, controlli superati delle bozze e visualizzazione al reload. Dopo correzioni e ripetizioni mirate, 74 casi esistenti e 5 nuovi superati cumulativamente. Ultimo gruppo 15/15, comprese tastiera, 360 px, temi, player, palco, A4 a una e due colonne, stampa simulata con intervallo e PDF scaricato. Estensione reale soltanto su sito simulato. Restano escluse le otto prove opzionali su pacchetti, motore o catalogo audio reale.

## Sessione 4 — Conversione verificata dei dati e dei backup

**Implementata su fixture il 15 dicembre 2026. Dati personali ancora da convertire.** Base locale `efe6988` dopo `d552101` ed `e70f4de`. [Procedura di conversione e recupero](conversione-brani.md) e [decisione D27](decisions.md#d27--identità-locale-e-conversione-in-transazione).

### Dati e compatibilità

L’ultima migrazione era la 008. La [009](../server/migrations/009-local-song-ids.sql) usa una mappa temporanea per proprietario e ID storico, incluse le sorgenti orfane. Gli UPDATE sulle righe esistenti evitano cascata e riordino per rowid. Chiave e JSON del brano, elementi delle scalette, ruoli audio, selezione e sorgenti dei lavori cambiano nella stessa transazione con FK differite. Il [supporto JavaScript](../server/song-migration.mjs) controlla anche le selezioni prima della normalizzazione. Revisione incrementata solo per proprietari coinvolti, controlli SQLite e budget prima del commit. Nessuna tabella permanente aggiunta.

[Modello condiviso](../src/model.js) con campi ammessi espliciti, ID locali opachi e provenienza valida conservata senza deduzioni. Il vecchio credito di ripiego era calcolato a video. Le diciture salvate sono preservate integralmente. L’importazione transitoria salva un brano locale, senza la possibilità di risincronizzarlo. Il codice residuo resta da ritirare. Il percorso corrente per la sostituzione è **Modifica → Cerca testo**.

JSON v1 e manifest v2 vengono controllati prima della rimappatura e convalidati dopo. Il browser precontrolla il v1. Le mappe di note e pitch e gli elenchi audio dell’emergenza seguono gli ID. Il [manifest](../server/backup-manifest.mjs) è comune a esportazione e controllo di dimensione. Invariati contenitore, staging a flusso, quota e vincoli di provenienza. I backup portabili escludono lavori e bozze. Gli snapshot amministrativi non sostituiscono il recupero a freddo.

### Verifiche e limiti

[Prove di conversione](../tests/song-conversion.test.mjs), [database e orfani](../tests/database.test.mjs), [browser](../tests/browser/database.spec.mjs). Due proprietari con gli stessi vecchi ID, terzo account invariato, Unicode e spazi, crediti, testo assente, quattro fonti, collisioni forzate, ordine, selezione, note, pitch e impaginazione. Confrontati BLOB, byte audio, metadati, cataloghi, lavori, bozze, ricevute, revisioni e integrità. Verificati recupero della coppia temporanea, riapertura, riesecuzione della 009, trigger di errore, rollback, 412, corruzioni e ripristini su altro account. [Inventario privato](../server/inspect-conversion.mjs) su copia sintetica con due cover e quattro audio. Il dizionario di prova ha distinto campi tecnici rimossi da testo e crediti conservati, senza stamparne il contenuto.

Server compilato su `127.0.0.1:3000` con installazione sintetica precedente alla 009. Pagina, login, workspace e ripristini v1/v2 200. Anonimo 401, origine e CSRF 403, fonte errata 400, scrittura obsoleta 412. Vite verificato sulla copia isolata a `127.0.0.1:5173`. Nessuna nuova prova diretta di cataloghi esterni, download reali o inferenza reale. Restano validi i limiti osservati nella Sessione 3.

Node 24.16.0, due copie isolate senza configurazione personale, catalogo firmato copiato byte per byte e runtime Python di sviluppo già presente. Prove mirate 34/34 e poi 8/8 con il controllo della selezione orfana. `npm test` 149/149, `npm run build` riuscita. `npm run test:extension` su Chromium ha superato 80 prove su 88, con 8 opzionali escluse per componenti o accesso reale. Estensione caricata su sito simulato. Dopo gli ultimi controlli su manifest, riferimenti e copia di emergenza, ripetute 9/9 prove sui sorgenti finali, incluse tastiera, mobile, player, riapertura, A4, stampa simulata, PDF e ripristini.

Le prime prove hanno evidenziato la perdita dell’ID esterno durante il tentativo senza testo. Ora l’ID locale nasce alla conferma. Aggiornate le aspettative sul pitch dopo la conversione e usate sessioni temporanee valide per evitare cancellazioni e scadenze dei lavori durante il collaudo. Una porta effimera rifiutata da Node ha richiesto una ripetizione del test, poi superato. Dopo il blocco della cancellazione permanente, la cartella temporanea della Sessione 4 è stata trasferita nel Cestino di Windows, verificando percorsi, collegamenti, processi e assenza finale nella destinazione di lavoro. Resta recuperabile.

### Prossimi passi

**Sessione 5 — Ritiro completo dell’integrazione.** Seguire la sezione 5 preservando la conversione degli input storici, le cover private e le prove dei flussi attuali. Le verifiche sui dati reali richiedono autorizzazione, coppia certa, scrittori fermi, copie private esterne recuperabili inclusi i riferimenti Git, custode e scadenza. Nessun inventario dei contenuti personali è stato eseguito. Restano da classificare testi, crediti, immagini e archivi, pagine SQLite, WAL, snapshot e copie esterne. Le copie di collaudo della Sessione 3 nel Cestino restano recuperabili. `docs/wip.txt` resta escluso. La Sessione 6 è riservata alla storia Git. Ogni sessione aggiorna il piano, crea il commit locale senza push e consegna il prompt autonomo per la successiva fino alla chiusura.

## 1. Perimetro deciso

Da **Aggiungi brano → Cerca online** si deve poter cercare un testo con titolo e artista, confrontare i risultati, leggere un’anteprima e salvare la versione scelta senza estensione, login esterno, chiavi personali o strumenti audio. Restano disponibili la libreria, l’inserimento manuale e la modifica offline. Nessun servizio da ospitare. Si mantengono Node.js, JavaScript ESM, Vite, SQLite e il binding locale.

| Fonte | Richiesta dal backend | Cosa utilizzare |
| --- | --- | --- |
| [LRCLIB](https://lrclib.net/docs) | Ricerca iniziale con `/api/search`, dettaglio per ID se serve | Preferire `plainLyrics`. Distinguere testo mancante e strumentale. |
| [Better Lyrics](https://docs.betterlyrics.org/docs/providers) | `/getLyrics` | Estrarre le righe dal TTML. |
| QQ Music tramite Better Lyrics | `/qq/getLyrics` | Estrarre le righe dal QRC. |
| KuGou tramite Better Lyrics | `/kugou/getLyrics` | Estrarre le righe dal formato LRC. |

Sono **quattro fonti su due servizi HTTP**. Un guasto di Better Lyrics può rendere indisponibili tre fonti insieme. Nelle prove preliminari TTML e QQ hanno restituito dati per due dei tre brani provati. Anche KuGou ha risposto con 401 in una prova, benché la [documentazione di accesso](https://docs.betterlyrics.org/docs/authentication) indichi diversamente. Nessuna promessa di copertura o di disponibilità senza chiavi per ogni brano.

**Due verifiche opzionali a basso costo.** Nella valutazione dei singoli connettori erano emersi anche [SimpMusic](https://github.com/maxrave-dev/lyrics-frontend) e [Unison](https://github.com/better-lyrics/unison). Tenerli fuori dalle quattro fonti iniziali. Per il primo riprovare la lettura per ID YouTube dopo i 403 osservati. Per il secondo verificare compatibilità della distribuzione, crediti e link al contributore anche nei flussi offline. Documentare l’esito prima di proporne l’attivazione. Per tutte le fonti verificare condizioni di conservazione, modifica, stampa e PDF e la provenienza dichiarata. Escludere intermediari che usano il servizio dismesso. Segnalare ogni provenienza non dimostrabile.

**Fuori da questa consegna** restano ricerca parallela automatica, priorità configurabili, punteggi di corrispondenza, cache persistente, importazione di file, salvataggio dei tempi, karaoke e altri connettori per i testi. Il [piano karaoke](piano-karaoke.md) resta separato. YouTube Music e Deezer mantengono le funzioni audio attuali. Nessuna nuova ricerca audio obbligatoria per trovare un testo.

## 2. Inventario e preparazione

- Prima di rimuovere codice, costruire **fuori dal repository** una lista temporanea dei termini da verificare. Ricavarla da nomi, domini e CDN, sigle, prefissi ID, canali del ponte, permessi, marcatori HTML, URL, opzioni di configurazione, intestazioni, crediti automatici, nomi dei file e vecchie varianti. Cercare anche senza distinzione di maiuscole e nelle forme codificate. Separare le corrispondenze casuali dal materiale effettivamente legato al servizio.
- Verificare stato, diff, file ignorati generati, rami, tag, worktree, stash, note, riferimenti remoti e checkpoint degli strumenti. Al sopralluogo le tracce partono dal commit radice e interessano anche il ramo dei container, i messaggi Git e documenti storici. Il ramo principale ha lavoro locale assente dal riferimento remoto. Ripetere l’inventario prima della riscrittura.
- Preservare separatamente il lavoro locale anche se non tracciato. Rilevare le copie installate del pacchetto browser senza leggere i profili. Non stampare credenziali né includere dati personali, dizionario o rapporti con termini rimossi nei commit.
- Preparare una prova di ripristino con SQLite, media e profili temporanei. Prima della conversione reale, a servizi fermi, predisporre una copia di recupero privata esterna al checkout della coppia DB/media e dei riferimenti Git. Registrare chi custodisce queste copie e quando potranno essere eliminate. Finché restano copie originali, segnalarle come residui.

## 3. Due connettori e una sola interfaccia

1. Aggiungere due moduli in `server/lyrics/` e una funzione comune di normalizzazione. Esporre una rotta autenticata dedicata in [app-api.mjs](../server/app-api.mjs). Accettare solo le quattro fonti previste, metadati limitati e ID validati. Usare URL fissi e inviare soltanto i metadati necessari. Nessun audio, testo privato, cookie o token di sessione verso i fornitori.
2. Riutilizzare il modello di [ricerca Deezer](../server/deezer.mjs) per annullamento, scadenza, limite di risposta e rifiuto dei redirect. Identificare il client LRCLIB, rispettare `Retry-After` e limitare le richieste. Queste protezioni valgono per la singola ricerca. Non introdurre un coordinatore di richieste concorrenti.
3. Normalizzare in fonte, eventuale ID esterno, metadati disponibili, testo semplice e crediti disponibili. Separare metadati richiesti e dati effettivamente confermati dalla risposta. Usare album e durata se già disponibili dal catalogo o dall’originale, senza reintrodurre la durata editoriale. Non inventare ID o crediti.
4. Verificare [@braccato/parsers](https://docs.betterlyrics.org/braccato/parsers) su Node e fixture dei tre formati. Valutare licenza, dipendenze e limiti XML prima dell’adozione. Se adottato, installarlo via npm con lockfile, solo lato server. Rifiutare documenti malformati, entità esterne e input eccessivi. Conservare accenti, ripetizioni, spazi e strofe. Non mostrare markup o tempi nei fogli.
5. In [main.js](../src/main.js) proporre LRCLIB all’apertura e un selettore **Cerca anche su…** per le altre fonti. Una ricerca alla volta, campi conservati, risultati precedenti ancora consultabili. Mostrare fonte, versione e anteprima. Distinguere nessun risultato, chiave richiesta, limite temporaneo ed errore di rete. Una fonte in errore lascia accessibili le altre e l’editor manuale.
6. Consentire il salvataggio in libreria e l’aggiunta alla scaletta selezionata in un’unica transazione. Per un brano esistente, **Cerca testo** propone la sostituzione solo dopo conferma. Nessuna sovrascrittura automatica di cover, crediti, testo modificato, audio o associazioni. Gestire eventuali crediti della nuova versione in anteprima. Preservare l’input in caso di conflitto.

**Verifica di uscita** · Provare ogni formato con fixture originali, casi vuoti, omonimi, Unicode, timeout, 401, 403, 429 e risposte tardive. Verificare che un cambio fonte non importi il risultato precedente. Separare dalle fixture una prova su brani pubblici, contando i testi corretti aggiunti da ciascuna fonte oltre a LRCLIB. Riportare a parte errori e versioni sbagliate.

## 4. Conversione senza perdita di dati

- In [model.js](../src/model.js) definire un ID locale opaco per ogni nuovo brano. Provenienza del testo facoltativa e separata da audio e cataloghi. Conservare il testo semplice come dato principale. Per i contenuti storici senza collegamento valido, usare provenienza non specificata. Evitare attribuzioni a una nuova fonte per testi preesistenti.
- Aggiungere la prossima migrazione SQL numerata in [server/migrations](../server/migrations). Preparare una mappa temporanea per proprietario e vecchio ID, includendo i riferimenti storici nei lavori audio. Convertire i record importati anche se modificati manualmente o privi di testo. Riconoscere la struttura pregressa senza incorporare nomi dismessi nel codice. Lasciare intatti gli ID locali indipendenti.
- Nella stessa transazione creare i nuovi record, aggiornare ID nel JSON e riferimenti in `setlist_items`, `song_audio`, `user_settings` e `audio_jobs.source`, poi rimuovere i vecchi record. Evitare cancellazioni a cascata, collisioni e cambi d’ordine. Preservare selezione, note, pitch, layout, bozze, copertine private, hash e file audio. Verificare integrità e chiavi esterne, incrementare le revisioni interessate e invalidare le schede obsolete.
- Eliminare identificativi esterni, percorsi, URL e campi tecnici dismessi con una lista esplicita di campi ammessi. Applicare la conversione anche al ripristino JSON v1 e archivio `.vsb` v2, prima della validazione del nuovo modello, mantenendo controlli preliminari di struttura, limiti, hash, proprietario e riferimenti. Aggiornare anche le chiavi delle mappe di note e pitch. I nuovi backup devono essere puliti.
- Distinguere i crediti automatici generati dall’app dai testi, dalle immagini e dai crediti effettivi. Segnalare riferimenti residui nei contenuti personali per sostituzione con materiale autorizzato. Non cancellare opere o attribuzioni dovute per far passare il controllo. Finché restano occorrenze, la rimozione totale resta aperta.

**Verifica di uscita** · Con due account e ID coincidenti confrontare prima e dopo numero e ordine dei brani, riferimenti, contenuti, audio, copertine e bozze. Simulare errore a metà migrazione, riapertura, conflitto di revisione e ripristino di entrambe le versioni. Verificare che il secondo passaggio non produca altre modifiche.

## 5. Ritiro completo dell’integrazione

- Eliminare la cartella dell’estensione, il ponte, il client, la guida, la generazione e il download dello ZIP, i marcatori HTML, la gestione delle schede, le impostazioni, i messaggi e gli stili dedicati. Eliminare proxy diagnostico, opzioni, rotte obsolete e codice di importazione e sincronizzazione specifico. Controllare anche [api-client.js](../src/api-client.js), configurazione Vite e modello di ambiente di esempio.
- Rimuovere il vecchio CDN, le richieste remote dedicate e i crediti automatici da anteprima, palco, stampa e PDF. Conservare le cover private e l’upload manuale. Per nuovi brani senza immagine usare il segnaposto. Nessun ampliamento degli host consentiti. Preservare sessione, proprietà, origine, CSRF, ETag e commit atomici.
- Sostituire test e fixture dedicati. Rinominare lo script Playwright generale in `npm run test:browser`, aggiornando i chiamanti e mantenendo i test non legati al vecchio servizio. Aggiornare README, istruzioni degli agenti, [architettura](architecture.md), [decisioni](decisions.md), [audio](audio.md), piani storici, benchmark e configurazione del ramo container. Non falsificare le misure storiche.
- Ricostruire gli artefatti distribuibili e controllare bundle, mappe sorgente, report, archivi, eventuali immagini container e pacchetti già prodotti. Inventariare separatamente ZIP scaricati, cartelle estratte ed estensioni installate in ogni browser. Rimuovere solo le copie identificate e autorizzate, preservando profili, sessioni e configurazioni estranee.

**Verifica di uscita** · Eseguire `npm test`, `npm run build` e la suite browser rinominata con DB/media e profili temporanei. Provare tastiera e mobile, salvataggio condiviso, riapertura offline, A4 a una/due colonne, stampa e PDF con intervalli. Controllare assenza di chiamate, permessi, endpoint attivi e riferimenti residui. Verificare separatamente ogni ramo mantenuto.

## 6. Riscrittura della storia Git

Operazione distruttiva separata dalla modifica applicativa. I commit interessati e i loro discendenti cambieranno ID. Le firme esistenti possono perdere validità, i collegamenti a vecchi commit e le revisioni delle richieste di integrazione possono interrompersi. Nessun push automatico.

1. **Congelare le scritture e riconciliare il lavoro.** Inventariare tutte le ref locali e quelle effettivamente presenti sul remoto, registrandone gli ID attesi. Includere il lavoro locale in anticipo e i rami divergenti senza pubblicare commit privati. Salvare fuori dal repository le modifiche non committate e verificare il recupero prima di procedere.
2. **Provare in una copia isolata completa.** Preparare una copia indipendente senza oggetti condivisi, partendo dal repository locale completo. Integrare le eventuali ref remote mancanti in uno spazio separato. Classificare stash, note, checkpoint e ref degli strumenti prima di decidere quali riscrivere o ritirare. Conservare la storia non pertinente e i rami esistenti.
3. **Riscrivere dalla radice.** Usare [git-filter-repo](https://github.com/newren/git-filter-repo/blob/main/Documentation/git-filter-repo.txt) come strumento di manutenzione esterno. Rimuovere i percorsi esclusivi in tutte le denominazioni storiche. Ripulire selettivamente file condivisi, messaggi, nomi di percorsi e ref, tag annotati, note, patch e allegati. Ispezionare separatamente binari, archivi e immagini. Evitare sostituzioni cieche di sigle e cancellazioni di file misti. Controllare gli ID citati nei documenti dopo la riscrittura.
4. **Convalidare prima di sostituire.** Confrontare le punte di ogni ramo con le versioni pulite attese. Verificare lavoro locale, autori, merge e differenze estranee. Eseguire `git fsck --full` e ripetere i test sulle punte da distribuire. Un controllo della sola directory corrente è insufficiente.
5. **Aggiornare le copie controllate.** Solo con autorizzazione esplicita alla pubblicazione forzata, coordinare i collaboratori e aggiornare selettivamente rami e tag remoti verificando gli ID attesi. Fermarsi in caso di divergenza. Escludere checkpoint e riferimenti privati. Ripristinare le protezioni e verificare con un nuovo clone indipendente. Sostituire i vecchi cloni controllati senza fondere la storia precedente. Ripristinare solo il lavoro locale verificato.
6. **Chiudere le copie residue.** Controllare reflog, ref di riserva, oggetti irraggiungibili, pack, indici, cache, worktree, log e rapporti dello strumento. Preferire una nuova copia verificata. Ritirare gli originali e le copie di recupero soltanto dopo collaudo e autorizzazione alla loro eliminazione. Verificare anche la base SQLite ricompattata, i file WAL, gli snapshot e i backup precedenti alla conversione, preservando i dati estranei.

### Criterio di chiusura

Eseguire la scansione con il dizionario esterno su nomi e contenuti di **tutti** gli oggetti Git, inclusi quelli non raggiungibili, oltre a messaggi, tag, ref, reflog, file di lavoro e artefatti estratti. Controllare il repository finale e il clone remoto indipendente. Registrare per ogni superficie conteggio, esito e limiti, senza riportare le stringhe rimosse. Eliminare infine i materiali temporanei della verifica.

Verificare anche release, allegati, cache CI, wiki, issue, commenti, richieste di integrazione, fork e cloni di terzi. Una riscrittura dei rami pubblici non elimina automaticamente queste copie. La [guida GitHub](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository) descrive i limiti del servizio. Segnalare ogni copia non accessibile o non eliminabile come **non verificata**. La provenienza a monte dei cataloghi terzi può essere ignota. Non certificare l’assenza universale sulla base di un controllo locale.
