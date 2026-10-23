# Collaudo Windows pulito — preparato, NON ESEGUITO

Questo documento è una procedura futura, distinta dalle prove di sviluppo con PATH ripulito. Non certifica installer, firme, licenze o supporto senza prerequisiti. Nessun installer è compilato da `tools/build.py` e nessun compilatore viene installato automaticamente.

**Decisione successiva dell'utente, 23 ottobre 2026:** nessuna VM o identità di firma disponibile; firma e questa parte del collaudo sono escluse dal lavoro richiesto. I casi sottostanti restano NON ESEGUITI e non sono più condizioni per concludere il lavoro locale concordato. Non costituisce approvazione alla distribuzione: licenze e materiali rimangono nel dossier, `releaseReady: false`.

## Preparazione fuori dal checkout

Usare una VM Windows x64 con account standard, snapshot iniziale e nessun Python, FFmpeg, Node o strumento di sviluppo. Annotare versione/build Windows, CPU/RAM, browser e spazio libero. Preparare separatamente il frontend/backend locale di prova con DB/media temporanei: il componente non include l'app Node. Nessun account, cookie, file audio o profilo personale. Usare il tono sintetico del test, mai tracce del corpus musicale.

Conservare fuori dalla VM il bundle verificato, il suo manifest e SHA-256, i report e il candidato rollback verificato. Verificare di nuovo hash e provenienza dei file dopo il trasferimento. La sola presenza del manifest non autentica un download: gli artefatti di sviluppo sono privi di firma.

Prima di scegliere il bundle per un collaudo di rilascio, applicare la [riconciliazione dei binari](../THIRD_PARTY.md#preparazione-della-distribuzione-dopo-il-collaudo-nativo). Il nuovo bundle 0.4.0 usa quattro DLL da input ufficiali Visual Studio espliciti e nessuna DLL ambientale; il bundle storico con 48 DLL dal PATH rimane invariato. Inno Setup 6.7.3 è stato successivamente acquisito e verificato su autorizzazione esplicita, in directory temporanea. Compilazione, installazione e test sul computer di sviluppo sono registrati nel [dossier](../benchmarks/package-release-review-2026-10-23.json); non chiudono nessuna riga della tabella VM seguente.

Per un installer di prova occorrono revisione dei materiali di licenza e disponibilità esplicita di Inno Setup. Su macchina di build, usare `python companion/audio/tools/build-installer.py <bundle> <nuova-directory-esterna> --compiler <ISCC.exe> --compiler-sha256 <hash>`. La versione viene da `component-version.iss` del bundle verificato. Usare un percorso temporaneo corto per evitare MAX_PATH di Inno 6. Conservare log e hash di compilatore, manifest, script e installer; la firma richiede un processo separato, senza cercare credenziali o certificati personali. Non distribuire il pacchetto come approvato finché i punti di `THIRD_PARTY.md` restano aperti.

## Casi da eseguire nella VM

| Caso | Passi e risultato da raccogliere | Stato |
| --- | --- | --- |
| Installazione per utente | Account senza privilegi admin; percorso nel profilo; nessun servizio/autostart, PATH o binding LAN. Controllare file installati e manifest. | NON ESEGUITO |
| Avvio e dipendenze native | Collegamento principale → finestra 0.4.0/protocollo 1, `durable-mdx-v1`, su `127.0.0.1:47831`, senza Python/FFmpeg di sistema. Collegamento laboratorio → `lab`, senza porta HTTP. | NON ESEGUITO |
| Porta occupata / doppia istanza | La seconda istanza mostra errore, non cambia porta e non termina la prima. Chiudere solo i processi del test. | NON ESEGUITO |
| Abbinamento | Chrome ed Edge con profili nuovi; codice/origine esatti; approva/rifiuta/revoca nativi, scadenza e nuovo abbinamento dopo reload. Non bypassare avvisi di sicurezza del browser/Windows; annotarli. | NON ESEGUITO |
| Cache assente e corrotta | Copia temporanea della root; cache assente o byte MDX alterato → `CONSENT`, senza rete o inferenza. Installazione solo con consenso esplicito e catalogo/hash verificati; non alterare l'originale della cache. | NON ESEGUITO |
| Percorso completo offline | Predisporre una copia MDX verificata; disconnettere la rete esterna conservando loopback. Originale sintetico salvato → MDX → anteprima senza autoplay → salvataggio esplicito con sostituzione → backup/restore senza originale o componente → ascolto. Verificare byte/hash, provenienza e originale invariato. | NON ESEGUITO |
| Continuità e DPAPI | Presa in carico, browser chiuso oltre 45 secondi, consegna al backend, riapertura e bozza privata; token assente da manifest/log, delega DPAPI CurrentUser. Verificare che un altro utente Windows non la decifri. | NON ESEGUITO |
| Backend assente e ripresa | Backend fermo dopo presa in carico, risultato completo in attesa; chiusura e nuovo processo del componente, poi backend riavviato: sola consegna, nessuna nuova inferenza. Un calcolo interrotto deve restare interrotto. | NON ESEGUITO |
| Limiti e revoche | Input malformato, oltre 300 secondi, annullamento, logout, revoca amministrativa e nativa, scadenza delega; verificare uscita dei figli e pulizia dei soli temporanei del test. Il lease della scheda non annulla il lavoro accettato. | NON ESEGUITO |
| Versioni e protocollo | Bundle 0.4.0/protocollo 1; componente 0.3.0 senza `durable-mdx-v1` richiede aggiornamento per generare dal brano; upload manuale disponibile. Protocollo diverso rifiutato. Usare fixture dichiarate per versioni inesistenti. | NON ESEGUITO |
| Upgrade | Conservare AppId/percorso, chiudere prima l'istanza; aggiornare un bundle precedente verificato. Ricontrollare manifest, collegamenti e versione; cache e risultati laboratorio conservati, consegne complete 0.4.0 recuperabili solo con DPAPI dell'utente e delega ancora valida, calcoli incompleti interrotti. | NON ESEGUITO |
| Rollback manuale | Chiudere servizio e worker, reinstallare il candidato precedente verificato; rinegoziare capacità. Non assumere che il vecchio bundle offra MDX/browser; verificare cache senza migrazioni automatiche. | NON ESEGUITO |
| Disinstallazione/reinstallazione | Rimuovere programma e collegamenti; cache/risultati privati restano preservati (nessun `UninstallDelete`). Reinstallare e verificare hash/cache. Non cancellare dati personali. | NON ESEGUITO |
| Firme e avvisi | Controllare firma/hash quando sarà disponibile una firma; raccogliere eventuali avvisi SmartScreen senza disabilitare protezioni. Verificare avvisi e sorgenti corrispondenti del pacchetto finale. | NON ESEGUITO |

Per ogni caso registrare PASS/FAIL/NON ESEGUITO, versione/hash dell'artefatto, evidenza e motivo degli eventuali blocchi. Conservare log e screenshot senza segreti, fuori dal checkout. Un caso non eseguito o simulato non diventa PASS; una sessione di sviluppo non chiude questa tabella.
