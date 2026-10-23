# Collaudo Windows pulito — preparato, NON ESEGUITO

Questo documento è una procedura futura, distinta dalle prove di sviluppo con PATH ripulito. Non certifica installer, firme, licenze o supporto senza prerequisiti. Nessun installer è compilato da `tools/build.py` e nessun compilatore viene installato automaticamente.

## Preparazione fuori dal checkout

Usare una VM Windows x64 con account standard, snapshot iniziale e nessun Python, FFmpeg, Node o strumento di sviluppo. Annotare versione/build Windows, CPU/RAM, browser e spazio libero. Preparare separatamente il frontend/backend locale di prova con DB/media temporanei: il componente non include l'app Node. Nessun account, cookie, file audio o profilo personale. Usare il tono sintetico del test, mai tracce del corpus musicale.

Conservare fuori dalla VM il bundle verificato, il suo manifest e SHA-256, i report e il candidato rollback verificato. Verificare di nuovo hash e provenienza dei file dopo il trasferimento. La sola presenza del manifest non autentica un download: gli artefatti di sviluppo sono privi di firma.

Prima di scegliere il bundle per un collaudo di rilascio, applicare la [riconciliazione dei binari](../THIRD_PARTY.md#riconciliazione-dei-325-file-nativi): il bundle storico contiene 48 DLL selezionate da installazioni nel PATH di build. Verificarne gli input e i diritti di ridistribuzione oppure ricostruire con input controllati; non considerare questa procedura o il solo avvio con PATH ripulito una soluzione al punto aperto. Nel seguito locale del 23 ottobre `ISCC` non è stato trovato nel PATH o nei percorsi standard controllati: installer non compilato, nessun compilatore acquisito automaticamente.

Per un installer di prova occorrono prima revisione dei materiali di licenza e disponibilità esplicita di Inno Setup. Su macchina di build, usare `ISCC /DBundleDir=... /DOutputDir=... companion/audio/packaging/installer.iss`, con entrambe le directory esterne al checkout. La versione viene da `component-version.iss` del bundle verificato. Registrare versione/hash del compilatore e dell'installer; la firma richiede un processo separato, senza cercare credenziali o certificati personali. Non distribuire il pacchetto come approvato finché i punti di `THIRD_PARTY.md` restano aperti.

## Casi da eseguire nella VM

| Caso | Passi e risultato da raccogliere | Stato |
| --- | --- | --- |
| Installazione per utente | Account senza privilegi admin; percorso nel profilo; nessun servizio/autostart, PATH o binding LAN. Controllare file installati e manifest. | NON ESEGUITO |
| Avvio e dipendenze native | Collegamento principale → finestra 0.3.0/protocollo 1 su `127.0.0.1:47831`, senza Python/FFmpeg di sistema. Collegamento laboratorio → `lab`, senza porta HTTP. | NON ESEGUITO |
| Porta occupata / doppia istanza | La seconda istanza mostra errore, non cambia porta e non termina la prima. Chiudere solo i processi del test. | NON ESEGUITO |
| Abbinamento | Chrome ed Edge con profili nuovi; codice/origine esatti; approva/rifiuta/revoca nativi, scadenza e nuovo abbinamento dopo reload. Non bypassare avvisi di sicurezza del browser/Windows; annotarli. | NON ESEGUITO |
| Cache assente e corrotta | Copia temporanea della root; cache assente o byte MDX alterato → `CONSENT`, senza rete o inferenza. Installazione solo con consenso esplicito e catalogo/hash verificati; non alterare l'originale della cache. | NON ESEGUITO |
| Percorso completo offline | Predisporre una copia MDX verificata; disconnettere la rete esterna conservando loopback. Originale sintetico salvato → MDX → anteprima senza autoplay → salvataggio esplicito con sostituzione → backup/restore senza originale o componente → ascolto. Verificare byte/hash, provenienza e originale invariato. | NON ESEGUITO |
| Limiti e arresto | Input malformato, oltre 300 secondi, annullamento, chiusura e lease; verificare uscita dei figli e pulizia dei soli temporanei del test. | NON ESEGUITO |
| Versioni e protocollo | Bundle 0.3.0/protocollo 1; vecchio servizio protocollo 1 senza `mdx-jobs` offre solo echo; protocollo diverso rifiutato, upload manuale disponibile. Usare fixture dichiarate per versioni inesistenti. | NON ESEGUITO |
| Upgrade | Conservare AppId/percorso, chiudere prima l'istanza; aggiornare un bundle precedente verificato. Ricontrollare manifest, collegamenti e versione; cache verificata e risultati laboratorio conservati, token/lavori browser non recuperati. | NON ESEGUITO |
| Rollback manuale | Chiudere servizio e worker, reinstallare il candidato precedente verificato; rinegoziare capacità. Non assumere che il vecchio bundle offra MDX/browser; verificare cache senza migrazioni automatiche. | NON ESEGUITO |
| Disinstallazione/reinstallazione | Rimuovere programma e collegamenti; cache/risultati privati restano preservati (nessun `UninstallDelete`). Reinstallare e verificare hash/cache. Non cancellare dati personali. | NON ESEGUITO |
| Firme e avvisi | Controllare firma/hash quando sarà disponibile una firma; raccogliere eventuali avvisi SmartScreen senza disabilitare protezioni. Verificare avvisi e sorgenti corrispondenti del pacchetto finale. | NON ESEGUITO |

Per ogni caso registrare PASS/FAIL/NON ESEGUITO, versione/hash dell'artefatto, evidenza e motivo degli eventuali blocchi. Conservare log e screenshot senza segreti, fuori dal checkout. Un caso non eseguito o simulato non diventa PASS; una sessione di sviluppo non chiude questa tabella.
