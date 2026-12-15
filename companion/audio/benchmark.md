# Evidenze della fase 1 — 22 ottobre 2026

I comandi Playwright sono indicati con il nome attuale `npm run test:browser`, anche nei rapporti JSON. Conteggi, date, scenari ed esiti si riferiscono alle versioni provate allora.

Le nuove prove karaoke del **26 ottobre 2026** sono separate dalla fase MDX
descritta sotto: [resoconto](karaoke-session1.md), [criteri fissati prima delle prove](karaoke-evaluation.md),
[misure di allineamento](benchmarks/karaoke-alignment-2026-10-26.json) e
[mappe/FFmpeg/MDX sintetico](benchmarks/karaoke-controls-2026-10-26.json).
Veri CTC e Qwen CPU su musica pubblica IT/EN e coro, con ripetizioni e controlli
diagnostici; **nessun vincitore, sessione 1 incompleta**. I riferimenti di riga
non costituiscono accuratezza di parola. Il video corto è un prototipo locale,
non una prova del pacchetto; nessuna integrazione o modifica alla scelta MDX.

Il [seguito karaoke del 27 ottobre](karaoke-session1-followup.md) aggiunge brani
moderni completi, riferimenti manuali pubblicati EN, materiale IT da annotare
e controlli negativi per parola. La versione 2 delle metriche evita di usare
parole interne per i confini di riga mancanti. Gli audit con riferimenti restano
separati da un gate operativo; la sessione 1 rimane incompleta e la sessione 2
non è avviata. I report storici sotto non sono riscritti.

Il laboratorio esegue realmente entrambi i candidati. L'utente ha ascoltato lo stesso estratto di 20 secondi e indicato **RoFormer migliore e utilizzabile**. Questa valutazione riguarda quell'estratto; non è una misura su un corpus rappresentativo o la scelta definitiva di un modello distribuibile.

## Macchina e metodo

Windows 11 Pro x64, build 26200; Intel Core i5-1335U, 12 processori logici; RAM fisica 34.025.402.368 byte (circa 31,7 GiB). Grafica Intel Iris Xe, non usata per l'inferenza. Python 3.13.1, Audio Separator 0.47.1; Torch 2.14.1 CPU e ONNX Runtime 1.31.0. Quattro thread Torch, batch RoFormer 1, overlap 2, FP32 senza compilazione o accelerazione. Il codice fissa il dispositivo CPU; non è stato collaudato un pacchetto GPU.

Ogni elaborazione avvia un processo nuovo, verifica sorgente/modello, decodifica con FFmpeg privato, separa e converte in MP3 stereo 44,1 kHz/256 kbit/s. La cache del sistema operativo non viene svuotata: non sono misure di avvio a freddo dell'intera macchina. Il supervisore campiona RSS aggregata dell'albero e spazio temporaneo ogni 100 ms; i picchi tra campioni possono essere superiori. Nessuna misura VRAM o qualità musicale automatica sul file reale.

Le prove RoFormer e parte del corpus si sono sovrapposte alla build PyInstaller e ad altre verifiche. I tempi riportano quanto osservato **sotto quel carico**, non un confronto prestazionale controllato né una promessa sul tempo necessario per altri brani. Servono nuove misure seriali e su brani completi prima di fissare durata massima e requisiti.

## Estratto reale autorizzato

Input: 20 secondi dal secondo 30 del file indicato dall'utente, preparati in WAV PCM stereo; 3.528.270 byte. Nessun input personale è nel repository o nel pacchetto. Originale conservato. Il risultato e il report locale non vengono associati a un brano VocalSheet.

| Candidato | Tempo totale | Caricamento modello | Inferenza | RSS di picco | Temporanei di picco | Uscita |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| MDX Karaoke 2 | 34,2 s | 3,3 s | 19,0 s | 2,09 GiB | 10,71 MiB | 20 s, stereo, 641.193 byte |
| BS RoFormer ViperX 317 | 485,8 s | 3,1 s | 472,9 s | 2,08 GiB | 10,71 MiB | 20 s, stereo, 641.193 byte |

Entrambi hanno superato verifica dell'hash, produzione di un singolo accompagnamento, controllo durata/canali e conversione. La YAML RoFormer denomina l'accompagnamento `other`, distinto da `Instrumental` del candidato MDX: il worker verifica lo stem prima del calcolo. Nessun esito della generazione incrementa la revisione del workspace.

## Corpus sintetico riproducibile

Quattro segnali stereo originali di otto secondi, seed `20261022`: armoniche con formanti e riverbero, coro armonico, accompagnamento più denso e passaggio solo strumentale. Non sono registrazioni di canto umano. I [report completi](benchmarks/cpu-2026-10-22.json) contengono hash e misure, senza percorsi personali.

| Caso | MDX: tempo / RSS | RoFormer: tempo / RSS | SI-SDR strumentale MDX / RoFormer |
| --- | --- | --- | --- |
| Riverbero sintetico | 17,2 s / 2,07 GiB | 138,1 s / 1,52 GiB | −4,68 / 11,49 dB |
| Coro sintetico | 17,7 s / 2,07 GiB | 144,4 s / 1,51 GiB | 10,41 / 11,50 dB |
| Mix denso sintetico | 16,3 s / 2,07 GiB | 234,8 s / 1,52 GiB | 12,18 / 11,63 dB |
| Solo strumenti sintetici | 17,3 s / 2,07 GiB | 226,3 s / 1,51 GiB | 12,31 / 11,65 dB |

Tutti gli otto risultati sono stereo, durano otto secondi e hanno superato i controlli tecnici. Temporanei campionati circa 4,28 MiB per lavoro. Il confronto SI-SDR allinea il risultato decodificato alla base sintetica nota con ricerca entro 2048 campioni e precisione di 16 campioni; in questi casi il ritardo rilevato è 1104 campioni (circa 25 ms, comprensivo del codec). Non misura i residui vocali reali, non garantisce la fase stereo e non sostituisce l'ascolto. Il profilo MP3 senza Xing può aggiungere padding: la durata dichiarata è quella del PCM separato, non la somma dei frame MP3.

## Proseguimento: input completo e report di errore

Il benchmark ora accetta più `--input`, la modalità `--full` e 1–5 ripetizioni seriali, senza ridurre i limiti del worker. Il report atomico distingue completamento, errori e interruzioni; timeout/annullamento conservano i picchi disponibili, senza messaggi o percorsi personali. Test dedicati verificano il mantenimento degli esiti precedenti, gli input invariati, l'assenza di sovrascritture e i codici d'uscita.

Una prova con **inferenza MDX reale** ha elaborato due volte l'intero WAV sintetico di 65 secondi, superando il precedente limite di 60 secondi del solo estratto di benchmark. Tono sinistro a 220 Hz (ampiezza PCM 4000) e destro a 330 Hz (ampiezza 3000), stereo 44,1 kHz PCM 16 bit; un secondo generato con `int(ampiezza * sin(2*pi*frequenza*i/44100))` e ripetuto 65 volte. Input 11.466.044 byte, SHA-256 `662bf9608460ec7ef3564aaf40e496706186d9ba37250f5fc8fe6a77ef504f0b`. Nessun file personale è stato usato per questa nuova prova. Il nome `authorized` nel [report integrale](benchmarks/full-input-smoke-2026-10-22.json) identifica l'input esplicito dello strumento; in questo caso è sintetico.

Entrambe le elaborazioni sono riuscite: uscita di 65 secondi stereo, 2.081.480 byte e stesso SHA-256 `49e31af671712e18503fee1913d85efeb2ae7eb812b00fd3d37e981aa61f2a21`. Tempi osservati 66,4 e 50,0 secondi, RSS campionata circa 2,16 e 2,17 GiB, temporanei circa 34,79 MiB. Una parte della sessione si è sovrapposta alle verifiche Node/Vite: questi tempi **non sono un confronto prestazionale controllato**. La prova dimostra il passaggio dell'input completo e l'uso seriale di processi nuovi, non la qualità su canto umano, le prestazioni RoFormer su tracce complete o l'avvio a cache fredda.

Le verifiche Windows hanno riprodotto una violazione di condivisione durante la cancellazione di `engine.log` dopo annullamento. Il supervisore ora attende tutti i processi del Job Object; la pulizia ritenta per massimo tre secondi solo le violazioni Windows di condivisione/lock (32/33). Un test mantiene realmente aperto un file e lo rilascia in ritardo, verificando pulizia e conservazione dei file estranei; un altro interrompe il supervisore con figli attivi, come avviene su Ctrl+C. Il contatore usato è documentato da [Microsoft](https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-jobobject_basic_accounting_information). Queste sono prove tecniche sulla macchina di sviluppo.

## Download, pacchetto e condizioni aperte

- MDX: 52.786.726 byte di pesi (circa 50,3 MiB).
- RoFormer: 639.333.094 byte fra pesi e YAML (circa 609,7 MiB).
- Bundle cartella Windows: circa 933 MB non compressi, pesi esclusi; interprete, librerie, FFmpeg, due entry point e inventario licenze inclusi. La dimensione esatta di ogni build è nel manifest locale.

Il bundle con runtime incluso ha completato separazioni **reali MDX e RoFormer**, con `PATH` ridotto a Windows/System32 e senza strumenti Python/FFmpeg di sviluppo nel percorso. MDX è provato su un tono stereo di un secondo; RoFormer sul caso sintetico riverberato di otto secondi, con lo stesso SHA-256 del risultato Python (`e949f8f0a81a341d8eec799f39d2dd86d5040b0881c1ce46e71e09fbd95a75f4`). RoFormer nel bundle ha richiesto circa 142 secondi complessivi, 135 di inferenza. Gli hash dei file del pacchetto e la corrispondenza del codice incorporato con il sorgente sono verificati separatamente. Questa prova avviene sulla macchina di sviluppo: **non è un collaudo su Windows pulito** e non dimostra l'assenza di dipendenze di sistema già installate. L'interazione visiva del programma confezionato resta da collaudare separatamente.

Dopo le correzioni di arresto/pulizia è stato ricostruito un bundle di **933.120.302 byte**, pesi esclusi. `check-bundle.py` ha verificato manifest/hash, corrispondenza dei sorgenti incorporati e una nuova separazione MDX reale su tono stereo di un secondo con PATH ripulito. La prova RoFormer nel bundle resta quella precedente; non è stata ripetuta per questa modifica al supervisore.

