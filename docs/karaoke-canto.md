# Seguire le parole durante il canto

**17 dicembre 2026 · [Sessione 2](karaoke-sessioni-parole.md)**

Dalla scaletta apri **Karaoke**. Cambia la **Modalità di canto** sopra il testo, anche durante l’ascolto. La scelta vale per tutti i tuoi brani e si conserva al prossimo accesso.

| Modalità | Cosa vedi | Quando usarla |
| --- | --- | --- |
| **Frasi** | Si colora e si sottolinea il verso fra inizio e fine salvati. Un verso con il solo attacco resta raggiungibile. | Per seguire il testo lasciando libera la scansione delle parole. |
| **Parole precise** | Il colore parte solo da attacchi salvati. Segue gli intervalli completi, i frammenti temporizzati e i [limiti prudenti per gli attacchi](karaoke-parole-lrclib.md#scelta-e-salvataggio). Se mancano intervalli interni utilizzabili, resta la frase completa. | Per provare con i marcatori disponibili e individuare lacune. |
| **Parole automatiche** | È la modalità iniziale. Mantiene gli stessi riferimenti e stima localmente gli estremi mancanti quando ha spazio sufficiente. Funziona anche con LRC contenenti solo inizi di riga. | Per esercitarti con testi parzialmente sincronizzati. |

Le parole già cantate mantengono il colore primario del tema. La parola corrente ha un fondo tenue, una sottolineatura e un riempimento progressivo nello stesso colore primario. Le prossime conservano il colore del testo. Sotto il riquadro puoi leggere **Tempi salvati**, **Attacco salvato · fine ricavata**, **Parola stimata** o quale singolo estremo è stimato. Una correzione manuale su una parola completa ha un’indicazione dedicata. La dicitura **Righe complete** riguarda gli estremi dei versi.

Il termine *precise* indica che gli attacchi provengono dai marcatori disponibili. Un marcatore può comunque essere sbagliato o appartenere a un’altra esecuzione. Per controllarlo, ascolta la stessa registrazione e usa [l’editor](karaoke-fase3.md#da-zero-o-da-tempi-parziali). Soltanto l’editor o una sostituzione confermata possono modificare i tempi esistenti.

## Sul palco

- **Schermo intero** ingrandisce il testo e nasconde gli strumenti di preparazione. Se il browser non consente lo schermo intero, resta disponibile la vista ingrandita nella pagina. Il player rimane raggiungibile. Esc o il pulsante di riduzione riportano alla vista normale.
- Quando sono noti almeno due secondi di introduzione o di pausa fra versi consecutivi, compare il conto alla rovescia per il prossimo inizio di riga. Un intervallo si accende all’attacco e si spegne alla fine. Una pausa esplicita, un taglio della base o un tratto senza tempi utilizzabili lasciano la parola inattiva.
- Clicca un verso o usa Tab e Invio per ripartire dall’inizio salvato. **Testo integrale** permette di raggiungere anche versi lontani. Fuori dai controlli, Spazio alterna riproduzione e pausa. Le frecce cambiano brano.
- **Ascolto** anticipa o ritarda il testo di ±2 s per la sessione. In riproduzione si aggiunge la [compensazione del pitch](audio.md#ascolto-in-karaoke). In pausa e durante il salto si legge la posizione del file. Con valori diversi da zero può quindi cambiare il punto evidenziato quando si ferma il player.
- In tutte e tre le modalità la base segue gli stessi tempi della voce. Con un [adattamento verificato](karaoke-fase3.md#adattare-una-base) il colore segue l’inversa della mappa dopo la compensazione e si interrompe nelle lacune. Una base dichiarata incompatibile resta disponibile per il solo ascolto. Il ritardo del documento si applica una sola volta sull’asse della voce. Il cambio di versione non trasforma gli intervalli del documento.
- Con la riduzione del movimento del sistema la parola attiva ha un segno statico e la riga cambia senza scorrimento animato. In modalità a colori forzati distinguono le parole la sottolineatura semplice e quella doppia.

## Come funziona la stima

Il [calcolo](../src/karaoke-words.js) lavora sugli indici UTF-16 e sui token del testo salvato. Non analizza l’audio e non invia richieste. Ogni ritornello mantiene i propri indici e tempi. Le occorrenze senza alcun riferimento, comprese quelle ambigue, restano scoperte.

1. L’[indice](../src/karaoke-session.js) considera fissi gli estremi espliciti, anche isolati, e le correzioni. Un intervallo completo conserva tutta la sua durata. Per un attacco senza fine di LRCLIB, [Unison o Paxsenix](karaoke-cataloghi.md), non corretto a mano, resta possibile il limite della Sessione 1 entro 1.500 ms nella stessa riga. Un frammento completo si colora per la propria durata. Un frammento parziale blocca l’interpolazione attraverso quel testo.
2. Ogni estremo fisso divide il verso in finestre. Se manca la fine della riga, il limite esterno è il primo fra la pausa successiva, il primo riferimento della prossima riga temporizzata e la durata dell’originale compensata per il ritardo. Una pausa con sola fine non autorizza una stima fino a quella fine. Senza due limiti o con meno di 55 ms medi per parola, si rinuncia alla distribuzione.
3. Per approssimare le sillabe si contano i gruppi vocalici, distinguendo gli iati fra vocali forti e le *i* e *u* accentate. In assenza di vocali riconosciute si usa la lunghezza arrotondata per eccesso a gruppi di tre caratteri. Il peso di una parola è 1 più 0,68 per ogni sillaba oltre la prima. Una virgola interna alla finestra riserva 0,35 unità di pausa, un segno forte 0,7. Le durate sono proporzionali ai pesi complessivi, con arrotondamento degli estremi al millisecondo.
4. Per non trascinare il colore durante un possibile intermezzo, se lo spazio supera `1.450 × peso delle parole + 1.000` ms, la stima usa `650 × peso delle parole + 350` ms. Un’ultima parola con la sola fine rimane accostata a quella fine. Una frase delimitata con una sola parola può invece occupare tutto l’intervallo. Queste soglie sono euristiche. Una nota lunga senza fine, una sincope, un’elisione o un silenzio non marcato possono richiedere correzioni.

Gli indicatori `estimatedStart`, `estimatedEnd` e `derived` vivono nella vista. L’anteprima di importazione e i conteggi della [Sessione 1](karaoke-parole-lrclib.md) continuano a mostrare i dati della fonte. Restano invariati documento, revisione dei tempi, mappa, LRC, stampa e PDF. La preferenza opzionale `settings.karaokeMode` passa per `PATCH /settings` con revisione del workspace e viene inclusa nel backup dell’account. I backup precedenti si aprono con la modalità automatica se la chiave manca. Per importare quelli con la nuova preferenza occorre il lettore aggiornato.

## Confronto con Echo Music

Ho esaminato il [componente MetroLyrics](https://github.com/EchoMusicApp/Echo-Music/blob/main/app/src/main/kotlin/com/music/echo/ui/component/MetroLyrics.kt) nel codice pubblico. Echo Music aggiorna la posizione a ogni fotogramma, interpola tra le letture del player e colora progressivamente i caratteri su Canvas. In assenza di parole temporizzate può distanziare uniformemente gli attacchi, con durata della parola limitata fra 220 e 750 ms. Alcuni stili aggiungono movimento dei caratteri, bagliore o sfocatura.

In VocalSheet il [renderer](../src/karaoke-cues.js) legge la frazione dell’intervallo da `audio.currentTime` tramite la [vista](../src/karaoke-view.js). Il gradiente procede sulla larghezza tipografica della parola. La posizione dei caratteri resta fissa. Il passaggio naturale al verso successivo usa una traslazione di 230 ms. La stima tiene conto dei marcatori interni e della punteggiatura. Il confronto riguarda il sorgente di Echo Music, senza una prova affiancata dell’app Android.

## Collaudo e limiti

Le [prove sul modello](../tests/karaoke-words.test.mjs) e le [prove in Chromium](../tests/browser/karaoke-live.spec.mjs) usano dati sintetici, profili temporanei, SQLite e media isolati. La riproduzione è effettiva nell’elemento audio, silenziato. Le verifiche riguardano il comportamento visivo e il tempo del media. Non sono stati ascoltati brani commerciali, interrogati cataloghi o misurati ritardi fisici dell’impianto.

### Esiti delle suite

Su copie isolate, con Node 24.16.0 e il Python di sviluppo già predisposto per le fixture del componente audio, `npm test` ha superato 180 prove su 180 e `npm run build` è riuscito. Il primo tentativo Playwright con il Python di sistema è stato interrotto per l’assenza di `cryptography`.

In `npm run test:browser` sono passate 91 prove, con 8 esclusioni opzionali per bundle, MDX e Deezer reali. Un download di backup audio ha superato il tempo massimo. Dieci prove hanno perso la connessione quando il Vite preesistente ha smesso di rispondere. Sulla stessa porta, con Vite avviato dalla copia isolata, `npm run test:browser -- karaoke tests/browser/audio.spec.mjs:262` ha superato 21 prove su 21, comprese tutte le 11 interrotte o fallite. Le esecuzioni si sovrappongono. Il timeout del backup non si è riprodotto neanche in due ripetizioni separate.

### Misure locali

- In Chromium 156.0.8078.4 ho controllato i fotogrammi durante la riproduzione di un WAV PCM a 8 kHz con note sintetiche. Sull’intervallo di 2.600 ms di «cambiare», il colore a circa 12%, 48% e 84% avanzava dentro le lettere. La posizione verticale è rimasta costante. Ho verificato il passaggio a «colore» e al verso successivo, i due temi e le viste da 320 × 568 a 1366 × 768, incluse 720 × 390, 768 × 1024 e schermo intero.
- Nello stesso intervallo ho campionato il DOM e `currentTime` con un secondo callback per fotogramma. Su 156 campioni, uno al confine mostrava ancora lo stato precedente. Sugli altri 155 lo scarto assoluto fra posizione e percentuale convertita in ms è stato di 16,4 ms in mediana, 25,3 ms al 95° percentile e 29,9 ms al massimo. L’ordine dei callback può incidere per un fotogramma. La misura riguarda l’aggiornamento della pagina, senza una misura dell’uscita audio o del pannello fisico.
- In un WAV di 50 minuti con 1.000 versi ho provato cinque salti avanti e indietro, compresa l’ultima riga e una frase su più righe a 360 px. La parola corrente è rimasta visibile. Dopo aver aperto e richiuso il testo integrale, il campione di 3,6 secondi in ascolto ha dato 217 fotogrammi, intervallo al 95° percentile di 16,7 ms e massimo di 16,8 ms.
- Con Node 24.16.0, su tre passaggi sintetici, l’indice automatico di 2.000 versi ripetuti e 10.000 parole ha richiesto 22–27 ms, poi 29–38 ms per 100.000 consultazioni sparse. Con 20.000 versi e 40.000 parole, 71–95 ms per la costruzione e 67–80 ms per le consultazioni. Sono esclusi rete, convalida e rendering. La costruzione è sincrona e può farsi sentire sui dispositivi meno veloci.
- Una prova su 24.500 combinazioni di testo e durata ha rivelato sovrapposizioni di 1 ms fra stime adiacenti con fine isolata. Ora entrambe arrotondano lo stesso cursore. Ripetendo la prova non ho osservato sovrapposizioni sui 67.690 intervalli prodotti. In altri 3.000 documenti sintetici con correzioni, marcatori parziali e pause ho verificato 25.977 intervalli, conservazione degli estremi disponibili e documento invariato.

## Per la Sessione 3

Confrontare sul [campione di 22 brani](karaoke-parole-lrclib.md) la copertura aggiuntiva degli attacchi salvabili, delle fini esplicite e dei frammenti. Tenere fuori dal numeratore le parole stimate e riportare separatamente i limiti derivati. Conservare il confronto per occorrenza e verificare sulla stessa registrazione autorizzata gli scarti musicali, soprattutto nei ritornelli, nelle pause e nelle note lunghe. Questa sessione lascia invariati i provider.
