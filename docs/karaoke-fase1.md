# Sincronizzazioni online · misure del 17 dicembre 2026

Queste misure storiche leggono solo `syncedLyrics` per LRCLIB. La [verifica successiva su 22 brani](karaoke-parole-lrclib.md) include anche le righe e le parole di Lyricsfile, ora disponibili nella ricerca esplicita dei tempi. I campioni sono diversi.

**Fase 1 del [piano karaoke](piano-karaoke.md) conclusa.** Si può passare al salvataggio dei tempi parziali e manuali. Nel campione nessuna risposta fornisce tutte le estremità necessarie per cantare. L'editor dovrà poter partire dal solo testo. Il laboratorio è separato dall'app e non modifica database, media, backup, crediti o provenienze.

## Campione e metodo

27 opere distinte, 13 in italiano e 14 in inglese. Una registrazione live aggiuntiva serve per il confronto fra versioni. Per ogni opera una ricerca per titolo e artista su ciascuna fonte, senza album o durata. In tutto 108 richieste sequenziali ai due servizi dei [connettori](../server/lyrics/index.mjs), con limiti HTTP attivi, senza cookie, chiavi o tentativi alternativi. Nessun testo o audio inviato. Nessuna risposta conservata nel progetto.

I criteri di pertinenza sono titolo e interprete compatibili, ammettendo punteggiatura, accenti e indicazioni dell'opera per l'aria di Caruso. I confronti indipendenti sotto verificano anche le parole dove disponibili. Un riscontro sull'opera lascia aperta l'identità della registrazione. Il campione privilegia materiale liberamente accessibile e comprende sei pezzi dello stesso cantautore. Non stima la copertura della libreria di un cantante né dell'intero mercato.

| Fonte | Ricerche | Opere pertinenti | Elenco vuoto | HTTP 401 | Altri errori | Solo testo¹ | Inizi di riga | Intervalli di riga | Intervalli di parola | Opere esclusive |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| LRCLIB | 27 | 8 | 19 | 0 | 0 | 0 | 8 | 0 | 0 | 8 |
| Better Lyrics | 27 | 0 | 0 | 27 | 0 | 0 | 0 | 0 | 0 | 0 |
| QQ Music | 27 | 0 | 0 | 27 | 0 | 0 | 0 | 0 | 0 | 0 |
| KuGou | 27 | 0 | 0 | 27 | 0 | 0 | 0 | 0 | 0 | 0 |

¹ Opera per cui tutte le versioni hanno solo testo. **Per singola versione** LRCLIB ha restituito 129 candidati con testo, 15 senza tempi e 114 con 5.494 inizi su righe non vuote. Nessun marcatore interno od offset dichiarato. Per 112 dei 114 il confronto normalizzato fra testo del risultato e trascrizione temporizzata copre tutte le righe cantabili. Le due eccezioni sono le versioni 24907515 e 24876838. In 29 candidati c'è almeno un marcatore anche vuoto fuori dalla durata locale calcolata sui file. Un marcatore vuoto oltre la coda non basta per scartare tutto il brano.

