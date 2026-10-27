# Karaoke: protocollo sperimentale della sessione 1

Protocollo fissato il 26 ottobre 2026 **prima delle inferenze**. Non è il contratto
del prodotto. CPU Windows, FP32, quattro thread, un lavoro alla volta; originale
con accompagnamento prima di qualsiasi separazione. Massimo due percorsi:
wav2vec2 CTC (checkpoint base per lingua) e Qwen3-ForcedAligner-0.6B.

## Criteri e misure

- Riportare separatamente tempi di processo/import, decodifica, caricamento,
  inferenza, ricomposizione e totale, RSS aggregata campionata e byte su disco.
- Due processi nuovi per caso; cache OS non svuotata. Una ripetizione nel medesimo
  processo misura il modello residente, senza confonderlo con la cache OS.
- Conservare testo, righe, offset e occorrenze. Niente espansione dei ritornelli,
  trascrizione sostitutiva, interpolazione di parole assenti o finestre ricavate
  dai tempi di riferimento. Finestre fornite dall'oracolo sono diagnostica separata.
- Copertura: intervalli strutturalmente validi / parole originali; **non** precisione.
  Riferimenti: confini di parola annotati da persone, con incertezza esplicita;
  sottotitoli pubblici costituiscono soltanto un riferimento grossolano di riga.
- Errori assoluti di inizio/fine: mediana, P90, P95, massimo e quota entro 200/400 ms;
  riportare anche annotazioni mancanti, parole senza tempi e tempi nelle pause.
- Obiettivo utile da confermare su entrambe le lingue: almeno 90% delle parole
  coperte, P95 dei confini di parola <=400 ms, mediana <=150 ms; P95 righe <=500 ms.
  Obiettivo di costo preferenziale: totale <=0,5 volte la durata; un candidato
  più lento può restare utile, ma il compromesso deve essere dichiarato.
- Un parziale richiede regioni corrette localizzabili e lacune esplicite. Un
  errore di ritornello/ordine, parole inventate nelle pause o un testo sbagliato
  accettato con falsa sicurezza impediscono di usare la sola copertura come gate.
  Non fissare soglie automatiche di salvataggio senza una calibrazione su canto.
- Testo errato: sostituzioni e strofa aggiunta, mantenendo l'audio identico.
  Nessuna scelta del vincitore su sole medie aggregate o punteggi del modello.

## Corpus e limiti

Input, annotazioni, pesi, chiavi private, ambienti e video restano esterni al
checkout. Registrare URL/revisioni, licenze dichiarate, hash e trasformazioni;
non dedurre i diritti di distribuzione dall'accessibilità dei file. Cercare IT/EN,
lento/rapido, ripetizioni, intro/intermezzi, cori e mismatch. Dichiarare le caselle
non coperte; registrazioni storiche e canto sintetico non rappresentano il pop moderno.

## Mappe e video, prove indipendenti dalle lyrics

Fixture musicali deterministiche: offset 750 ms, coda +3 s, velocità 1,03,
variazione locale, taglio di sezione, ritornello ripetuto e audio estraneo.
Chroma e DTW vincolato producono **suggerimenti**, mai compatibilità confermata.
Misurare errore rispetto alla trasformazione nota, regioni tagliate, falsi match,
costo e memoria; nessuna interpolazione attraverso un taglio. Confrontare la
timeline PCM e MP3 senza Xing; MDX reale su fixture va distinto dalle mappe esterne.

Video: ASS/libass, H.264 yuv420p 1280x720/24 fps, CRF 28, preset ultrafast/veryfast,
AAC 128k; testo originale sintetico con accenti, apostrofi, parentesi e pause.
Pitch +3 semitoni con rubberband, durata e frequenza misurate separatamente.
Verificare frame prima/dopo gli eventi noti (tolleranza un frame + 10 ms ASS),
layout, dimensione, tempo e RSS. Un clip breve non stabilisce durata massima,
timeout, quota o compatibilità del futuro pacchetto.

## Estensione del 27 ottobre: riferimenti indipendenti e audit

Corpus moderno e risultati nel [seguito della sessione](karaoke-session1-followup.md).
I confini JamendoLyrics EN provengono dagli annotatori del dataset, fissati per
revisione e hash prima dell'inferenza; non dall'output CTC/Qwen. L'incertezza
degli annotatori non è pubblicata: `null` significa sconosciuta, mai zero.
Il controllo d'ascolto aggiuntivo locale resta distinto dalla curatela upstream.
Il corpus IT moderno pubblica solo testi: le metriche temporali rimangono `null`.

Il preparatore verifica ogni occorrenza contro il testo e conserva separatamente
quattro sostituzioni e sei parole di strofa non cantata nei controlli EN.
Il supervisore congela l'hash del manifest, verifica i riferimenti prima di
iniziare e non li passa allo spec del worker. Intervalli invertiti, non finiti
o incompleti non aumentano la copertura; una riga temporizzata solo in parte
non è conteggiata come completamente coperta. I report mostrano anche errori
per occorrenza e parole negative a cui il modello ha assegnato tempi.
La versione 2 delle metriche misura un confine di riga solo quando le sue
parole iniziale e finale hanno tempi validi; non usa una parola interna al loro
posto. `rescore_karaoke.py` può ricalcolare queste metriche dagli output privati
conservati, verificando manifest e input e lasciando invariati costi e fallimenti.
Con riferimenti per tutte le parole, l'audit conta inoltre i punti medi temporizzati
nelle lacune dei riferimenti: intro e intervalli interni di almeno un secondo,
escludendo 200 ms ai bordi. È una diagnostica con oracolo, non un VAD; la coda
non è misurata. Con riferimenti sparsi o testo modificato il conteggio è `null`,
perché una parola non annotata non dimostra una pausa.

`audit_karaoke.py` applica gli obiettivi numerici già fissati. La ricerca
esplorativa di almeno cinque occorrenze consecutive con entrambi i confini
entro 400 ms localizza regioni corrette **usando i riferimenti**. Questa regola
è introdotta dopo il primo risultato moderno e non è una validazione su un
insieme indipendente. Le etichette `utilizzabile-solo-secondo-riferimenti` e
`parziale-solo-secondo-riferimenti` non certificano un gate operativo;
`operationallyAcceptable` resta falso. Un controllo negativo temporizzato è
`fallito-mismatch`; senza riferimenti lo stato è `non-valutabile`.
Per non promuovere percentili di poche righe, l'audit aggiunge un filtro
prudenziale del 90% di righe misurabili, distinto dagli obiettivi preregistrati.
Per l'etichetta parziale richiede inoltre almeno metà delle parole di riferimento
in quelle sequenze corrette: pochi token riusciti non riscattano una traccia
globalmente errata. Anche questo filtro è esplorativo e introdotto dopo aver
osservato i casi moderni; non è una soglia operativa validata su un holdout.
Non trasformare queste etichette in autorizzazioni al salvataggio del prodotto.
