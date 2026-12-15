# Conversione dei brani e recupero

La migrazione [009-local-song-ids.sql](../server/migrations/009-local-song-ids.sql) segue la 008. Va eseguita attraverso [openDatabase](../server/db.mjs), che chiama [migrateSongs](../server/song-migration.mjs) nella stessa transazione. Lo script SQL da solo non dispone della mappa necessaria.

**Prima apertura su dati esistenti.** Anche Vite, l’anteprima e i comandi amministrativi che aprono il DB, incluso `db:backup`, possono avviare la migrazione. Non avviarli sull’originale per preparare il recupero. Le verifiche delle Sessioni 4 e 5 riguardano solo fixture. Nessun dato personale è stato convertito o ispezionato.

## Identità, campi e ordine

- Le chiavi sono relative al proprietario. Ogni esecuzione prenota gli ID dei brani e delle sorgenti audio, anche orfane. Ogni vecchia chiave ha una sola destinazione in quell’account. `newSongId()` genera `song-` più UUID casuale. In caso di collisione si riprova fino a 32 tentativi, poi si annulla. Due importazioni indipendenti dello stesso originale storico possono generare ID diversi.
- Gli ID locali nella forma `song-UUID` restano stabili anche se serve ripulire i campi. Per gli altri si verifica il prefisso storico esatto tramite impronta SHA-256 delle tre lettere minuscole prima di trattino o sottolineatura. Questo evita di cambiare ogni ID di tre lettere e numero. Bastano anche una fonte storica o un campo fra `trackId`, `lyricsPath`, `shareUrl` e `partial`, perfino con testo vuoto o modificato e `source: custom`. In assenza di indizi si conserva l’ID. Per gli orfani privi di brano si può riconoscere solo il prefisso. Controllare a parte le corrispondenze ambigue.
- Nel JSON del brano sono ammessi `id`, `title`, `artist`, `lyrics`, `album`, `copyright`, `source` (facoltativo, solo `custom`), `lyricsOrigin`, `deezer` e `youtubeMusic`. Le associazioni di catalogo mantengono ID, titolo, artista, album, durata e versione. Il workspace aggiunge `cover` privata o segnaposto e `audio` per ruolo. La provenienza del testo segue il [contratto del brano](architecture.md#contratto-del-brano). Una provenienza assente resta tale. Una dichiarazione malformata interrompe la validazione.
- Gli ID di copertine, asset, provenienze audio, scalette, lavori e ricevute hanno significati indipendenti. Non si applica una sostituzione testuale globale. Il vecchio credito di ripiego era calcolato durante il rendering. Una dicitura salvata in `copyright`, anche identica al ripiego, potrebbe essere dovuta e rimane intatta.
- La mappa temporanea contiene chiave vecchia e nuova per ogni proprietario modificato, anche quando si puliscono soltanto i campi. Si aggiorna `songs.id` insieme a `songs.data.id` con UPDATE sulle righe esistenti. Le FK sono differite fino alla fine della transazione. Si aggiornano `setlist_items.song_id`, `song_audio.song_id`, `user_settings.data.selectedSongId` e `audio_jobs.source.songId`. Nessuna DELETE o ricostruzione delle righe, degli indici o dei BLOB. L’ordine per `rowid`, le posizioni, le note, il pitch e il layout rimangono invariati.
- La 009 incrementa una volta la revisione dei soli account coinvolti. Le vecchie scritture ricevono 412. Restano validi i controlli di sessione, proprietà, origine e CSRF. Prima del commit si ricontrollano workspace interessati, dimensione del manifest, `foreign_key_check` e `integrity_check`. Errori e collisioni irrisolte annullano anche la registrazione in `schema_migrations`. La riapertura salta la migrazione registrata. La conversione di record già puliti non cambia gli ID.

## Ripristino portabile

[convertBackup](../src/model.js) controlla campi, tipi, unicità, selezioni, riferimenti e mappe nella forma ricevuta. Verifica gli allegati dichiarati e la corrispondenza dei metadati audio, compresa la provenienza. Solo allora rimappa brani, selezione, `songIds`, chiavi di `liveNotes` e `pitchOffsets` e riferimenti `songId` negli elenchi di emergenza. La conversione precedente delle note e del layout si applica prima di scartare i campi storici. Segue la verifica del modello corrente.

I soli input di ripristino possono contenere la vecchia fonte e i due campi di posizione. Il validatore confronta impronte SHA-256 esatte del valore e dei due prefissi distinti, verifica tipo, lunghezza e due segmenti finali, rifiuta traversal, separatori codificati, parametri e frammenti. Non apre URL. I campi storici sono scartati dopo i controlli. Le nuove scritture accettano solo `source` assente o `custom`.

Il JSON v1 è prevalidato nel browser e ricontrollato dal server. Le copie di emergenza possono elencare audio esclusi e file in attesa. Il ripristino v1 sostituisce anche gli audio esistenti senza ricrearli. L’archivio v2 conserva [contenitore, limiti e staging](audio.md#contratto-del-backup-versione-2). Il server controlla byte, firme, hash e quota prima della sostituzione transazionale dell’account della sessione. Le bozze dei lavori restano escluse. I file precedenti non vengono modificati. Usare l’app aggiornata per le nuove esportazioni.

## Procedura per dati reali ancora da autorizzare

1. Ottenere autorizzazione esplicita, identificare la coppia esatta DB/media e il responsabile delle copie, fissare scadenza, accessi e destinazione privata esterna al checkout. Preservare separatamente tutte le ref Git e il lavoro locale prima di operazioni distruttive. Verificare che la copia Git sia indipendente e recuperabile. Non pubblicarla.
2. Far terminare i lavori attivi e salvare le bozze importanti. Fermare tutti gli scrittori, incluso il componente audio. Le scadenze non si sospendono. Non aprire la coppia personale con la nuova app. Su percorsi verificati, senza link o junction, copiare a freddo il DB con eventuali file laterali WAL, SHM e journal e tutta la directory media, inclusi marcatore, file temporanei e bozze. Verificare numero, percorsi relativi, dimensioni e SHA-256 delle copie. Conservare l’originale di recupero intatto. Gli snapshot amministrativi invalidano le deleghe e non preservano le bozze come una copia a freddo.
3. Ripristinare **da quella copia** in una nuova coppia vuota privata. Provare la lettura nella versione precedente isolata, senza avviare server o riconciliazioni. Verificare anche la corrispondenza fra `installation.id` e `.vocalsheet-installation`, i BLOB e gli audio confermati. Su schema 008 o 009 usare il comando seguente con percorsi assoluti. Il dizionario esterno è un file UTF-8 privato con un termine per riga, preparato dall’inventario del piano. Includere anche varianti e codifiche rilevanti.

   ```powershell
   node server/inspect-conversion.mjs "$dbCopia" "$mediaCopia" "$dizionario"
   ```

   [Il controllo](../server/inspect-conversion.mjs) usa SQLite in sola lettura senza aggiornare lo schema. Riporta conteggi e corrispondenze per tabella, rowid e campo, senza valori, ID applicativi o account. Ogni campo compare al massimo una volta per riga. Cerca senza distinzione di maiuscole, con normalizzazione NFKC e decodifica percentuale ASCII. Usare gli stessi limiti audio dell’installazione. Un errore interrompe il controllo. Riconciliare privatamente anche bozze e staging con l’inventario dei file. Il comando non interpreta immagini, registrazioni, cache, pagine libere o cronologia.
4. Dopo la prova di recupero, convertire una coppia di lavoro ripristinata e verificata. Dalla radice di una copia isolata dei sorgenti, senza configurazione personale, usare solo la destinazione assoluta già verificata. Questo passaggio esegue le migrazioni senza avviare il server.

   ```powershell
   if (!(Test-Path -LiteralPath $dbCopia -PathType Leaf)) { throw 'Copia assente' }
   node --input-type=module -e "import {openDatabase} from './server/db.mjs'; openDatabase(process.argv[1]).close()" "$dbCopia"
   if ($LASTEXITCODE) { throw 'Conversione interrotta' }
   node server/inspect-conversion.mjs "$dbCopia" "$mediaCopia" "$dizionario"
   ```

5. Confrontare prima e dopo per proprietario e ordine, contenuti editoriali, crediti, selezioni, scalette, note, pitch, layout, cover, hash, ruoli, lavori e revisioni. Ripetere l’apertura. Su un’ulteriore copia di prova controllare login, ascolto e ripristino v1/v2. Classificare ogni residuo con il titolare del materiale. Conservare le attribuzioni necessarie e chiedere materiale sostitutivo autorizzato per testi o immagini da cambiare. Non esportare contenuti o rapporti nel repository.
6. Solo dopo esito positivo e con autorizzazione, configurare insieme `VOCALSHEET_DB` e `VOCALSHEET_MEDIA_DIR` sulla coppia convertita. Riaprire un solo servizio locale, ricaricare le schede e verificare. In caso di problemi fermare le scritture, conservare lo stato fallito e ripartire dalla versione precedente con un nuovo ripristino della coppia originale. Non mescolare file laterali fra copie. Riconciliare eventuali scritture successive prima del ritorno in servizio.

## Bonifica fisica ancora aperta

La modifica logica lascia possibili residui nelle vecchie pagine, nei WAL, negli snapshot e nelle copie personali. A scrittori fermi, su una copia convertita verificata, completare il checkpoint WAL e produrre un nuovo DB compatto con `VACUUM INTO` verso un percorso assente. Controllare nuovamente integrità, FK, associazione media, ordine per proprietario e scansione dei byte. La ricompattazione può cambiare i rowid impliciti, quindi confrontare la sequenza dei brani e ripetere l’inventario. Verificare separatamente immagini, audio, metadati incorporati, esportazioni, copie di emergenza, backup automatici, cestino e copie di recupero. Nessuna eliminazione automatica. Conservare un elenco privato di esiti, eccezioni e copie non accessibili fino alla chiusura autorizzata.
