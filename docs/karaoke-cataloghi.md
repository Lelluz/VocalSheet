# Sincronizzazioni da più cataloghi · Sessione 3

**17 dicembre 2026 · [Percorso delle tre sessioni](karaoke-sessioni-parole.md)**

Sul campione della [Sessione 1](karaoke-parole-lrclib.md) ci sono ora **22 brani su 22 con almeno un attacco di parola trasferibile**, contro 16. In italiano si passa da **11 a 14 su 14**. La copertura è parziale. Per *Quando* manca la durata del documento e per *Respect* la corrispondenza delle parole è debole. Con un filtro più severo su durata e riscontro testuale si arriva a **20 su 22**.

Per **11 brani** almeno una versione ha anche fini esplicite di parola. Prima ne aveva uno. Parole automatiche, fini ricavate per il colore e sillabe separate sono escluse dal conteggio. Le risposte provano la disponibilità dei marcatori. Per misurarne la precisione musicale servono la stessa registrazione e riferimenti indipendenti di ascolto.

## Come scegliere

1. Salva il testo, collega la **Traccia con voce** e apri **Cerca sincronizzazione online** da Karaoke o da **Modifica brano → Sincronizzazione**. Si parte ancora da LRCLIB. La ricerca del testo resta separata.
2. Scegli **Confronta fonti** e verifica `Titolo - Artista`. **Cerca** interroga LRCLIB e Unison. In **Includi altre fonti** puoi aggiungere Paxsenix incollando il link del singolo brano Apple Music o l’ID numerico. Puoi anche scegliere una fonte tra Better Lyrics, QQ Music e KuGou, che condividono un limite di servizio. Nessuna chiamata parte all’apertura.
3. Per limitare l’invio scegli un solo catalogo. Con Unison puoi usare il pulsante per il video YouTube Music associato. In quel caso viene inviato solo il suo ID. Con Paxsenix il browser estrae l’ID dall’URL del brano o dal parametro `i` del link all’album. Un link al solo album viene rifiutato. Il browser non apre Apple Music. SimpMusic resta un [confronto locale dell’LRC incollato](karaoke-fase2.md#simpmusic).
4. **Solo parole e frammenti** nasconde le versioni senza marcatori interni trasferibili. L’elenco mostra fonte, ID, dati di edizione disponibili, avvisi e copertura rispetto alle parole salvate. In **Catalogo e marcatori** trovi il conteggio sulla trascrizione esterna. **Consigliata** richiede più riscontri. **Versione importata** identifica il testo LRCLIB già scelto e può avere tempi meno completi.
5. Apri l’occhio e prova un attacco nel mini player. **Versione in ascolto** cambia proposta sullo stesso audio senza ripartire da zero. Ogni versione ha un proprio ritardo di prova, anche per Lyricsfile e LRC dello stesso ID. La riga in ascolto usa il colore di **Parole precise**. Un trattino indica un estremo ignoto.
6. **Annulla** conserva tempi e correzioni precedenti. Solo **Salva sincronizzazione** o **Sostituisci sincronizzazione** scrive la versione in anteprima. Prima della sostituzione controlla le correzioni che andranno perse. Il testo, le sue attribuzioni, il file con voce e la preferenza di canto restano indipendenti. La [mappa della base](karaoke-fase3.md#adattare-una-base) rimane se la registrazione di riferimento è la stessa.

## Copertura

I numeri si riferiscono a 7.033 parole in 1.076 righe cantabili. Ogni scenario sceglie **una proposta completa per titolo** dal campione di ID sotto, a ritardo zero. Non somma le parole di due versioni. Per le righe con precedenza agli attacchi si massimizza il numero di parole intere con inizio, poi quello con fine. Per la precedenza agli intervalli si inverte l’ordine. Le colonne dei brani contano i titoli con almeno un marcatore del tipo indicato nella scelta. Il denominatore delle percentuali di parole comprende anche i brani senza risposta. Un errore non dimostra l’assenza del testo.

| Scelta | Brani con attacchi | Italiani con attacchi | Brani con intervalli | Attacchi reali | Intervalli espliciti | Parole evidenziabili in modalità precisa |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sessione 1 · LRCLIB | 16/22 | 11/14 | 1 | 4.150 · 59,0% | 239 · 3,4% | 3.864 · 54,9% |
| LRCLIB con il nuovo confronto | 16/22 | 11/14 | 1 | 4.386 · 62,4% | 239 · 3,4% | 4.058 · 57,7% |
| Paxsenix per ID | 9/22 | 4/14 | 9 | 2.155 · 30,6% | 2.155 · 30,6% | 2.155 · 30,6% |
| Unison | 6/22 | 1/14 | 5 | 1.800 · 25,6% | 1.619 · 23,0% | 1.763 · 25,1% |
| YouLyPlus | n.d. | n.d. | n.d. | n.d. | n.d. | n.d. |
| LRCLIB + Unison, solo titolo e artista | 19/22 | 12/14 | 4 | 5.562 · 79,1% | 1.421 · 20,2% | 5.211 · 74,1% |
| LRCLIB + Paxsenix per ID | 19/22 | 13/14 | 5 | 4.980 · 70,8% | 1.020 · 14,5% | 4.666 · 66,3% |
| Tutte · precedenza agli attacchi | 22/22 | 14/14 | 7 | 6.035 · 85,8% | 1.894 · 26,9% | 5.684 · 80,8% |
| Tutte · precedenza agli intervalli | 22/22 | 14/14 | 11 | 5.663 · 80,5% | 3.039 · 43,2% | 5.395 · 76,7% |
| Tutte · filtro prudente e precedenza agli attacchi | 20/22 | 13/14 | 6 | 5.681 · 80,8% | 1.721 · 24,5% | 5.367 · 76,3% |
| Primo risultato dell’ordinamento, senza ID importato | 21/22 | 14/14 | 9 | 5.793 · 82,4% | 2.628 · 37,4% | 5.508 · 78,3% |

- **Per servizio.** C’è almeno un intervallo di frase trasferibile per ciascun titolo con testo ricevuto. LRCLIB fornisce testo e frasi su 22 titoli (100%), attacchi su 16 (72,7%) e frammenti su uno. Paxsenix fornisce testo e frasi su 15 (68,2%), attacchi e coppie su 9 (40,9%) e frammenti su 7. Unison fornisce testo, frasi e attacchi su 6 (27,3%), coppie su 5 (22,7%) e frammenti su 5 considerando anche le versioni secondarie. La scelta con più attacchi mantiene frammenti su 4 di questi titoli.
- **Effetto del confronto locale.** A parità di ID LRCLIB, 236 attacchi in più su 8 titoli, senza aggiungere una sola fine. Il nuovo confronto riconosce sequenze univoche anche su righe diverse. I 22 denominatori coincidono con quelli della Sessione 1.
- **Effetto delle fonti.** Rispetto ai 4.386 attacchi LRCLIB, fino a 1.649 ulteriori attacchi. Paxsenix aggiunge *Almeno tu nell’universo*, *Se telefonando* e *Respect*. Unison aggiunge *Quando*, *Bohemian Rhapsody* e *Lose Yourself*. Entrambi aiutano su *Billie Jean*. La disponibilità per brano sale dal 72,7% al 100%, quella di coppie esplicite dal 4,5% al 50%. Per le sole parole il guadagno massimo di attacchi è di 1.885 su 7.033 rispetto alla Sessione 1, pari a 26,8 punti percentuali.
- **Quanti brani migliorano.** Per 14 titoli, 8 italiani, una singola versione trasferisce più attacchi rispetto alla Sessione 1. Per 10 si aggiunge la possibilità di avere intervalli espliciti, 8 dei quali già nei 14. In tutto 16 titoli hanno almeno un’opzione migliore su una delle due misure. Su *A te* e *Rolling in the Deep* la scelta degli intervalli costa rispettivamente 17 e 303 attacchi. Nessuna versione copre tutte le parole con entrambi gli estremi. Privilegiando gli attacchi, 20 titoli superano il 50% e 15 raggiungono almeno l’80%. Le righe complete scendono da 957 con il solo LRCLIB aggiornato a 756 con questa scelta. Per cantare in **Frasi** può convenire un’altra edizione.
- **Italiano.** Su 3.776 parole si passa da 2.966 attacchi (78,5%) a 3.120 (82,6%) con LRCLIB rivisto, a 3.301 (87,4%) includendo Unison e a 3.582 (94,9%) aggiungendo anche gli ID Paxsenix. Privilegiando invece gli intervalli si ottengono insieme 3.558 attacchi (94,2%) e 980 coppie (26,0%, prima zero) su 4 titoli. Con la prima scelta le coppie sono 281 (7,4%).
- **Sensibilità alle versioni.** Richiedendo una durata nota entro 3 s restano 21 titoli e 5.829 attacchi. Si perde *Quando* e per i Queen si passa a 26067. Il filtro prudente richiede inoltre almeno il 45% di attacchi sul testo per le nuove fonti. Rimane esclusa la proposta mono di *Respect* (41,6%). Sono soglie di controllo, senza equivalenza con una verifica del master.
- **Uso reale del confronto.** L’ultima riga simula le scelte mostrate in testa con tutti i 440 risultati LRCLIB, le risposte degli altri due servizi, titolo, artista, album e durata del campione. Nessun ID importato o video associato. Sei versioni hanno ricevuto il suggerimento. Il primo posto privilegia per esempio i Queen con durata nota, le coppie per *Caruso*, *A te* e *Blinding Lights* e le frasi per *Respect*. L’utente può scegliere diversamente.

## I 22 brani

Ogni cella numerica riporta **percentuale di parole con attacco / percentuale con intervallo esplicito**. La seconda è compresa nella prima. Numero di parole e attacchi iniziali permettono il confronto con la Sessione 1. Per ogni fonte si riporta la versione con più attacchi trasferibili. A parità su Unison si è preferita la scheda con album. Tutte le celle numeriche, incluse 0% / 0%, hanno testo e almeno un tempo di riga. L indica LRCLIB, P Paxsenix e U Unison.

- **Ø** significa elenco vuoto per titolo e artista. **404** riguarda il singolo ID. **503** indica servizio occupato. **530** indica un problema del tunnel della sorgente YouLyPlus. Negli ultimi due casi la copertura del catalogo rimane sconosciuta.
- **¹** Per *Vivo per lei* e *Lose Yourself* il primo ID ha dato 404 e almeno un’altra edizione ha dato 503. Il conteggio esclude un’omonima di Maria Fiselier emersa tra le alternative. Nessuna conclusione sull’intero repertorio.

| Brano · artista | Parole | S1 attacchi | LRCLIB | Paxsenix | Unison | YouLyPlus | Esito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Caruso · Lucio Dalla | 277 | 242 | 97,5% / 0,0% | 94,9% / 94,9% | Ø | 530 | P ha fini esplicite e 7 attacchi in meno rispetto a L. |
| Almeno tu nell'universo · Mia Martini | 237 | 0 | 0,0% / 0,0% | 78,9% / 78,9% | Ø | 530 | P ha 27 parti separate e ripetizioni ambigue. |
| La cura · Franco Battiato | 188 | 178 | 100,0% / 0,0% | 503 | Ø | 530 | L recupera i 10 attacchi su a capo diversi. |
| A te · Jovanotti | 453 | 453 | 100,0% / 0,0% | 96,2% / 96,2% | Ø | 530 | P ha 92 versi contro 51. Restano 10 frasi intere e 436 parole con entrambi gli estremi. |
| Con te partirò · Andrea Bocelli | 198 | 162 | 96,5% / 0,0% | 0,0% / 0,0% | Ø | 530 | P ha sole frasi. L recupera 29 parole. |
| Vivo per lei · Andrea Bocelli Giorgia | 303 | 303 | 100,0% / 0,0% | 404¹ | Ø | 530 | L copre tutti gli attacchi. Altri due ID P occupati. |
| Come saprei · Giorgia | 164 | 164 | 100,0% / 0,0% | 0,0% / 0,0% | Ø | 530 | P ha sole frasi e sovrapposizioni. |
| Se telefonando · Mina | 112 | 0 | 0,0% / 0,0% | 83,9% / 83,9% | Ø | 530 | P ha sillabe e voci sovrapposte. Controllare il taglio. |
| Perdere l'amore · Massimo Ranieri | 239 | 233 | 97,5% / 0,0% | 503 | Ø | 530 | L mantiene 233 parole e 58 inizi di riga. |
| Quando · Pino Daniele | 227 | 0 | 0,0% / 0,0% | 0,0% / 0,0% | 79,7% / 0,0% | 530 | U è Enhanced LRC senza durata nota, con due fini di riga. P ha solo frasi. |
| La solitudine · Laura Pausini | 305 | 284 | 93,1% / 0,0% | 0,0% / 0,0% | Ø | 530 | P ha durata incompatibile. L conserva 284 attacchi. |
| Zitti e buoni · Måneskin | 354 | 343 | 99,4% / 0,0% | 0,0% / 0,0% | Ø | 530 | P è la versione Eurovision più corta. L recupera 9 parole. |
| Soldi · Mahmood | 331 | 331 | 100,0% / 0,0% | 503 | Ø | 530 | L ha tutti gli attacchi. Verificare lo scarto fra YAML e LRC. |
| La noia · Angelina Mango | 388 | 273 | 90,5% / 0,0% | 503 | Ø | 530 | L guadagna 78 attacchi. Restano ripetizioni ambigue. |
| Fly Me to the Moon · Frank Sinatra | 109 | 24 | 42,2% / 0,0% | 0,0% / 0,0% | Ø | 530 | P è più breve. Solo 5 frasi trasferite da L. |
| Respect · Aretha Franklin | 356 | 0 | 0,0% / 0,0% | 41,6% / 41,6% | Ø | 530 | P è mono, con cori e sole 5 righe intere. Riscontro debole. |
| Bohemian Rhapsody · Queen | 372 | 0 | 0,0% / 0,0% | 503 | 72,3% / 72,3% | 530 | U 17350 massimizza gli attacchi. U 26067 ha durata nota e più frasi e frammenti. |
| Billie Jean · Michael Jackson | 538 | 138 | 34,8% / 0,0% | 65,4% / 65,4% | 57,2% / 57,2% | 530 | P copre più parole. U 24398 è più lunga e U 16436 ha tempi grezzi oltre la durata. |
| Lose Yourself · Eminem | 793 | 0 | 0,0% / 0,0% | 404¹ | 76,3% / 76,3% | 530 | U ha 99 frammenti e solo 21 righe intere. P alternativa Edited occupata. |
| Rolling in the Deep · Adele | 541 | 541 | 100,0% / 0,0% | 44,0% / 44,0% | Ø | 530 | L ha tutti gli attacchi. P ha meno parole e fini esplicite, con cori esclusi. |
| Blinding Lights · The Weeknd | 259 | 242 | 97,7% / 0,0% | 80,3% / 80,3% | 80,3% / 80,3% | 530 | P e U hanno lo stesso conteggio, con tempi diversi. L conserva più attacchi. |
| BIRDS OF A FEATHER · Billie Eilish | 289 | 239 | 82,7% / 82,7% | 79,2% / 79,2% | 79,2% / 79,2% | 530 | L conserva più coppie. U ha due copie dello stesso documento. |

## Versioni e trasferimento

Nella tabella seguente ciascuna riga corrisponde a un documento realmente ricevuto, comprese le alternative e i duplicati a fini di verifica. I dati sono conteggi, senza testi o audio. I tempi sono misurati dopo lettura, convalida dei singoli marcatori ed esclusione delle sovrapposizioni incompatibili con una sola voce.

- **Durata** è il valore del catalogo per L e del documento per P e U. Per P l’album e la durata tra parentesi vengono dalla ricerca pubblica dell’ID usata solo nel collaudo. Il connettore non riceve conferma di titolo, interprete e album da questi TTML. Il controllo su P si riferisce all’edizione identificata esternamente. Per tutte le fonti un album diverso o una durata compatibile lasciano incerta l’identità della registrazione.
- **Righe** indica inizi / intervalli completi / righe cantabili, prima nella trascrizione poi sul testo di riferimento. **Parole origine** indica attacchi interi / parole della trascrizione. **Attacchi / coppie** riguarda le parole intere trasferite. Per le varianti U secondarie sono riportate anche le percentuali rispetto al riferimento. **Frammenti** va da parti temporizzate della trascrizione a quelle trasferite. In queste proposte tutte le parti salvate hanno entrambi gli estremi. Possono essere sillabe o porzioni di testo senza garanzia linguistica.
- **Visibili** conta parole intere evidenziabili in modalità precisa, comprese le fini di visualizzazione entro 1.500 ms. **T** indica versi diversi o non abbinati integralmente, **R** ripetizioni ambigue, **S** sovrapposizioni, **O** ordine anomalo, **C** cori distinti esclusi, **F** parte fuori intervallo, **D** tempi della fonte oltre la durata anche se scartati. **V** indica uno scarto di durata superiore a 3 s, **?** la durata mancante. L’assenza di avvisi non certifica la registrazione.

| Brano · s di riferimento | Fonte · ID | Album | Durata in s | Righe origine | Righe sul testo | Parole origine | Attacchi / coppie | Frammenti | Visibili | Note |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Caruso · 312 | L 7501586 | I | 312 | 52/52/52 | 47/47/52 | 276/276 | 270 / 0 | 0 → 0 | 228 | T |
| Caruso · 312 | P 255414418 | Caro amico ti scrivo... | 312,165 (312,213) | 52/52/52 | 46/46/52 | 274/277 | 263 / 263 | 8 → 5 | 263 | T |
| Almeno tu nell'universo · 305 | L 5396836 | 1996 | 305 | 48/48/48 | 48/48/48 | 0/237 | 0 / 0 | 0 → 0 | 0 | — |
| Almeno tu nell'universo · 305 | P 1616014496 | Martini Mia | 306 (306,013) | 34/34/35 | 24/24/48 | 190/211 | 187 / 187 | 29 → 27 | 187 | S T R |
| La cura · 243 | L 7357009 | Franco Battiato Videos | 243 | 28/28/28 | 26/26/27 | 188/188 | 188 / 0 | 0 → 0 | 164 | T |
| A te · 264 | L 7193179 | Safari Mtv-Music | 264 | 51/51/51 | 51/51/51 | 453/453 | 453 / 0 | 0 → 0 | 437 | — |
| A te · 264 | P 1442904065 | Safari | 264,237 (264,24) | 92/92/92 | 10/10/51 | 436/453 | 436 / 436 | 34 → 34 | 436 | T |
| Con te partirò · 250 | L 3419504 | Con te partirò | 250 | 36/36/36 | 31/31/37 | 198/198 | 191 / 0 | 0 → 0 | 149 | T |
| Con te partirò · 250 | P 1440845105 | Bocelli | 250,12 (250,2) | 40/40/40 | 30/30/37 | 0/198 | 0 / 0 | 0 → 0 | 0 | T |
| Vivo per lei · 264 | L 7483841 | Romanza | 264 | 37/37/37 | 37/37/37 | 303/303 | 303 / 0 | 0 → 0 | 288 | — |
| Come saprei · 300 | L 5192101 | Greatest Hits | 300 | 43/43/43 | 43/43/43 | 164/164 | 164 / 0 | 0 → 0 | 128 | — |
| Come saprei · 300 | P 188035286 | Giorgia: Greatest Hits (Le cose non vanno mai come credi) | 300,04 (300,04) | 44/44/48 | 35/35/43 | 0/164 | 0 / 0 | 0 → 0 | 0 | S T |
| Se telefonando · 180 | L 7020157 | The Complete Edition - Original Songs (Disc 13) | 180 | 22/22/22 | 22/22/22 | 0/112 | 0 / 0 | 0 → 0 | 0 | — |
| Se telefonando · 180 | P 1660806036 | The Bad Guy (Music From The Amazon Original Series) | 182,48 (178,12) | 30/30/32 | 12/12/22 | 94/112 | 94 / 94 | 18 → 18 | 94 | S T |
| Perdere l'amore · 252 | L 2272411 | Perdere l'amore | 252 | 59/59/59 | 58/58/60 | 237/237 | 233 / 0 | 0 → 0 | 183 | T |
| Quando · 213 | L 7359011 | Pino Daniele Videos | 213 | 37/37/37 | 37/37/37 | 0/227 | 0 / 0 | 0 → 0 | 0 | — |
| Quando · 213 | P 214682942 | I Grandi Successi Degli Anni '90 Vol. 2 | 213,282 (213,282) | 44/44/44 | 28/28/37 | 0/216 | 0 / 0 | 0 → 0 | 0 | T |
| Quando · 213 | U 1518 | Quando | ? | 33/2/33 | 27/2/37 | 195/195 | 181 / 0 | 0 → 0 | 144 | T R ? |
| La solitudine · 262 | L 7500420 | I | 262 | 53/53/53 | 53/53/53 | 284/305 | 284 / 0 | 0 → 0 | 253 | F |
| La solitudine · 262 | P 27561028 | The Best of Laura Pausini - E ritorno da te (Italian Version) | 254,634 (264,467) | 52/52/54 | 47/47/53 | 0/309 | 0 / 0 | 0 → 0 | 0 | S R T V |
| Zitti e buoni · 195 | L 5699681 | ZITTI E BUONI - Single | 195 | 49/49/49 | 48/48/49 | 352/353 | 352 / 0 | 0 → 0 | 349 | F T |
| Zitti e buoni · 195 | P 1558504599 | ZITTI E BUONI (Eurovision Version) - Single | 189,93 (183,532) | 60/60/60 | 27/27/49 | 0/348 | 0 / 0 | 0 → 0 | 0 | R T V |
| Soldi · 195 | L 4821281 | The Dome Summer 2019 | 195 | 56/56/56 | 56/56/56 | 331/331 | 331 / 0 | 0 → 0 | 329 | — |
| La noia · 189 | L 6299321 | Sanremo 2024 | 189 | 77/77/77 | 55/55/78 | 399/399 | 351 / 0 | 0 → 0 | 332 | R T |
| Fly Me to the Moon · 153 | L 7175311 | Fly Me To The Moon | 153 | 26/26/26 | 5/5/19 | 106/106 | 46 / 0 | 0 → 0 | 37 | T R |
| Fly Me to the Moon · 153 | P 1804913483 | My Way (The Best Of Frank Sinatra) | 147,52 (149,199) | 21/21/21 | 3/3/19 | 0/105 | 0 / 0 | 0 → 0 | 0 | T V |
| Respect · 144 | L 7545381 | Forrest Gump: The Soundtrack (special collector's edition) | 144 | 46/46/46 | 46/46/46 | 0/356 | 0 / 0 | 0 → 0 | 0 | — |
| Respect · 144 | P 878000348 | I Never Loved a Man the Way I Love You (Mono) | 145,809 (145,8) | 37/37/48 | 5/5/46 | 168/210 | 148 / 148 | 6 → 4 | 148 | C S T R |
| Bohemian Rhapsody · 355 | L 7510479 | The No.1 DJ Collection: 70's, Volume 6 | 355 | 50/50/50 | 50/50/50 | 0/372 | 0 / 0 | 0 → 0 | 0 | — |
| Bohemian Rhapsody · 355 | U 26067 | A Night At The Opera | 354,36 | 62/62/73 | 23/23/50 | 249/370 | 244 / 244 (65,6% / 65,6%) | 162 → 133 | 244 | C S O T R |
| Bohemian Rhapsody · 355 | U 17350 | A Night at the Opera | ? | 73/73/73 | 9/9/50 | 432/467 | 269 / 269 | 0 → 0 | 269 | F T R ? |
| Billie Jean · 292 | L 7087586 | 80s Various | 292 | 54/54/54 | 13/13/71 | 540/551 | 187 / 0 | 0 → 0 | 173 | F R T |
| Billie Jean · 292 | P 269573364 | Thriller | 293,802 (293,802) | 51/51/56 | 31/31/71 | 426/467 | 352 / 352 | 4 → 0 | 352 | C S R T |
| Billie Jean · 292 | U 24398 | Thriller | 299,003 | 47/47/58 | 28/28/71 | 329/462 | 290 / 290 (53,9% / 53,9%) | 91 → 65 | 290 | C S R T V |
| Billie Jean · 292 | U 16436 | Thriller | 292,724 | 61/61/63 | 24/24/71 | 444/508 | 308 / 308 | 99 → 67 | 308 | C S R T D |
| Lose Yourself · 320 | L 4922904 | Curtain Call: The Hits (Deluxe Edition) | 320 | 89/89/89 | 89/89/89 | 0/793 | 0 / 0 | 0 → 0 | 0 | — |
| Lose Yourself · 320 | U 13497 | Just Lose It | 322,241 | 71/71/83 | 21/21/89 | 628/790 | 605 / 605 | 114 → 99 | 605 | C S T |
| Rolling in the Deep · 228 | L 7318725 | ET | 228 | 68/68/68 | 68/68/68 | 541/541 | 541 / 0 | 0 → 0 | 524 | — |
| Rolling in the Deep · 228 | P 403037877 | 21 | 228,093 (228,093) | 39/39/50 | 16/16/68 | 289/362 | 238 / 238 | 1 → 0 | 238 | C S R T |
| Blinding Lights · 200 | L 8277104 | Happy Pop (2023) | 200 | 35/35/35 | 33/33/35 | 259/259 | 253 / 0 | 0 → 0 | 245 | T |
| Blinding Lights · 200 | P 1505683988 | After Hours (Deluxe) | 200,046 (200,046) | 34/34/35 | 25/25/35 | 222/247 | 208 / 208 | 35 → 35 | 208 | C S T R |
| Blinding Lights · 200 | U 19301 | Blinding Lights | 201,573 | 35/35/35 | 25/25/35 | 230/247 | 208 / 208 | 35 → 35 | 208 | T R |
| BIRDS OF A FEATHER · 210 | L 9181702 | HIT ME HARD AND SOFT | 210 | 41/41/48 | 41/41/48 | 239/289 | 239 / 239 | 18 → 18 | 239 | S |
| BIRDS OF A FEATHER · 210 | P 1739659142 | HIT ME HARD AND SOFT | 210,373 (210,373) | 38/38/44 | 38/38/48 | 229/270 | 229 / 229 | 18 → 18 | 229 | C S T |
| BIRDS OF A FEATHER · 210 | U 10301 | — | 210,38 | 38/38/44 | 38/38/48 | 229/270 | 229 / 229 (79,2% / 79,2%) | 18 → 18 | 229 | C S T |
| BIRDS OF A FEATHER · 210 | U 10291 | HIT ME HARD AND SOFT | 210,38 | 38/38/44 | 38/38/48 | 229/270 | 229 / 229 | 18 → 18 | 229 | C S T |
| BIRDS OF A FEATHER · 210 | U 25911 | HIT ME HARD AND SOFT | 210,35 | 38/38/44 | 31/31/48 | 229/270 | 222 / 222 (76,8% / 76,8%) | 18 → 18 | 222 | C S T |

## Campione, richieste e condizioni

Ho verificato le versioni locali `6eb7cd3` (parole LRCLIB) e `cc1bc43` (canto e stime). La base di confronto è il `plainLyrics` restituito dai 22 ID LRCLIB della Sessione 1, con gli stessi artisti, apostrofi semplici nelle richieste e `Andrea Bocelli Giorgia` per il duetto. Il tempo di riferimento è la durata in secondi di quell’ID. Il controllo sul testo di un catalogo può favorire quel catalogo. Non ho usato brani, bozze, audio, account, cookie o chiavi personali. Si tratta di un campione di brani popolari scelti, senza pretesa statistica sul repertorio generale.

### LRCLIB

Le [API v1](https://lrclib.net/docs.txt) sono state ricontrollate per campi con `GET /api/search?track_name=…&artist_name=…` e per ID con `GET /api/get/{id}`. Sono riuscite tutte le 44 richieste. Ho confrontato per i 22 ID l’elenco e il dettaglio su testo semplice, LRC, YAML e flag. I campi coincidono. Su 440 risultati ci sono ancora 440 testi, 436 LRC, 440 documenti Lyricsfile e 247 flag `hasWordSync` positivi. Il parser trova attacchi su 247 versioni. Il flag non guida la scelta. Rispetto alla Sessione 1 non emerge un aumento di disponibilità su questi indicatori. Solo l’ID di controllo per titolo entra nelle misure di copertura, per conservare la confrontabilità. La prova dell’ordinamento usa tutti i risultati.

### Paxsenix

Il sito [Lyrically API](https://lyrics.paxsenix.org/) distingue la lettura pubblica `GET /apple-music/lyrics?id=…` dalle rotte riservate. Ho provato una volta `/apple-music/search?q=…` come in Echo Music, ottenendo **403**. Non ho ripetuto la chiamata e non ho simulato altri client. Né il [playground](https://lyrics.paxsenix.org/playground) né la risposta pubblica costituiscono un’autorizzazione generale sui testi. Non ho trovato una quota numerica pubblica affidabile per la lettura per ID.

Per identificare i brani nel solo esperimento ho consultato i metadati pubblici della [iTunes Search API](https://performance-partners.apple.com/search-api) per il mercato italiano, entro 20 ricerche al minuto. Ho privilegiato titolo e interprete normalizzati, durata vicina e album. Su *Zitti e buoni* ho ricontrollato anche il titolo e il mercato statunitense. Fra le schede trovate dell’interprete c’era solo Eurovision. L’app non integra questa ricerca. Richiede un link o ID scelto dall’utente e contatta solo Paxsenix.

Su **22 primi tentativi** ci sono stati 9 successi, 2 risposte 404 e 11 risposte 503. Con controlli distanziati sullo stesso ID o su altre edizioni, rispettando `Retry-After`, ho ottenuto **15 trascrizioni** di cui 9 con parole e 6 con sole frasi. Tre delle sei hanno durata distante oltre 3 s. In tutto 49 letture per ID, 15 risposte 200, 4 risposte 404 e 30 risposte 503, inclusa la prova scartata sull’omonima. Agli altri sette titoli corrispondono i seguenti ID.

| Brano | ID con 404 | ID con 503 |
| --- | --- | --- |
| La cura | — | 1606898562, 1443744077 |
| Vivo per lei | 1526354428 | 1440840841, 1775668152 |
| Perdere l’amore | — | 79281601, 320625216 |
| Soldi | — | 1453013867 |
| La noia | — | 1728035653, 1745684984 |
| Bohemian Rhapsody | — | 6781027645, 6781080302 |
| Lose Yourself | 1440903439 | 1440723561 (Edited) |

Le risposte JSON valide osservate includono `type` (Syllable o Line), `ttmlContent`, testo semplice, LRC, Enhanced LRC, metadati degli autori e una struttura `content` con timestamp, fine, durata e parti. Il parser privilegia il TTML, con spazi, accenti, intervalli di frase e parti interne. Conserva gli autori e non ricostruisce le parole concatenando la vista JSON. Per risposte senza TTML gestisce anche Enhanced LRC, LRC e testo semplice. Questi ripieghi sono coperti dai test sulle fixture e sul parser condiviso. Un documento presente ma malformato viene scartato.

### Unison

Ho utilizzato l’host corrente descritto nella [guida API](https://unison.betterlyrics.org/docs). Le letture sono anonime, con un limite documentato di 600 al minuto per IP. La ricerca `GET /lyrics/search?song=…&artist=…&limit=5` ha restituito **22 risposte 200**, 16 elenchi vuoti e 10 documenti su 6 titoli. Nove sono TTML e uno Enhanced LRC. Tutti riportano `richsync`, ma su *Quando* mancano le fini di parola. I 16 controlli con `q` hanno dato suggerimenti senza alternative pertinenti tra i primi cinque. Cinque verifiche supplementari con nomi o titoli alternativi, incluso il duetto con il solo Bocelli, hanno dato elenchi vuoti. La lettura `GET /lyrics?v=…` su *Quando* ha confermato il record 1518. Il pulsante di lettura per video è disponibile solo se il brano ha un’associazione YouTube Music. L’ID non prova l’identità dell’audio caricato.

L’app accetta TTML, LRC anche arricchito e testo semplice. Usa i tempi effettivi, incluse fini e durate TTML. Il [marcatore finale vuoto in Enhanced LRC](https://composer.betterlyrics.org/ttml-to-lrc) chiude solo la riga. Due schede di *BIRDS OF A FEATHER* con lo stesso video e gli stessi tempi sono state condensate nell’elenco, conservando la scheda con album e la sua attribuzione. Le altre trascrizioni restano distinte.

La [Unison Community License 1.0](https://github.com/better-lyrics/unison/blob/master/LICENSE-DATA.md) si applica ai dati dal 13 novembre 2026. L’integrazione è prevista per l’uso personale locale. La licenza ammette anche alcune organizzazioni e progetti open source a condizioni specifiche e limita l’uso commerciale. Richiede gratuità, rispetto delle rimozioni note e stessa licenza per database derivati pubblicati. Non concede i diritti sui testi. Secondo le [istruzioni di attribuzione](https://github.com/better-lyrics/unison#attribution) si mostrano la dicitura richiesta **Lyrics from Unison** collegata al brano e il nome di chi ha contribuito collegato al suo profilo. Restano disponibili con il documento salvato senza scaricare avatar o aprire siti in automatico. I link si aprono su richiesta e richiedono rete. Le versioni prive dei dati per i crediti vengono escluse.

### YouLyPlus

Il [contratto LyricsPlus](https://github.com/ibratabian17/LyricsPlus/blob/gelato/docs/endpoints.md) prevede `GET /v2/lyrics/get` con titolo, artista e durata in secondi, e facoltativamente album, ID, ISRC o sorgente. Nessuna chiave richiesta per questa lettura. Il limite predefinito è 20 richieste ogni 10 s per IP, configurabile. Il servizio indica che le trascrizioni sono ufficiose e l’API non concede diritti di riproduzione o ridistribuzione. Il JSON descritto può essere Word, Line o None. La riga e le parti in `syllabus` possono portare tempo e durata in ms. In quel caso si può calcolare la fine dall’intervallo dichiarato. **Formato documentato, nessun esempio di successo osservato nel campione.**

Ho verificato su *Caruso* le sei destinazioni di Echo Music. Anche le tre indicate nel [client YouLyPlus](https://github.com/ibratabian17/YouLyPlus/blob/06f80d4bb5fe08c235bf103175d7b4cedc142764/src/background/constants.js) rientrano fra queste.

| Istanza | Riscontro |
| --- | --- |
| `lyricsplus.prjktla.my.id` | HTTP 530, [Cloudflare 1033](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1033/), tunnel non raggiungibile |
| `lyricsplus.atomix.one` | Certificato TLS non valido per il nome host. Controllo mantenuto |
| `lyricsplus.binimum.org` | HTTP 525, errore della connessione TLS a monte |
| `lyricsplus.prjktla.workers.dev` | HTTP 404 con pagina HTML, anziché una risposta di catalogo |
| `lyricsplus-seven.vercel.app` e `lyrics-plus-backend.vercel.app` | HTTP 402, distribuzioni disattivate |

La serie sui 22 titoli sul primo host ha rispettato i 120 s richiesti fra tentativi. **Tutte le 22 richieste hanno restituito HTTP 530, errore 1033.** L’esito riguarda l’infrastruttura nel periodo di prova, senza informazioni sulla disponibilità dei singoli brani. Nessun connettore attivato. Non è giustificato spedire metadati a sei mirror per tentare di ottenere la prima risposta. Prima di riconsiderare la fonte occorre verificare una destinazione pubblica funzionante, le condizioni dell’istanza e gli effettivi estremi restituiti su un campione ripetibile.

## Confronto con Echo Music

Ho letto il ramo principale di Echo Music alla revisione [f6cc394](https://github.com/EchoMusicApp/Echo-Music/blob/f6cc3941507b216294e01b873a33dad4f26675be/lyrics/src/main/kotlin/echo/music/iad1tya/lyrics/LyricsHelper.kt). Il coordinatore risolve l’ordine dei provider abilitati, interroga in parallelo, condivide richieste in corso e usa una cache di risultati. Cerca una risposta sincronizzata prima di ricorrere al semplice testo. Il percorso per tutte le versioni raccoglie più alternative.

| Modulo consultato | Comportamento di Echo Music | Scelta per VocalSheet |
| --- | --- | --- |
| [YouLyPlus](https://github.com/EchoMusicApp/Echo-Music/blob/f6cc3941507b216294e01b873a33dad4f26675be/youlyplus/src/main/kotlin/com/music/youlyplus/YouLyPlus.kt) | Interroga più server, con preferenza per l’ultimo funzionante, 3 s per collegarsi e 8 s totali. Raggruppa sillabe ed emette attacchi in LRC. | Nessun invio a mirror dalla UI. Le prove non hanno confermato un endpoint utilizzabile. |
| [Paxsenix](https://github.com/EchoMusicApp/Echo-Music/blob/f6cc3941507b216294e01b873a33dad4f26675be/paxsenixlyrics/src/main/kotlin/com/music/paxsenix/Paxsenix.kt) | Pulisce titolo e artista, cerca per nome, pesa edizione e distanza di durata, confronta fino a cinque candidati e privilegia quelli con parole. Percorso separato per l’elenco. | Solo ID pubblico fornito esplicitamente. TTML originale con fini e sillabe conservate dove trasferibili. |
| [Unison](https://github.com/EchoMusicApp/Echo-Music/blob/f6cc3941507b216294e01b873a33dad4f26675be/unison/src/main/kotlin/com/music/echo/unison/Unison.kt) | Tenta l’ID video, poi i metadati e la ricerca di più trascrizioni sul dominio configurato nel progetto. | Dominio documentato oggi, scelta esplicita fra video e metadati, crediti controllati e conservati anche fuori rete. |

L’integrazione è originale in JavaScript. Nessun client Kotlin, endpoint privato, token, configurazione personale o automatismo di Echo Music è stato importato. VocalSheet confronta le proposte con un testo già salvato, su una registrazione esplicitamente scelta. Non copia automaticamente un testo remoto in libreria e non mescola tempi di versioni diverse.

## Decisioni tecniche

- **Richieste.** [Ricerca condivisa](../src/lyrics-search.js) e [connettori](../server/lyrics/catalogs.mjs) usano `POST /api/lyrics/timing`. Il browser inoltra una richiesta locale distinta per servizio e aspetta gli esiti con `Promise.allSettled`. Un solo controller annulla l’insieme quando cambiano i criteri o si chiude la modale. Una risposta tardiva non può riaprire i risultati. Un errore non elimina i risultati delle altre fonti. Rimane in memoria l’ultima risposta riuscita per modalità fino all’uscita.
- **Limiti.** Il [client HTTP](../server/lyrics/http.mjs) ha quattro gruppi indipendenti. Uno per LRCLIB, uno per il gruppo Better Lyrics, uno per Unison e uno per Paxsenix. Un’operazione alla volta per gruppo, avvii distanziati di almeno un secondo, nessuna ripetizione automatica. Rispetto di `Retry-After`, timeout complessivo di 10 s, HTTPS a destinazione fissa, credenziali escluse, nessun redirect e 2 MiB di JSON UTF-8 controllati anche durante la lettura. I due nuovi client distinguono 503 da 429. I 401 e 403 delle fonti non disconnettono l’utente.
- **Formati.** [Parser](../server/lyrics/timing.mjs) condiviso in ms, TTML su orologio assoluto con `begin`, `end` o `dur`, senza sommare di nuovo il tempo del padre. Arrotondamento al ms per frazioni più fini. Limiti su dimensione, profondità, attributi e nodi, rifiuto di DTD e XML malformato. Testo mostrato con escape. I segmenti `x-bg` separati restano fuori dalla voce principale. Nelle sovrapposizioni non rappresentabili si conserva il testo per controllare le occorrenze e si scartano i tempi incompatibili della riga successiva. Le pause esplicite restano distinte.
- **Trasferimento.** Il [confronto per occorrenza](../src/karaoke-alignment.js) usa le coppie obbligate in tutte le sottosequenze comuni massime. Per LRCLIB e le due nuove fonti, negli spazi tra versi riconosciuti ammette anche sequenze univoche di almeno tre parole consecutive su entrambi i lati. Non copia limiti di frase in presenza di a capo diversi. Evita il recupero attraverso ripetizioni ambigue o con pause esplicite nel documento. Limite aggiuntivo di due milioni di confronti tra parole per proposta. Le chiavi ignorano maiuscole, alcuni apostrofi, accenti e punteggiatura. Per riposizionare parti interne si verificano anche i grafemi NFC, con equivalenza tra maiuscole e minuscole e fra apostrofi. Restano gli indici UTF-16 sul testo intatto. Nessuna interpolazione nel documento.
- **Ordinamento.** [Valutazione locale](../src/lyrics-ranking.js) a ritardo zero con validatore del salvataggio. Si condensano copie della stessa fonte ed edizione con uguali trascrizioni, tempi e alternative LRC. Le versioni valide, senza forti discrepanze e con almeno il 45% di riscontro fra frasi o attacchi, precedono le altre. A seguire contano validità e presenza di attacchi su almeno il 60% delle parole. Il punteggio considera titolo, interprete, album, eventuale video associato, vicinanza della durata, testo, attacchi, intervalli espliciti, righe complete e ambiguità. Un cambio di edizione riconoscibile o uno scarto oltre 3 s genera un avviso. Il video è un indizio, separato dall’origine del file.
- **Suggerimento.** Richiede titolo e interprete normalizzati esatti, album coerente quando presente su entrambi i lati, durata nota entro 2 s, almeno l’85% di attacchi, nessuna ambiguità o anomalia del parser e almeno un punto di vantaggio sull’eventuale successiva proposta compatibile. Le risposte Paxsenix osservate non attestano tutti questi metadati. L’eventuale ID LRCLIB del testo importato rimane in testa anche se il suggerimento appartiene a un altro risultato.
- **Persistenza.** [Origine dei tempi](../src/timing-origin.js) distinta da `lyricsOrigin`. Il [documento v1](karaoke-fase2.md#contratto-v1) e il [backup v2](audio.md) conservano solo riferimenti, attribuzioni e marcatori confermati, senza risposte grezze. Nessuna migrazione o nuova dipendenza. Il server riconvalida in transazione e preserva i controlli su proprietario, revisione, testo e registrazione. Nell’LRC delle due nuove fonti un’intestazione identifica i tempi e riporta per Unison i riferimenti di attribuzione. Restano fuori dall’LRC le fini e le parole, come prima.
- **Canto.** [Anteprima e guida](karaoke-canto.md) condividono il riempimento progressivo e rispettano il movimento ridotto. La fine visiva per un attacco isolato segue la regola prudente della Sessione 1, entro 1.500 ms e nello stesso verso. Le coppie esplicite lunghe conservano la propria durata. **Parole automatiche** rimane la modalità iniziale e le correzioni e i marcatori reali hanno precedenza. Stime, compensazione di ascolto, pitch e adattamento della base non riscrivono i dati importati.

## Prestazioni e collaudo

Misure di questa esecuzione su Windows, in millisecondi, senza garanzia sui tempi futuri. Mediana dei tempi di risposta HTTP inclusa la lettura del corpo. La serie Paxsenix include i tentativi occupati. Il p95 è il valore in posizione arrotondata per eccesso.

| Misura | n | Mediana | p95 | Massimo |
| --- | ---: | ---: | ---: | ---: |
| LRCLIB per campi | 22 | 111 | 183 | 219 |
| LRCLIB per ID | 22 | 54 | 60 | 179 |
| Unison per campi | 22 | 252 | 319 | 444 |
| Paxsenix per ID | 49 | 3.282 | 3.906 | 4.643 |
| Paxsenix, sole risposte valide | 15 | 3.603 | 3.919 | 3.919 |
| YouLyPlus, soli errori 530 | 22 | 61 | 80 | 89 |
| Chromium, risposte registrate, scelta per intervalli | 22 | 268 | 497 | 500 |
| Chromium, risposte registrate, scelta per attacchi | 22 | 317 | 700 | 730 |

Nelle prove locali di lettura e ordinamento su 22 elenchi, con payload normalizzati fino a circa 880.000 caratteri, la mediana dell’ordinamento è variata da circa 18 a 36 ms fra due esecuzioni con carico diverso. Il confronto attende la fonte più lenta fino alla scadenza. La scelta di includere Paxsenix ha quindi un costo percepibile.

- **Rete reale.** Richieste ai servizi sopra, solo con metadati pubblici. I test automatici ordinari non richiedono quei servizi. Le risposte e i testi di verifica non sono inclusi nel repository.
- **Rilettura delle risposte reali.** 47 proposte (22 LRCLIB, 15 Paxsenix, 10 Unison) rilette dai connettori finali su database e media isolati. Salvataggio HTTP, lettura, archivio `.vsb`, ripristino e verifica di documento, origine e testo riusciti per 47/47. Anche una proposta con durata di edizione diversa può superare la convalida se i soli tempi rimasti rientrano nella traccia. Il controllo strutturale non garantisce il master.
- **Chromium su risposte registrate.** Ripetuta la ricerca combinata sui 22 titoli con le risposte già ottenute e tracce PCM sintetiche di durata pari al riferimento. Due esecuzioni per titolo, con precedenza alle coppie nella prima e agli attacchi nella seconda. Dopo la scelta ho verificato salvataggio, blocco delle richieste ai cataloghi, riapertura e verifica del frammento o parola attiva al primo, al centrale e all’ultimo intervallo evidenziabile di almeno 10 ms. Passati 44 percorsi e 132 controlli, anche nei casi dove le scelte coincidono. Larghezze di 360, 768 e 1.366 px alternate con temi chiaro e scuro. Il tempo Chromium dall’invio al risultato visibile include Playwright e il backend locale ed esclude la rete esterna.
- **Fixture sintetiche.** [Test Node](../tests/timing-catalogs.test.mjs) su accesso, parametri, errori, sicurezza, crediti, Unicode, a capo, pause, ripetizioni, frammenti, ordine e LRC. [Test browser](../tests/browser/timing-catalogs.spec.mjs) su ricerca singola e combinata, annullamento, copia doppia, errore parziale, tastiera, confronto in riproduzione, ritardi indipendenti, conferma, ripristino via API, riapertura senza cataloghi, tre modalità, voce/base con mappa verificata e correzione manuale. Ispezione visiva del confronto su 360 px e di tre fotogrammi in riproduzione a schermo intero scuro, circa 600, 1.500 e 2.300 ms. La parola si riempie progressivamente e mantiene posizione e dimensioni. Il segnale audio è sintetico.
- **Suite del progetto.** `npm test` ha superato 188 prove. `npm run build` è riuscito. `npm run test:browser` ha superato 105 prove in Chromium, incluse le tre nuove. Otto prove opzionali di bundle audio, MDX e anteprima reale Deezer sono state saltate. Nessun errore nella suite completa. Le prove automatiche e le scritture hanno usato una copia dei sorgenti senza ambiente personale, server su `127.0.0.1`, profili temporanei e coppie SQLite/media di prova.

## Ascolto facoltativo e passi successivi

Per valutare la precisione musicale suggerisco tre registrazioni autorizzate e corrispondenti alle edizioni in tabella.

1. *Caruso* per confrontare le note lunghe di Paxsenix con gli attacchi LRCLIB.
2. *Lose Yourself* per controllare le successioni rapide e le sillabe di Unison.
3. *Bohemian Rhapsody* per distinguere voci, ripetizioni, pause e intermezzi fra le due trascrizioni Unison.

Per proseguire si possono annotare attacchi e fini su queste registrazioni, misurare scarto mediano e p95 prima e dopo un unico ritardo, rilevare eventuale deriva e contare il tempo di correzione manuale. Conviene ripetere su un campione italiano meno noto, ricontrollare la disponibilità pubblica di Paxsenix e YouLyPlus e valutare una vista dei risultati progressiva se l’attesa del servizio più lento diventa frequente. Nessun allineamento AI o video è stato introdotto.
