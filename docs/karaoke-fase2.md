# Sincronizzazioni salvate · Fase 2

**17 dicembre 2026.** Il [piano karaoke](piano-karaoke.md) distingue la preparazione dei tempi dal canto. Oggi si possono cercare, confrontare, confermare, riaprire, sostituire ed eliminare i tempi, ed esportare LRC. L’API accetta anche la preparazione manuale e l’adattamento della base. La vista per cantare e i controlli manuali appartengono alla fase 3.

## Percorso nell’app

Apri **Modifica brano → Sincronizzazione**. Il percorso ha tre passaggi.

1. **Brano** mostra il testo salvato e la traccia con voce. Per cercare i tempi servono entrambi. Se hai già una sincronizzazione, puoi aprire **Versi e tempi salvati** o esportare l’LRC anche senza audio. L’apertura legge soltanto dati locali.
2. **Versione** si apre con **Cerca sincronizzazione online**, anche dal karaoke. Scegli la fonte e premi **Cerca**, poi **Confronta tempi** sulla versione che vuoi provare. La bozza resta nell’editor. Per confrontare parole nuove, salvale prima. Per sostituire le parole usa **Cerca testo**.
3. **Verifica** mostra la copertura e l’anteprima del canto. Apri **Dettagli dei tempi** per i conteggi o **Confronta verso per verso** per controllare lacune e ripetizioni e ascoltare un punto preciso. Un ritardo positivo sposta il testo in avanti. L’eventuale offset della fonte è informativo.

La freccia indietro e **Esc** permettono di risalire i passaggi. Durante una ricerca, **Esc** interrompe prima la richiesta. Finché resti nella sincronizzazione, puoi tornare alle versioni trovate senza ripetere la ricerca. **Torna alla modifica** riporta alla bozza.

Puoi scegliere **Salva sincronizzazione** anche senza ascoltare. **Sostituisci sincronizzazione** scarta le precedenti correzioni dopo l’avviso. **Annulla** torna ai risultati o al testo incollato da SimpMusic. Il salvataggio dei tempi lascia invariati la bozza, i crediti, la provenienza del testo e gli audio. La copertura completa delle righe indica solo la presenza degli intervalli. La precisione musicale dipende dall’ascolto sulla registrazione corretta.

