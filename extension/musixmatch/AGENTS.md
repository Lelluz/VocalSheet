# Istruzioni per l'estensione Musixmatch

Si applicano anche le istruzioni del [file alla radice](../../AGENTS.md). Questa cartella è un'estensione Manifest V3 caricabile direttamente: non richiede bundler, installazione npm separata o pubblicazione su uno store.

## Confini dei moduli

- `manifest.json`: permessi `scripting` e `storage`, host `https://www.musixmatch.com/*`, content script sulle pagine HTTP loopback.
- `bridge.js`: script classico del content script, senza import ESM; verifica frame, origine, marcatore e azione prima di inoltrare al worker.
- `policy.js`: canale, riconoscimento dell'app locale e costruzione/validazione delle destinazioni di ricerca e testo.
- `background.js`: worker ESM, validazione del mittente, associazione schede in `chrome.storage.session`, navigazione e gestione delle richieste in corso.
- `page-data.js`: `readMusixmatchPage()` viene serializzata da `chrome.scripting.executeScript`. Deve restare autosufficiente: nessun riferimento a import, closure o helper esterni alla funzione.

## Contratti da preservare

- Mantieni sincronizzati canale, azioni e risposte con `../../src/musixmatch-client.js`. Il canale è duplicato intenzionalmente fra contesti distinti: cerca tutte le occorrenze prima di cambiarlo.
- Il client e il ponte verificano `event.source` e origine; il ponte richiede il marcatore `vocalsheet-app=local-v1`; il worker verifica ID estensione, frame principale e URL del mittente. Non rimuovere questi controlli per facilitare i test.
- Accetta soltanto destinazioni Musixmatch previste dalla policy. Mantieni il rifiuto di host arbitrari, credenziali negli URL e percorsi ambigui/codificati.
- Il parser restituisce una selezione esplicita di campi, non l'intero `__NEXT_DATA__`. Conserva interruzioni di riga, attribuzione e flag di testo parziale, con gli attuali limiti di dimensione.
- Non aggiungere lettura di cookie, token, password, pagine Google o pagine di autenticazione. Il login resta un'azione dell'utente sul sito.
- Conserva una scheda dedicata per scheda VocalSheet e la protezione contro richieste concorrenti. Non ritentare automaticamente azioni che navigano, né navigare una pagina di login già aperta con `CONNECT`.
- `DISCONNECT` elimina soltanto il collegamento: non chiude schede e non esegue logout. La chiusura di schede deve ripulire le associazioni obsolete.
- Errori di formato, login, restrizione o timeout devono arrivare all'app come errori strutturati con messaggio in italiano; non aggirare i controlli del sito.

## Verifica e ricaricamento

Dalla radice del repository:

```powershell
npm test
npm run build
npm run test:extension
```

Se Chromium manca, esegui prima `npx playwright install chromium`. `tests/extension.test.mjs` copre policy e parser; `tests/browser/extension.spec.mjs` carica l'estensione reale in un profilo temporaneo e simula le pagine remote. Mantieni nei test il controllo che dati di autenticazione non escano verso l'app e che ricerca/testi non passino dal proxy Node.

Per una verifica manuale ricarica l'estensione nella gestione estensioni e poi VocalSheet. L'eventuale login reale viene completato dall'utente: non usare credenziali personali nelle fixture. I test con sito simulato non certificano che il formato di Musixmatch reale sia invariato.
