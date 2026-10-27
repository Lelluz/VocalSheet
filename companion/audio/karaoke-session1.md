# Sessione 1 karaoke — evidenze locali del 26 ottobre 2026

Questo documento conserva le prove del 26 ottobre. Il
[seguito del 27 ottobre](karaoke-session1-followup.md) riparte da `6586198`,
aggiunge musica moderna e riferimenti manuali pubblicati EN e aggiorna i limiti.
I report del 26 ottobre restano invariati; la sessione 1 non è conclusa.

Partenza pulita da `d7cd3bb`. Ricerca e prototipi separati dal prodotto 0.4.1:
nessuna capacità HTTP, migrazione, UI o nuovo modello nel catalogo MDX ordinario.
Il [protocollo di valutazione](karaoke-evaluation.md) precede le inferenze.

## Candidati e fonti fissate

| Percorso | Checkpoint / revisione | Pesi | Licenza dichiarata dei pesi |
| --- | --- | ---: | --- |
| CTC inglese | `facebook/wav2vec2-base-960h`, `22aad52d435eb6dbaf354bdad9b0da84ce7d6156` | 377.607.901 B | Apache-2.0 |
| CTC italiano | `facebook/wav2vec2-base-10k-voxpopuli-ft-it`, `653b3c789c7d83134924bda6fabe0c6bb84f579c` | 377.697.132 B | CC-BY-NC-4.0 |
| Qwen | `Qwen/Qwen3-ForcedAligner-0.6B`, `c7cbfc2048c462b0d63a45797104fc9db3ad62b7` | 1.835.544.544 B | Apache-2.0 |