Nel proseguimento passano **24 test Python**, **59 test Node** e `npm run build`. I **14 test browser** con `npm run test:browser` erano stati eseguiti nella prima implementazione; non sono stati ripetuti per questo intervento limitato al laboratorio Python. I test automatici distinguono fixture dei processi da inferenza reale: catalogo manomesso, destinazioni ostili, cache corrotta, download incompleto/annullato, blocco rete, annullamento/timeout con figli, memoria limitata, log eccessivi, concorrenza, conservazione dei file e pulizia dei propri temporanei. I test Tk usano una finestra nascosta e un worker simulato, senza attestare l'accessibilità visiva o il layout su schermi diversi. I test browser usano server/SQLite/media e profili temporanei; il sito dei testi era simulato, non una prova della disponibilità del sito reale.

In quello stato la condizione di avanzamento della fase 1 **non era superata**: mancavano licenze certe dei pesi, collaudo su Windows pulito, prova d'installazione e tempi su tracce complete con qualità rappresentativa. Il proseguimento sotto aggiunge misure musicali complete MDX e giudizi d'ascolto, senza chiudere automaticamente le altre condizioni. Vedi [THIRD_PARTY.md](THIRD_PARTY.md). Non è promettibile che dieci minuti di audio RoFormer completino entro il timeout sperimentale di trenta minuti su questa CPU. Non sono stati implementati servizio di abbinamento, collegamento browser, salvataggio generato, provenienza nel DB o pannello completo. Nessun catalogo reale di testi o audio è stato usato come prova della separazione.

## Revisione del confezionamento e verifiche ripetute

Il checkout era pulito alla ripresa. L'ambiente Python e il bundle della sessione precedente esistevano ancora. Sono stati rieseguiti con successo i 24 test Python precedenti, poi la suite estesa a **27 test**, i **59 test Node** e `npm run build`. I tre nuovi casi verificano la conservazione degli avvisi `LICENSE`/`LICENCE`/`NOTICE`, la copia byte per byte dell'avviso Python e il rifiuto di un codec confezionato alterato prima dell'esecuzione. Usano fixture, non dimostrano la qualità della separazione. I test browser non sono stati ripetuti: nessuna modifica a UI, estensione o server.

La revisione del bundle ha individuato omissioni reali: tqdm fornisce `LICENCE`, escluso dal filtro precedente, mentre il `LICENSE.txt` di CPython non appartiene a una distribuzione pip. La build ora conserva entrambi e registra in `binary-inventory.json` versione Python, hash/dimensione del codec e output `-version`/`-L` del FFmpeg confezionato. L'avviso Python copiato coincide con quello dell'interprete (SHA-256 `62bec384df47b0328307db41455ff6ea2559e5546b394ac69148561b21703120`). Restano tre distribuzioni senza file di avviso nell'ambiente e i materiali dei binari da revisionare, dettagli in [THIRD_PARTY.md](THIRD_PARTY.md#verifica-upstream-del-22-ottobre-2026).

È stato prodotto un nuovo bundle esterno al repository, con **933.164.799 byte di file inventariati**, esclusi pesi e manifest stesso. Il [nuovo controllo integrale](benchmarks/bundle-notices-2026-10-22.json) ha verificato gli hash del manifest, il confronto dei sorgenti incorporati e una separazione **MDX reale** su tono stereo di un secondo con PATH ripulito: risultato stereo 44,1 kHz, 33.480 byte, SHA-256 `59913b94726fa6156046667b7de01a3e626373336ea74721941eb6b3f71b820a`. Non è una nuova misura musicale, una prova RoFormer o un collaudo su Windows pulito. Nessun motore o peso aggiuntivo è stato scaricato.

L'utente ha rinviato il collaudo su macchina pulita: rimane **non eseguito**, non viene trasformato in una condizione superata. Anche compilazione/installazione dell'installer e interazione visiva del pacchetto restano non verificate; il compilatore Inno Setup e Windows Sandbox non risultano disponibili in questo ambiente. Il bundle cartella non viene presentato come installer collaudato o pacchetto approvato alla distribuzione.

## Primo corpus musicale completo autorizzato

L'utente ha autorizzato esplicitamente gli MP3 della propria cartella Music. Sono stati elaborati **quattro file interi distinti** con MDX, senza estratti o versioni trasposte duplicate, in una directory temporanea esterna al repository. La corrispondenza fra casi e file resta in `input-mapping.private.json` soltanto in quella directory; il [report integrale anonimo](benchmarks/music-full-mdx-2026-10-22.json) contiene hash e misure. Nessun audio musicale è versionato o incluso nel bundle. Gli hash degli originali dopo la prova coincidono con quelli verificati dal worker; anche hash e dimensioni dei risultati sono stati ricontrollati.

Stessa macchina e profilo CPU descritti sopra, un processo nuovo per caso, una sola ripetizione. Durante questa sessione non sono state eseguite altre build o inferenze dall'agente; non si controlla il carico di tutti gli altri programmi. Non è una prova a cache di sistema fredda né una misura della variabilità fra ripetizioni. Le durate sono quelle del PCM decodificato effettivamente elaborato; le stime contenitore MP3 possono differire.

| Caso | Durata completa | Tempo totale | Caricamento / inferenza | RSS di picco | Temporanei di picco |
| --- | ---: | ---: | ---: | ---: | ---: |
| 001 | 251,6 s | 156,7 s | 1,9 / 147,3 s | 2,57 GiB | 98,09 MiB |
| 002 | 227,8 s | 160,0 s | 1,9 / 150,3 s | 2,63 GiB | 88,84 MiB |
| 003 | 290,1 s | 189,7 s | 2,1 / 178,1 s | 2,61 GiB | 117,53 MiB |
| 004 | 241,7 s | 152,5 s | 2,0 / 142,6 s | 2,53 GiB | 98,14 MiB |

Tutti e quattro i risultati hanno superato i controlli tecnici e sono MP3 stereo 44,1 kHz/256 kbit/s, con durata PCM uguale alla sorgente decodificata. Il rapporto tempo/durata è 0,62–0,70 su questi file, non una promessa per ogni brano o per il limite sperimentale di dieci minuti. Due canali in uscita non provano da soli che l'immagine stereo o tutti gli strumenti siano conservati.

**Ascolto dell'utente:**

| Caso | Giudizio ricevuto |
| --- | --- |
| 001 | Accettabile per l'uso attuale; possibile attenuazione delle trombe. |
| 002 | Non accettabile: fruscii fastidiosi nei passaggi in cui era presente la voce. |
| 003 | Abbastanza buono; lieve fruscio in corrispondenza delle parti vocali. |
| 004 | Stesso fruscio, leggermente più evidente; parti strumentali accettabili. |

I quattro casi sono stati ascoltati: tre confermano utilità pratica con compromessi udibili, uno è rifiutato. Prima della successiva decisione dell'utente, questi esiti erano stati considerati insufficienti per avanzare. Il limite osservato è il fruscio nei passaggi vocali, tollerato nei casi 003/004 ma fastidioso nel 002. Non è stata applicata una riduzione del rumore aggiuntiva né attribuita automaticamente la causa al codec o a un parametro specifico.

Il campo `musicalListeningReviewed: false` del report automatico è conservato come generato prima degli ascolti: lo strumento non registra giudizi umani; la valutazione successiva è nella tabella sopra. La copertura sistematica di cori/riverbero, mix denso, passaggi strumentali, residui vocali, allineamento e stereo non è attestata dai soli controlli tecnici. La successiva scelta MDX per il primo rilascio locale accetta questi limiti e non approva la distribuzione.

## RoFormer sulla prima traccia musicale completa

