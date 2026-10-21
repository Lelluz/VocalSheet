# Audio locali e catalogo Deezer

Il [piano audio](piano-audio.md) è implementato per upload, due ruoli, ascolto, catalogo, backup e snapshot. Il download completo da Deezer è rinviato su richiesta dell’utente: non esiste un connettore di acquisizione, né un fallback basato su cookie o OnTheSpot.

## Uso

Nell’editor del brano, **Audio** contiene **Traccia con voce** e **Base senza voce**. Per un brano esistente la selezione del file avvia una sostituzione indipendente dal salvataggio del testo; il messaggio **Audio salvato** arriva dopo il commit. Per un nuovo brano i file restano selezionati fino a **Crea brano**: prima si salva il testo, poi si caricano gli audio. Un upload fallito conserva il file selezionato e i campi del form; il testo eventualmente già salvato resta in libreria. Annullare la finestra non annulla modifiche audio già confermate. Un annullamento o errore di rete può avere esito incerto: conserva la copia di emergenza e ricarica prima di ripetere la richiesta.

**Ascolta audio salvato** e **Prova file selezionato** usano il medesimo elemento audio del lettore, con comandi nella modale. I file selezionati usano URL temporanei, liberati alla chiusura, al cambio sorgente e al logout. Il player del lettore usa controlli nativi per play/pausa, avanzamento e volume. Rimane montato fuori dal DOM ricreato: cambiare pagina del medesimo brano conserva la riproduzione; cambiare brano o versione arresta l’audio senza avviarne un altro. I controlli con focus conservano le proprie scorciatoie. Il player occupa spazio dedicato anche sul palco mobile e non entra in A4, stampa o PDF.

