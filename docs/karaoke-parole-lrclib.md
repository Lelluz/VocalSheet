# Tempi di parola LRCLIB · Sessione 1

**17 dicembre 2026.** Nella [prima sessione sulle parole](karaoke-sessioni-parole.md), **16 brani su 22 (72,7%)** hanno almeno una versione pertinente con attacchi di parola trasferibili. Sono 11 su 14 fra gli italiani e 5 su 8 fra gli internazionali. Solo **1 su 22 (4,5%)** ha anche intervalli di parola espliciti. In nessun brano la fonte fornisce intervalli utilizzabili per tutte le parole del testo di confronto.

## Campione e metodo

1. Ho interrogato gli [endpoint v1 di LRCLIB](https://lrclib.net/docs.txt) con il [client HTTP del progetto](../server/lyrics/http.mjs). Richieste sequenziali, identificazione di VocalSheet, almeno 1,1 s di attesa fra richieste nella serie, nessun accesso esterno autenticato. Solo metadati pubblici. Nessun testo personale e nessun audio inviato.
2. Per ogni titolo, `GET /api/search` con `track_name` e `artist_name` della tabella, senza album o durata. Apostrofo semplice nelle query, per il duetto `Andrea Bocelli Giorgia`. Venti risultati per ciascuna ricerca. Titolo e interprete compatibili, ammettendo accenti, punteggiatura, ripetizioni dei tag e un titolo con indicazione dell'edizione. Per l'ID di controllo ho privilegiato titolo normalizzato esatto, flag positivo, LRC presente e artista esatto, mantenendo l'ordine del catalogo a parità. Nessuna deduzione sull'identità del master.
3. Ho verificato la coincidenza del record di ricerca con `GET /api/get/{id}` per tutti i 22 ID. Fuori conteggio una sonda su Caruso e una ricerca con dettaglio per Vivo per lei a nome del solo Bocelli (5814262). Ho ripetuto quest'ultima con entrambi i nomi per verificare il duetto. Nessun elenco vuoto, errore HTTP o timeout. Il limite di 20 risultati non consente di concludere che le altre edizioni siano prive di marcatori.
4. Su 440 record ho trovato 440 testi, 436 LRC e 440 documenti YAML. I quattro casi con solo testo sono 634933, 4426053, 9205938 e 7311765. In 247 versioni `hasWordSync` è vero e si trova almeno un attacco di parola valido. Nelle altre 193 il flag è falso e non risultano attacchi. Il flag non garantisce copertura completa né precisione. Fra gli elementi di `lines[].words`, 76.162 hanno solo `start_ms` e 298 anche `end_ms`.
5. Ho riletto le risposte con il connettore finale e confrontato ogni trascrizione con il proprio `plainLyrics`, trattato come testo locale di prova. Con la durata dichiarata, arrotondata al millisecondo, 419 proposte superano il validatore a ritardo zero, incluse tutte le 247 con parole. Altre 17 hanno tempi oltre la durata, per esempio 1761561 (Caruso) e 30784537 (Soldi). È un'incompatibilità con la durata dei metadati. Non ho ascoltato le registrazioni corrispondenti.

## Risultati per brano

**Tutti gli ID scelti hanno testo e LRC.** La colonna **Versioni** conta quante delle 20 hanno attacchi. **Righe** indica gli intervalli YAML non vuoti prima delle esclusioni. **Attacchi** conta gli elementi grezzi, inclusi frammenti. **Parole** conta gli attacchi trasferibili su tutte le parole cantabili del testo di prova. **Coppie** sono le parole trasferite con entrambi gli estremi espliciti. **Visibili** include anche gli attacchi con un limite di visualizzazione sicuro secondo la regola descritta sotto.

| Brano · interprete | Album · ID · secondi | Versioni | Righe | Attacchi | Parole | Coppie | Visibili | Riscontri sull'ID |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Caruso · Lucio Dalla | I · [7501586](https://lrclib.net/api/get/7501586) · 312 | 8 | 52 | 276 | 242/277 | 0 | 204 | 47 righe trasferite |
| Almeno tu nell’universo · Mia Martini | 1996 · [5396836](https://lrclib.net/api/get/5396836) · 305 | 0 | 48 | 0 | 0/237 | 0 | 0 | Solo frasi |
| La cura · Franco Battiato | Franco Battiato Videos · [7357009](https://lrclib.net/api/get/7357009) · 243 | 19 | 28 | 188 | 178/188 | 0 | 156 | A capo diversi, 26 righe trasferite |
| A te · Jovanotti | Safari Mtv-Music · [7193179](https://lrclib.net/api/get/7193179) · 264 | 18 | 51 | 453 | 453/453 | 0 | 437 | Tutti gli attacchi, nessuna fine |
| Con te partirò · Andrea Bocelli | Con te partirò · [3419504](https://lrclib.net/api/get/3419504) · 250 | 12 | 36 | 198 | 162/198 | 0 | 127 | 31 righe trasferite |
| Vivo per lei · Andrea Bocelli e Giorgia | Romanza · [7483841](https://lrclib.net/api/get/7483841) · 264 | 19 | 37 | 303 | 303/303 | 0 | 288 | Entrambi gli interpreti confermati |
| Come saprei · Giorgia | Greatest Hits · [5192101](https://lrclib.net/api/get/5192101) · 300 | 18 | 43 | 164 | 164/164 | 0 | 128 | Tutti gli attacchi, nessuna fine |
| Se telefonando · Mina | The Complete Edition - Original Songs (Disc 13) · [7020157](https://lrclib.net/api/get/7020157) · 180 | 0 | 22 | 0 | 0/112 | 0 | 0 | Solo frasi |
| Perdere l’amore · Massimo Ranieri | Perdere l'amore · [2272411](https://lrclib.net/api/get/2272411) · 252 | 16 | 59 | 237 | 233/239 | 0 | 183 | 58 righe trasferite |
| Quando · Pino Daniele | Pino Daniele Videos · [7359011](https://lrclib.net/api/get/7359011) · 213 | 0 | 37 | 0 | 0/227 | 0 | 0 | Solo frasi, pausa esplicita |
| La solitudine · Laura Pausini | I · [7500420](https://lrclib.net/api/get/7500420) · 262 | 20 | 53 | 305 | 284/305 | 0 | 253 | 21 attacchi fuori riga |
| Zitti e buoni · Måneskin | ZITTI E BUONI - Single · [5699681](https://lrclib.net/api/get/5699681) · 195 | 20 | 49 | 353 | 343/354 | 0 | 341 | Un attacco fuori riga, 48 righe trasferite |
| Soldi · Mahmood | The Dome Summer 2019 · [4821281](https://lrclib.net/api/get/4821281) · 195 | 18 | 56 | 331 | 331/331 | 0 | 329 | LRC e YAML iniziano a quasi 2 s di distanza |
| La noia · Angelina Mango | Sanremo 2024 · [6299321](https://lrclib.net/api/get/6299321) · 189 | 9 | 77 | 399 | 273/388 | 0 | 266 | Ripetizioni ambigue, 55 righe trasferite |
| Fly Me to the Moon · Frank Sinatra | Fly Me To The Moon · [7175311](https://lrclib.net/api/get/7175311) · 153 | 19 | 26 | 106 | 24/109 | 0 | 22 | Solo 5 righe trasferite |
| Respect · Aretha Franklin | Forrest Gump, special collector's edition · [7545381](https://lrclib.net/api/get/7545381) · 144 | 0 | 46 | 0 | 0/356 | 0 | 0 | Solo frasi, pausa esplicita |
| Bohemian Rhapsody · Queen | The No.1 DJ Collection, 70's, Volume 6 · [7510479](https://lrclib.net/api/get/7510479) · 355 | 0 | 50 | 0 | 0/372 | 0 | 0 | Solo frasi, 11 marcatori vuoti |
| Billie Jean · Michael Jackson | 80s Various · [7087586](https://lrclib.net/api/get/7087586) · 292 | 16 | 54 | 551 | 138/538 | 0 | 132 | 11 fuori riga, ripetizioni e ordine incerto, 13 righe trasferite |
| Lose Yourself · Eminem | Curtain Call: The Hits (Deluxe Edition) · [4922904](https://lrclib.net/api/get/4922904) · 320 | 0 | 89 | 0 | 0/793 | 0 | 0 | Solo frasi |
| Rolling in the Deep · Adele | ET · [7318725](https://lrclib.net/api/get/7318725) · 228 | 18 | 68 | 541 | 541/541 | 0 | 524 | Tutti gli attacchi, nessuna fine |
| Blinding Lights · The Weeknd | Happy Pop (2023) · [8277104](https://lrclib.net/api/get/8277104) · 200 | 16 | 35 | 259 | 242/259 | 0 | 235 | 33 righe trasferite |
| BIRDS OF A FEATHER · Billie Eilish | HIT ME HARD AND SOFT · [9181702](https://lrclib.net/api/get/9181702) · 210 | 1 | 48 | 298 | 239/289 | 239 | 239 | 298 fini grezze, sovrapposizioni e frammenti |

**Sul testo di prova dei 22 ID** si trasferiscono 4.150 attacchi su 7.033 parole (59,0%). Di questi, 239 hanno una fine esplicita e 3.625 un limite utilizzabile solo in visualizzazione. Si possono quindi evidenziare **3.864 parole su 7.033 (54,9%)**. Restano 286 attacchi senza fine affidabile. In BIRDS OF A FEATHER sono trasferibili 41 righe su 48 e 18 frammenti di nove parole spezzate. Le 18 parti conservano i propri intervalli e non incrementano il conteggio delle parole intere. La misura riguarda questo campione di brani popolari e queste edizioni. Non è una misura di accuratezza musicale o dell'intero catalogo.

## Scelta e salvataggio

Da **Cerca sincronizzazione online** confronta i risultati. La **Versione importata** rimane in testa. Dalla [Sessione 3](karaoke-cataloghi.md) il conteggio della fonte si trova in **Catalogo e marcatori**. L’elenco, l’anteprima e il riepilogo dei tempi salvati usano il tuo testo, incluse le righe senza riscontro. **Parole evidenziabili** conta quante possono accendersi durante il canto, comprese quelle con un limite di visualizzazione ricavato da un marcatore vicino.

| Indicazione | Significato |
| --- | --- |
| Parola per parola | Ogni parola cantabile ha un attacco. Il conteggio distingue quelli senza fine dagli intervalli espliciti. |
| Sincronizzazione per frase | Nessun attacco di parola intera, tutte le righe cantabili hanno inizio e fine. |
| Sincronizzazione parziale | Mancano attacchi di parola o ci sono solo alcuni marcatori di riga o frammenti. |
| Solo testo | Nessun tempo utilizzabile per il testo considerato. |

In anteprima puoi passare da **Lyricsfile** a **Confronta anche i tempi LRC** quando sono presenti entrambi. Ogni trascrizione ha il proprio ritardo di prova. I testi e i riferimenti temporali possono differire anche con lo stesso ID. Controlla la riga accanto al mini player, salta a un verso o sposta il cursore. **Parole e frammenti** mostra i tempi originali, con un trattino per le estremità ignote. Solo **Salva sincronizzazione** o **Sostituisci sincronizzazione** scrive i tempi. La sostituzione scarta le precedenti correzioni. Restano validi il [contratto della fase 2](karaoke-fase2.md) e le [regole della base](karaoke-fase3.md#adattare-una-base).

Il [parser di Echo Music](https://github.com/EchoMusicApp/Echo-Music/blob/main/lyrics/src/main/kotlin/echo/music/iad1tya/lyrics/LyricsUtils.kt) usa nel suo percorso Rich Sync l'attacco seguente e, in coda, la riga successiva o mezzo secondo. In VocalSheet l'anteprima e il canto condividono una regola più prudente. Per un attacco LRCLIB senza fine, non corretto a mano, il limite è l'attacco della parola immediatamente successiva nello stesso verso oppure la fine esplicita della riga per l'ultima parola. Deve distare al massimo 1.500 ms. È una soglia prudenziale, non una durata musicale misurata. Non si attraversano parole mancanti o frammenti intermedi. Non si prende l'attacco del verso successivo. Gli intervalli espliciti validi hanno priorità anche quando più lunghi. Nessun limite derivato viene scritto nel database, nell'LRC o nell'archivio.

## Prove e limiti

- Ho riletto i 22 record reali per ID tramite il backend HTTP isolato con risposte già raccolte, testi del catalogo e toni PCM della durata dichiarata. Salvataggio, lettura e ripristino di un archivio v2 riusciti per 22 su 22, inclusi estremi ignoti, frammenti, pause e indici ambigui. Nessun testo, audio o archivio di prova nel repository.
- In Chromium ho riprodotto le risposte raccolte per Caruso (elenco) e BIRDS OF A FEATHER (ID) con gli stessi toni sintetici. Ho verificato la parola in anteprima e, dopo salvataggio e ricarica senza catalogo, il primo attacco evidenziabile, uno centrale e l'ultimo. Controlli del tempo del media e del DOM, senza giudizio di ascolto umano.
- Le [regressioni Node](../tests/lyricsfile.test.mjs) e il [collaudo Chromium](../tests/browser/karaoke-live.spec.mjs) usano fixture sintetiche. La prova mobile a 360 px include tastiera, confronto LRC, ritardo, annullamento, sostituzione di correzioni, backup e ripristino, salto, pausa e cambio voce/base con mappa verificata.
- `npm test` ha superato 170 prove su 170 e `npm run build` è riuscito. In `npm run test:browser` sono passate 99 prove, comprese tutte le 18 del karaoke e le 7 di ricerca testi. Otto prove opzionali su bundle, MDX e Deezer sono state saltate. Una prova audio ha superato il tempo massimo durante il salvataggio delle note in scaletta. È poi passata in due esecuzioni mirate insieme alla prova Lyricsfile.

Per la sessione 2 vanno distinti attacchi effettivi, limiti di visualizzazione e parole totalmente scoperte. Prima di scegliere soglie musicali serviranno ascolti su registrazioni autorizzate con pause, frasi lente e sillabe prolungate. Le stime, le animazioni e gli altri cataloghi rimangono fuori da questa sessione.