Con [LRCLIB](karaoke-parole-lrclib.md#scelta-e-salvataggio) il confronto mostra anche la copertura delle parole e permette di ascoltare separatamente Lyricsfile e LRC, se disponibili. Le fini usate solo per il colore non entrano nel documento v1. Un trattino può quindi rimanere accanto a una parola evidenziata.

[Confronta fonti](karaoke-cataloghi.md) mette a confronto LRCLIB e Unison, con Paxsenix facoltativo per ID del brano Apple Music e al massimo un servizio del gruppo Better Lyrics. Unison e Paxsenix sono disponibili anche singolarmente in `POST /api/lyrics/timing`. L’elenco indica la copertura sul testo salvato. I dettagli espandibili riportano anche la trascrizione temporizzata del catalogo. Con **Versione in ascolto** puoi cambiare proposta mentre suona la traccia con voce. I ritardi di prova restano separati.

[Parser](../server/lyrics/timing.mjs) e [confronto per occorrenza](../src/karaoke-alignment.js) sono condivisi col [laboratorio](karaoke-fase1.md). Per le quattro fonti di testo, `POST /api/lyrics/timing` usa lo stesso corpo e le stesse istanze HTTP di `POST /api/lyrics/search`. Sessione, origine, CSRF, corpo di 16 KiB, annullamento, scadenze e attese per servizio restano quelli della [ricerca dei testi](architecture.md#ricerca-dei-testi). Si aggiunge solo alla risposta esplicita il campo temporaneo `timing`. Testo personale, crediti e audio restano locali. La provenienza è dichiarata. Il server ricontrolla i riferimenti senza interrogare di nuovo il catalogo.

## SimpMusic

In **Cerca sincronizzazione online → Fonte dei tempi** scegli **SimpMusic**. Apri la ricerca per titolo e artista oppure, se hai già collegato il brano a YouTube Music, il video associato. Solo il collegamento scelto apre il sito in una nuova scheda. Copia **Synced lyrics** dalla versione desiderata, incolla le righe con i tempi e scegli **Confronta tempi**. Puoi cambiare fonte o annullare il confronto senza perdere il testo incollato finché rimani nella ricerca. Il limite di 16 KiB include il corpo JSON completo.

In **Testo integrale** puoi saltare a ogni verso con un inizio noto. Per evidenziarlo in **Frasi** serve anche il tempo di fine. Aggiungilo con **Crea o correggi manualmente → Segna fine**. [Parole automatiche](karaoke-canto.md) può usare l’attacco per stimare i tempi durante il canto. La versione copiata può essere diversa dal video associato, quindi VocalSheet conserva la fonte dichiarata senza attribuirle un ID. Il backup v2 con questa provenienza richiede un lettore aggiornato.

Il 17 dicembre 2026 la ricerca e la lettura per ID dall’applicazione Node hanno restituito HTTP 403, con accesso riservato ai client SimpMusic. Nel browser la ricerca e la [pagina di prova](https://lyrics.simpmusic.org/#/video/Y9SmNz2RofI) erano accessibili. Il parser ha letto 39 inizi e nessuna fine dall’LRC di questa pagina. Il risultato riguarda un solo esempio. Il [progetto del sito](https://github.com/maxrave-dev/lyrics-frontend#privacy--usage) indica uso personale non commerciale e didattico. Verifica i permessi per il tuo utilizzo.

## Contratto v1

La [010](../server/migrations/010-karaoke.sql) crea tre tabelle con chiave primaria composta `(user_id,song_id)`. L’utente deriva dalla sessione, il brano dalla rotta. Tutte le scalette condividono la stessa riga. `karaoke_state` conserva la generazione locale e i tre contatori anche in assenza di tempi. `karaoke_documents` conserva il documento principale e la copertura. `karaoke_maps` contiene l’eventuale adattamento della base attuale. Le FK seguono la cancellazione del brano. Nessuna FK verso l’asset storico.

La [011](../server/migrations/011-karaoke-bytes.sql) corregge i database che hanno già registrato una prima versione della 010 senza le colonne `bytes`. In questi database la lettura riesce, ma il controllo delle dimensioni del backup blocca i salvataggi. All’apertura [openDatabase](../server/db.mjs) controlla separatamente `karaoke_documents` e `karaoke_maps` con `table_xinfo`. Aggiunge solo le colonne mancanti come colonne generate virtuali, con lo stesso calcolo in byte delle colonne già presenti. Conserva documenti, mappe e revisioni. La 011 richiede il gestore delle migrazioni dell’applicazione. Prima di aggiornare uno studio esistente segui la [procedura di recupero](conversione-brani.md).

`song.timing` è un riepilogo di sola lettura presente nel workspace soltanto se esiste un documento. Contiene `generation`, `textRevision`, `revision`, `mapRevision`, `coverage` (`complete` o `partial`), `original` e `base` (`absent`, `verified`, `unverified`, anche `incompatible` per la base). Il JSON del brano e i fogli rimangono privi di tempi.

`GET /api/songs/:id/timing` restituisce `{songId, lyrics, expected, document, map, etag}` anche in assenza di sincronizzazione. Documento e mappa assenti valgono `null`. `expected` contiene generazione, tre contatori, `textHash`, `original` e `instrumental`. Ogni traccia attuale è `null` oppure `{id, hash, durationMs}`. La durata è quella dei byte verificati, arrotondata al millisecondo più vicino. La lettura non aggiorna l’ETag dello studio nel client.

Il documento contiene i campi di `content` più `textRevision`, `textHash` (SHA-256 del testo UTF-8 esatto), `revision` e `recording` (ID, hash SHA-256 e durata storici). La creazione e la sostituzione richiedono l’originale attuale. La correzione mantiene la registrazione storica. Il backend determina questi campi durante la scrittura.

Esempio di `content` manuale per il testo esatto `È qui`, con inizio della prima parola conosciuto e fine ancora da marcare.

```json
{
  "version": 1,
  "origin": { "source": "manual", "externalId": null },
  "offsetMs": 0,
  "lines": [
    {
      "index": 0, "from": 0, "to": 5, "start": 1100, "end": null,
      "words": [{ "from": 0, "to": 1, "start": 1100, "end": null }],
      "fragments": []
    }
  ],
  "pauses": []
}
```

- `origin` è indipendente da `lyricsOrigin`, dalle associazioni di catalogo e dalla provenienza audio. Con `manual`, `better-lyrics`, `qq`, `kugou`, `simpmusic` e `ai` (riservato) l’ID è nullo. Per LRCLIB resta valido anche l’ID decimale positivo canonico e sicuro. Nessun motore AI è abilitato.
- Le [provenienze aggiunte nella Sessione 3](../src/timing-origin.js) richiedono `source` (`paxsenix` o `unison`) ed `externalId` decimale positivo canonico e sicuro. Ammettono `credits` facoltativo, fino a 4.000 caratteri. Unison richiede anche `videoId` di 11 caratteri, `curatorId` esadecimale minuscolo di 64 caratteri e `curator` fino a 200 caratteri. I link si costruiscono su un dominio fisso. Il formato di trasporto non entra nel documento.
- `index` parte da zero e conta anche righe vuote e intestazioni. `from` incluso e `to` escluso sono assoluti in unità UTF-16. La riga esclude il terminatore, mantenendo gli spazi. Le parole coprono token interi. I frammenti possono coprire parti di parole o più parole rispettando i grafemi. Per le sillabe delle nuove fonti si verificano anche i grafemi della parola, ignorando maiuscole e varianti di apostrofo. Su righe non coincidenti si possono recuperare solo sequenze univoche di parole, senza assegnare tempi alla riga. Nessun doppio intervallo parola/frammento sugli stessi caratteri.
- La rappresentazione è sparsa. Si omettono le occorrenze prive di informazioni. `start` ed `end` sono obbligatori, indipendenti, interi in ms o `null`. Una riga può avere solo tempi interni. `pauses` contiene estremi espliciti. Nessuna interpolazione delle parole o deduzione della fine dal prossimo attacco. Il campo facoltativo `ambiguous` elenca in ordine gli indici delle ripetizioni rimaste senza assegnazione. Quando le risolvi, rimuovi quegli indici.
- `offsetMs` si somma una sola volta ai tempi memorizzati. Si convalidano ordine, disgiunzione, contenimento, estremi effettivi entro la traccia e riferimenti esatti. I tempi grezzi sono tra 0 e 86.400.000 ms e l’offset ha lo stesso limite in valore assoluto. L’inizio deve precedere la fine dell’audio. Le correzioni sono i valori confermati risultanti. Una PATCH marca le righe variate con `corrected: true`. Si può indicare il flag anche sugli intervalli interni e sulle pause. Nessuna cronologia delle bozze.
- Il [validatore condiviso](../src/karaoke.js) limita a 6 MiB il documento UTF-8, a 20.000 le righe cantabili e ad altrettante le pause, a 50.000 le parole temporizzate e a 30.000 i frammenti. Almeno una riga deve avere un tempo o un riferimento interno temporizzato. La copertura completa richiede entrambi gli estremi per tutte le righe cantabili secondo il confronto della fase 1. Intestazioni fra quadre, righe vuote e righe senza token restano nel testo.

## Operazioni e conflitti

Ogni scrittura usa origine locale, sessione, CSRF, `If-Match` e il corpo `{expected, content}`. Per DELETE si invia solo `{expected}`. Riprendere `expected` dal dettaglio visto. Le rotte sono relative a `/api/songs/:id`.

| Metodo e percorso | Effetto |
| --- | --- |
| POST `/timing` | Prima sincronizzazione, anche parziale |
| PATCH `/timing` | Correzioni con il contenuto aggiornato completo, stessa origine e asse storico |
| PUT `/timing` | Sostituzione esplicita del documento esistente sulla traccia attuale |
| DELETE `/timing` | Rimozione dei tempi e della mappa |
| PUT `/timing/map` | Creazione o aggiornamento dell’adattamento |
| DELETE `/timing/map` | Rimozione della sola mappa |

Il [server](../server/karaoke.mjs) controlla le dipendenze in transazione e restituisce workspace ed ETag dopo il commit. Il browser usa [WorkspaceSaver](../src/api-client.js) e mantiene l’input. Per errori o esito incerto confrontare la versione salvata. La lettura di confronto lascia invariata la revisione di scrittura. **Riprova** verifica la revisione prima di sbloccare la coda. Nessun reinvio automatico della sincronizzazione. Se la revisione è diversa, conservare l’input prima di ricaricare. La copia di emergenza include la bozza del testo, esclude le proposte dei tempi.

La PATCH del brano con parole diverse richiede `removeTiming` uguale al riepilogo visto se ci sono tempi. Senza conferma si riceve 409, con dipendenze superate 412. **Annulla** lascia il modulo montato. **Salva ed elimina sincronizzazione** aggiorna brano e riferimento cover, rimuove tempi e mappa e incrementa la revisione del testo anche per spazi e a capo. Le modifiche ai soli metadati conservano i tempi. La conversione CRLF della textarea viene neutralizzata quando il valore non cambia. Un ripristino o una nuova creazione assegnano una nuova generazione casuale. Il solo hash non autorizza alcuna scrittura.

## Mappa della base e dipendenze

Esempio di `content` per due tratti coperti, con una lacuna fra loro.

```json
{
  "version": 1,
  "method": "manual",
  "status": "verified",
  "segments": [
    [[1000, 800], [3000, 2800]],
    [[5000, 4100], [7000, 6200], [9000, 8350]]
  ]
}
```

Il server aggiunge `originalHash`, `baseHash`, `timingRevision` e `revision`. Gli stati sono `unverified`, `verified` e `incompatible`. La verifica richiede almeno un tratto. Ogni tratto ha almeno due coppie di ms [originale, base] strettamente crescenti su entrambi gli assi, anche fra tratti. Limiti di 1.000 tratti, 10.000 coppie, 256 KiB. `mappedTime(map, ms, inverse)` interpola linearmente fra punti dello stesso tratto chiuso e restituisce `null` nelle lacune o se la mappa non è verificata. Copre identità, offset, scala e variazioni locali senza modificare i file.

Per il [canto](karaoke-fase3.md#adattare-una-base), `verified` applica la mappa, `incompatible` limita la base al solo ascolto e `unverified` usa i tempi diretti dell’originale. Quest’ultimo valore nel riepilogo comprende sia l’assenza di mappa sia gli ancoraggi salvati senza attivarli. **Ripristina sincronizzazione originale** invia `DELETE /timing/map` con le dipendenze lette. Avanza la revisione della mappa e rimangono invariati il documento e la sua revisione.

La correzione dei tempi aggiorna il riferimento alla revisione nel documento della mappa fra gli stessi hash. Una nuova registrazione con voce lascia consultabile lo storico. Se ne confermi la sostituzione con tempi su un altro hash, la vecchia mappa decade. Rimuovere l’originale lascia valida la mappa. La sostituzione della base con byte diversi e la rimozione della base la eliminano. Nuovi ID a parità di hash preservano la validità.

Per i lavori futuri verificare la generazione e le revisioni alla consegna. Per un video serviranno anche proprietario, scaletta, brano, hash della base, pitch salvato, metadati effettivamente incorporati, stile, profilo e renderer. Il cambio di note, l’ascolto a un pitch temporaneo e la rimozione dell’originale non cambiano la variante. Oggi nessun lavoro karaoke o video viene avviato.

## Backup e LRC

Il [contratto v2](audio.md#contratto-del-backup-versione-2) conserva i documenti con hash, senza duplicare le parole. Il limite di 100 MiB comprende il manifest completo, esclusi i byte degli audio a flusso. Il budget usa dimensioni UTF-8 calcolate da SQLite e l’involucro JSON. Restano validi v2 precedenti e JSON v1 senza audio e tempi. L’import sostituisce il workspace dell’account. Prima dell’aggiornamento seguire la [procedura di recupero](conversione-brani.md) sulla coppia DB/media.

L’LRC UTF-8 usa una riga `[mm:ss.cc]testo` per ogni inizio noto e terminatori LF. Per le sincronizzazioni Unison e Paxsenix l’intestazione `[by:…]` identifica la provenienza dei tempi. Per Unison include i link al brano e al profilo di chi ha contribuito. I minuti possono superare 99. Si applica il ritardo confermato, poi l’eventuale mappa verificata, poi si arrotonda una sola volta al centesimo più vicino con metà verso il futuro. L’originale è quello storico anche se il file è assente o diverso. Si omettono gli inizi assenti o fuori copertura e il pulsante indica **Parziale** e il conteggio. Senza inizi l’export è disabilitato. Fini, parole, pause e correzioni restano nel documento.

## Verifiche e limiti

[Prove Node](../tests/karaoke-save.test.mjs) e [Chromium](../tests/browser/karaoke-save.spec.mjs) usano account, SQLite, media e browser temporanei, risposte simulate e toni PCM. Coprono migrazione, occorrenze Unicode, rollback, conflitti, risposta persa, riapertura, ripristino e LRC. Il controllo della stampa intercetta il contenuto del foglio. Per il PDF si osservano testo inviato a Canvas e download reale. Anche la [prova SimpMusic nel karaoke](../tests/browser/karaoke-live.spec.mjs) usa dati simulati. La verifica sul sito descritta sopra è separata dai test automatici e non valuta la precisione musicale. Restano valide le [misure della fase 1](karaoke-fase1.md).

Il 17 dicembre 2026, nelle copie isolate con Node 24.16.0, `npm test` ha superato 154 prove e `npm run build` è riuscita. La prima esecuzione mirata in Chromium ha raggiunto il timeout perché il test metteva in pausa dopo il seek prima dell’avvio effettivo. Dopo aver atteso l’avanzamento del media, `npm run test:browser` ha superato 82 prove con 8 esclusioni opzionali per bundle, MDX reale e Deezer reale. Dopo gli ultimi interventi e l’aggiunta di altri casi, superate 25 prove mirate su audio, cover, database, karaoke e ricerca, poi 3 su 3 nel file browser della fase 2. Sono esecuzioni parzialmente sovrapposte. Le fixture del componente hanno usato il Python di sviluppo già disponibile, senza installazioni.
