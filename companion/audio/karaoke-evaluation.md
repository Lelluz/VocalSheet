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