Dopo il completamento delle quattro prove MDX, senza build o inferenze sovrapposte, RoFormer ha ricevuto **lo stesso file completo del caso 001** (251,6 secondi decodificati, hash nell'altro report). Non è stato estratto o troncato l'input. La prova è terminata con **`TIMEOUT` reale dopo 1800,5 secondi**, codice d'uscita 1 e report `failed`; non ha prodotto un MP3. Il [report integrale](benchmarks/music-full-roformer-2026-10-22.json) conserva picchi campionati di **2,59 GiB RSS** e **48,08 MiB di temporanei** anche sul fallimento. Non contiene un tempo d'inferenza completata o un risultato ascoltabile.

Sono stati identificati durante il lavoro quattro processi del worker/figli e ricontrollati dopo il timeout usando PID e istante di creazione: nessuno era ancora attivo. La directory del lavoro era rimossa, non risultavano MP3 parziali nella cartella di output e l'hash dell'originale era invariato. È una verifica di arresto/pulizia con motore **reale**, distinta dai test con processi di fixture e da un collaudo Windows pulito.

Questa traccia di circa quattro minuti **non completa con il profilo CPU RoFormer attuale entro il limite di trenta minuti**. La qualità dell'estratto precedente non permette di promettere il completamento su una canzone intera; non si aumenta automaticamente il timeout e non si avvia un ripiego. MDX è tecnicamente più rapido su questi file; il rifiuto d'ascolto del caso 002 resta un limite qualitativo anche dopo la scelta per il primo rilascio.

**Condizioni dopo le prove, prima della scelta MDX:** eseguite misure reali e ascolti sul primo corpus completo, chiuse le omissioni Python/`LICENCE` nel confezionamento e verificato l'arresto reale su timeout. La qualità era stata considerata insufficiente per avanzare; i diritti specifici dei pesi e i materiali di distribuzione restavano aperti, Windows pulito rinviato e non attestato. Nessun modello ulteriore è stato scaricato e nessuna integrazione frontend delle fasi 2–6 è stata avviata.

## Decisione successiva dell'utente — primo rilascio locale MDX

L'utente sceglie MDX con le opzioni già provate e accetta la qualità variabile come limite del primo rilascio; i risultati negativi e i report sopra restano invariati. Il [piano aggiornato](../../docs/piano-vocal-remover.md#decisione-per-il-primo-rilascio-locale) consente di procedere alle fasi 2–5 senza nuovi confronti o cicli di approvazione d'ascolto. Rifiniture, altri strumenti ed eventuale rework vengono dopo il primo rilascio. Non è addestramento e gli ascolti non modificano i pesi.

Licenze e condizioni del pacchetto restano da completare prima della distribuzione; Windows pulito è rinviato, non superato. Il limite applicativo iniziale pianificato è cinque minuti, mentre il laboratorio attuale conserva i dieci minuti sperimentali. Questo aggiornamento riguarda il piano e le istruzioni: servizio, frontend, persistenza e limiti del worker non sono stati modificati. Eventuali nuovi pesi richiederanno comunque catalogo autenticato, hash e consenso esplicito.

## Collegamento browser — incremento fase 2

Implementato nel checkout locale a partire da `c7b7ab5`, inizialmente pulito, il 22 ottobre 2026. Sorgente componente **0.2.0**, protocollo **1**: identificazione/versione, abbinamento con origine e codice nella finestra Tk, approvazione/rifiuto nativi, scambio bidirezionale di un piccolo file e revoca da finestra o browser. Il [contratto](protocol.md) fissa porta **47831**, origini esatte, token in memoria, scadenze, lease e limiti. I vecchi bundle 0.1.0 non vengono considerati aggiornati o verificati per questo servizio.

Riutilizzato il venv Python **3.13.1** in `%TEMP%/vocalsheet-audio-development`; runtime/cache precedenti presenti, senza reinstallazioni o download di pesi. Nessuna inferenza in questa sessione. Il nuovo servizio non apre SQLite o media, non usa `.env` e non riceve credenziali applicative. Server Vite e backend dei test configurati con DB/media temporanei; profili browser temporanei. Le porte 5173 e 47831 erano libere prima dei rispettivi avvii; nessun processo estraneo è stato fermato. Nessun commit, pubblicazione o aggiornamento del bundle esterno.

| Verifica eseguita | Esito |
| --- | --- |
| `python -m unittest discover -s tests -v` da `companion/audio`, interprete del venv precedente | **38/38**, inclusi HTTP loopback, catalogo/worker simulati, pulizia e veri pulsanti Tk in finestre nascoste |
| `npm test` | **64/64**, inclusi cinque nuovi casi del controller: blocchi, credenziali omesse, risposte fuori limite e risposte tardive dopo revoca/nuovo abbinamento |
| `npm run build` | Riuscita, build locale Vite |
| `npm run test:browser` | **18/18**, inclusi quattro nuovi E2E, flussi audio, DB, A4/PDF, tema ed estensione con sito simulato |
| E2E mirati `companion.spec.mjs`, `VOCALSHEET_TEST_BROWSER=chrome` | **4/4**, Chrome **156.0.8078.47**, headless con profilo temporaneo |
| E2E mirati `companion.spec.mjs`, `VOCALSHEET_TEST_BROWSER=msedge` | **4/4**, Edge **155.0.4283.62**, headless con profilo temporaneo |

La suite completa usa Chromium Playwright **156.0.8078.4**; Chrome ed Edge installati sono avviati senza estensioni, profili personali o flag che disabilitano CORS/sicurezza. I flussi E2E partono dall'origine `http://127.0.0.1:5173`; le altre due origini consentite (`:4173`, `:3000`) sono coperte dai test HTTP del protocollo, non da una seconda esecuzione dell'intera UI su quelle porte.

Lo scambio browser usa un file sintetico da **131.079 byte** in blocchi da **65.536, 65.536 e 7 byte**. Ogni intervallo restituito coincide con il corrispondente originale e il temporaneo è scartato. Verificata l'assenza di cookie, CSRF e referrer nelle richieste del browser al componente. Le schede hanno autorizzazioni autonome; revoca locale riconosciuta dall'heartbeat, revoca browser, rifiuto/annullamento, riapertura delle impostazioni, reload e logout sono verificati. A **390 px**, controllo tastiera con Invio e screenshot del pannello impostazioni senza overflow orizzontale.

L'harness E2E apre la **vera finestra del servizio Tk nascosta** e invoca i suoi pulsanti tramite stdin; non chiama un endpoint HTTP di approvazione e il programma non contiene auto-approvazione. I test Python azionano anch'essi pulsanti reali e verificano l'errore visibile di porta occupata. Le scadenze lunghe usano un clock controllato nei test Python; il riconoscimento della revoca al heartbeat è reale nel browser. La suite combinata ha richiesto di raccogliere sul thread principale i cicli Tk delle finestre distrutte nei test, prima di avviare thread HTTP successivi.

Un sito ostile è fornito dal routing di test e non crea richieste di abbinamento; il servizio rifiuta autonomamente Origin/Host estranei nei test HTTP. Permesso/rete negati e versione incompatibile sono **simulati**. Non è una verifica di un rifiuto reale del permesso Local Network Access: Fetch può confonderlo con servizio non raggiungibile e la UI espone entrambe le possibilità. Queste prove non attestano disponibilità dei cataloghi reali, qualità musicale, HTTPS/cloud, installer, nuove licenze o Windows pulito.

**Prossimo passo concreto:** fase 3, collegare il solo worker MDX/CPU al servizio con un lavoro attivo, limite applicativo cinque minuti/100 MiB e timeout trenta minuti, terminazione e pulizia alla revoca/scadenza. Il laboratorio mantiene ancora dieci minuti; salvataggio generato, provenienza e integrazione completa del pannello Audio restano da implementare nelle fasi successive. Le prove musicali e le condizioni di distribuzione precedenti rimangono invariate.

## Lavori MDX dal browser — incremento fase 3

Implementato il 22 ottobre 2026 nel checkout inizialmente pulito, HEAD `1ae3b3718a30ff492465825884e4ac915a81e6c3`, senza commit. Sorgente **0.3.0**, protocollo **1**, capacità aggiuntiva `mdx-jobs`. Il servizio riusa Runner, isolamento Windows e arresto dell'albero; non duplica il motore HTTP. Nelle impostazioni sono disponibili sorgente MP3/WAV locale, fasi, download verificato a flusso, annullamento e scarto. Limite applicativo cinque minuti/100 MiB, timeout trenta minuti; laboratorio ancora dieci minuti. Nessuna persistenza generata o modifica del pannello Audio.

Riutilizzato il venv Python **3.13.1** precedente, senza reinstallazioni o download. Ogni prova reale copia soltanto i file MDX del catalogo firmato da una cache già verificata in una root temporanea, li ricontrolla e usa backend SQLite/media e profilo browser temporanei. Le porte 5173/47831 erano libere prima degli avvii e rimangono loopback; nessun processo estraneo è stato fermato. Nessun accesso diretto a `.env`, DB/media o profili personali. Nessun bundle/installer aggiornato, pubblicazione o sincronizzazione esterna.

| Verifica eseguita | Esito |
| --- | --- |
| `python -m unittest discover -s tests -v`, da `companion/audio` con il venv precedente | **47/47** |
| `npm test` | **72/72** |
| `npm run build` | Riuscita, build Vite locale |
| `npm run test:browser`, con `VOCALSHEET_AUDIO_TEST_RUNTIME` esplicito | **21/21**, inclusa inferenza MDX sintetica reale |
| Tre E2E fase 3 mirati, Chromium Playwright **156.0.8078.4** | **3/3** |
| Stessi tre E2E mirati, Chrome **156.0.8078.47** | **3/3** |
| Stessi tre E2E mirati, Edge **155.0.4283.62** | **3/3** |

Le regressioni Python usano HTTP e Runner/Job Object reali con worker di fixture: limite 100 MiB, formato/schema, hash integrale e per blocco, ordine, duplicati, sorgente alterata prima del worker, concorrenza globale, isolamento, Range, cache mancante senza rete, spazio insufficiente e scrittura disco fallita. Verificano upload/risultato scaduti, deadline di elaborazione distinta, timeout con clock controllato e timeout breve del Runner, annullamento, revoca, lease e chiusura durante il lavoro. I PID dei figli sono controllati dopo l'arresto, prima di dichiarare la pulizia; il posto resta prenotato fino al ritorno del Runner. Riavvio: eliminati solo temporanei riconosciuti, mantenute directory estranee/attive. Non è stata attesa una nuova inferenza MDX di trenta minuti.

Node verifica SHA-256 incrementale contro `node:crypto` su confini di blocco/padding, trasferimenti limitati, hash del risultato, abort del writable e risposte tardive dopo scarto/logout/nuovo collegamento, inclusi selettore di salvataggio e fallimento tardivo di una vecchia cancellazione. I test browser verificano stato riapribile, tastiera e layout a 390 px, scarto, logout e revoca nativa durante un worker di fixture. La suite di allora comprendeva anche audio, account, A4/PDF, tema e importazione da un sito simulato.

**Inferenza reale:** il [report anonimo](benchmarks/browser-mdx-2026-10-22.json) registra il percorso browser → HTTP → Runner → vero MDX → download Range. Input sintetico originale: tono mono 440 Hz, PCM 8 kHz, **tre secondi**, **48.044 byte**, SHA-256 `22ae55aa1d4ed4fa53c74e9d2bb46e0c11bde76ea743e87a7f175f7b9dc70fbc`. Risultato identico nelle tre esecuzioni registrate: MP3 stereo 44,1 kHz del profilo 256 kbit/s, **97.010 byte**, SHA-256 `c78fb7792bd5963b718d9b2a39b47e2bae63d545fbbc8ec3dee2ad1f4a50782b`. Download in due blocchi da 65.536 e 31.474 byte, hash integrale corretto; durata PCM tre secondi e contenitore letto dal browser **3,030188 s**, con padding del codec. I tempi includono upload e polling e non sono un benchmark a cache fredda o una promessa prestazionale. Le prove vengono eseguite in serie; nessuna build o altra inferenza dell'agente è sovrapposta alle esecuzioni registrate.

Il percorso reale rifiuta un WAV malformato, un WAV troncato e un WAV di **301 secondi**, rispettivamente `FORMAT`, `FORMAT`, `DURATION`, prima dell'inferenza. Nei tre browser viene avviato anche un secondo tono sintetico di dodici secondi: il test osserva la fase `separate` e processi vivi, preme il vero pulsante Tk **Revoca** e verifica assenza di processi figli e file temporanei dopo l'arresto. Queste sono prove di terminazione del motore reale, distinte dai timeout e dai guasti di fixture.

La finestra Tk è reale ma nascosta e azionata dal solo harness stdin. Il selettore File System Access e il writable sono sostituiti da un sink controllato: vengono verificati tutti i byte e il commit/abort logico della copia, **non** la scelta manuale nella finestra di salvataggio Windows. Le risposte di permesso negato/versione incompatibile e i provider esterni restano simulati. Nessuna nuova prova musicale o d'ascolto, HTTPS/cloud, licenza, pacchetto, installer o Windows pulito. I bundle 0.1.0 rimangono quelli precedenti.

**Prossimo passo concreto:** fase 4, leggere l'originale salvato con Range autenticati e implementare il salvataggio generato specifico con controllo della sorgente, revisione, provenienza e backup; poi integrare anteprima e controlli nel pannello Audio. Il componente continua a non aprire DB/media dell'applicazione.

## Persistenza applicativa — incremento fase 4

Implementato nel checkout locale inizialmente pulito, HEAD `e9a78605641516cd1b8bb97a9018179826617cee`, il 22 ottobre 2026, senza commit. Sorgente Python ancora **0.3.0/protocollo 1**; nessuna modifica al motore o al catalogo firmato. Riutilizzati venv Python **3.13.1** e cache MDX verificata, senza installazioni o download. Backend, directory media, copie della cache e profili browser delle prove sono temporanei; nessun intervento su credenziali o dati personali, hosting o distribuzione.

Le impostazioni permettono **Genera dalla traccia salvata → Salva base nel brano**, con conferma se sostituisce una base. Il browser legge l'originale mediante Range autenticati da 64 KiB e mantiene ID/hash, senza passare credenziali al componente. Il risultato raggiunge lo staging applicativo a blocchi, soltanto su azione esplicita. Il commit verifica sorgente e hash dei file, sessione/proprietario, CSRF/Origin, revisione, MP3/profilo/durata, quota e budget del manifest. Provenienza limitata nella migrazione 004 e backup v2, con confronto esplicito dei metadati; importabili i v2 precedenti e JSON v1 senza audio. Il restore della sola base non richiede originale o componente.

Le regressioni Node includono isolamento tra utenti e sessioni dello stesso utente, CSRF/Origin, sorgente cambiata o corrotta, ordine/dimensione/hash dei blocchi, profilo MP3 errato, durata, quota, manifest oltre 100 MiB con BLOB sintetici, rollback SQL, revoca/revisione cambiate durante la validazione, slot/pin/scadenza e confronto della provenienza nel restore. Il controller verifica trasferimenti limitati, rifiuto definitivo distinto da commit incerto, divieto di ripetizione, annullamento durante attese e risposte Range/ETag tardive dopo cambio sessione. Il risultato Python resta distinto e disponibile sui rifiuti entro le proprie scadenze.

Gli E2E nuovi coprono base precedente intatta fino al commit, conferma della sostituzione, tastiera e 390 px, provenienza, ripristino senza originale e ascolto nel normale player. Conflitto e risposta persa **dopo un vero commit applicativo** sono simulati separatamente: risultato temporaneo ancora scaricabile e nessun nuovo commit automatico, avviso/blocco conservati anche riaprendo le impostazioni. Durante le verifiche è stata corretta una corsa del focus iniziale delle modali: il callback non deve sottrarre il focus a un campo già in uso né agire su una modale successiva.

L'inferenza reale usa soltanto il tono sintetico della fase 3, tre secondi PCM mono 8 kHz, SHA-256 `22ae55aa1d4ed4fa53c74e9d2bb46e0c11bde76ea743e87a7f175f7b9dc70fbc`. Il risultato è MP3 di **97.010 byte**, SHA-256 `c78fb7792bd5963b718d9b2a39b47e2bae63d545fbbc8ec3dee2ad1f4a50782b`, trasferito al backend in **65.536 + 31.474 byte**. La durata applicativa dai frame è **3,030204 s**, con padding del codec rispetto ai tre secondi PCM. La prova aggiunge persistenza, backup, restore e ascolto al percorso reale; non è un nuovo benchmark musicale o una misura a cache fredda.

Nessuna nuova prova d'ascolto musicale, approvazione delle licenze, bundle, installer o Windows pulito. Tk è reale ma nascosto e azionato dall'harness; il selettore del download locale resta sostituito da sink di fixture nei test che lo usano. Il servizio continua a non accedere al DB/media dell'applicazione. Il pannello Audio completo e l'anteprima temporanea restano il prossimo passo concreto, fase 5.

| Verifica finale | Esito |
| --- | --- |
| `python -m unittest discover -s tests -v`, dal componente con il venv precedente | **47/47** |
| `npm test` | **85/85** |
| `npm run build` | Riuscita |
| `npm run test:browser`, runtime MDX esplicito | **25/25**, Chromium **156.0.8078.4**, inclusi i due casi con vera inferenza sintetica |
| Quattro E2E fase 4 mirati, `VOCALSHEET_TEST_BROWSER=chrome` | **4/4**, Chrome **156.0.8078.47** |
| Stessi quattro E2E, `VOCALSHEET_TEST_BROWSER=msedge` | **4/4**, Edge **155.0.4283.62** |

Il [report anonimo della persistenza](benchmarks/browser-persistence-2026-10-22.json) conserva versioni, hash, blocchi e provenienza dei tre percorsi reali. Le inferenze sono eseguite in serie, senza build o altre inferenze dell'agente sovrapposte. Le porte 5173/47831 sono controllate libere prima degli avvii e i binding restano `127.0.0.1`; nessun processo estraneo fermato. Le suite precedenti avevano segnalato la corsa del focus descritta sopra; la suite completa finale passa dopo la correzione. Le risposte dei provider e il sito dei testi nei test esistenti sono simulati, senza una nuova verifica della loro disponibilità reale.

## Pannello Audio e anteprima — fase 5

Implementazione nel checkout inizialmente pulito, HEAD `454666cde5ef4f824052afcdec2fdba50c116d57`, senza commit, pubblicazione o nuove dipendenze. Motore e servizio restano **0.3.0/protocollo 1**, MDX/CPU e cache firmata invariati. Riutilizzati Python **3.13.1**, venv e cache precedenti, senza installazioni o download. Le prove copiano soltanto i file MDX verificati in root temporanee; DB, media e profili browser sono temporanei. Vite su `127.0.0.1:5173` è stato identificato come quello del checkout prima del riuso; il servizio di prova usa `127.0.0.1:47831`, controllata fra le esecuzioni. Nessun processo estraneo fermato e nessun accesso a `.env`, DB/media o profili personali.

Il pannello **Audio → Base senza voce** permette collegamento con approvazione Tk, generazione dall'originale salvato, stato riapribile, anteprima, download, scarto e salvataggio con conferma. Rende visibili limiti, qualità variabile e identità del lavoro; il pannello di un altro brano non può adottarlo. Il componente indisponibile/incompatibile lascia utilizzabile l'upload manuale. Il player e il binding delle impostazioni sono riusati; la correzione del focus iniziale delle modali non è stata modificata.

**Memoria e ciclo di vita:** l'anteprima usa l'unico elemento audio con MediaSource MP3 e un solo Range da massimo 64 KiB in lavorazione. La finestra conserva circa venti secondi avanti e dieci indietro, con budget conservativo di 1 MiB di MP3; i test non misurano né limitano la memoria interna del decoder/browser. Il seek riguarda gli intervalli disponibili, e l'anteprima riparte dall'inizio riaprendola. Nessun autoplay o audio integrale in ArrayBuffer, Blob o base64; nessun token nell'object URL. L'hash integrale si verifica solo alla fine della lettura sequenziale, mentre download/persistenza continuano a richiederlo prima della conferma. I test di backpressure usano 150 secondi di byte sintetici con un SourceBuffer simulato; il browser verifica realmente MSE su una fixture MP3 silenziosa da circa 75 secondi, avanzando nella finestra senza aspettare tutta la durata. Non è una misura RSS né una prova di qualità musicale.

Le regressioni coprono chiusura/riapertura del pannello, cambio brano, ascolto salvato/temporaneo nello stesso player, chiusura player, revoca/scadenza osservata, logout, originale rimosso, abort di letture durante salvataggio e byte tardivi. Scarto e invalidazione rilasciano letture, listener e object URL. L'originale cambiato blocca preview/salvataggio, lasciando scaricabile il risultato pronto nel collegamento valido. Conflitti e risposte perse dopo un vero commit conservano il messaggio alla riapertura e non causano nuovi commit automatici. Layout scuro a 390 px, tastiera e assenza di overflow sono verificati nel browser.

**Inferenza reale:** tono sintetico mono 440 Hz, PCM 8 kHz, tre secondi e 48.044 byte, SHA-256 `22ae55aa1d4ed4fa53c74e9d2bb46e0c11bde76ea743e87a7f175f7b9dc70fbc`. MP3 ottenuto: **97.010 byte**, SHA-256 `c78fb7792bd5963b718d9b2a39b47e2bae63d545fbbc8ec3dee2ad1f4a50782b`, stereo 44,1 kHz/256 kbit/s; durata dai frame 3,030204 s. Il percorso aggiunge alla persistenza l'anteprima MediaSource, realmente decodificata e riprodotta, senza autoplay; poi commit a blocchi **65.536 + 31.474**, backup, restore senza originale e ascolto normale. Inferenze seriali, senza build o altri lavori MDX dell'agente sovrapposti: non sono nuovi benchmark prestazionali o ascolti musicali.

Tk è reale ma nascosto e azionato dal solo harness stdin; il selettore file del download resta un sink controllato. Permesso/rete negati, protocollo incompatibile, guasti e provider sono simulati. Nessuna nuova verifica sui cataloghi reali, licenze, installer, firma, bundle o Windows pulito. I vecchi bundle 0.1.0 restano precedenti al servizio aggiornato. Il prossimo passo concreto è la fase 6: confezionamento locale aggiornato e verifiche di distribuzione distinte, senza upload automatici.

| Verifica finale fase 5 | Esito |
| --- | --- |
| `npm test` | **92/92** |
| `npm run build` | Riuscita |
| Python `-m unittest discover -s tests -v` | **47/47** |
| `npm run test:browser`, runtime MDX esplicito | **30/30**, Chromium **156.0.8078.4** |
| Otto E2E mirati in Chrome, incluso percorso MDX reale completo | **8/8**, Chrome **156.0.8078.47** |
| Stessi otto E2E in Edge | **8/8**, Edge **155.0.4283.62** |

Il [report anonimo dell'anteprima](benchmarks/browser-preview-2026-10-22.json) conserva versioni, metadati, hash, blocchi, ripristino e controlli dell'anteprima nei tre browser. Durante le verifiche un primo passaggio ha ricevuto una porta temporanea vietata da Fetch (`bad port`) prima del login del test provider; il nuovo test di upload manuale completava le asserzioni ma attendeva il teardown. Quest'ultimo usa ora provider di fixture e chiude la pagina prima delle rotte/backend. La suite finale completa passa **30/30**, senza modificare porte Vite o del componente, retry di produzione o codice dei provider.

## Confezionamento locale — fase 6

Incremento del 23 ottobre 2026 nel checkout inizialmente pulito, HEAD di partenza `dca68ba384f60511faffc88c97b3208417eccbbf`, esclusivamente in locale e senza distribuzione. Il bundle di sviluppo viene allineato al servizio **0.3.0/protocollo 1**: avvio predefinito della finestra nativa e del servizio, laboratorio separato con `lab`, istruzioni del percorso completo delle fasi 2–5. Nessun cambio di motore, catalogo, profilo o giudizi musicali. Venv Python 3.13.1 e cache MDX precedenti riusati dopo verifica del lock/pip, FFmpeg e catalogo/hash; nessuna installazione o download implicito.

Gli artefatti e i log sono esterni al checkout. Il controllo del bundle verifica manifest, input e sorgenti congelati; cache assente/corrotta deve fallire con `CONSENT`. L'inferenza CLI e il percorso browser opt-in usano soltanto toni sintetici e copie MDX verificate in root temporanee. Il percorso browser del bundle attende approvazione nella vera finestra dell'eseguibile, senza l'harness Tk sorgente o endpoint di test nel programma. Il PATH del processo nativo contiene solo System32; non equivale a una VM senza strumenti di sviluppo.

Materiali di licenza disponibili e metadati sono raccolti con hash; inventari distinti per ambiente pip e binari effettivi, lacune in `license-review.json`. Non sono stati acquisiti nuovi diritti sui pesi, sorgenti corrispondenti FFmpeg o avvisi mancanti upstream. `releaseReady` resta falso. Installer Inno allineato tramite versione generata, senza compilazione, installazione, firma o prove di upgrade/rollback/disinstallazione. Il [collaudo Windows pulito](packaging/windows-clean.md) è una procedura separata con casi **NON ESEGUITI**.

Il primo candidato del bundle non ha superato lo smoke: `PROCESS` dopo lo stato `convert`. L'indagine ha riprodotto con processo reale di fixture la corsa tra lettura dello stato e uscita del worker: il risultato valido poteva essere eliminato perché il supervisore vedeva ancora `convert`. Ora il Runner rilegge lo stato atomico dopo l'uscita, prima di valutarlo, e notifica anche l'ultimo avanzamento. La regressione fallisce sul codice precedente e passa con la correzione; la suite Python completa aggiornata passa **49/49**. Il candidato iniziale resta un artefatto fallito, distinto dal bundle finale ricostruito. Nessun cambio al modello o al protocollo per correggere questa corsa.

**Artefatto finale verificato:** `%TEMP%/vocalsheet-audio-phase6-a881f2baf34e499aae703e46abdda8b3/package-final/dist/VocalSheetAudioProbe`, cartella di sviluppo non firmata, pesi esclusi. **4.812 file / 934.238.390 byte** oltre al manifest (907.849 byte). SHA-256 del manifest: `60c53b2c98dcf6b5d28cd2856da28dd699af64a5705aa4eb2331ee21d64b4991`; eseguibile GUI: `b8db797334d5f510379c7dbcad6a3607a8050ca42d9a10afa442b12eddcea428`. Hash completi e prove nel [report anonimo del pacchetto](benchmarks/package-local-2026-10-23.json). Inventari: 73 distribuzioni nell'ambiente, 325 file nativi, 265 avvisi disponibili e 338 materiali includendo METADATA. Restano senza file di licenza Cython 3.3.0, flatbuffers 25.12.19 e samplerate 0.1.0.

| Verifica finale fase 6 | Esito |
| --- | --- |
| Python `-m unittest discover -s tests -v` | **49/49**, più riesecuzione mirata della regressione dopo stabilizzazione del test |
| `npm test` / `npm run build` | **92/92** / build riuscita |
| `npm run test:browser` senza opt-in | **28 passati, 3 saltati**: due percorsi MDX reali e il percorso del bundle separati |
| Due E2E MDX reali da sorgente, Chromium | **2/2**, inclusi input malformati/troncati e 301 secondi |
| Bundle nativo: percorso completo, Chromium **156.0.8078.4** | **1/1** |
| Stesso bundle, Chrome **156.0.8078.47** | **1/1** |
| Stesso bundle, Edge **155.0.4283.62** | **1/1** |
| `check-bundle.py` sul bundle finale con PATH ripulito | Manifest e sorgenti dei due EXE verificati, MDX reale riuscito, cache assente/corrotta rifiutata con `CONSENT` |
| Installer / firma / Windows pulito / upgrade e rollback | **NON ESEGUITI** |

L'eseguibile GUI viene avviato senza comando, con root/cache e profilo temporanei; l'harness esterno verifica il proprietario del listener e non modifica lo stato del servizio. Origine/codice sono confrontati e approvati nella finestra nativa visibile, poi il test legge l'originale salvato, esegue MDX, decodifica/riproduce l'anteprima MediaSource senza autoplay, salva con conferma, ripristina senza originale e ascolta la base. Tastiera, unico player e layout a 390 px sono controllati. Scarto e logout lasciano zero file in `runs`/`browser-runs`; la chiusura nativa produce uscita zero prima della rimozione dei temporanei dell'harness. Nessun processo estraneo fermato: Vite su 5173 è identificato come questo checkout e riusato; il componente usa soltanto `127.0.0.1:47831`.

Nei tre browser il tono originale di tre secondi ha SHA-256 `22ae55aa1d4ed4fa53c74e9d2bb46e0c11bde76ea743e87a7f175f7b9dc70fbc`. La base è sempre **97.010 byte**, SHA-256 `c78fb7792bd5963b718d9b2a39b47e2bae63d545fbbc8ec3dee2ad1f4a50782b`, salvata in blocchi **65.536 + 31.474**. Lo smoke CLI stereo di un secondo produce 33.480 byte, hash `59913b94726fa6156046667b7de01a3e626373336ea74721941eb6b3f71b820a`. Inferenze seriali, senza build o altre inferenze dell'agente sovrapposte; sono controlli funzionali sintetici, non nuovi benchmark musicali o misure a cache fredda.

Manifest e cache MDX originale sono ricontrollati dopo tutti i collaudi: invariati. Il bundle conserva la documentazione fotografata alla build, precedente a questa relazione conclusiva. Gli avvisi PyInstaller su import opzionali e `tbb12.dll` restano nel log esterno: il percorso MDX verificato usa CPU e `NUMBA_THREADING_LAYER=workqueue`; non viene dedotta la completezza di tutte le dipendenze su una macchina pulita. Permesso/rete negati, protocollo incompatibile, provider audio e sito dei testi restano fixture; nessuna nuova verifica dei servizi reali o dei diritti upstream. **Prossimo passo concreto:** completare il dossier dei diritti MDX e dei sorgenti/avvisi del codec e dei binari, poi compilare un installer di sviluppo con compilatore disponibile esplicitamente e applicare la procedura separata su Windows pulito, senza pubblicazione automatica.

### Seguito: diritti, materiali e provenienza dei binari

Proseguita la fase 6 il 23 ottobre da HEAD `6282850bfb7ebb3cd618f1cad04037e6111f8deb`, checkout inizialmente pulito. Riutilizzati venv, catalogo e cache in `%TEMP%/vocalsheet-audio-development` e il bundle finale sopra, dopo verifica dei 73 pin, `pip check`, firma del catalogo, hash della cache e FFmpeg. Nessuna installazione, nuovo peso, esecuzione su file personali o inferenza. Il [dossier](benchmarks/package-license-review-2026-10-23.json) è una revisione separata dell'artefatto storico, il cui manifest e report precedente restano invariati; non identifica un nuovo bundle eseguibile.

Gli artefatti della revisione sono in `%TEMP%/vocalsheet-audio-phase6-rights-d76a722cb801445989ee2489335d8140`: snapshot delle API pubbliche con hash, sorgente FFmpeg, report `reconciliation.json`, log Python e raccolta isolata `materials-check`. La [revisione delle fonti primarie](THIRD_PARTY.md#seguito-della-revisione-del-23-ottobre-2026) distingue il recupero dei materiali dalla conformità ancora aperta. Il preciso hash MDX non ha una nuova concessione verificata: le due risposte dell'issue restano di partecipanti `NONE`; rami upstream e release sono stati ricontrollati, senza scaricare l'asset.

Dieci materiali upstream sono ora fissati nel checkout con hash e byte originali: tre Cython, LICENSE flatbuffers, LICENSE e contesto DLL samplerate, GPL/avviso FFmpeg e LICENSE/README Gyan. Il raccoglitore li integra offline e solo per la stessa versione pip: nella prova reale separata conserva **270 riferimenti ad avvisi pip e 344 materiali pip**, più i quattro materiali FFmpeg collegati dall'inventario runtime. Le tre assenze nell'ambiente sono ancora registrate; nessuna distribuzione resta priva di un testo dopo i supplementi. Questa misura non certifica tutte le attribuzioni o le librerie incorporate e non aggiorna retroattivamente i 265/338 materiali del vecchio bundle.

Il codec locale coincide per Git blob con l'oggetto imageio pubblico fissato, senza scaricarlo. LICENSE e README del ZIP Gyan sono stati estratti dai soli ultimi **65.536 byte via Range**, senza scaricare gli eseguibili. Dimensione e CRC32 dell'EXE corrispondono, senza dichiarare un confronto crittografico col contenuto eseguibile dello ZIP. Acquisito esplicitamente il solo sorgente FFmpeg del commit Gyan `b08d7969c550a804a59511c7b83f2dd8cc0499b8`: archivio **15.900.622 byte**, SHA-256 `02fa6d9827da3b6786e4df821218cc036db2b4481e7f48267c2dcda695633afc`. Non sono disponibili/verificati nel dossier tutti gli script, patch, sorgenti e avvisi delle librerie statiche: `completeCorrespondingSourceVerified` resta falso.

La riconciliazione offline verifica tutti i **325 file nativi** contro manifest, inventario, TOC e byte delle sorgenti locali; i due EXE contengono gli stessi **6.726 nomi di moduli PYZ** indicati nel TOC. Provenienze: **247** file da distribuzioni, **28** dall'installazione Python, **2** eseguibili generati e **48** DLL da installazioni nel PATH della build (**7 ImageMagick, 41 Windows Performance Toolkit**). I 17 PYD e 64 moduli Cython confermano la sua inclusione. Nessun modulo PYZ o binario autonomo flatbuffers/samplerate osservato; i componenti statici restano fuori da questa prova. I diritti dei 48 DLL non si deducono dalle directory d'origine: sono un punto aperto prima del rilascio. Il PATH ripulito della precedente prova di esecuzione non rende controllati gli input della build.

Alle 48 DLL sono associate anche le risorse versione lette separatamente con `(Get-Item -LiteralPath <file>).VersionInfo`, nello snapshot esterno `ambient-version-resources.json` e nel dossier. Dichiarano Microsoft Corporation: sette `14.42.34433.0`, 39 `10.0.26100.3916` e due `10.0.22000.194`. Questi metadati non attestano firma, autenticità o diritti di ridistribuzione; il comando di riconciliazione non li deduce dal nome della directory.

| Verifica del seguito locale | Esito |
| --- | --- |
| Python `-m unittest discover -s tests -v` nel venv esistente | **51/51**, incluse regressioni per supplementi alterati/versione diversa, sorgenti native alterate, TOC duplicato o incompleto e provenienza ambientale |
| Test mirati `test_build.py` | **6/6** |
| `pip check`, 73 pin, firma catalogo e cache originale MDX | Verificati, nessun download o modifica della cache |
| Manifest e inventario del bundle storico; sorgenti runtime congelati dei due EXE | Verificati; `build.py` è aggiornato soltanto nel checkout, quindi non si dichiara una nuova prova completa `check-bundle.py` sugli input correnti |
| Raccoglitori reali su directory esterna isolata, codec copiato dal bundle verificato | Riusciti; zero testi mancanti dopo i supplementi, `releaseReady: false` |
| Nuova build EXE / inferenza / npm / browser | Non rieseguiti: modificati raccoglitore, audit e documentazione; restano le prove storiche sopra |
| Inno Setup | `ISCC` non trovato nel PATH né nei percorsi standard Program Files (x86), Program Files e LocalAppData/Programs verificati; nessuna acquisizione automatica |
| Installer / firma / upgrade, rollback, disinstallazione / Windows pulito | **NON ESEGUITI** |

La fase 6 rimane aperta. Prossimi punti verificabili: conferma applicabile all'hash MDX; completamento del dossier sorgenti/avvisi FFmpeg; verifica o sostituzione con input controllati dei runtime nativi provenienti dal PATH, senza attribuirne le licenze dal nome; licenza e attribuzioni applicative. Installer soltanto con un compilatore esplicitamente disponibile; collaudo reale nell'ambiente dedicato resta distinto. Nessuna pubblicazione o contatto con autori.

## Continuità e consegna autonoma — fase 5-bis

Implementazione locale del 23 ottobre 2026, partenza pulita da `ec88e958af5773740bf65dcbb162b1fc23306826`. Sorgente **0.4.0/protocollo 1**, capacità `durable-mdx-v1`. Migrazione 005, lavori/deleghe e bozze private nel backend, presa in carico idempotente dopo hash/input completi, supervisore indipendente dalla scheda e recupero nell’account. Il worker MDX/CPU e i suoi budget restano invariati. La causa del singolo episodio segnalato dall’utente passando fra applicazioni **non è stata riprodotta né attribuita con certezza**; il nuovo percorso elimina la dipendenza dal lease dopo l’accettazione.

Venv precedente `%TEMP%/vocalsheet-audio-development/venv`, Python **3.13.1**, 73 versioni confrontate col lock, catalogo/cache MDX e codec privato verificati prima dell’uso. Inferenze soltanto su toni sintetici, copie temporanee della cache firmata e profili/DB/media temporanei; nessun nuovo modello, download, ascolto musicale, provider reale o dato personale. Gli artefatti di prova di questa sessione sono conservati in `%TEMP%/vocalsheet-audio-phase5bis-54390b64d31b495a8e69c8856f85866e`; il [report anonimo nuovo](benchmarks/durable-jobs-2026-10-23.json) contiene versioni, hash e limiti. I report storici del pacchetto e della revisione licenze non sono modificati.

| Verifica | Esito effettivo |
| --- | --- |
| Python `-m unittest discover -s tests -v`, da `companion/audio` | **57/57** |
| `npm test` | **102/102** |
| `npm run build` | Riuscita, solo `dist/` locale |
| `npm run test:browser` con runtime MDX esistente esplicito | **32 passati / 1 saltato** (opt-in bundle storico); successiva prova mirata di recupero processo **1/1** |
| Chromium **156.0.8078.4** | Background/minimizzazione, reload, chiusura completa, consegna, recupero, anteprima e salvataggio/backup: worker di fixture e MDX reale |
| Chrome **156.0.8078.47** | Stessi due percorsi mirati, **2/2** |
| Edge **155.0.4283.62** | Stessi due percorsi mirati, **2/2** |
| Recupero di un risultato completo | Backend HTTP indisponibile, supervisore chiuso e riavviato come nuovo processo, API/storage/SQLite riaperti e backend riavviato: sola consegna, nessuna nuova inferenza |
| Bundle 0.4.0, installer, firma, Windows pulito, upgrade/rollback | **NON ESEGUITI**; nessuna ricostruzione del bundle in questo incremento |

I nuovi test browser usano un vero backend sulla porta fissa **127.0.0.1:3000**, senza inoltro delle API o mock del trasporto nativo. Vite su 5173 è stato identificato come questo checkout e riusato solo per la suite esistente, che inoltra le proprie API a backend temporanei. I nuovi browser vengono aperti con profili dedicati e poi chiusi completamente, riaprendo lo stesso profilo temporaneo per recuperare l’account. Non vengono disabilitate le protezioni o la limitazione dei timer in background: i flag Playwright che la disabilitano sono esclusi. L’approvazione avviene attraverso veri pulsanti Tk azionati dall’harness stdin esterno, senza endpoint privilegiati nel programma.

**Prova di background:** worker di fixture mantenuto in elaborazione per 65 secondi. La finestra del browser temporaneo viene realmente minimizzata tramite Win32 e il processo della finestra Tk viene verificato in primo piano. Per oltre 50 secondi la rete della pagina è disattivata dal contesto di test: questa interruzione è **simulata**, mentre minimizzazione e cambio applicazione sono **osservati su Windows**. Il collegamento scade oltre il vecchio lease di 45 secondi; il lavoro continua. Dopo reload il browser viene chiuso completamente prima del completamento, senza richieste della pagina per almeno altri 20 secondi. Il supervisore consegna e la bozza è recuperata, ascoltata e salvata, poi ripristinata in un altro account temporaneo. Non è una prova che il browser sospenda spontaneamente ogni richiesta per effetto della sola minimizzazione.

**MDX reale:** originale sintetico di dodici secondi, presa in carico osservata, reload e chiusura completa del browser per almeno 50 secondi senza richieste della pagina. Il componente consegna direttamente, senza mantenere il collegamento. Alla riapertura: indicatore fuori dal pannello, ascolto MP3 MediaSource senza autoplay, salvataggio esplicito e backup/ripristino verificati nei tre browser. Gli hash e i metadati anonimi sono nel report. Non sono nuove valutazioni musicali né misure prestazionali o a cache fredda.

**Recupero dopo indisponibilità:** un worker di fixture produce un MP3 completo; il backend reale risponde inizialmente 503 alla consegna. Verificata la copia completa locale, viene chiuso il processo del supervisore e fermato HTTP/SQLite. Il supervisore viene riavviato dalla stessa root temporanea, ancora con backend assente; API, storage e SQLite vengono riaperti da zero nello stesso processo Node del test. Al ritorno del backend compare una sola bozza `ready`, con zero processi worker sul supervisore riavviato e nessuna associazione automatica al brano. Questa è una prova di riavvio del processo Python e dello stato/server Node, non di riavvio del PC o dell’intero processo Node.

Le regressioni Node/Python coprono separatamente: deleghe errate/revocate/scadute, sessione originaria non rinnovata, account disabilitato e altri proprietari; duplicazione del claim/start; risposte perse dopo blocchi/finalizzazione; offset/hash e riavvio del backend con coda non confermata; quote inclusive di base precedente/ricezioni/bozze; quattro risultati e rifiuto del quinto; scadenze e conservazione del file confermato; rollback SQL, sorgente sostituita/brano eliminato; snapshot/restore senza deleghe riattivabili; DPAPI reale e assenza di token in chiaro; revoca durante il Runner, processi figli e cancellazione; rifiuto di destinazioni ostili/redirect; risultato completo ripreso senza inferenza e calcolo incompleto marcato interrotto; logout durante l’ultima scrittura del download e blocco del commit incerto; componente precedente senza capacità persistente. Gli errori del filesystem e le scadenze sono prove controllate, non un disco fisicamente pieno o un’attesa reale di 24 ore. Non sono iniettati crash di alimentazione in ogni singola istruzione.

Durante lo sviluppo sono fallite inizialmente l’identificazione/focalizzazione della finestra del nuovo harness Windows e una suite Python avviata in parallelo al browser sulla stessa porta fissa. Corretto l’harness e rieseguite le suite in serie: nessun cambio automatico di porta, aumento del lease o processo estraneo fermato. I soli processi arrestati forzatamente appartenevano all’harness di test bloccato. Questi fallimenti intermedi non sono inclusi fra gli esiti positivi finali.

Per riprodurre dal checkout, con il venv già preparato, eseguire le suite **in serie**. Dopo `npm run build`:

```powershell
$env:VOCALSHEET_AUDIO_PYTHON = "$env:TEMP/vocalsheet-audio-development/venv/Scripts/python.exe"
$env:VOCALSHEET_AUDIO_TEST_RUNTIME = "$env:TEMP/vocalsheet-audio-development/runtime"
npm run test:browser
$env:VOCALSHEET_TEST_BROWSER = 'chrome' # poi 'msedge', in una seconda esecuzione
npm run test:browser -- audio-jobs.spec.mjs
```

Controllare le porte 3000/47831 prima delle prove; nessun test deve fermare un server altrui. I test reali verificano/copiano una cache esistente e non scaricano nulla. Il bundle storico 0.3.0 rimane effimero; `releaseReady` resta **false** e i blocchi di licenza/distribuzione della fase 6 restano aperti. Per provare il sorgente aggiornato riavviare prima il server Node/Vite (API e migrazione nuove), poi avviare `entry.py --root ... serve` con il venv e la root già documentati; non usare il vecchio EXE come prova della fase 5-bis.

## Bundle 0.4.0 dopo la fase 5-bis

Seguito locale del 23 ottobre da `12379d0343ad1397322477fde684b0816f38eed7`, inizialmente pulito. Durante il lavoro sono comparse modifiche indipendenti allo stile/UI: preservate ed escluse dal commit del confezionamento. Nessun artefatto storico o report precedente viene riscritto. Venv `%TEMP%/vocalsheet-audio-development/venv`, Python 3.13.1, 73 pin, `pip check`, firma/hash MDX e FFmpeg privato verificati; nessun download o nuovo confronto musicale.

La build ora isola anche **gli input**: PATH CPython/System32, profilo e cache PyInstaller temporanei, niente configurazioni ambientali del codec, proxy o PYTHONPATH. `native-inputs.json` confronta byte e TOC della stessa build con RECORD pip e installazione Python; `build-environment.json` registra la policy. Il primo tentativo ripulito si è fermato prima della build perché PyInstaller richiede una home: risolto con un profilo temporaneo dedicato, senza accedere al profilo personale. Non basta il solo PATH ripulito durante l'esecuzione per attestare la provenienza.

I dieci avvisi fissati sono verificati e inclusi offline. Lo snapshot FFmpeg del dossier storico (15.900.622 byte, SHA-256 `02fa6d9827da3b6786e4df821218cc036db2b4481e7f48267c2dcda695633afc`) viene ricontrollato e incluso con `--ffmpeg-source`, dichiarando esplicitamente incompleti sorgenti corrispondenti, script/patch Gyan e librerie statiche. Avvisi disponibili, provenienza tecnica e diritti rimangono tre verifiche distinte. Nessun autore contattato o nuova concessione MDX ottenuta.

Il verificatore richiede 0.4.0/protocollo 1 e `durable-mdx-v1`, confronta il codice congelato di tutti i moduli applicativi nei due EXE con il checkout, compresi `delivery.py`/DPAPI, ed esegue MDX reale sintetico con cache copiata. `audio-jobs.spec.mjs` predispone il vero bundle nel percorso di chiusura completa del browser oltre 45 secondi; `audio-bundle.spec.mjs` aggiunge casi per assenza reale del backend, risultato completo e riavvio, revoche e vecchio eseguibile. Questi casi nativi non sono ancora verificati. Nessuna rotta privilegiata di test o modifica al worker.

Installer, installazione/disinstallazione, upgrade/rollback e Windows pulito restano **NON ESEGUITI**: nessun `ISCC` nei percorsi verificati, nessun compilatore scaricato, nessuna VM pulita disponibile in questa sessione. La [procedura](packaging/windows-clean.md) è aggiornata per deleghe DPAPI, continuità e ripresa della sola consegna. Firme e licenze rimangono aperte; **fase 6 non conclusa, `releaseReady: false`**. I risultati puntuali e gli hash del bundle finale sono riportati nel seguito e nel nuovo report dedicato; le copie dei documenti nel pacchetto fotografano il momento della build.

**Stato al commit:** la build finale è terminata in `%TEMP%/vocalsheet-audio-package-040-8bc8de1764484e509d751f8288d69230/package-final/dist/VocalSheetAudioProbe`. Sono **4.785 file / 948.357.747 byte**, oltre al manifest di 902.974 byte. SHA-256 manifest: `933428e9c93b018105100df49f6b4e8df7d13ca7e00294c92e85446bdba82537`; GUI: `8eaa4ea708c6f48e981d16cddfc35c0e7f6ea9a6a8493f78cc153e2699127163`; console: `c8e7d828f9da8d91b676ff475f9ab2b386abd8b91d4d7549ee1e784d82cfca9d`. Il [nuovo report](benchmarks/package-durable-development-2026-10-23.json) conserva inventari, hash dei log esterni e verifiche, senza riscrivere i tre report storici. Riferimenti ad avvisi pip: **270**, materiali inclusi METADATA: **344**; tre omissioni nell'ambiente compensate dai supplementi verificati, zero distribuzioni prive di testo dopo la raccolta. Non è un'approvazione legale.

| Verifica eseguita | Esito e ambito |
| --- | --- |
| Suite Python dalla cartella `companion/audio` | **59/59**, comprese due nuove regressioni su ambiente isolato e sorgente FFmpeg alterato. Un tentativo dalla radice è fallito per import mancanti; rieseguito dalla cartella corretta. |
| `npm test` / `npm run build` | **102/102** / riuscita; soli artefatti locali. |
| `npm run test:browser`, cache MDX esplicita, nessun opt-in bundle | **33 passati / 4 saltati**; fixture, browser effettivi e MDX reale **dal sorgente**. Sito dei testi simulato. |
| `check-bundle.py` sul bundle finale | Manifest/input e codice congelato dei due EXE verificati; MDX reale CLI riuscito; cache assente/corrotta rifiutata con `CONSENT`, nessun download. Non è una prova di consegna autonoma dell'EXE. |
| Riconciliazione finale | **283** file nativi; **247 pip / 30 CPython / 2 generati / 4 System32**. TOC e byte verificati. |
| Vecchio EXE 0.3.0 | Avviato in root temporanea, ma prova **INTERROTTA, NON SUPERATA**: Computer Use fermato con Esc prima dell'approvazione; l'harness è poi scaduto attendendo la chiusura normale e ha ripulito il proprio processo. |
| EXE 0.4.0: browser chiuso, recupero, ascolto/salvataggio/backup | **NON ESEGUITO**. |
| EXE 0.4.0: backend assente, riavvio, recupero DPAPI e revoche | **NON ESEGUITO**. Il confronto del codice DPAPI congelato e i test del sorgente non sostituiscono questo collaudo. |

**Prossimo passo:** riusare il bundle finale dopo verifica del manifest e degli input correnti; eseguire in serie i due comandi opt-in descritti nel README, con approvazione/chiusura nella vera finestra e dati temporanei. Ripetere anche il caso del vecchio eseguibile. Correggere eventuali errori dell'harness senza introdurre privilegi nel pacchetto; se cambia il sorgente del componente o un input inventariato, produrre un nuovo bundle esterno e verificarlo. I documenti dentro il pacchetto fotografano la build prima di questo resoconto; il report nel checkout è l'evidenza successiva. Le modifiche UI indipendenti sono state nel frattempo committate separatamente come `6a8799f` e restano preservate.

## Collaudo nativo del bundle 0.4.0 — seguito della fase 6

Collaudo locale del 23 ottobre 2026, con riferimento atteso `787f2fa` già antenato di HEAD. All'avvio HEAD era `e7c5f95`, con modifiche indipendenti a `src/main.js`, `src/style.css` e `tests/browser/admin.spec.mjs`; preservate, poi committate indipendentemente come `61300d4` durante questa sessione. Nessun reset, riscrittura del bundle o aggiornamento dei report storici. Il [nuovo report](benchmarks/package-durable-native-2026-10-23.json) conserva esiti e hash dei log esterni in `%TEMP%/vocalsheet-audio-phase6-c00d2cbc1a0d45a69de4519664050fa2`.

Riusato il bundle finale già indicato sopra, senza ricostruzione: **4.785 file / 948.357.747 byte**, manifest `933428e9c93b018105100df49f6b4e8df7d13ca7e00294c92e85446bdba82537`. Prima dell'uso: verifica integrale di file, input di build e codice congelato di entrambi gli EXE, incluse consegna e DPAPI; Python 3.13.1, 73 versioni corrispondenti al lock, `pip check`, catalogo Ed25519, hash MDX e FFmpeg privato. Il vero smoke CLI passa e rifiuta cache assente/corrotta senza consenso. Il primo percorso candidato per il bundle storico conteneva invece 0.1.0: rifiutato senza avviarlo; individuato e verificato integralmente lo storico **0.3.0**, manifest `60c53b2c98dcf6b5d28cd2856da28dd699af64a5705aa4eb2331ee21d64b4991`, in `%TEMP%/vocalsheet-audio-phase6-a881f2baf34e499aae703e46abdda8b3/package-final/dist/VocalSheetAudioProbe`.

Le prove sulla porta **47831** sono eseguite in serie, con cache copiate/verificate, profili Windows/browser e DB/media temporanei; processi del bundle con PATH limitato a System32. Vite su 5173 è stato identificato come questo checkout e riusato solo con inoltro delle API a backend temporanei. Il servizio sorgente preesistente sulla 47831 è stato identificato tramite comando/PID e finestra, verificato inattivo (nessuna richiesta, collegamento o lavoro), poi chiuso normalmente; nessun processo sconosciuto è stato terminato. Il percorso autonomo serve build/backend su **127.0.0.1:3000**, senza inoltro o mock del trasporto nativo. Approvazioni e chiusure sono state azionate nella vera finestra tramite Computer Use, confrontando codice e origine. Nessun endpoint privilegiato, download, nuovo confronto musicale o contatto con autori.

| Collaudo sul vero eseguibile | Esito effettivo |
| --- | --- |
| 0.4.0: presa in carico e chiusura completa del browser | **PASS** con Chromium 156.0.8078.4: tono sintetico di dodici secondi, accettazione backend, reload, browser completamente chiuso per **50,575 secondi**, zero richieste della pagina e consegna autonoma. |
| Recupero, riproduzione, salvataggio e backup/restore | **PASS**: riapertura dello stesso profilo temporaneo senza nuovo abbinamento, indicatore della bozza, anteprima senza autoplay e riproduzione osservata tramite avanzamento del player; nessuna base associata prima del comando esplicito. Base salvata e ripristinata in un secondo account temporaneo con metadati/provenienza identici e validazione degli allegati. Non è un giudizio musicale o una prova di qualità all'ascolto. |
| Backend realmente assente e riavvio del componente | **PASS**: listener 3000 fermo durante MDX, risultato locale completo verificato, delega cifrata di **262 byte** senza token in chiaro nel manifest o nel file cifrato. Chiusura normale e nuovo processo EXE sulla stessa root, ancora senza backend; DPAPI recupera la delega e al ritorno del listener consegna una bozza `ready`, senza associazione automatica. Una inferenza osservata nell'istanza iniziale, **zero** nuove inferenze/processi worker nell'istanza riavviata (campionamento 100 ms). Riavviati processo del componente e listener HTTP, non l'intero processo Node o il PC. |
| Cinque revoche durante il worker MDX reale | **PASS**: tono sintetico di sessanta secondi, fase `separate` e figli presenti prima di ogni azione: **Revoca lavoro** nativa, annullamento backend, revoca amministrativa delle sessioni, disabilitazione e logout. Tutti i lavori diventano `cancelled`, con zero figli, temporanei e risultati in attesa, senza consegna o asset generato. Il solo lease del collegamento è rinnovato prima di ogni nuovo trasferimento; nessun heartbeat durante il worker. |
| Vero eseguibile storico 0.3.0 | **PASS dopo correzione dell'harness**: approvazione nativa, messaggio di aggiornamento, generazione persistente nascosta, zero lavori backend, upload manuale funzionante. Questo nuovo esito non cambia il tentativo storico interrotto con Esc. |

Sorgente sintetica dodici secondi: SHA-256 `e65fcd57d46ab37aaff6e6a78d18bda43e7b8752516d3e1a6caf3eb496ee466e`; risultato **385.402 byte**, 12,042448979591926 secondi, SHA-256 `7d2258b25cfb0c56a4b6db363dfc9d1a925518325947f47725d779c90e077adc`. Stesso hash nel percorso completo e nel recupero DPAPI. Profilo invariato `cpu-fp32-mp3-256k-v1`, modello `bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4`, worker senza rete.

Correzioni circoscritte ai test: il profilo temporaneo dell'harness accetta il riavvio dalla stessa root; il contatore dei worker distingue consegna e nuova inferenza; il vecchio EXE viene riconosciuto dal messaggio di aggiornamento invece di attendere il testo transitorio «Componente collegato» e tentare un clic su un comando nascosto. Il primo nuovo tentativo storico è fallito per questa attesa dell'harness dopo l'approvazione, con chiusura nativa normale; corretto e rieseguito con successo. Il percorso completo registra anche un `TypeError` API durante la chiusura dei trasporti di test, dopo la scrittura dell'evidenza: tutte le asserzioni e l'uscita nativa sono passate. Nessuna modifica al componente confezionato.

Installer, installazione/disinstallazione, upgrade/rollback, firme applicative e Windows pulito: **NON ESEGUITI**. Nessun `ISCC` nel PATH o nei tre percorsi standard documentati, nessun compilatore acquisito; nessuna VM pulita. Non sono ripetuti in questo incremento i collaudi nativi con Chrome/Edge: restano distinti quelli storici dal sorgente. Restano aperti diritti sul preciso hash MDX, sorgenti corrispondenti completi FFmpeg e avvisi/librerie statiche, componenti nativi incorporati, quattro DLL System32, licenza e attribuzioni applicative. **Fase 6 aperta, `releaseReady: false`**, nessun upload o distribuzione.

Verifiche finali: Python **59/59**, `npm test` **113/113**, `npm run build` riuscita. Suite browser pertinenti `companion.spec.mjs audio-jobs.spec.mjs audio-bundle.spec.mjs`, con cache reale esplicita e opt-in bundle disattivati: **19 passati / 4 saltati**, nessun fallimento; i quattro casi nativi saltati in questa esecuzione sono passati separatamente sul vero EXE come sopra. Include MDX reale dal sorgente, fixture di errori/revoche, tastiera/layout stretto, conflitti e commit incerti. Non è una nuova esecuzione della suite di importazione testi o una prova del sito/provider reale.

## Installer MIT e input Microsoft espliciti — seguito del 23 ottobre 2026

Il [nuovo report](benchmarks/package-release-review-2026-10-23.json) riguarda un artefatto distinto, ricostruito da `f2f1578` più le modifiche di confezionamento: codice applicativo MIT su decisione dell'utente, quattro DLL da `VC/Redist/MSVC/14.44.35112` ufficiale, 283 file nativi (247 pip, 30 CPython, 2 generati, 4 Microsoft espliciti), nessuna DLL ambientale. Versione 0.4.0/protocollo 1, capacità `durable-mdx-v1`, profilo MDX/CPU e worker invariati. Manifest SHA-256 `282e7cfbb5d12e1e39f3689c57b70747dc9c4857b8c1d8c5be04bf6669224e69`, 4.787 file e 948.373.812 byte escluso il manifest. Bundle e report precedenti invariati.

Inno Setup 6.7.3 acquisito su autorizzazione esplicita, verificato per dimensione/hash e firma valida Pyrsys, installato portable in directory temporanea. L'installer di sviluppo è **realmente compilato**: `VocalSheetAudio-dev-0.4.0-windows-x64.exe`, 292.225.889 byte, SHA-256 `4a0d6f55f67bfc531a49e1e5a565fc5a7b6470dcdc563a1538b49ead20654830`, non firmato. Prima compilazione fallita per MAX_PATH di Inno 6; copia integra del bundle in directory temporanea corta e seconda compilazione riuscita. Nuovo strumento con compilatore/hash espliciti e controllo preventivo dei percorsi. L'installer include la licenza MIT; dipendenze e modelli conservano le proprie condizioni.

Installazione per utente in directory temporanea sul computer di sviluppo, senza collegamenti richiesti o avvio automatico: verificati i byte di tutti i 4.787 file e la registrazione della versione. Sul vero eseguibile installato passati approvazione nativa, MDX sintetico, browser completamente chiuso **50,66 secondi**, consegna/recupero senza nuovo abbinamento, riproduzione, salvataggio esplicito e backup/restore; passato anche backend realmente assente, risultato completo, nuovo processo, DPAPI e sola consegna con zero nuove inferenze osservate. Primo tentativo di recupero fallito nella chiusura finale, poi ripetuto con uscita regolare. Disinstallazione riuscita: registrazione ed eseguibile rimossi.

La ripetizione delle revoche sul nuovo artefatto **non è superata**: approvazione e clic nativo durante `separate` effettuati; chiusura finale non completata entro il timeout dopo il blocco di Computer Use. Nessun nuovo report completo dei cinque casi; l'eccezione della pulizia può mascherare un precedente errore, quindi non si attribuisce un successo parziale alle altre revoche. Individuato e scartato come evidenza del nuovo artefatto il JSON residuo con manifest del bundle precedente. Il PASS dei cinque casi e della compatibilità 0.3.0 nel report nativo precedente resta riferito esclusivamente al suo artefatto.

Verifiche del codice: Python **67/67**, Node **113/113**, build Vite riuscita; smoke CLI con MDX reale e verifica di manifest/input/sorgenti congelati riuscito, cache assente/corrotta rifiutata senza download. Nessun nuovo confronto musicale, download di pesi o endpoint di approvazione nel pacchetto. L'utente ha escluso firma e collaudo su Windows pulito dal lavoro richiesto: NON ESEGUITI, inclusi upgrade/rollback nella VM. Restano aperte le verifiche di distribuzione nel [dossier licenze](THIRD_PARTY.md#preparazione-della-distribuzione-dopo-il-collaudo-nativo); richiesta FFmpeg inviata, richiesta MDX non inviata per il blocco del controllo browser. `releaseReady: false`, nessuna pubblicazione o distribuzione.

## Finestra unica e installer 0.4.1 — 25 ottobre 2026

Il [report dedicato](benchmarks/package-unified-2026-10-25.json) riguarda un nuovo bundle, con gestione MDX nella finestra principale e capacità opzionale `model-status-v1`. Installer compilato con lo stesso Inno 6.7.3 verificato: **292.253.367 byte**, SHA-256 `5008c3efa69d13bdf13f6954aa6026b0904a3ce98d3cc4d718f40828632124ad`. Manifest del bundle `e8ccb6d8bb3af9190e2bbbd376a6022f98b3baf7ac2e423f67d7d1d711248e04`, 4.787 file e 948.403.065 byte escluso il manifest. Artefatti e report storici restano invariati; il download locale predefinito è aggiornato preservando una copia dell'installer precedente fuori dal checkout.

Python **72/72**, Node **117/117**, ulteriori **21/21** test client dopo l'ultimo adeguamento dei messaggi, build Vite e **2/2** test browser su disponibilità installer, istruzioni MDX, aggiornamento dello stato, tastiera e viewport 390 px. I test Python usano un listener temporaneo esplicito per lasciare aperto il componente personale sulla porta fissa. Verificate nella GUI sorgente conferma/rifiuto del download, navigazione e scorrimento a 480 × 440 px. Download, annullamento e transizione a pronto sono verificati con fixture: nessun nuovo download di pesi nella cache personale.

Il controllo del bundle confronta manifest, input e sorgenti congelati dei due EXE; MDX reale su un tono stereo sintetico di un secondo produce un MP3 valido stereo 44,1 kHz, e cache assente/corrotta falliscono senza rete. Il collaudo è CLI: non ripete il ciclo nativo persistente dal browser, né attesta qualità musicale. L'installer è compilato e verificato, **non eseguito sul programma personale**; upgrade e rimozione effettiva del vecchio collegamento non sono nuovi PASS. Firma, Windows pulito e condizioni di distribuzione mantengono gli ambiti precedenti, `releaseReady: false`.