**Unione osservata di 8 opere su 27, nessuna aggiunta rispetto a LRCLIB.** I 401 sono richieste di accesso esterno. La disponibilità dietro quel limite resta sconosciuta. Non sono stati osservati 403, 429, 5xx, timeout o risposte illeggibili nei 108 tentativi. Dieci risposte del secondo servizio indicavano il livello `cached`. Nessun ricorso a credenziali. Le [18 anteprime su 36 di dicembre](piano-ricerca-testi.md#prove-reali-tramite-interfaccia) misuravano il testo su un altro campione.

### Utilità per il canto

| Fonte | Pronti | Solo offset | Richiedono almeno interventi locali | Nessun candidato utilizzabile nella ricerca | Incompatibilità audio dimostrata nel campione |
| --- | ---: | ---: | ---: | ---: | --- |
| LRCLIB | 0 | 0 | 8 parziali | 19 elenchi vuoti | Non classificabile per tutte le versioni |
| Better Lyrics | 0 | 0 | 0 osservati | 27 accessi richiesti | Non valutabile |
| QQ Music | 0 | 0 | 0 osservati | 27 accessi richiesti | Non valutabile |
| KuGou | 0 | 0 | 0 osservati | 27 accessi richiesti | Non valutabile |

Il minimo per evidenziare una riga è un intervallo attendibile. Un offset non aggiunge una fine. Gli 8 parziali offrono punti di ascolto ed esigono almeno il completamento delle fini. Nessuna certificazione che basti questo intervento. Nei casi senza candidato si procede a mano. I controlli volutamente errati sono esclusi dalla tabella.

## Materiali e risultati per brano

- [JamendoLyrics EN](https://huggingface.co/datasets/jamendolyrics/jamendolyrics/tree/de188c963fd4539bc769b3feb83582e5a9595e36) e [sottoinsieme IT](https://huggingface.co/datasets/Felipehonorato/pt_it_jamendolyrics/tree/d3a53a2f145abf63351d658c4cbda6453d1c0dfc). Verificati i 26 file già catalogati nelle [prove precedenti](../companion/audio/karaoke-session1-followup.md). Usate le righe dei due `metadata.jsonl` con i titoli sotto e licenza dichiarata CC BY, BY-SA, BY-NC o BY-NC-SA. Verificati dimensione e SHA-256 LFS dei 18 MP3, compresi 13 aggiunti per questa prova. Uso locale di ricerca. I sette inglesi comprendono rock, elettronica, hip-hop, indie, R&B e pop, 347 righe, 2.188 parole annotate e 15 intervalli fra righe superiori a 3 s. Primi attacchi da 8,756 a 32,448 s. Sul rap di Jason Miller 521 parole in circa 193 s. Gli undici italiani includono pop, rap, jazz e musica classica, senza confini pubblicati.
- [Tre registrazioni storiche](../companion/audio/karaoke-session1.md#corpus-effettivamente-acquisito) da Wikimedia Commons, con hash originali ricontrollati. Caruso e Favor sono indicati come pubblico dominio, il coro Musopen come CC0. Per Daisy Bell conta la registrazione naturale. Il montaggio di ottobre con ritornello duplicato è escluso. Per Libiamo la query usa Musopen, un credito della fonte che può non coincidere con il catalogo.
- Sei originali di [Jonathan Coulton](https://www.jonathancoulton.com/faq/) dalle versioni pubbliche del [sito dell'autore](https://www.jonathancoulton.com/store/), raccolte *Thing a Week*, e *Code Monkey* anche da [Best. Concert. Ever.](https://www.jonathancoulton.com/bce/), live 2009. L'autore indica CC BY-NC per il proprio materiale originale. Cinque vecchi link del podcast hanno risposto 404. Usati gli MP3 pubblici del lettore dell'autore. Tre testi di controllo dalla wiki collegata dall'autore, paragrafi delle pagine Lyrics per Code Monkey, Re: Your Brains e Shop Vac. Altre tre letture di riferimento hanno dato 429, senza ripetizioni. Questi accessi al corpus sono separati dalle quattro fonti dell'app.

**19 elenchi vuoti LRCLIB**. I criteri sono riproducibili dai metadati dei corpus. Usare il valore originale di `artist`, incluse maiuscole e segni.

| Gruppo | Titoli senza risultati |
| --- | --- |
| Jamendo EN | Embers · One Way Street · Crowdpleaser · Is It Right? · Bad Side · Vision · Feel (Stripped) |
| Jamendo IT | Brezza di terra · Il Serpente · CyberTufu (feat. Federica) · La luce che ti cambia (feat. Olga Balomenou) · Luci ed Ombre · Per tutta la vita · La Redenzione · Panna Morta · Tamburello · Vorrei |
| Storici | Daisy Bell (Edward M. Favor) · Libiamo ne' lieti calici (Musopen) |

**8 opere trovate su LRCLIB**. La colonna sequenze distingue gli elenchi ordinati di estremità, comprese le righe vuote, a parità di opera. Album o ID diversi possono ripetere gli stessi tempi. Gli ID sono esempi ispezionati, senza selezione automatica. Per il confronto locale si usa il testo indipendente del campione dove presente. Le ultime tre righe hanno solo una verifica interna fra testo e tempi del risultato.

| Opera | Versioni con inizi / totali | Sequenze | ID di prova | Inizi non vuoti | Inizi abbinati / righe locali |
| --- | ---: | ---: | --- | ---: | --- |
| Se Ne Va · Millionaire Blonde | 1/1 | 1 | 30161807 | 42 | 39/43 |
| La donna è mobile · Enrico Caruso | 6/8 | 2 | 31229258 | 28 | 24/29 |
| Code Monkey · Jonathan Coulton | 19/20 | 5 | 332580 | 51 | 47/51 |
| Re: Your Brains · Jonathan Coulton | 19/20 | 4 | 18430992 | 52 | 24/44 |
| Shop Vac · Jonathan Coulton | 15/20 | 4 | 21460810 | 52 | 34/61 |
| Tom Cruise Crazy · Jonathan Coulton | 20/20 | 6 | 18395526 | 46 | 46/46 interni |
| Creepy Doll · Jonathan Coulton | 20/20 | 5 | 18351857 | 55 | 55/55 interni |
| Chiron Beta Prime · Jonathan Coulton | 14/20 | 4 | 18430983 | 31 | 31/31 interni |

**Lavoro manuale.** Per le prime cinque versioni ci sono 228 righe nel testo di riferimento e 168 inizi trasferibili per corrispondenza testuale. Su 456 estremità da segnare, resterebbero almeno 288 inserimenti se tutti i 168 inizi fossero confermati. Occorre comunque riascoltarli. Sul campione inglese con confini precisi non c'è alcun risultato online. Non sono misurati minuti risparmiati, tempo umano di correzione o vantaggio netto. Serve un confronto cronometrato con lo stesso operatore e lo stesso sottoinsieme quando sarà disponibile l'editor.

## Scarti e incompatibilità

**La donna è mobile.** Riferimento indipendente di 29 righe dai [sottotitoli italiani Commons](https://commons.wikimedia.org/wiki/TimedText:La_Donna_E_Mobile_Rigoletto.ogg.it.srt) sulla copia locale di 129,855 s. Ricontrollato l'hash del WAV di ottobre. Sono riferimenti grossolani di riga. Non sono confini fonetici verificati e non c'è prova che le edizioni LRCLIB usino lo stesso master. Gli scarti misurano il trasferimento su questo file. Una sequenza condivisa da cinque ID conta una volta.

| Sequenza LRCLIB | Inizi misurabili | Mediana assoluta | P95 assoluto | Mediana con segno | Mediana / P95 assoluti dopo compensazione |
| --- | ---: | ---: | ---: | ---: | ---: |
| 31229258 e altri quattro ID | 24/29 | 4.002,5 ms | 5.537 ms | +4.002,5 ms | 963,5 / 1.534,5 ms |
| 41772248, indicazione 1908 | 12/29 | 1.025,5 ms | 11.283 ms | +725,5 ms | 462,5 / 12.008,5 ms |

Il [calcolo](../tools/karaoke/alignment.mjs) usa inizio candidato meno riferimento, dopo arrotondamento dei riferimenti al ms. Mediana dei due centrali per numerosità pari, P95 al rango superiore di 0,95 × n. Il residuo sottrae la mediana con segno sulle stesse occorrenze, solo per diagnosi. Gli inizi della prima sequenza sono in ritardo di 2.697, 4.223 e 5.537 ms sul primo, centrale e ultimo abbinamento. La seconda marca la prima riga a 20 ms contro 11.303 ms del riferimento. Un offset unico non basta. I marcatori fuori dalla durata di queste due sequenze sono vuoti. Fini misurabili 0/29 in entrambi i casi. Nessun percentile sulle fini o sulle parole online. Nessun confronto con CTC o Qwen come verità di riferimento.

**Versioni ed errori controllati.** La ricerca aggiuntiva per Code Monkey con album live restituisce 9553120, 57 inizi, 43/51 righe in comune con il testo di controllo. Su 42 righe abbinate sia allo studio sia al live, gli inizi live sono da 19.610 a 43.360 ms più tardi. Undici inizi cantati live superano la durata studio. La sincronizzazione live è incompatibile con un semplice spostamento sulla versione studio. Il confronto deliberato fra tempi di Code Monkey e testo di Caruso dà 0/29. Sul testo di Caruso con una riga aggiunta nella fixture di ottobre restano 24 abbinamenti e le lacune passano da 5 a 6.

## Controlli fuori campione

1. **Cataloghi reali.** Due sonde preliminari su Feel (Stripped), LRCLIB vuoto e TTML 401. Una ricerca aggiuntiva per il live e un ricontrollo da CLI di Se Ne Va con lo stesso ID e 39/43. Senza nuove chiamate, le risposte rimaste in memoria sono state rilette dai parser definitivi. Un primo conteggio diagnostico nullo usava il modulo precedente già caricato nel processo ed è escluso.
2. **Formati reali del secondo servizio.** Tre richieste diagnostiche sul caso pubblico già usato per il [collaudo dei connettori](piano-ricerca-testi.md#verifiche-reali), Bohemian Rhapsody, Queen, A Night at the Opera, 354 s. Solo conteggi strutturali in memoria, nessuna registrazione, riproduzione, conservazione del testo o valutazione musicale. Tre HTTP 200. Queste richieste non incrementano la copertura dei 27 brani.

| Formato | Righe con inizio / intervallo | Frammenti | Parole con intervallo / token | Cautele |
| --- | ---: | ---: | ---: | --- |
| Better Lyrics TTML | 73 / 73 | 441 | 312/380 | Voci sovrapposte, span annidati e frammenti fuori intervallo |
| QQ Music QRC | 62 / 62 | 386 | 381/381 | Offset dichiarato 0, precisione musicale sconosciuta |
| KuGou LRC | 61 / 0 | 0 | 0/375 | Nessun marcatore interno osservato |

3. **Risposte simulate su dati reali.** Per ciascuno dei sette brani EN ricostruite in memoria due fixture dalle annotazioni Jamendo, un paragrafo TTML o una riga QRC per riga e uno span o suffisso per parola, valori arrotondati al ms. Per ciascun formato rientrano esattamente 347/347 intervalli di riga e 2.182/2.188 intervalli di parola. Sei parole di Bad Side si sovrappongono a intervalli precedenti e restano senza tempi utilizzabili. Anche One Way Street presenta sovrapposizioni di riga. È una prova di conversione con confini noti in ingresso. Non misura precisione o disponibilità online.
4. **Chromium con audio reale, silenziato.** Play, pausa, salto al primo, centrale e ultimo punto abbinato, ritardo +240 ms sulle versioni LRCLIB di Se Ne Va, Caruso (41772248), Code Monkey studio e live. Nessuna falsa evidenziazione con soli inizi. Su Crowdpleaser e Feel (Stripped) con le fixture QRC e TTML verificate riga e parola ai tre punti, anche un intermezzo di oltre 3 s su Feel. Controlli sul tempo del media e sul DOM, senza giudizio di ascolto umano. Il [test ripetibile](../tests/browser/karaoke.spec.mjs) usa un tono PCM, fixture TTML, tastiera, 360 px, ritardo +500 ms, intervalli parziali e chiusura del player.

## Contratto sperimentale e decisioni

- Il [percorso Node](../tools/karaoke/timing.mjs) richiede esplicitamente i tempi al momento di costruire il client. Il contratto di [Cerca testo](architecture.md#ricerca-dei-testi) resta invariato. Si usano solo i due client esistenti e i limiti XML, HTTP e del testo. Nessuna cache permanente.
- Il risultato separa `lyrics` e `timing`. Quest'ultimo contiene `origin` (fonte, ID facoltativo e formato), `offsetMs` dichiarato o `null`, `lines` e `issues`. Ogni riga conserva la trascrizione della fonte, `start`, `end` e `fragments`. Le estremità sono ms interi o `null`. I frammenti hanno intervalli di caratteri UTF-16 `[from,to)` sulla riga. Solo una corrispondenza con un intero token latino o numerico riceve anche `word`, indice del token in quella riga. Pause esplicite su marcatori vuoti, altri spazi temporali lasciati scoperti. Nessuna fine ricavata dall'attacco successivo. Nessuna distribuzione uniforme.
- [LRCLIB](https://lrclib.net/docs.txt) resta la prima ricerca. Leggere sempre anche l'LRC disponibile. Per LRC e KuGou usare gli inizi come suggerimenti e conservare eventuali marcatori interni senza inventarne la durata. Le ripetizioni con più inizi si espandono in ordine senza copiare tempi di parola assoluti. L'offset dichiarato resta separato da quello di prova, da verificare prima di applicarlo.
- [TTML](https://docs.betterlyrics.org/docs/response-format) e [QRC](https://docs.betterlyrics.org/docs/qrc-format) meritano un confronto quando accessibili. Profilo TTML con tempi assoluti di paragrafo e span, secondi, ms, orologio e durata esplicita. Scartare sequenze, frame o tick non compresi. Con `br` non copiare il tempo dell'intero paragrafo sulle righe. QRC usa inizio assoluto e durata in ms sulla riga e dopo ciascuna unità. Più sillabe o parole nello stesso frammento restano da verificare. Nessuna selezione automatica. Conservare [limiti e attese condivisi](https://docs.betterlyrics.org/docs/rate-limiting).
- Il [confronto](../tools/karaoke/alignment.mjs) ignora intestazioni fra parentesi quadre, spazi, righe vuote, maiuscole, accenti e punteggiatura. Uniforma gli apostrofi nei token e conserva i numeri. Le chiavi servono soltanto al confronto. Si mappano le coppie obbligate in tutte le sottosequenze comuni massime di righe, riportando indici di riga e caratteri sul testo esatto. Una modifica lessicale o un a capo diverso può lasciare tutta la riga scoperta. Le ripetizioni ambigue richiedono l'editor. Non espandere ritornelli abbreviati. Anche un confronto integrale lascia la registrazione da verificare.
- Il laboratorio limita i tempi a 24 ore, la sorgente a 500.000 unità UTF-16, le righe a 20.000, il testo temporizzato espanso a 200.000 e i frammenti a 30.000. Oltre 2 milioni di coppie di righe diverse da confrontare si rinuncia all'allineamento, preservando il percorso diretto per sequenze uguali. Prima del salvataggio il backend dovrà rivalidare dimensioni, indici e confini Unicode, durata dell'asset, ordine, sovrapposizioni, offset effettivi e dipendenze in transazione. Non fidarsi della corrispondenza fornita dal browser.
- Per la [fase 2](piano-karaoke.md#2-salvataggio-e-recupero) usare riferimenti al testo salvato per occorrenza, estremità ignote, provenienza dei tempi, correzioni, revisioni e hash del testo e dell'audio storico. Non persistere una copia della risposta o i criteri di ricerca. Separare mappe delle basi, `lyricsOrigin`, crediti, associazioni di catalogo e provenienza degli asset. Prevedere l'editor per fini mancanti, versioni diverse, tagli, cori, parole modificate e derive locali. In fase 4 l'AI potrà proporre confini dove mancano, dopo una valutazione indipendente. Nessun motore approvato.

## Ripetere una prova locale

Usare una copia isolata secondo [AGENTS.md](../AGENTS.md), dipendenze npm del lock, nessuna configurazione personale, coppia DB/media temporanea per Vite. Ogni esecuzione del comando interroga una sola fonte. Fonti ammesse `lrclib`, `better-lyrics`, `qq`, `kugou`. Senza file confronta i tempi con il testo restituito. Con un file UTF-8 separato confronta la copia del testo salvato senza inviarla. Non usare dati in bozza. Il riepilogo non stampa i versi.

```powershell
node tools/karaoke/probe.mjs lrclib "Se Ne Va" "MILLIONAIRE BLONDE"
node tools/karaoke/probe.mjs lrclib "Se Ne Va" "MILLIONAIRE BLONDE" C:\prove\testo.txt
```

Per l'anteprima avviare `npm run dev` nella copia isolata, dopo aver verificato la porta 5173. In un secondo terminale della stessa copia passare anche il numero di versione a partire da 1. È una nuova ricerca, quindi verificare i metadati restituiti e rispettare le attese. In Chromium temporaneo scegliere una registrazione autorizzata. Il [lettore](../tools/karaoke/preview.js) usa `AudioPlayer.previewFile`, il tempo dell'elemento e URL locali temporanei. Gli inizi disponibili sono raggiungibili da tastiera. Il ritardo positivo posticipa il testo. Chiudere la finestra scarta la prova.

```powershell
node tools/karaoke/probe.mjs lrclib "Se Ne Va" "MILLIONAIRE BLONDE" C:\prove\testo.txt 1
```

Le [regressioni Node](../tests/karaoke.test.mjs) e il test Chromium sono inclusi in `npm test` e `npm run test:browser`. Non avviano ricerche reali.

## Verifiche della sessione

Node 24.16.0 e npm 11.13.0 in due copie isolate, cataloghi firmati e firme identici al checkout, DB, media e profili temporanei. `npm test` iniziale 145/145, finale 146/146 con il controllo degli scarti. Entrambe le build locali riuscite. Controllo aggiuntivo del confronto per enumerazione di tutte le corrispondenze su 3.844 coppie di sequenze di due simboli, lunghezza da uno a cinque.

Prima prova mirata Chromium superata. Suite completa con 80 successi, 8 esclusioni opzionali e un timeout alla chiusura del dialogo di salvataggio cover. Sui sorgenti finali ripetuti i file cover, karaoke e ricerca testi, 9/9 superati senza modificare il test cover. Rimangono esclusi bundle, MDX reale e anteprima reale Deezer. Ripetuti anche i controlli Chromium sui sei audio del laboratorio senza nuove interrogazioni dei cataloghi.
