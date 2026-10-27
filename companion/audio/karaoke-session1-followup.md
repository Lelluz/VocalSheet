# Sessione 1 karaoke — seguito del 27 ottobre 2026

Ripresa da `6586198`, checkout inizialmente pulito. **Sessione ancora incompleta;
nessun motore scelto e nessuna integrazione della sessione 2.** Le
[prove del 26 ottobre](karaoke-session1.md) e i due report storici restano invariati.
Questo seguito distingue musica moderna, riferimenti pubblicati e riscontro
dell'utente sulla corrispondenza audio/testo italiana. Non sono stati forniti
nuovi confini temporali indipendenti. La copertura non certifica precisione.

## Riuso verificato e corpus

Firma Ed25519 e dimensione/SHA-256 di tutti i file dei tre checkpoint sperimentali
ricontrollati prima del riuso. Python 3.13.1, tutte le **98 distribuzioni** uguali
al lock, considerando il suffisso locale `+cpu` di Torch; `pip check` riuscito.
Hash del lock `d5fdd8565120dd31f3fc1a48aac09c7cb442d5c2ea3af7fd6904296c43770cce`.
Ricontrollati anche gli hash delle tre sorgenti storiche. Nessun nuovo peso,
ambiente o installazione. Il catalogo firmato non è cambiato.

La cache di lavoro rimane in
`%TEMP%/vocalsheet-karaoke-session1-d82efa3c152940918025c072ad5c056c`,
con seguito in `continuation-20261027`. Il preparatore usa due cataloghi di
**corpus**, separati da quello dei pesi: [inglese](tools/karaoke-assets/jamendo-sources.json)
e [italiano](tools/karaoke-assets/italian-sources.json). Acquisizione esplicita da
URL fissati; audio verificato contro gli SHA-256 LFS della fonte, testi/CSV
contro i blob Git. Fonti, metadati, licenze dichiarate e trasformazioni restano
tracciabili. MP3 originali decodificati interamente a WAV mono PCM16/16 kHz dal
FFmpeg privato già verificato; nessun ritaglio o riordino dei cinque brani.

| Lingua | Brano e autore | Durata PCM | Parole | Riferimenti di parola | Licenza dichiarata |
| --- | --- | ---: | ---: | ---: | --- |
| EN | Cortez — Feel (Stripped) | 240,561625 s | 355 | 355 | BY |
| EN | Jason Miller — Crowdpleaser | 192,800000 s | 521 | 521 | BY-NC-SA |
| EN | Lower Loveday — Is It Right? | 180,061500 s | 212 | 212 | BY-SA |
| IT | SaraKrdt — Per tutta la vita | 216,555125 s | 227 | 0 | CC BY |
| IT | Tufu feat. Federica — CyberTufu | 226,285750 s | 409 | 0 | CC BY |

