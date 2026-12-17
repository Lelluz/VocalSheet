# Cantare e preparare i tempi · Fase 3

**17 dicembre 2026.** Dalla scaletta seleziona un brano e premi **Karaoke** (il microfono a destra di **Solo lettura**). Per preparare un brano da zero bastano il testo salvato e un file con voce. Il canto e l’editor manuale funzionano con il solo server locale. La ricerca online richiede una connessione e parte solo su richiesta. Nessun modello o componente audio da installare.

## Cantare

- Usa il player in basso. Se il brano è già in ascolto nella stessa scaletta, rimangono posizione, versione e pitch temporaneo. Per cambiare il pitch salvato usa **PITCH**. Le frecce in alto o ← e → scorrono la scaletta senza avviare il nuovo brano. Fuori dai controlli, Spazio riproduce o mette in pausa.
- Scegli **Base senza voce** e canta subito. Tutte le basi, caricate o generate, usano i tempi salvati dell’originale. A 30 secondi vedrai la stessa parola su entrambe le tracce, anche se una ha una coda più lunga. Il cambio in entrambe le direzioni conserva posizione, pausa o riproduzione. Le correzioni successive si applicano a entrambe le versioni.
- Nel selettore sopra il testo scegli **Parole automatiche** (predefinita), **Parole precise** o **Frasi**. La scelta vale per tutto l’account. La [guida alle tre modalità](karaoke-canto.md) spiega quali tempi vengono stimati.
- Leggi il verso in primo piano e fino a due versi successivi. La parola corrente è sottolineata e si colora mentre canti. Sotto il testo puoi controllare la provenienza dei tempi. L’attacco è incluso e la fine esclusa. Con il movimento ridotto l’evidenziazione è statica.
- **Schermo intero** nasconde i comandi di preparazione. Usa di nuovo lo stesso pulsante o premi Esc per tornare alla vista normale. Su schermi stretti trovi i comandi abbreviati **Cerca tempi**, **Correggi** e **Base**.
- Clicca o tocca un verso in primo piano o uno dei successivi per saltare al suo inizio. Da tastiera usa Tab e Invio. Se il player è in pausa rimane in pausa, altrimenti il canto prosegue dal verso scelto. Basta conoscere l’inizio della riga. Se hai personalizzato la sincronizzazione della base, il salto segue i tratti coperti.
- **Testo integrale** comprende spazi, intestazioni e righe vuote. Anche qui puoi saltare cliccando sul testo. Se premi il tempo accanto al verso, parte anche l’ascolto. **Segui il canto** torna alla vista sincronizzata. Senza audio puoi ancora leggere.
- In **Ascolto**, se il testo arriva prima della voce premi **Ritarda**. Se arriva dopo premi **Anticipa**. Ogni pressione sposta il testo di 50 ms. Puoi anche trascinare il cursore o scrivere il valore esatto da −2000 a +2000 ms. **Azzera** ripristina lo zero. La regolazione vale durante la riproduzione per tutti i brani fino all’uscita dal karaoke. Il pulsante chiuso mostra lo spostamento attivo. L’eventuale compensazione automatica del pitch è indicata separatamente. [Dettagli della riproduzione](audio.md#ascolto-in-karaoke).
- **Esc** chiude prima il pannello o l’editor attivo. Uscendo da Karaoke ritrovi il foglio, la selezione, la pagina e lo zoom di partenza. La navigazione interna al karaoke è temporanea. Il player resta disponibile sull’ultima traccia.

## Da una fonte online

**Cerca sincronizzazione online** apre il [confronto della fase 2](karaoke-fase2.md) sul testo salvato. Seleziona la fonte, cerca e confronta le versioni. Puoi salvare subito o ascoltare la traccia con voce nel mini player. LRCLIB spesso fornisce soltanto gli attacchi. Una riga senza fine resta da completare. Le ripetizioni ambigue sono indicate singolarmente. **Sostituisci sincronizzazione** elimina le correzioni precedenti. **Tempi e LRC** mostra il documento e permette di esportare o eliminare la sincronizzazione.

Con [**Confronta fonti**](karaoke-cataloghi.md) puoi limitare l’elenco alle versioni con parole o frammenti e cambiare **Versione in ascolto** mentre suona la registrazione. Il colore segue i marcatori disponibili in modalità precisa. L’anteprima non cambia la preferenza di canto.

Per [SimpMusic](karaoke-fase2.md#simpmusic) apri il sito dal pannello, copia **Synced lyrics** e incolla le righe con i tempi in VocalSheet. **Confronta tempi** avvia il confronto locale.

## Da zero o da tempi parziali

### Posizionare i versi sulla timeline

Apri **Crea o correggi manualmente** con la traccia **Con voce**. Scegli un verso in **Testo** o nel menu **Riga**. Se ha già un tempo, l’ascolto si sposta su quel punto. Il cursore segue la registrazione. Il verso selezionato per la modifica resta evidenziato anche mentre ascolti altri versi.

- Tocca la forma d’onda per spostare il cursore. Usa **+** e **−** per cambiare lo zoom e le frecce ai lati per passare a un altro intervallo.
- Trascina da inizio a fine nella fascia libera sotto la traccia per assegnare i tempi alla riga selezionata. Per spostare un verso già presente trascina il centro del blocco. Le parole e i frammenti si spostano con il verso.
- Trascina un bordo per correggere un estremo. Se un tempo manca, il blocco è tratteggiato. La larghezza provvisoria serve solo a leggere il testo. Un trascinamento che crea una sovrapposizione viene rifiutato.
- Da tastiera scegli la riga con ↑ e ↓ nell’elenco. Con il focus su un blocco, ← e → lo spostano di 50 ms o di 500 ms con Maiusc. Puoi sempre regolare **Inizio** e **Fine** nei campi numerici.

La timeline include il ritardo del documento. I campi in millisecondi mostrano i tempi prima del ritardo. Ogni trascinamento accettato è un singolo passo di **Annulla**. Premi **Salva correzioni** per conservare la bozza.

### Segnare i tempi durante l’ascolto

1. Apri **Crea o correggi manualmente**. In **Tempi sull’originale** scegli la riga. I numeri contano anche intestazioni e righe vuote, che mantengono il proprio posto nel testo.
2. Avvia la traccia con voce, poi **Attiva marcatura**. Con il focus sulla guida premi **Spazio** all’attacco. Su touch usa **Segna inizio**. **Segna fine** chiude la riga e passa alla successiva. Un altro attacco in modalità marcatura può passare alla riga successiva lasciando ignota la fine precedente. Spazio sui pulsanti mantiene la funzione del pulsante. Se hai spostato il focus puoi riattivare la marcatura o usare i pulsanti.
3. I numeri delle righe, delle parole e delle pause sono millisecondi interi prima del ritardo del documento. Un campo vuoto indica un estremo sconosciuto. **Parole e frammenti** permette di completare o correggere i singoli intervalli. Prima di assegnare tempi a una parola coperta da un frammento occorre rimuovere esplicitamente il frammento. La croce cancella la coppia di marcatori. **Rimuovi tutti i tempi della riga** rimuove anche parole e frammenti. Per cambiare il testo torna a **Modifica brano**.
4. **Ascolta la riga** salta all’inizio effettivo. **Ripeti la riga** richiede anche la fine. **Salta o ripeti una sezione** usa la posizione del file scelto nel player. Il cambio di versione e la chiusura dell’editor terminano il ciclo.
5. In **Ritardo e spostamento delle righe** imposta il ritardo da salvare con il documento, oppure sposta un intervallo di righe di un numero intero di ms, anche negativo. Lo spostamento conserva distanze, parole, frammenti, pause interne ed estremi ignoti. Se produce sovrapposizioni o sfora la durata viene rifiutato. Le modifiche numeriche singole possono restare temporaneamente incoerenti mentre correggi gli estremi. Il salvataggio richiede una bozza valida e almeno un marcatore nel testo.

### Bozze, conflitti e ripristino

**Annulla** e **Ripeti** percorrono gli ultimi 60 passi. **Ripristina ultima versione salvata** torna al contenuto letto all’apertura dell’editor, anche se vuoto. La bozza resta solo in memoria. L’uscita con modifiche pendenti richiede conferma. La chiusura forzata della scheda può perdere la bozza.

**Salva correzioni** crea un documento manuale o corregge il documento esistente, mantenendo provenienza e registrazione storica. Se la traccia con voce ora ha un’impronta diversa, l’editor avverte e propone una preparazione nuova. Solo la sostituzione confermata può eliminare tempi storici e mappa. In assenza dell’originale restano disponibili le correzioni numeriche sull’asse storico.

In caso di errore il modulo resta aperto con la bozza e il confronto con la versione salvata. Se la risposta è andata persa, verifica prima se l’operazione è già riuscita. **Ricontrolla revisione** verifica lo stato del workspace senza reinviare i tempi. A revisione invariata puoi decidere di salvare di nuovo. Se lo studio è cambiato, annota le correzioni da conservare prima di ricaricare. Nessuna fusione automatica. Anche la copia di emergenza esclude la bozza dei tempi.

## Adattare una base

Se senti uno sfasamento o la struttura musicale cambia, apri **Regola sincronizzazione base** (**Base** su schermi stretti). Il comando è disponibile con tempi salvati e base collegata. **Precompila ancoraggi** propone inizio e fine dell’intervallo comune come punti di partenza. Puoi anche partire da **Aggiungi tratto**.

Usa i pulsanti di ascolto dei singoli punti oppure il player e **Usa posizione** nella colonna della traccia corrispondente. Ogni coppia contiene due posizioni dello stesso evento musicale in ms. Le coppie devono essere strettamente crescenti su entrambe le tracce. Ogni tratto ha almeno due coppie.

| Caso | Come impostare la prova |
| --- | --- |
| Stesso inizio e stesso andamento | Lascia i tempi originali. Non occorre aprire l’editor. |
| La base anticipa di 2 s | Per esempio, abbina 30000 a 28000 e 60000 a 58000. Verifica altri punti e amplia la copertura con ancoraggi ascoltati. |
| Velocità diversa | Due coppie determinano una scala e uno spostamento. Controlla almeno un terzo punto e inserisci altri ancoraggi per variazioni locali. |
| Strofa tagliata, ripetizione ambigua o ritornello aggiunto | Termina il tratto prima della differenza. Usa **Aggiungi tratto** e riparti dove torna la corrispondenza. Nessun tempo viene estrapolato nella lacuna. |

**Prova sulla base** usa in anteprima i tratti validi. Dopo l’ascolto di un tratto coperto seleziona **Verificata** e salva. Nel karaoke appare **Personalizzata** (un puntino su schermi stretti). Il cambio di versione converte la posizione nei due sensi. Nelle lacune il testo resta spento e il cambio mette in pausa, proponendo un punto coperto se disponibile.

Modificare gli ancoraggi richiede un nuovo ascolto per attivarli. Salvando con **Tempi originali** conservi la proposta e canti con i tempi diretti. Anche le proposte precedenti non verificate funzionano così. **Incompatibile** riserva la base al solo ascolto.

Per eliminare gli ancoraggi o annullare la scelta **Incompatibile**, apri **Regola sincronizzazione base → Ripristina sincronizzazione originale** e conferma. La modifica vale per tutte le scalette. **Scarta modifiche** annulla solo le modifiche in bozza. Se rimuovi l’originale, la base continua a seguire i tempi salvati e l’eventuale adattamento anche dopo un ripristino da backup. Se sostituisci la base con un file diverso, torna ai tempi diretti.

## Formati e limiti

Restano invariati [schema, revisioni e proiezione LRC](karaoke-fase2.md) e [archivio portabile](audio.md#contratto-del-backup-versione-2). Il backup .vsb conserva i tempi e la mappa salvati. L’LRC contiene solo gli inizi disponibili, arrotondati al centesimo dopo ritardo ed eventuale conversione. Le bozze, i cicli e la regolazione di ascolto non sono esportati.

La forma d’onda mostra i picchi dell’intera traccia con voce. Se il browser non riesce a disegnarla puoi comunque usare il righello e i blocchi. Restano fuori da questa fase sincronia sillabica, rilevamento automatico di tagli o cambi di velocità, generazione AI e video. La disponibilità dei cataloghi e la qualità musicale richiedono prove distinte. Restano valide le [misure della fase 1](karaoke-fase1.md).

## Collaudo del 17 dicembre 2026

Per la condivisione automatica dei tempi, le regressioni in Chromium usano una voce di 17 s e una base di 16,92 s. Controllano le tre modalità, la posizione e la parola durante il cambio, il salto mentre la base si carica, le modifiche successive, le proposte inattive e il ripristino da tastiera. Una prova separata con consegna MDX simulata ha verificato il passaggio WAV/MP3 e il ripristino della sola base da archivio senza mappa. Nessuna inferenza MDX reale.

I [test del modello](../tests/karaoke-session.test.mjs) verificano occorrenze, intervalli, lacune e spostamenti con parole, frammenti e pause. Le [prove in Chromium](../tests/browser/karaoke-live.spec.mjs) usano il server HTTP locale, SQLite, media, account e profili temporanei, con toni WAV e audio silenziato. Una risposta LRCLIB simulata fornisce tre inizi. Il secondo brano parte dal testo e dalla registrazione. Il collaudo completa le righe, corregge una parola, riapre senza cataloghi, prova le due versioni e riproduce la sola base dopo rimozione dell’originale e ripristino .vsb. Il conflitto usa due schede. La perdita della risposta dopo il commit, il buffering e il cambio di visibilità sono simulati. I test su fogli e PDF controllano anteprima, contenuto inviato alla stampa e download, senza stampante fisica.

Nel [test del worklet](../tests/browser/pitch.spec.mjs) con Chromium 156.0.8078.4, toni stereo a 48 kHz e variazioni ±1, ±2, ±4 e ±12, il primo campione sopra soglia è arrivato fra 101,35 e 135,27 ms dopo l’attacco del segnale di ingresso. A +2 lo scarto è 123,21 ms. Il test forza il processore anche a zero, mentre il player a zero lo esclude. Nel rendering separato di 120 secondi a 44,1 kHz e −2, massimo 4408 frame accodati, capacità stabile a 12916 frame. Misure sintetiche su OfflineAudioContext. Non certificano il ritardo fisico del dispositivo, la qualità musicale o la precisione delle parole cantate.

### Esiti nelle copie isolate

- Node 24.16.0, `npm test` finale con 157/157 e `npm run build` riuscita. Il primo test UI jsdom non caricava l’import CSS dal modulo JavaScript. Il foglio entra ora da `style.css`.
- Nei primi due tentativi Chromium la prova della base selezionava Verificata troppo presto. La selezione prematura viene respinta anche a schermo. Il test aspetta che il media avanzi in un tratto coperto e verifica la scelta prima di salvare.
- `npm run test:browser` completo prima degli ultimi ritocchi e del quinto caso della fase 3, 87 superati, 8 esclusi per bundle, MDX reale e Deezer reale, un errore. In `companion.spec.mjs:409` il worker di annullamento simulato ha restituito ENGINE prima dello stato di separazione atteso. Due ripetizioni isolate sono riuscite con il Python di sviluppo già presente, senza modifiche al componente. La causa intermittente resta indeterminata.
- Sui sorgenti finali, 17/17 mirati su karaoke, player, pitch, impostazioni della scaletta, zoom, palco, A4, stampa e PDF. Inclusi il contrasto nei due temi, movimento ridotto, la mappa riaperta, il cambio di hash e il ritorno degli stessi byte con un altro ID. Le esecuzioni si sovrappongono.
