# VocalSheet · Musixmatch

Estensione locale Manifest V3 per Brave, Chrome ed Edge. Non richiede una build.

Puoi scaricare lo ZIP aggiornato da **Come installare l’estensione → Scarica estensione ZIP** in VocalSheet dopo l’accesso. Estrailo in una cartella stabile e conservala dopo l’installazione. Per aggiornare, scarica nuovamente lo ZIP, sostituisci i file nella stessa cartella e premi **Ricarica** nella gestione estensioni.

1. Apri la gestione estensioni (`brave://extensions`, `chrome://extensions` o `edge://extensions`).
2. Attiva **Modalità sviluppatore**.
3. Seleziona **Carica estensione non pacchettizzata** e scegli questa cartella, quella che contiene `manifest.json`.
4. Ricarica la pagina di VocalSheet, premi **Collega Musixmatch** e accedi nella scheda aperta.
5. Torna a VocalSheet per cercare e aggiungere brani.

Lascia aperta la scheda collegata: verrà usata per ricerca e recupero dei testi. Se compare una verifica o una login, completala manualmente nella scheda e riprova da VocalSheet. La login Google avviene nel normale browser e non viene automatizzata.

Cookie e credenziali rimangono nel browser. L’estensione trasmette soltanto risultati e testo normalizzati alla pagina locale di VocalSheet. **Scollega** interrompe il collegamento senza chiudere la scheda o disconnettere l’account sul sito.

Dopo un aggiornamento dei file premi **Ricarica** nella gestione estensioni e ricarica VocalSheet. Dopo il riavvio del browser o dell’estensione premi di nuovo **Collega Musixmatch** se necessario.

Il codice del ponte funziona sulle pagine HTTP locali `127.0.0.1` e `localhost` con il marcatore dell’app VocalSheet, indipendentemente dalla porta. Il worker accetta messaggi soltanto dal ponte della propria estensione, nel frame principale di una pagina locale. I permessi di lettura delle pagine riguardano esclusivamente `www.musixmatch.com`; non viene richiesto l’accesso ai cookie, a Google o alle altre pagine visitate.
