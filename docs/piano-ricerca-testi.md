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

### Prossimi passi

**Sessione 2 — Better Lyrics, QQ Music e KuGou.** Completare il secondo connettore, valutare i parser e confrontare le tre fonti con il campione sopra, distinguendo versioni errate, indisponibilità e copertura aggiuntiva. Seguiranno interfaccia e salvataggio, conversione verificata dei dati e dei backup, ritiro del sistema precedente e infine una sessione dedicata alla storia Git. Prima della conversione reale servono copie private di recupero con custodia e scadenza definite. Ogni sessione aggiorna il piano, documenta prove e limiti, crea il commit locale senza push e consegna il prompt autonomo per la successiva fino alla chiusura.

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
