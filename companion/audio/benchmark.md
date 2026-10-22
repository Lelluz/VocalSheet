# Evidenze della fase 1 — 22 ottobre 2026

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

Nel proseguimento passano **24 test Python**, **59 test Node** e `npm run build`. I **14 test browser** con `npm run test:extension` erano stati eseguiti nella prima implementazione; non sono stati ripetuti per questo intervento limitato al laboratorio Python. I test automatici distinguono fixture dei processi da inferenza reale: catalogo manomesso, destinazioni ostili, cache corrotta, download incompleto/annullato, blocco rete, annullamento/timeout con figli, memoria limitata, log eccessivi, concorrenza, conservazione dei file e pulizia dei propri temporanei. I test Tk usano una finestra nascosta e un worker simulato, senza attestare l'accessibilità visiva o il layout su schermi diversi. I test browser usano server/SQLite/media e profili temporanei; Musixmatch è simulato, non una prova della disponibilità del sito reale.

La condizione di avanzamento della fase 1 **non è ancora superata**: mancano licenze certe dei pesi, collaudo su Windows pulito, prova d'installazione e tempi su tracce complete con qualità rappresentativa. Vedi [THIRD_PARTY.md](THIRD_PARTY.md). Non è promettibile che dieci minuti di audio RoFormer completino entro il timeout sperimentale di trenta minuti su questa CPU. Non sono stati implementati servizio di abbinamento, collegamento browser, salvataggio generato, provenienza nel DB o pannello completo. Nessun servizio reale Musixmatch/Deezer/YouTube è stato usato come prova della separazione.