**Cerca su Deezer** propone titolo e artista del form, permette query libera e ricerca più ampia per titolo. Ordinamento per corrispondenza di titolo/artista, album e durata editoriale; non è una scelta automatica. I risultati mostrano versione, album, durata, collegamento e anteprima quando disponibile. L’anteprima è remota, transitoria e non viene salvata come traccia completa. La scelta è salvata con il form in `song.deezer`, separata da Musixmatch, senza cambiare testo, titolo, artista, album, cover o durata editoriale. Non si inventa un ISRC assente. Le richieste obsolete vengono annullate; massimo 12 risultati e una ricerca al secondo per account/processo. La disponibilità e l’uso delle anteprime dipendono dal provider e dalle sue [condizioni](https://developers.deezer.com/termsofuse).

## Formati, storage e limiti

Sono accettati MP3 MPEG Layer III con frame consecutivi (CBR/VBR; ID3v2.3/2.4 e ID3v1) e WAV RIFF PCM mono/stereo, 8/16 bit, 8–96 kHz, fino a 4096 blocchi RIFF. WAV compressi/float, MP3 free-format e altri formati non sono supportati. Il server verifica MIME, struttura, dimensione, SHA-256 e durata calcolata dai byte, con letture limitate a 64 KiB; il browser segnala eventuali errori di decodifica. Nessuna transcodifica o dipendenza FFmpeg.

| Variabile | Predefinito | Significato |
| --- | --- | --- |
| `VOCALSHEET_MEDIA_DIR` | `data/media` | Percorso dalla radice del checkout o assoluto, anche su altro disco. |
| `VOCALSHEET_AUDIO_MAX_BYTES` | `104857600` | 100 MiB per file. |
| `VOCALSHEET_AUDIO_MAX_SECONDS` | `7200` | Due ore per file. |
| `VOCALSHEET_AUDIO_QUOTA_BYTES` | `10737418240` | 10 GiB di allegati attivi per account. |
| `VOCALSHEET_AUDIO_UPLOADS` | `2` | Upload/import contemporanei per account nel processo; massimo globale 8. |

Usare gli stessi percorsi in sviluppo, preview, produzione e CLI. La directory media è associata all’identità dell’installazione SQLite mediante `.vocalsheet-installation`: un altro database richiede una directory distinta. Gli snapshot dell’installazione conservano questa identità; i backup portabili appartengono invece al solo workspace. Non cancellare il marcatore per forzare una condivisione.

I file sono copie gestite: l’originale sul PC non viene modificato. Le directory `audio/` e `temporary/` usano UUID generati dal server; i nomi originali sono soltanto metadati. Il percorso è vietato dentro `public/` e `dist/`, anche attraverso un antenato simbolico; Vite nega anche il percorso personalizzato e `@fs`. Il predefinito è escluso da Git; per personalizzazioni preferire una directory privata **fuori dal repository**. Proteggere la directory con ACL del proprio account su Windows. Lo storage locale non cifra i file contro il proprietario della macchina.

La migrazione `002-audio.sql` introduce `audio_assets` e `song_audio`, con chiavi esterne composte per proprietario e un solo allegato per ruolo. La `003-media-lifecycle.sql` introduce identità d’installazione e pin dei file durante le copie. Il workspace contiene solo metadati. Nessuna deduplicazione audio nella prima versione.

Upload e ripristino scrivono a flusso in staging privato, verificano e sincronizzano il file, quindi lo rinominano prima della transazione che registra il riferimento. Dopo le attese vengono ricontrollate sessione, CSRF e revisione. Una sostituzione fallita conserva il riferimento precedente. Un rollback dopo il rename può lasciare un file orfano, mai un riferimento incompleto. All’avvio, la riconciliazione elimina solo file non referenziati e non protetti da pin, più vecchi di sette giorni; gli asset relazionali orfani vengono rimossi. I pin durano al massimo 24 ore e vengono rilasciati al termine delle copie. Lo spazio fisico può quindi temporaneamente superare la quota attiva, per file sostituiti, staging o rollback. Eliminare un brano dalla scaletta conserva gli audio; eliminarlo dalla libreria rimuove i riferimenti. La sincronizzazione Musixmatch li preserva.

## API

Tutte le rotte sono private; il proprietario deriva dalla sessione. Scritture specifiche con Origin, CSRF e `If-Match`, serializzate insieme ai salvataggi del workspace:

- `PUT /api/songs/:id/audio/original` e `/instrumental`: corpo binario `audio/mpeg` o `audio/wav`, `X-File-Name` percent-encoded; risposta workspace con ETag dopo il commit.
- `DELETE` sulle medesime rotte: rimozione indipendente del ruolo.
- `GET/HEAD /api/audio/:id`: solo asset ancora referenziati dal proprietario, `no-store`, Range singoli, suffissi e intervalli aperti; 416 per intervalli non validi o multipli.
- `GET /api/audio/usage`: quota, limiti e spazio attivo.
- `GET /api/deezer/search?q=...`: catalogo pubblico con query fino a 300 caratteri, timeout 10 secondi, risposta fino a 512 KiB, nessun redirect; endpoint e host fissi. Le anteprime sono ammesse solo da `https://cdnt-preview.dzcdn.net` e non attraversano il server.
- `GET /api/backup/archive`, `POST /api/restore/archive`: archivio completo a flusso.

## Contratto del backup versione 2

Il file `.vsb` non è uno ZIP: ha 8 byte magici `VSB2\r\n\x1a\n`, lunghezza manifest come uint32 big endian, manifest JSON UTF-8, poi i byte esatti di ciascun audio nell’ordine di `manifest.audio`. Non contiene percorsi da estrarre. Il manifest contiene `format: vocalsheet-database-backup`, `version: 2`, workspace, cover base64 con hash come in versione 1 e metadati audio con ID, MIME, dimensione, SHA-256, durata, nome e provenienza. Limite manifest 100 MiB, fino a 10000 audio (due per ciascuno dei 5000 brani); totale audio entro la quota configurata, ogni file entro i limiti correnti. Ogni commit verifica il budget del manifest, non la somma dei byte audio nel vecchio JSON.

Il download nativo del browser e la lettura Node a flusso non caricano tutta la libreria audio in memoria. L’import legge nel browser soltanto il manifest e invia il file binario; il server valida riferimenti, proprietà implicita nell’account autenticato, duplicati, firme, hash, durate, fine esatta dell’archivio e limiti. Staging completo prima della transazione; errori e conflitti conservano il workspace precedente. I nuovi file stabilizzati durante un rollback diventano orfani da riconciliare.

I JSON `vocalsheet-database-backup` versione 1 restano importabili e producono brani senza audio; sostituiscono anche eventuali audio presenti nel workspace corrente. Le versioni precedenti dell’app non leggono `.vsb`. Il vecchio `GET /api/backup` restituisce un JSON completo solo in assenza di audio; altrimenti risponde 409. `?metadata=1` serve la cache delle cover e dichiara gli audio esclusi, senza riferimenti falsamente ripristinabili. La copia di emergenza è un JSON di testi e cover disponibili: elenca separatamente audio confermati esclusi e file selezionati ancora temporanei. Non sostituisce il backup completo.

Gli snapshot amministrativi sono il file SQLite e, quando contiene audio, la directory adiacente `<snapshot>.media/`. Il comando protegge gli asset esistenti con pin, esegue `db.backup()`, copia i file immutabili referenziati dallo snapshot e ne verifica struttura/hash. Conservare e trasferire insieme file e directory; SQLite da solo è parziale se ha riferimenti audio. `db:restore` richiede server fermi, DB di destinazione assente e directory audio/temporary vuote quando ci sono allegati; valida e copia i media prima di rendere definitivo il DB. Una copia fallita viene rimossa. I vecchi snapshot senza audio restano ripristinabili.

## Verifica

`tests/audio.test.mjs` usa solo DB/media temporanei: ruoli, isolamento, Range, CSRF, revisioni, quota e sostituzione, annullamento, concorrenza, disco esaurito simulato, revoca dopo attesa, rollback SQL simulato, GC/pin, archivio corrotto/incompleto/ostile, compatibilità v1 e snapshot completi. `tests/browser/audio.spec.mjs` riproduce realmente fixture PCM e MP3 silenzioso in Chromium, prova editor, suggerimenti simulati, continuità, focus, palco mobile e ripristino in un altro account temporaneo. La suite esistente copre anche A4, una/due colonne, selezione stampa e PDF. Queste prove non dimostrano la disponibilità dei servizi reali.

Il 21 ottobre 2026 una richiesta senza credenziali a `https://api.deezer.com/search/track` ha restituito HTTP 200, metadati e URL `preview`. Non sono stati verificati ascolto remoto né download completo. Musixmatch reale non è stato verificato in questo intervento.