Il [JamendoLyrics EN](https://huggingface.co/datasets/jamendolyrics/jamendolyrics/tree/de188c963fd4539bc769b3feb83582e5a9595e36)
fornisce confini manuali indipendenti dai candidati; il convertitore della stessa
revisione copia `word_start`/`word_end` dai CSV, senza ricavare le fini dalla
parola successiva. `line_end=nan` indica solo che la parola non chiude la riga.
Le 1.088 occorrenze corrispondono esattamente alla tokenizzazione del prototipo.
L'incertezza degli annotatori non è pubblicata: è sconosciuta (`null`), non zero.
I confini non sono stati riascoltati da una persona in questa sessione.

Il [sottoinsieme IT](https://huggingface.co/datasets/Felipehonorato/pt_it_jamendolyrics/tree/d3a53a2f145abf63351d658c4cbda6453d1c0dfc)
pubblica testi ma nessun timestamp. I due brani aggiungono pop e hip-hop moderni,
senza trasformare il testo in un riferimento temporale. Il campo `polyphonic`
è metadato della fonte, non un nuovo ascolto verificato dei cori. Per questi,
resta separata l'evidenza reale di Libiamo del 26 ottobre. Il corpus EN comprende
intro, pause e ripetizioni naturali; densità delle parole e distribuzioni delle
durate sono misure del corpus, non stime del BPM.

L'utente ha verificato audio e testo dei due esempi italiani e li ha confermati
corretti il 27 ottobre. Ha chiarito che il controllo riguarda questa
corrispondenza, non i tempi di un output. I CSV italiani contengono ancora
227 e 409 occorrenze con campi inizio/fine vuoti: il riscontro positivo non
produce errori temporali misurabili e non trasforma i tempi CTC in ground truth.

Due controlli EN mantengono l'audio identico e modificano il testo **prima**
dell'inferenza: quattro sostituzioni a occorrenze predeterminate e una riga di
sei parole assente. I riferimenti delle parole immutate sono rimappati per ID;
le dieci parole negative non ricevono ground truth fittizio.

## Ricerca di altri riferimenti italiani

- [Aria Dataset](https://github.com/pushkarjajoria/lyrics-aligner) e relativo
  [articolo](https://aclanthology.org/2026.lrec-1.454/) descrivono annotazioni manuali
  validate da musicologi, ma il rilascio distribuisce annotazioni senza audio;
  il downloader è dichiarato ancora in preparazione. Non usare tempi di un'aria
  su un'altra esecuzione di Commons e non assumere autorizzati i video sorgente.
- [GTSinger](https://huggingface.co/datasets/GTSinger/GTSinger/blob/4426c862beed558b7e1cb8a4dce7e8c0c83bb208/dataset_license.md)
  comprende IT e confini corretti manualmente, ma la licenza pubblicata aggiunge
  manleva e rappresentanza del datore di lavoro alla CC BY-NC-SA. Conservati
  soltanto testo della licenza e indice pubblico, senza acquisire audio o
  accettare clausole per l'utente.
- [vocadito](https://zenodo.org/records/5578807), CC BY 4.0, è stato esaminato
  tramite articolo e metadati: non comprende IT e i testi non hanno tempi.
  Nessun archivio audio scaricato. Il [sito SingStyle111](https://shuqid.net/singstyle111)
  va verificato prima di considerarlo una fonte disponibile: un articolo che
  annuncia dati di ricerca non basta a ottenere audio e permessi.

Non sono stati scaricati pesi aggiuntivi, usati nuovi motori, letti Music,
DB/media personali, `.env` o profili browser, né contattati gli autori.

## Metodo e interpretazione dell'audit

Stessi checkpoint e profili CPU FP32/quattro thread del 26 ottobre; CTC globale
su testo integrale e Qwen 0.0.6/SDPA sull'originale. Supervisore Windows/Job Object,
un lavoro alla volta, due processi nuovi per caso e due inferenze residenti nel
primo processo. Il suo totale comprende entrambe le inferenze. Cache OS non
svuotata; nessun tempo di trasferimento HTTP/app misurato. Limiti sperimentali:
8 GiB nel Job Object, 512 MiB disco campionato, 1 MiB log, 900 s per processo.
Il monitor attende 50 ms fra campioni; l'intervallo effettivo include il costo
del monitor stesso. Le RSS campionate non sono i picchi delle
allocazioni/commit Windows.

Il primo processo CTC EN ha coinciso con acquisizione di fonti e preparazione
dei due WAV IT (FFmpeg 0,63 e 1,26 s); nessun altro allineamento o build è stato
avviato in parallelo. Le differenze tra avvii non sono attribuite esclusivamente
a cache, modello residente o carico. I processi successivi separano queste prove
dalle verifiche finali. Nessuna promessa di tempo fisso.

L'harness verifica testo, occorrenze e hash del manifest; nessun riferimento o
controllo negativo entra nello spec del worker. L'audit esclude tempi non finiti,
invertiti o incompleti dalla copertura, mostra errori per occorrenza e distingue
righe misurabili da righe completamente temporizzate. CSV privati per un ascolto
indipendente hanno campi vuoti: non sono precompilati con l'output del candidato.

La versione 2 delle metriche non sostituisce il primo/ultimo token di una riga
con un token interno quando manca il confine. La matrice EN iniziale caricava
la precedente funzione nel supervisore; a conclusione i suoi output privati
sono ricalcolati con `rescore_karaoke.py`. Costi e stati dei processi rimangono
invariati, con hash del report precedente e degli output privati: nessuna nuova
inferenza viene presentata come una ripetizione della misura.

Una diagnostica separata usa i primi **80 s** di due brani EN. Il numero di
parole da fornire è scelto dal percorso CTC completo già calcolato, fermandosi
alla prima parola che supera il taglio; il selettore non riceve riferimenti.
Questi servono soltanto all'audit successivo. È un controllo dei due candidati
su finestre più piccole, senza oracolo temporale per la scelta del testo, ma
**non** una pipeline che segmenta e ricompone tutto il brano. Il costo della
guida CTC e la sua dipendenza dall'intero audio sono espliciti; i tempi delle
finestre non sono tempi complessivi del nuovo allineamento.

`audit_karaoke.py` applica i criteri preregistrati alle misure. Le sequenze di
almeno cinque parole con entrambi i confini entro 400 ms sono una diagnostica
esplorativa **con oracolo**, introdotta dopo il primo risultato moderno. Non
possono localizzare parziali in produzione senza i riferimenti. Anche un caso
che supera i criteri numerici non calibra la fiducia del modello sui mismatch,
le lingue mancanti o l'incertezza d'ascolto. `operationallyAcceptable` è falso.
L'etichetta parziale richiede almeno metà dei riferimenti in quelle sequenze;
il filtro è aggiunto dopo aver osservato che poche parole corrette avrebbero
altrimenti riscattato il brano indie globalmente errato. Il controllo prudenziale
del 90% di righe misurabili è anch'esso distinto dalla preregistrazione. Questi
filtri descrivono l'audit esplorativo, non una calibrazione su un holdout.

## Risultati e limiti

Il [report completo](benchmarks/karaoke-alignment-2026-10-27.json) conserva
risorse, ripetizioni, errori per occorrenza, hash e audit. **36 processi**, 28
completati e 8 falliti; **42 inferenze completate** contando quelle residenti.
Somma delle durate dei processi 3.199,10 s: è il costo osservato della matrice,
non una previsione per un brano. Un processo completato non implica qualità utile.

Le tabelle mostrano il secondo processo nuovo (una inferenza). Le tre inferenze
completate di ciascuna coppia danno gli stessi valori di qualità e la stessa
classe. RSS è il massimo campionato fra i due processi; costi del caricamento
e della seconda inferenza residente restano separati nel JSON. Gli errori sono
assoluti, aggregati su inizi e fini **disponibili**, con i denominatori espliciti.
Le etichette della tabella sono l'audit con riferimenti, non un'autorizzazione
operativa.

| EN integrale | Motore | Parole temporizzate | Mediana / P95 parola | P95 riga; righe misurabili / totali | Processo | RSS max | Audit |
| --- | --- | ---: | ---: | --- | ---: | ---: | --- |
| Feel | CTC | 355/355 | 75 / 380 ms | 1.395 ms; 42/42 | 109,10 s | 4,47 GiB | parziale |
| Feel | Qwen | nessun risultato | non misurabile | non misurabile | 18,57 s | 5,73 GiB | fallimento del processo |
| Crowdpleaser | CTC | 521/521 | 42 / 145 ms | 202 ms; 82/82 | 71,57 s | 3,74 GiB | utilizzabile secondo riferimenti |
| Crowdpleaser | Qwen | 472/521 | 49 / 277 ms | 304 ms; 65/82 | 109,07 s | 6,66 GiB | parziale |
| Is It Right? | CTC | 212/212 | 9.201 / 36.277 ms | 36.906 ms; 26/26 | 64,62 s | 3,54 GiB | fallito |
| Is It Right? | Qwen | 132/212 | 326 / 21.792 ms | 21.797 ms; 6/26 | 80,93 s | 6,49 GiB | fallito |

CTC sul rap inglese supera gli obiettivi numerici di questo campione, con un
massimo di errore di 1.049 ms: passare mediana e P95 non significa che ogni
parola sia corretta. Feel ha P95 parola sotto 400 ms ma outlier di **17,08 s**
e confini di riga insufficienti. La copertura CTC del 100% sull'indie coesiste
con errori di decine di secondi. Qwen sul rap lascia 49 parole senza tempi:
solo 52/82 righe sono completamente temporizzate, mentre 65 hanno entrambi
i token di confine disponibili. Sull'indie le righe complete sono 2/26.

Intro e ripetizioni sono effettive nel corpus EN: primi attacchi annotati a
19,68/20,02/29,78 s; 13/32/12 occorrenze di righe ripetute, rispettivamente
pop/rap/indie. Le durate mediane delle parole sono 305/225/315 ms, P90
767/368/962 ms; massimi di 28/42/23 attacchi in dieci secondi. Queste misure
coprono densità e note sostenute senza inventare BPM o etichette d'ascolto.
La diagnostica delle pause trova 4 punti medi CTC nelle 19 lacune di Feel;
nessuno nel rap; sull'indie 12 CTC e 19 Qwen nelle 11 lacune. Sono conteggi
di parole nelle lacune, non di lacune errate, e non includono la coda del brano.

| Testo EN modificato | CTC: negative temporizzate | Qwen: negative temporizzate | Esito |
| --- | ---: | ---: | --- |
| Feel: quattro sostituzioni + sei parole aggiunte | 10/10 | nessun risultato, allocazione fallita | mismatch non gestito da CTC |
| Crowdpleaser: stesso intervento | 10/10 | 3/10 | fallito-mismatch per entrambi |

Sul rap modificato CTC conserva P95 157 ms sulle 517 parole positive rimaste,
ma assegna tempi a tutte le dieci negative. Qwen conserva 468/517 positive
misurabili, P95 320 ms, e temporizza tre negative. Questo impedisce di usare
copertura o buoni percentili sulle sole positive come rilevatore del mismatch.
I controlli sono sintetici nel testo sopra musica reale; non certificano il
rilevamento di ogni strofa mancante o ripetizione ambigua.

| Prefisso EN di 80 s | Motore | Parole temporizzate | Mediana / P95 parola | P95 riga; righe misurabili / totali | Processo | RSS max | Audit |
| --- | --- | ---: | ---: | --- | ---: | ---: | --- |
| Feel | CTC | 103/103 | 85 / 340 ms | 1.481 ms; 15/15 | 26,94 s | 2,01 GiB | parziale |
| Feel | Qwen | 99/103 | 55 / 247 ms | 229 ms; 12/15 | 50,13 s | 5,71 GiB | parziale |
| Crowdpleaser | CTC | 196/196 | 44 / 154 ms | 204 ms; 34/34 | 32,72 s | 2,02 GiB | utilizzabile secondo riferimenti |
| Crowdpleaser | Qwen | 186/196 | 49 / 170 ms | 265 ms; 29/34 | 51,34 s | 5,71 GiB | parziale |

Qwen riesce a eseguire l'estratto pop che non completa sull'intero brano, ma
restano parole e confini mancanti: righe complete 11/15 e 25/34. CTC pop
mantiene un errore massimo di 3,93 s. Le guide CTC complete già calcolate
costano processi di 247,29 e 139,61 s, ciascuno con due inferenze residenti;
non sono incluse nei tempi del solo prefisso. Nessun riferimento del prefisso
cade fuori dalla finestra. Il risultato non dimostra la ricomposizione del brano
intero né rende sufficienti le precedenti finestre con tempi noti del 26 ottobre.

| IT integrale | CTC: parole temporizzate | Processo CTC | RSS max CTC | Qwen, due processi |
| --- | ---: | ---: | ---: | --- |
| Per tutta la vita | 227/227 | 91,43 s | 4,10 GiB | falliti in 18,16 / 18,55 s; log vuoto |
| CyberTufu | 409/409 | 92,72 s | 4,25 GiB | falliti in 18,77 / 22,79 s; allocazione fallita |

**Accuratezza temporale IT non valutabile**: nessuna mediana/P95 inventata.
Il controllo audio/testo dell'utente è acquisito; non è un controllo dei confini.
Qwen sul pop IT ha RSS campionata massima 6,63 GiB e nessun log: causa non
dimostrata. Sul rap IT il log mostra una richiesta fallita di 1.394.688.000 B;
su Feel EN, anche modificato, di 1.480.704.000 B. Il Job Object limita a 8 GiB
il commit dei processi: RSS inferiore al limite non esclude un'allocazione
impossibile. Non attribuire automaticamente al modello ogni uscita senza log.

Massimo brano intero tentato e completato da CTC: **240,561625 s**; massimo
completato da Qwen in questa matrice: **192,8 s**, senza accettazione operativa.
I 600 s ammessi dal worker e i 900 s di timeout configurati non sono durate
supportate o collaudi reali a quei limiti. Il timeout e l'arresto dei discendenti
sono verificati con fixture di processo, non con un'inferenza da 900 s.
Massimo disco di lavoro campionato 156.691 B: esclude sorgenti, WAV, modelli
e ambiente. I soli file del venv occupano logicamente 1.621.550.949 B e quelli
del catalogo pesi 2.595.323.072 B; non sono la dimensione di un pacchetto.
Trasferimenti, basi reali complete e nuovo pacchetto non sono stati provati.

Nessun motore scelto: c'è una misura utile CTC EN sul rap, ma non una qualità
bilingue e un recupero dei parziali/mismatch calibrati. Le soglie esplorative
non sono una validazione indipendente. La sessione rimane aperta per questi
motivi misurabili, senza riaprire le decisioni funzionali dell'utente.

## Verifiche

- `python -m unittest discover -s tests -v` da `companion/audio`, interprete
  MDX esistente: **94 test, OK**, 34,652 s. Fixture e risorse temporanee.
- Stesso ambiente MDX: 73 distribuzioni del lock corrispondenti; `pip check`
  riuscito. Nessuna installazione o aggiornamento.
- Ambiente karaoke: **22 test, OK**, 1,765 s; 98 distribuzioni corrispondenti
  e `pip check` riuscito. Firma e tutti gli hash dei tre checkpoint ricontrollati.
- Tutti i 26 file dei due cataloghi di corpus verificati offline; preparazione
  ripetuta in directory nuove, con audio, testo e riferimenti identici per i
  cinque casi EN e i due IT. I nuovi CSV EN vuoti sono in
  `continuation-20261027/verification-prepared-en`.
- Ricalcolo delle metriche da tutti gli output conservati, con manifest/input
  verificati e costi originali invariati; JSON senza NaN, lyrics o percorsi privati.
  Entrambi i report del 26 ottobre invariati rispetto a Git.
- Sintassi Python, link locali Markdown e `git diff --check` verificati;
  staging e identità Git locale controllati prima del commit.

Non ripetuti build Node, browser o installazione: cambiano strumenti CLI di
ricerca, test e documentazione, senza codice applicativo o dipendenze runtime.

## Riproduzione locale

Dalla radice del checkout, usare sempre directory di output nuove:

```powershell
$karaokeRun = Join-Path $env:TEMP 'vocalsheet-karaoke-session1-d82efa3c152940918025c072ad5c056c'
$karaokePython = Join-Path $karaokeRun 'venv/Scripts/python.exe'
$karaokeWork = Join-Path $karaokeRun 'continuation-20261027'
# Solo riuso offline delle sorgenti già acquisite e verificate:
& $karaokePython companion/audio/tools/prepare_karaoke_jamendo.py $karaokeWork "$karaokeWork/en-new"
& $karaokePython companion/audio/tools/prepare_karaoke_jamendo.py $karaokeWork "$karaokeWork/it-new" --corpus italian
& $karaokePython companion/audio/tools/benchmark_karaoke.py "$karaokeWork/alignment-new" --manifest "$karaokeWork/en-new/manifest.private.json" --models "$karaokeRun/models" --python $karaokePython --repeat 2
& $karaokePython companion/audio/tools/audit_karaoke.py "$karaokeWork/alignment-new/benchmark.json" "$karaokeWork/audit-new.json"
# Ricalcolo dei risultati conservati, senza ripetere l'inferenza:
& $karaokePython companion/audio/tools/rescore_karaoke.py "$karaokeWork/prepared/manifest.private.json" "$karaokeWork/alignment" "$karaokeWork/alignment-rescored-new.json"
& $karaokePython companion/audio/tools/audit_karaoke.py "$karaokeWork/alignment-rescored-new.json" "$karaokeWork/rescored-audit-new.json"
# Diagnostica separata con prefisso e guida CTC già misurata:
& $karaokePython companion/audio/tools/prepare_karaoke_prefix.py "$karaokeWork/prepared/manifest.private.json" "$karaokeWork/alignment" "$karaokeWork/prefix-new"
& $karaokePython companion/audio/tools/benchmark_karaoke.py "$karaokeWork/prefix-alignment-new" --manifest "$karaokeWork/prefix-new/manifest.private.json" --models "$karaokeRun/models" --python $karaokePython --repeat 2
```

Per una cache di corpus nuova, aggiungere esplicitamente `--download-sources` al
preparatore, con directory sorgente nuova esterna. Il worker continua a bloccare
rete/DNS e download impliciti. Il consenso precedente copre i tre checkpoint,
non nuovi pesi. Non serve modificare il runtime MDX né avviare server.

## Criterio per riprendere questa sessione

Completare il controllo d'ascolto indipendente di un campione EN e di alcuni
confini IT sullo stesso audio, con convenzione di inizio del primo fonema e fine
dell'ultimo fonema (escludendo il solo riverbero),
incertezza e identità del revisore. I CSV vuoti di `italian-prepared` sono pronti;
non ricopiare i tempi CTC/Qwen. Le parole non verificabili restano senza tempi.
Solo dopo integrare i riferimenti nel manifest e ripetere l'audit, senza usarli
per tagliare finestre del worker. Verificare un rilevatore di regioni affidabili
e mismatch su casi separati prima di fissare un gate di salvataggio.

Una conclusione negativa è ammessa; una scelta forzata non lo è. Durata massima
supportata, timeout produttivo e budget completo restano aperti finché qualità
e recupero dei parziali non sono utili. DTW/tagli ambigui, ritardo MP3/MDX di
25 ms e ASS 720p del 26 ottobre conservano il proprio ambito: fixture corte,
nessuna prova di basi esterne complete o del nuovo pacchetto.