Fonti dei pesi: [inglese](https://huggingface.co/facebook/wav2vec2-base-960h),
[italiano](https://huggingface.co/facebook/wav2vec2-base-10k-voxpopuli-ft-it),
[Qwen](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B).
Config/tokenizer inclusi: rispettivamente 377.610.353, 377.699.235 e 1.840.013.484 B.
SHA-256, file e revisioni sono nel [catalogo sperimentale firmato](tools/karaoke-assets/catalog.json).
Chiave privata soltanto nella directory esterna della prova; chiave pubblica
fissata nel verificatore, mai accettata dal manifest. Download esplicito dopo
consenso dell'utente nella sessione, con host limitati e hash verificati.

Il checkpoint italiano è **base**, non il modello XLSR large normalmente
elencato da WhisperX. La clausola NC è un rischio concreto per il prodotto;
la prova locale non autorizza redistribuzione, uso commerciale o concessioni
su altri checkpoint. Non è stato aggiunto un terzo percorso di allineamento.

### WhisperX e testo integrale

Esaminati [sorgenti `5d3678b`](https://github.com/m-bain/whisperX/tree/5d3678b8535698a2826a5db9eb3e4105aef85dd9),
versione dichiarata 3.8.7rc1, BSD-2-Clause. `align()` usa `start/end` dei segmenti
per estrarre finestre; non trova automaticamente queste finestre dal testo.
Il caricatore può scaricare checkpoint e il separatore di frasi può scaricare
NLTK `punkt_tab`; entrambi vanno preparati esplicitamente per un worker offline.
L'interpolazione predefinita dei tempi mancanti richiede particolare cautela
rispetto alle lacune esplicite del nostro contratto.

Il pacchetto completo richiede Torch `~=2.8.0`, torchvision `~=0.23.0`,
torchcodec e dipendenze ASR/diarizzazione; il runtime MDX fissato usa Torch 2.14.1.
Non è installato nel runtime esistente. Il prototipo confronta invece emissioni
wav2vec2 e Viterbi CTC globale, con blank espliciti, sull'intera traccia. Il costo
della ricerca del percorso è misurato; i tempi delle righe di riferimento non
sono input del modello. Non chiamare questa prova una misura del pacchetto
WhisperX o un benchmark di un suo segmentatore già funzionante.

### Qwen e runtime

Usato `qwen-asr==0.0.6` non modificato, Transformers 4.57.6, Accelerate 1.12.0,
Torch 2.14.1, FP32 CPU/SDPA, quattro thread, senza vLLM/FlashAttention/GPU.
[Sorgente upstream esaminato](https://github.com/QwenLM/Qwen3-ASR/tree/7c6daf77a2421100f5fb066495372c00129d39ff),
codice Apache-2.0. Il limite dichiarato di cinque minuti riguarda il parlato,
non è una misura VocalSheet sul canto. I risultati ASR/GPU non sono evidenze
della qualità di questo allineatore su CPU.

L'installazione integrale porta anche nagisa/DyNet38, soynlp, Gradio/Flask e
qwen-omni-utils, pur non servendo tutti alle lingue IT/EN del benchmark.
L'importazione reale su Windows/Python 3.13.1 riesce. Il lock sperimentale resta
separato da `requirements-win-cpu.lock`; nessun ambiente personale è modificato.
La compatibilità del sorgente non attesta PyInstaller o una macchina pulita.

## Corpus effettivamente acquisito

- IT: [Caruso, La donna è mobile](https://commons.wikimedia.org/wiki/File:La_Donna_E_Mobile_Rigoletto.ogg),
  registrazione storica circa 1908, 1.541.593 B, SHA-256
  `c2b9281b78354701d2c5d2f83c844e0b24ed777ec85a71a4d74030d9e121a377`.
  Pagina dichiara pubblico dominio; [sottotitoli IT](https://commons.wikimedia.org/wiki/TimedText:La_Donna_E_Mobile_Rigoletto.ogg.it.srt),
  revisione 612671224, 29 righe: intro, intermezzo e ripetizioni naturali.
- EN: [Edward M. Favor, Daisy Bell](https://commons.wikimedia.org/wiki/File:Daisy_Bell_sung_by_Edward_M._Favor.ogg),
  registrazione del 1894, 1.214.833 B, SHA-256
  `26322d595d596470474543b069a53ee23c6ecea0ca18d6093903a00155bdf82b`.
  Pagina distingue pubblico dominio di composizione/registrazione.
  [Sottotitoli EN](https://commons.wikimedia.org/wiki/TimedText:Daisy_Bell_sung_by_Edward_M._Favor.ogg.en.srt)
  incompleti rispetto al file: per evitare di fornire lyrics mancanti si monta
  una fixture di **canto reale riordinato**, con intro 0–7 s, chorus 36–65 s,
  intermezzo 65–73 s, stesso chorus ripetuto e coda sintetica 3 s, totale 76 s.

Le pagine e i sottotitoli sono conservati all'esterno con hash e attribuzione
Commons; non sono inclusi audio o testi nel repository. I riferimenti pubblici
di riga sono un controllo grossolano, **non confini di parola annotati e
verificati in questa sessione**. Il montaggio EN non è un secondo brano naturale.
I testi errati aggiungono una riga non cantata a metà testo, senza cambiare audio.
Nessuna espansione automatica o riscrittura delle lyrics da parte del motore.

Un terzo caso usa [Libiamo ne' lieti calici](https://commons.wikimedia.org/wiki/File:La_Traviata_-_Act_1_-_Libiamo_ne%27_lieti_calici.ogg),
solisti e coro, 182,91675 s. La pagina di Morn/Musopen dichiara CC0; file
2.617.935 B, SHA-256 `cc5ee31139375e7f858a517ac1aaefcaad10ee3c46ff314f6b816e9bf7569f39`.
[Sottotitoli IT](https://commons.wikimedia.org/wiki/TimedText:La_Traviata_-_Act_1_-_Libiamo_ne%27_lieti_calici.ogg.it.srt),
35 righe. La curatela della fixture rimuove **prima** dell'inferenza i nomi
dei personaggi e unisce le righe interne dei sottotitoli; non corregge parole
o ripetizioni in base all'output del modello. Hash del contenuto SRT estratto:
`8aad4a0fa15ec50552d8fdee4ccfd923b6837f657a6073cad154f2fba217286d`.
Questa acquisizione non certifica i diritti di ridistribuzione di un futuro corpus.

Restano distinti e non coperti da questo corpus: pop moderno, rap,
registrazioni pulite e una valutazione manuale di precisione per parola.
Il corpus MDX già documentato non è stato esplorato: mancano testi abbinati e
non si sono letti Music, DB/media personali, `.env` o profili browser.

## Metodo e riproduzione

Gli strumenti sono di ricerca e accettano percorsi soltanto da CLI locale,
non da browser. Output nuovo esterno, input in sola lettura, risultati privati
con parole/offset e report pubblico con hash e statistiche. Offset del prototipo
in **code point Python**, da convertire esplicitamente prima di un contratto JS
in UTF-16. Nessun dato temporale diventa automaticamente un dato del workspace.

Il supervisore riusa ambiente privato e Job Object Windows del companion,
un processo per prova, timeout e campionamento RSS/albero e disco ogni 50 ms,
limite memoria 8 GiB, temporanei 512 MiB, log 1 MiB. I picchi tra campioni possono
essere maggiori. Il worker verifica firma/hash, imposta offline Hugging Face e
blocca connessioni/DNS con l'audit hook esistente. Due avvii di processo; il primo
esegue anche una seconda inferenza residente. **Il totale del primo processo
comprende entrambe le inferenze**. Cache OS non svuotata; nessuna prova di boot
freddo, trasferimento HTTP o pacchetto ricostruito.

Directory di questa prova:
`%TEMP%/vocalsheet-karaoke-session1-d82efa3c152940918025c072ad5c056c`.
Sottocartelle `venv`, `models`, `corpus`, `prepared`, `alignment-v2`, `fonts`.
I quattro file di input di `prepare_karaoke_corpus.py` sono `it.ogg`, `en.ogg`,
`it-subtitle.html`, `en-subtitle.html`; URL e hash sono riportati sopra e nei report.
Per ripetere, scegliere directory di output nuove:

```powershell
$karaokeRun = Join-Path $env:TEMP 'vocalsheet-karaoke-session1-d82efa3c152940918025c072ad5c056c'
$karaokePython = Join-Path $karaokeRun 'venv/Scripts/python.exe'
# Per un ambiente NUOVO Windows x64/Python 3.13 (mai nel venv MDX personale):
# python -m venv <nuova-directory-esterna>/venv
# & <nuovo-python> -m pip install -r companion/audio/requirements-karaoke-win-cpu.lock
# Soltanto se si prepara una NUOVA cache e dopo consenso ai tre checkpoint:
& $karaokePython companion/audio/tools/karaoke_catalog.py "$karaokeRun/models-new" --consent
& $karaokePython companion/audio/tools/prepare_karaoke_corpus.py "$karaokeRun/corpus" "$karaokeRun/prepared-new"
& $karaokePython companion/audio/tools/benchmark_karaoke.py "$karaokeRun/alignment-new" --manifest "$karaokeRun/prepared-new/manifest.private.json" --models "$karaokeRun/models" --python $karaokePython --repeat 2
& $karaokePython companion/audio/tools/benchmark_karaoke_controls.py "$karaokeRun/controls-new" --font "$karaokeRun/fonts/NotoSans-Regular.ttf"
```

Per acquisire nuovamente le due sorgenti pubbliche in una directory **nuova**,
aggiungere `--download-sources`; il preparatore verifica hash audio e SRT, e si
ferma se sono cambiati. Il caso coro richiede `--chorus-sources` con
`audio.ogg` e `subtitle.html` dagli URL sopra, mentre `--oracle-probes` aggiunge
le due finestre diagnostiche. La directory di questa prova contiene già questi
file in `chorus-sources`, i manifest privati separati `chorus-manifest.private.json`
e `oracle-manifest.private.json`, e i rispettivi output `chorus` / `oracle`.
Per il controllo MDX aggiungere `--mdx-runtime "$env:TEMP/vocalsheet-audio-development/runtime"`:
solo copia/hash della cache già presente, nessun download. `--engines qwen
--attention eager --repeat 1` consente la diagnostica alternativa sullo stesso
checkpoint, non un terzo motore.

Il primo avvio dell'harness (`alignment`) usava per errore `assign` invece di
`attach`: interrotto, non usato per le misure; verificato il worker identificato
dal suo spec temporaneo prima della ripetizione. `alignment-v2` usa il Job Object.
Le misure della prova fallita non sono riclassificate come successi.

## Risultati dell'allineamento

Windows 11 build **26300**, Intel Core i5-1335U, 12 processori logici,
34.025.402.368 B RAM. Runtime sperimentale: **98 distribuzioni**,
1.621.550.949 B di file nel venv al rilevamento; modelli/configurazioni
2.595.323.072 B. `pip check` riuscito; pin nel
[lock separato](requirements-karaoke-win-cpu.lock), Python 3.13.1,
Torch dichiara `2.14.1+cpu`, CUDA assente. Non include spazio della cache pip/OS,
copie MDX, input e risultati. I tempi osservati risentono del carico/riscaldamento
della macchina: nessun'altra build o inferenza dell'agente durante queste misure.

Il [report completo anonimo](benchmarks/karaoke-alignment-2026-10-26.json)
conserva tutti gli avvii, ripetizioni residenti, mediane/P90/P95/massimi dei
confini di **riga**, lacune, percentuali entro 200/400 ms e byte finali.
`state: complete` dei singoli gruppi significa calcolo terminato, non qualità
accettata. Il resoconto della sessione resta `incomplete`.

| Caso | Motore | Inferenze osservate | Caricamento | Totale avvio 2, una inferenza | RSS massima | Parole con intervalli validi | Mediana / P95 righe |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| IT 129,85 s | CTC base IT | 24,21–27,57 s | 4,04–4,23 s | 32,18 s | 2,77 GiB | 90/90 | 676 / 6.321 ms |
| IT 129,85 s | Qwen | 29,93–30,60 s | 8,84–9,17 s | 44,10 s | 5,87 GiB | 0/90 | non misurabili |
| EN montato 76 s | CTC base EN | 14,21–14,29 s | 6,15–6,31 s | 23,58 s | 1,95 GiB | 80/80 | 2.397 / 5.524 ms |
| EN montato 76 s | Qwen | 19,09–20,75 s | 12,11–12,35 s | 36,56 s | 5,71 GiB | 0/80 | non misurabili |
| IT coro 182,92 s | CTC base IT | 41,29–50,79 s | 6,33–7,19 s | 51,96 s | 3,58 GiB | 338/338 | 3.328 / 11.032 ms |
| IT coro 182,92 s | Qwen | 46,64–62,09 s | 8,78–10,77 s | 60,24 s | 6,52 GiB | 118/338 | 13.927 / 36.649 ms |

Per Qwen sul coro sono misurabili soltanto **19/35 righe**. Non trattare la
mediana delle sole righe disponibili come un recupero delle altre. I primi
processi con due inferenze durano 38,57–130,19 s sui casi corretti; il confronto
fra avvii va letto insieme alla colonna delle ripetizioni nel JSON.
Preparazione WAV in memoria nell'ordine dei millisecondi; decodifica esterna
del corpus nel secondo passaggio circa 0,12–0,21 s/file. Non sono tempi di
trasferimento app/browser. Il Viterbi CTC ha post-processing separato nel report;
per Qwen `align()` comprende anche il post-processing upstream, non viene
inventata una separazione temporale interna non strumentata.

Il CTC assegna tempi plausibili come struttura a **tutte** le parole anche
quando si inserisce la frase non cantata: IT 95/95, EN 85/85. Il P95 di riga
rimane circa 6,32/5,56 s. L'inizio di alcune parole cade nell'intro; nessuna
soglia di copertura distingue questo risultato da uno corretto. Qwen nei
primi due casi non restituisce intervalli positivi utilizzabili; nelle prove
con diagnostica grezza si osservano `0–0`, senza correggerli o allargarli.

Controllo separato con parlato sintetico Windows SAPI/Zira, 13 parole:
Qwen restituisce 13/13 intervalli positivi sia SDPA sia eager, in circa 20,2/20,5 s
di processo comprendente due inferenze. Logits finiti; questo dimostra il
funzionamento di quel controllo CPU, **non precisione sul canto** e non esclude
altri problemi del runtime. La causa dei risultati musicali non è isolata.

Finestre-oracolo, etichettate come diagnostica: IT 21,5 s e EN 29 s ritagliati
usando i sottotitoli, con solo il testo corrispondente. CTC: P95 righe
1.174/1.334 ms; Qwen: IT 48% parole con tempi, P95 3.157 ms, EN 0%.
Nessuno supera l'obiettivo anche con queste finestre note. Non è un algoritmo
che trova finestre dal testo integrale, e il suo costo manuale non è incluso.

**Decisione tecnica:** nessun vincitore e nessun checkpoint abilitato nel prodotto.
Il CTC è il percorso più rapido sulle tracce misurate, ma non raggiunge la
qualità richiesta. Non ci sono evidenze per promuovere automaticamente i suoi
tempi a risultato utilizzabile o parziale. Non si dichiara che ogni possibile
profilo CTC/Qwen fallisca sul canto: il corpus e i profili qui provati sono limitati.

## Stato e lavoro indispensabile per chiudere la sessione 1

La sessione è **incompleta**. L'utente ha confermato di non avere annotazioni
per parola pronte; quelle pubbliche di riga non le sostituiscono. Servono:

1. Riferimenti indipendenti di parola IT/EN, con incertezza e alcuni confini
   verificati da persone, su musica autorizzata più rappresentativa e pulita.
   Aggiungere canto rapido/pop, variazioni fra voci e mismatch realistici.
2. Riesaminare i profili dei soli due percorsi iniziali alla luce dei fallimenti,
   isolare gli eventuali problemi di contesto/registrazione e ripetere le misure
   con strumenti stabilizzati. Nuovi pesi richiedono ancora catalogo/hash/consenso.
3. Individuare regioni affidabili e lacune senza usare i riferimenti come input;
   calibrare i gate **utilizzabile/parziale/fallito**. Le soglie preregistrate
   sono criteri del benchmark, non soglie operative già validate.
4. Soltanto dopo qualità utile, verificare durata, memoria, chunking e timeout
   su tracce più lunghe. Massimo canto realmente provato **182,92 s**;
   600 s/900 s/8 GiB sono limiti sperimentali configurati, non supporto verificato.
   Nessun timeout del vero allineatore è stato provocato per raggiungere 900 s.
5. Per mappe/video: verifica musicale reale di basi esterne, ancoraggi/gap,
   durata completa, layout lungo e budget. Le prove corte non fissano quote
   della cache o limiti produttivi del video.

Il prototipo accetta `wordReferences` nel manifest privato (`id`, `start`, `end`
in secondi, occorrenze distinte), oltre a `lineReferences`. Il report conta
separatamente riferimenti disponibili, misurabili e parole senza tempi; non
trasforma l'assenza di riferimenti in un errore pari a zero. Correzioni, LRC,
backup, persistenza e UI restano alle sessioni successive del piano.

## Mappe, MP3 e base MDX

Fixture musicali originali deterministiche a 8 kHz, 24 s, chroma da STFT e DTW
con fascia normalizzata ±20%, passo 100 ms. La durata serve soltanto al vincolo
di ricerca, non è una prova di compatibilità. La matrice è quadratica: questi
clip non verificano memoria/costo su brani lunghi. Le mappe rimangono suggerimenti.

Nel primo controllo: costo 0,034–0,170 s per caso; P95 50 ms per offset 750 ms,
0 ms per coda +3 s, 60,45 ms per velocità 1,03 e 51,43 ms per variazione locale
1,06 nella seconda metà. Il rapporto delle durate sbaglia rispettivamente fino
a P95 709, 2.842 e 322 ms nei casi offset, coda e variazione locale.

Il taglio 8–12 s ha costo chroma medio **0,109**, inferiore alla soglia
esplorativa 0,18, e produce **40 frame mappati erroneamente attraverso il vuoto**.
Il P95 calcolato soltanto fuori dal taglio è quasi zero: nasconde quel problema.
Un punteggio globale basso e una buona mediana non autorizzano una mappa continua.
Il controllo a struttura invertita è rifiutato; non rappresenta tutte le basi
esterne. Le ripetizioni richiedono più ancoraggi e una misura dell'ambiguità locale.

Il secondo controllo aggiunge musica estranea (seed 20261027) e ricerca locale
dei ritornelli. Otto casi in 0,016–0,089 s ciascuno, memoria delle sole matrici
DTW esplicitata nel JSON, senza confonderla con RSS della pipeline. Sul ritornello
due candidati a 8,128 e 16,128 s hanno costi 0,000081/0,000248, margine soltanto
0,000167: un singolo ancoraggio non sceglie l'occorrenza. Il taglio resta il falso
suggerimento a costo basso. Questo è un insieme di controlli, non una stima
statistica del tasso di falsi abbinamenti sulle basi reali.

MP3 256k del FFmpeg privato, stessa fixture:

| Codifica | Durata PCM decodificata | Ritardo da correlazione |
| --- | ---: | ---: |
| `write_xing=0`, profilo MDX attuale | 24,03275 s | +25,0 ms |
| `write_xing=1` | 24,00000 s | 0 ms |

MDX **reale** sulla fixture strumentale sintetica, cache copiata e verificata
dal catalogo ordinario: 36,21 s totali, 4,33 s caricamento, 24,36 s inferenza,
2,10 GiB RSS campionata, 9,18 MiB temporanei. Il PCM dello stem dichiara 24 s;
il MP3 decodificato dura 24,03275 s. Tre finestre a 2/10/18 s mostrano tutte
**+25 ms**, correlazione 0,9875–0,9895. Conferma una griglia conservata con un
ritardo costante **in questa fixture**, non un attestato per ogni brano MDX.
Non cambiare automaticamente il profilo audio esistente durante la ricerca.

## Video e pitch offline

FFmpeg privato 7.1, hash
`2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3`:
filtri `ass`, `subtitles`, `rubberband`, encoder `libx264`, `aac` presenti.
Il log reale identifica libass 0.17.3 e selezione **NotoSans-Regular**.
Font e [OFL](https://github.com/notofonts/noto-fonts/blob/ffebf8c1ee449e544955a7e813c54f9b73848eac/LICENSE)
acquisiti dallo stesso commit; TTF 569.208 B, SHA-256
`b85c38ecea8a7cfb39c24e395a4007474fa5a4fc864f6ee33309eb4948d232d5`.
Nessun uso dei font personali o di un font remoto durante il rendering.

Clip sintetico 12 s, H.264/yuv420p 1280×720, 24 fps, CRF 28, AAC 128k:

Thread x264 automatici (log veryfast: 18, lookahead: 5); il vincolo quattro
thread del profilo di inferenza Torch non è un limite dell'encoder in questa prova.

| Preset | Tempo render | MP4 | RSS massima campionata |
| --- | ---: | ---: | ---: |
| ultrafast | 0,405 s | 205.214 B | 143,55 MiB |
| veryfast | 0,529 s | 165.288 B | 271,29 MiB |

Noto Sans 58 ASS, sfondo scuro, testo bianco/riempimento giallo. Frame verificati
prima/dopo 2 s e 3 s e a 7,5 s: niente testo a 1,958 s, comparsa e riempimento
progressivo dopo 2 s, accenti/apostrofi/parentesi leggibili e senza tagli.
Controllo visivo su frame reali, non giudizio su un video completo a distanza
da palco o su telefoni. Le due frasi sono brevi: wrap, righe lunghe e markup ASS
arbitrario richiedono ancora un convertitore sicuro e altre verifiche.

`rubberband=pitch=1.189207115:tempo=1` su tono 440 Hz: 523,0 Hz misurati
(risoluzione FFT 0,5 Hz), 523,251 Hz attesi, durata PCM **12,000 s**.
Nel MP4 l'AAC decodificato dura 12,00472 s; prima attività oltre soglia 0,01
a 1,99082 s rispetto all'evento ASS a 2 s: circa −9,2 ms, entro un frame/24 fps.
Non misura qualità timbrica musicale, equivalenza con SoundTouch nel player
o ritardo del dispositivo. Nessuna correzione del dispositivo nel file video.

Profilo `veryfast` promettente per la prima integrazione, **non limite di
durata/timeout o dimensione garantita**: solo 12 s sintetici, sfondo statico,
nessuna prova del nuovo pacchetto. Font, libass, Rubber Band e x264 aggiungono
materiali/condizioni da revisionare insieme al dossier FFmpeg già aperto.

## Verifiche finali e limiti della consegna

- `python -m unittest discover -s tests -v` da `companion/audio`, interprete
  `%TEMP%/vocalsheet-audio-development/venv/Scripts/python.exe`: **84/84**.
- Nel nuovo venv isolato, `python -m unittest discover -s tests -p
  test_karaoke_benchmark.py -v`: **12/12**. Sono fixture per token/offset,
  ripetizioni CTC, riferimenti, privacy, input cambiati, catalogo manomesso,
  rete negata, log eccessivi, timeout e arresto reale del figlio Windows.
- `pip check` nel venv karaoke: riuscito. I motori veri sono provati dai
  benchmark separati, non da questi test di fixture.
- `npm test`: primo passaggio **119/120**, errore `fetch: bad port` nel setup
  del backend temporaneo di `generated-audio.test.mjs`; il helper usa una porta
  assegnata dal sistema. Ripetizione con lo stesso comando **120/120**.
  Non modificato il helper fuori perimetro; il primo errore resta registrato.
- `npm run build`: riuscita con Node **24.16.0**, solo `dist/` locale.
- Frame reali del video e scelta font verificati; report senza percorsi o testi
  personali. I byte finali dei file sono distinti dai picchi campionati: il
  monitor finale include anche i file scritti all'uscita, con regressione dedicata.

Nessun nuovo test browser, installer, pacchetto ricostruito o Windows pulito.
Nessun server applicativo nuovo, hosting o pubblicazione; DB/media, `.env`,
Music e profili personali non consultati. Il consenso ricevuto vale per i tre
checkpoint nominati e per il corpus pubblico; non amplia il catalogo del
prodotto né approva la distribuzione. Riprendere **questa sessione 1**, con i
punti mancanti sopra, prima di presentare come pronto il contratto della sessione 2.
