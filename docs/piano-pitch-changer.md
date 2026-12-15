# Piano per il cambio di tonalità audio lato client

**Stato:** implementazione locale del 23 ottobre 2026, migrazione 006 e SoundTouchJS 2.1.1. Su indicazione successiva dell’utente, la valutazione musicale è rinviata alla prova nell’interfaccia completa e non richiede file musicali forniti all’agente. Le verifiche automatiche usano soltanto segnali sintetici e fixture temporanee; non attestano la qualità musicale. Contratto e risultati in [audio.md](audio.md#cambio-di-tonalità-nel-player), architettura in [architecture.md](architecture.md), scelta del motore in [decisions.md](decisions.md#d19--pitch-a-flusso-e-variazione-per-scaletta).

VocalSheet deve permettere di cambiare la tonalità di tracce con voce e basi durante l'ascolto, mantenendo velocità e durata. La variazione può essere salvata nel database per ciascun brano di una scaletta. A ogni riproduzione il browser applica la variazione all'audio originale, senza generare o salvare file trasposti.

Sviluppo e verifiche restano locali, con server su `127.0.0.1`, database/media e profili browser temporanei per i test. Dati personali, `.env` e vecchio LocalStorage restano esclusi dalle prove.

## Fattibilità nel browser

Web Audio API permette di collegare l'elemento `<audio>` esistente a un grafo di elaborazione; AudioWorklet esegue il trattamento dei campioni sul thread audio. Il browser elabora blocchi durante la riproduzione, senza richiedere la decodifica dell'intero file in un AudioBuffer applicativo. La gestione dei buffer del browser resta distinta da quelli controllati dall'app.

Il solo `playbackRate` regola la velocità e non offre un controllo indipendente della tonalità. Per mantenere il tempo serve un algoritmo di pitch shifting. AudioWorklet richiede un contesto sicuro; l'origine HTTP locale su `127.0.0.1` è considerata attendibile dai browser moderni.

Il primo candidato da valutare è `@soundtouchjs/audio-worklet`: la documentazione descrive collegamento a un elemento audio, pitch in semitoni e aggiornamenti durante la riproduzione. La scelta definitiva richiede verifica della versione effettivamente installabile, licenza, dipendenze, comportamento a flusso e qualità. Il codice applicativo resta JavaScript ESM; eventuali tipi pubblicati dal pacchetto non richiedono una migrazione a TypeScript.

Riferimenti tecnici consultati il 23 ottobre 2026:

- [AudioWorklet su MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet).
- [Collegamento dell'elemento audio a Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/createMediaElementSource).
- [Velocità e conservazione del pitch](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch).
- [Contesti sicuri e indirizzi loopback](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts).
- [Documentazione del candidato SoundTouchJS AudioWorklet](https://github.com/cutterbl/SoundTouchJS/blob/master/packages/audio-worklet/README.md).

Le fonti documentano la fattibilità e le API, non attestano una prova musicale o prestazionale in VocalSheet. Piccoli spostamenti sono il caso d'uso principale; spostamenti ampi possono introdurre artefatti e cambiare il timbro della voce. La conservazione dei formanti non è un requisito del primo incremento. Si tratta di riproduzione di file, senza monitoraggio del microfono.

## Comportamento previsto

| Aspetto | Scelta iniziale |
| --- | --- |
| Unità | Semitoni interi, intervallo da −12 a +12; due semitoni equivalgono a un tono. |
| Originale | `0`, anche quando il dato manca in un workspace precedente. |
| Proprietà del dato | Coppia scaletta–brano dello stesso utente, separata dai metadati del brano. |
| Versioni audio | Una variazione comune a traccia con voce e base del medesimo elemento della scaletta. |
| Ascolto dalla scaletta | Applicazione della variazione salvata prima dell'emissione dell'audio. |
| Ascolto dalla libreria | Partenza a `0`; variazioni temporanee senza salvataggio sul brano. |
| Modifica durante l'ascolto | Applicazione immediata senza ripartire dall'inizio, con breve transizione per limitare i click. |
| Persistenza | Comando esplicito **Salva nella scaletta**; **Salvato** soltanto dopo il commit. |
| File e backup audio | Originali immutabili; nessun asset aggiuntivo per la trasposizione. |

Lo stesso brano può avere, per esempio, `−2` nella scaletta Concerto e `+1` nella scaletta Prove. Traccia e base devono avere la stessa tonalità di partenza per ottenere un risultato coerente con una sola variazione. Non è previsto il riconoscimento automatico della tonalità del file né l'aggiornamento di `song.key`, testi o accordi.

Il contesto di riproduzione deve contenere esplicitamente l'eventuale ID della scaletta, oltre al brano e al ruolo audio. La sola presenza di una scaletta attiva non deve attribuire a essa un ascolto avviato dalla libreria. Cambiare vista o scaletta non può reindirizzare un salvataggio a un'altra associazione.

La variazione temporanea resta associata al contesto del player durante pausa e cambio versione. Al cambio di contesto si carica il valore del nuovo elemento; le prove non salvate non diventano persistenti implicitamente. Eliminazione della scaletta o rimozione del brano da essa invalida il contesto e ferma il relativo ascolto.

## Fase 1 — Prototipo e scelta del motore

Provare il candidato sul player esistente con MP3 e WAV mono/stereo, senza modificare il database. Mantenere velocità a `1` e controllare il pitch nel processore; verificare le impostazioni richieste dalla versione scelta per evitare correzioni sovrapposte del browser.

Verificare:

- Qualità su voce, basi, percussioni e materiale armonico a `0`, ±1, ±2, ±4 e agli estremi ±12.
- Cambio di tonalità durante l'ascolto, avvio con valore già impostato e ritorno all'originale.
- Pausa/ripresa, seek ripetuti, buffering, fine traccia e cambio sorgente: assenza di campioni residui della posizione o traccia precedente.
- CPU, latenza introdotta, interruzioni e memoria durante riproduzioni prolungate, senza crescita continua dei buffer del processore.
- Compatibilità con Chrome, Edge e Brave usati dal progetto; rilevamento delle capacità negli altri browser.

Usare toni sintetici per le misure e file musicali esplicitamente scelti per l'ascolto. Annotare ambiente, versione del motore e risultati delle misure; definire le soglie prestazionali prima di considerare conclusa la fase. Il superamento dei test automatici non sostituisce il giudizio sull'ascolto musicale.

**Criterio di uscita:** elaborazione a flusso stabile, tempo invariato e qualità accettabile per gli spostamenti abituali. Se il candidato non supera la prova, confrontare un altro motore dietro la stessa interfaccia prima di procedere con l'integrazione completa.

## Fase 2 — Integrazione nel player persistente

Estendere [audio-player.js](../src/audio-player.js), isolando il motore in un modulo dedicato, per esempio `src/audio-pitch.js`. Percorso previsto:

```text
Elemento audio → sorgente Web Audio → processore pitch → volume/uscita audio
```

Conservare un solo elemento audio persistente e una sola sorgente Web Audio per quell'elemento. Coordinare il controllo del volume per evitare doppie attenuazioni. Caricare processore e dipendenze dalla build locale tramite Vite, senza CDN o servizi esterni; aggiornare il lockfile con npm se viene aggiunta la dipendenza.

Creare/riprendere l'AudioContext in risposta al comando Riproduci e applicare il pitch prima di rendere udibile la traccia. Gestire inizializzazione asincrona, errori del processore e risposte superate dopo cambio sorgente o logout. Svuotare o ricreare il solo processore quando necessario dopo seek e cambio traccia. A `0` prevedere un percorso originale senza elaborazione, gestendo il passaggio senza duplicazione del segnale.

Conservare Range autenticati, seek dell'elemento audio, comportamento senza autoplay al cambio versione e rilascio delle risorse. Verificare esplicitamente le anteprime Deezer remote per i vincoli CORS: il collegamento permanente dell'elemento a Web Audio non deve rendere silenziose anteprime prima funzionanti. Verificare anche file temporanei e anteprime MDX MediaSource, preservandone finestra, budget e annullamento.

Se il pitch salvato non è applicabile per mancanza di supporto o errore del motore, fermare l'avvio e spiegare il problema. L'ascolto dell'originale può restare una scelta esplicita; non riprodurre silenziosamente una tonalità diversa da quella richiesta e non cancellare il valore salvato.

**Criterio di uscita:** controlli attuali preservati, cambi live funzionanti e nessuna regressione delle sorgenti supportate o delle risorse temporanee.

## Fase 3 — Modello dati, migrazione e API

Aggiungere alla tabella `setlist_items` una colonna `pitch_semitones`, intera, obbligatoria, predefinita a `0`, con controllo dell'intervallo −12…+12. Usare la prossima migrazione SQL numerata disponibile al momento dell'implementazione; mantenere chiavi composte e proprietà derivata dalla sessione.

Nel workspace mantenere `songIds` per l'ordine e aggiungere a ogni scaletta una mappa opzionale `pitchOffsets`, contenente soltanto valori diversi da zero:

```js
{
  id: 'set-concerto',
  name: 'Concerto',
  songIds: ['song-123', 'song-456'],
  pitchOffsets: { 'song-123': -2, 'song-456': 1 }
}
```

In [model.js](../src/model.js) validare interi, intervallo e appartenenza degli ID alla scaletta; assenza della mappa o di un valore equivale a `0`. Rifiutare dati malformati in API e restore. La normalizzazione di dati validi rende canonici gli zeri senza mascherare errori di validazione.

Aggiornare [db.mjs](../server/db.mjs) per leggere e scrivere questi valori. Attualmente `saveSetlist()` cancella e reinserisce tutti gli elementi: va modificato affinché riordino, rinomina e modifica dei dettagli conservino le variazioni. Usare elenchi espliciti delle colonne SQL negli inserimenti coinvolti.

Prevedere una mutazione specifica:

```http
PATCH /api/setlists/:setlistId/items/:songId
Content-Type: application/json
If-Match: <revisione corrente>

{ "pitchSemitones": -2 }
```

L'handler in [app-api.mjs](../server/app-api.mjs) verifica sessione, origine, CSRF, proprietà, esistenza dell'associazione e revisione nella transazione. Aggiornare [api-client.js](../src/api-client.js) e WorkspaceSaver con operazioni serializzate, mantenendo stato confermato e gestione dei successi parziali. Il riordino conserva i valori degli elementi rimasti; nuovi elementi partono a `0`; creazione e duplicazione accettano e conservano la mappa validata.

La rimozione dalla scaletta elimina il relativo valore; riaggiungere il brano parte a `0`. Duplicare la scaletta copia le variazioni, poi le due copie restano indipendenti. Sostituzione degli audio e sostituzione del testo conservano le variazioni della scaletta, che restano relative agli audio disponibili.

**Criterio di uscita:** persistenza indipendente per scaletta e proprietario, senza perdita durante le operazioni già presenti e senza riscritture dell'intero workspace.

## Fase 4 — Controlli e coordinamento dell'interfaccia

Rework richiesto dopo la prima implementazione: nella barra del player, accanto alla versione a icone, controllo compatto con etichetta **PITCH**, pulsanti `−` e `+` e numero centrale; il numero ripristina l’originale. Nessuna riga aggiuntiva per il pitch. **Salva nella scaletta** vive nel pannello dei metadati del brano nella scaletta, aperto dall’icona dedicata sulla card o da PITCH nel player. Nel pannello mostrare destinazione, valore confermato e salvataggio pendente; la prova nel player resta transitoria fino alla conferma. Audio del brano resta nel menu Opzioni della scaletta sotto Modifica brano, e direttamente nelle card della libreria.

In [main.js](../src/main.js) passare il contesto dai diversi punti di avvio, compreso il pannello Audio. Usare convenzioni di azioni, persistenza e icone già presenti. Integrare il contesto nell'aggiornamento del player: un render o una selezione conservata non deve sovrascrivere la prova temporanea né lasciare applicata la variazione di una scaletta diversa.

Un conflitto mantiene input e variazione provata, senza indicare il salvataggio come riuscito. Conservare la coda e i flussi di recupero esistenti. Logout, scadenza sessione e chiusura del player rilasciano stato audio e dati transitori.

Garantire etichette accessibili, uso da tastiera, focus, layout ristretto e spazio riservato sul palco. Player e nuovi controlli restano esclusi da foglio A4, stampa e PDF.

**Criterio di uscita:** modifica immediata e salvataggio esplicito nella corretta associazione, accessibili anche su schermo ristretto.

## Fase 5 — Backup e documentazione

Includere `pitchOffsets` nel workspace del backup `.vsb` versione 2, nel restore e nella copia di emergenza. Nessun nuovo allegato audio viene prodotto. Conservare l'importazione dei backup v2 precedenti e dei JSON v1 senza audio, assegnando variazione `0` quando il campo manca.

Verificare tutti i passaggi di validazione, copia e ricostruzione delle scalette. Prima di confermare il contratto opzionale v2, controllare il comportamento dei lettori precedenti: potrebbero ignorare il campo e perderlo durante il ripristino. Documentare la necessità dell'app aggiornata per preservare le variazioni; se occorre impedire ripristini con perdita silenziosa, introdurre una segnalazione di compatibilità esplicita e definirne il contratto.

Aggiornare [README](../README.md), [audio.md](audio.md), [architecture.md](architecture.md) e le decisioni coinvolte soltanto quando il comportamento viene implementato. Questo piano non modifica le decisioni attualmente documentate come implementate.

**Criterio di uscita:** andata e ritorno del backup senza perdita delle variazioni e compatibilità dei backup precedenti verificata.

## Fase 6 — Verifiche e completamento

| Area | Prove necessarie |
| --- | --- |
| Modello e DB | Valori validi, estremi, dati malformati, migrazione su fixture esistente; stesso brano con variazioni diverse in due scalette. |
| Operazioni | Riordino, rinomina, duplicazione, rimozione/riaggiunta, cancellazione del brano, sostituzione audio e sincronizzazione dei metadati. |
| API e persistenza | Isolamento utenti, CSRF, revisione, conflitti, errori e conservazione del valore provato. |
| Backup | Esportazione/ripristino con variazioni, v2 precedente, JSON v1, copia di emergenza e rifiuto dei riferimenti non validi. |
| Segnale audio | Toni sintetici: frequenza attesa `f * 2 ** (semitoni / 12)`, tempo invariato entro tolleranze dichiarate e separazione stereo preservata. |
| Player reale | Avvio col valore salvato, cambio live, pausa, seek, buffering, fine, cambio versione/sorgente e assenza di campioni precedenti. |
| UI | Contesto libreria/scaletta, cambio vista/scaletta anche sullo stesso brano, tastiera, mobile, palco, conflitti e logout. |
| Regressioni | Anteprime Deezer e MDX, audio locali, A4/stampa/PDF e risorse rilasciate. |
| Qualità e prestazioni | Ascolti musicali separati dai test sintetici; CPU, latenza e memoria misurate su browser e macchina dichiarati. |

Eseguire `npm test`, `npm run build` e `npm run test:browser` per i flussi browser e le regressioni UI/A4/PDF, aggiungendo casi mirati alle suite esistenti. Per le misure audio acquisire realmente l'uscita elaborata: controllare il solo parametro o un mock del processore non dimostra la trasposizione. Verificare il player anche con il server locale della build, incluse disponibilità del worklet e rotte audio autenticate.

Usare soltanto database, media e profili temporanei. Prima di riusare la porta 5173 controllare che il server appartenga a questo checkout; non cambiare automaticamente porta e non fermare processi sconosciuti. Distinguere fixture, misure sintetiche, ascolti reali e disponibilità dei provider: questa funzionalità elabora gli audio riproducibili e non dimostra la disponibilità dei servizi di testi, di Deezer o di YouTube Music.

Le fasi tecniche comprendono motore, integrazione del player, dati per scaletta, UI, backup, documentazione e controlli proporzionati. Il prototipo ha verificato il segnale sintetico prima dei controlli di regressione; la successiva indicazione dell’utente autorizza l’integrazione completa prima dell’ascolto musicale, che resta a suo carico nell’interfaccia.
