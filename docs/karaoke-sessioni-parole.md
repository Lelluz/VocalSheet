# Karaoke parola per parola

L’obiettivo è aiutare chi canta a seguire gli attacchi delle parole durante la riproduzione. Le tre sessioni seguenti approfondiscono la [vista Karaoke esistente](karaoke-fase3.md) e sono distinte dalle fasi del [piano karaoke](piano-karaoke.md).

| Sessione | Obiettivo | Risultato atteso |
| --- | --- | --- |
| 1 · LRCLIB | Importare i tempi disponibili per le singole parole. | Chi canta può scegliere una versione, controllare le parole in anteprima, salvare e ritrovare i tempi nel karaoke. |
| 2 · Canto | Aggiungere il riempimento progressivo del testo e una modalità con tempi stimati. | Chi canta può scegliere fra frasi, parole precise e parole automatiche. |
| 3 · Altre fonti | Valutare YouLyPlus, Paxsenix e Unison. | Conoscere la copertura aggiuntiva rispetto a LRCLIB e integrare le fonti compatibili con VocalSheet. |

## Prompt di avvio della sessione 1

> Leggi `AGENTS.md` e `docs/karaoke-sessioni-parole.md`. Esegui soltanto la sessione 1, dalla verifica delle API reali di LRCLIB fino all’implementazione, al collaudo nel browser e al commit locale senza push. Riporta la copertura misurata per brano, le verifiche eseguite e i limiti riscontrati. Lascia le animazioni, le stime per parole prive di marcatori e i nuovi provider alle sessioni successive.

## Sessione 1 · Importare i tempi delle parole da LRCLIB

**Completata il 17 dicembre 2026.** [Campione, risultati per ID, regole di visualizzazione e collaudo](karaoke-parole-lrclib.md). Le istruzioni seguenti descrivono l'intervento a partire dalla versione precedente.

### Punto di partenza

Segui [AGENTS.md](../AGENTS.md). Leggi il [README](../README.md), l’[architettura](architecture.md), le [decisioni](decisions.md), le [misure precedenti](karaoke-fase1.md), il [contratto dei tempi salvati](karaoke-fase2.md) e la [guida al canto](karaoke-fase3.md).

Traccia il percorso di un risultato dal [connettore LRCLIB](../server/lyrics/lrclib.mjs) al [parser dei tempi](../server/lyrics/timing.mjs), al [confronto col testo salvato](../src/karaoke-alignment.js) e alla [vista di canto](../src/karaoke-view.js). Il connettore passa al parser solo `syncedLyrics`. La vista sa già evidenziare una parola con inizio e fine. Riutilizza questo percorso.

Consulta la [documentazione di LRCLIB](https://lrclib.net/docs) e confronta la gestione dei marcatori nel [parser di Echo Music](https://github.com/EchoMusicApp/Echo-Music/blob/main/lyrics/src/main/kotlin/echo/music/iad1tya/lyrics/LyricsUtils.kt). Usa Echo Music come riferimento funzionale. Presenta un breve piano e procedi autonomamente.

### 1. Verificare il catalogo reale

Prima di implementare il parser, cerca almeno 20 brani distinti, in prevalenza italiani, includendo brani internazionali di epoche e generi diversi. Includi questi dieci titoli.

| Brano | Interprete |
| --- | --- |
| Caruso | Lucio Dalla |
| Almeno tu nell’universo | Mia Martini |
| La cura | Franco Battiato |
| A te | Jovanotti |
| Con te partirò | Andrea Bocelli |
| Vivo per lei | Andrea Bocelli e Giorgia |
| Come saprei | Giorgia |
| Se telefonando | Mina |
| Perdere l’amore | Massimo Ranieri |
| Quando | Pino Daniele |

Usa solo metadati pubblici, rispetta i limiti del servizio e lascia in locale testi e audio personali. Verifica sia la ricerca sia il recupero per ID. Esamina `hasWordSync`, il documento YAML `lyricsfile`, le righe, `lines[].words`, `start_ms`, `end_ms` ed eventuali frammenti sillabici. Controlla se il flag corrisponde a marcatori effettivamente utilizzabili.

Riporta una riga per brano con versione e ID esaminati, disponibilità del testo, tempi di riga, attacchi di parola, intervalli completi e anomalie. Distingui esiti vuoti, versioni incompatibili ed errori del servizio. Calcola la quota di brani con almeno una versione pertinente dotata di tempi di parola. Venti versioni dello stesso brano contano come un solo brano. La copertura dei marcatori da sola non misura la precisione musicale.

### 2. Integrare e validare i tempi

- Leggi il YAML sul server durante la ricerca esplicita dei tempi. Limita dimensioni, profondità e complessità del documento. Gestisci in sicurezza tag, alias, strutture inattese e valori fuori intervallo.
- Mantieni utilizzabili `syncedLyrics` e `plainLyrics` se i nuovi campi mancano, sono incompleti o risultano malformati. Preserva il percorso ordinario di ricerca del testo e gli altri provider.
- Associa ogni parola alla corretta occorrenza nel testo salvato. Verifica apostrofi, accenti, Unicode, punteggiatura, ripetizioni, frammenti e differenze fra trascrizioni. Lascia scoperte le associazioni ambigue.
- Conserva gli estremi espliciti validi. Se esiste solo l’attacco di una parola, valuta l’attacco successivo o la fine della riga come limite per la visualizzazione. Evita di estendere l’evidenziazione attraverso pause o intermezzi. Se il limite è incerto, lascia la fine sconosciuta.
- Mantieni distinguibili gli estremi forniti e quelli derivati. Preferisci calcolare i limiti derivati in visualizzazione, conservando nel documento i marcatori originali e le correzioni manuali. Non assegnare attacchi a parole prive di marcatori in questa sessione.

### 3. Scegliere, provare e salvare una versione

Nella ricerca delle sincronizzazioni distingui **Parola per parola**, **Sincronizzazione per frase**, **Sincronizzazione parziale** e **Solo testo**. Indica le lacune e mostra, quando calcolabile, quante parole hanno tempi utilizzabili sul totale delle parole cantabili. Specifica se il conteggio riguarda la trascrizione del catalogo o il testo salvato. Distingui gli attacchi singoli dagli intervalli completi.

Preserva la priorità della versione importata e la compatibilità con registrazione, testo, interprete e durata. A parità di corrispondenza, privilegia i risultati più dettagliati.

Permetti di controllare l’evidenziazione durante l’ascolto in anteprima. Verifica il percorso completo fino al salvataggio, alla riapertura senza catalogo e alla riproduzione nella vista Karaoke attuale. Mantieni la conferma esplicita prima di sostituire le correzioni. Preserva bozze, crediti, testo, audio, mappe della base, revisioni e compatibilità dei backup.

### 4. Collaudare e consegnare

Usa fixture sintetiche, database e media temporanei e profili browser isolati. Aggiungi regressioni per i formati osservati, i dati malformati, il ripiego su LRC, i marcatori parziali, le pause, i ritornelli ambigui e la conservazione dei tempi dopo salvataggio e ripristino.

Esegui `npm test`, `npm run build` e `npm run test:browser`. Controlla in browser anche tastiera, schermi stretti, salto nel brano e passaggio fra voce e base mappata. Se il catalogo è irraggiungibile, prosegui con le prove isolate e indica quali misure reali restano da raccogliere.

Aggiorna la documentazione pertinente, controlla il diff in staging e l’identità Git, poi crea un commit locale senza push. Consegna la tabella del campione, i risultati dei test, gli eventuali limiti e le indicazioni per la sessione 2. Distingui prove simulate, risposte reali e verifiche d’ascolto.

## Sessione 2 · Esperienza di canto

**Completata il 17 dicembre 2026.** [Modalità, stime, differenze da Echo Music e collaudo nel browser](karaoke-canto.md).

Parti dai risultati della sessione 1. Aggiungi le modalità **Frasi**, **Parole precise** e **Parole automatiche**, con quest’ultima predefinita e preferenza modificabile. Per le parole senza marcatori valuta una stima locale basata su durata della frase, sillabe, punteggiatura e pause. Mantieni le stime separate dai dati salvati e dai tempi corretti a mano.

Studia il [riempimento progressivo di Echo Music](https://github.com/EchoMusicApp/Echo-Music/blob/main/app/src/main/kotlin/com/music/echo/ui/component/MetroLyrics.kt). Distingui le parole cantate, quella attiva e quelle in arrivo. Sincronizza il colore con il player, evita salti di layout e rispetta la preferenza di movimento ridotto. Verifica fluidità, leggibilità e comportamento durante pause, salti, ripetizioni, cambio di traccia e compensazione della latenza.

## Sessione 3 · Copertura di altri cataloghi

**Completata il 17 dicembre 2026.** [Confronto sui 22 titoli, condizioni, risultati e collaudo](karaoke-cataloghi.md). Integrati Unison e Paxsenix per ID. YouLyPlus non raggiungibile nelle prove.

Confronta YouLyPlus, Paxsenix e Unison sullo stesso campione della sessione 1. Verifica condizioni d’uso, disponibilità, requisiti di accesso, formati e copertura aggiuntiva. Integra soltanto le fonti compatibili con la ricerca esplicita e i vincoli di privacy di VocalSheet. Documenta i risultati per fonte.

L’eventuale allineamento tramite AI locale e la generazione di video karaoke restano fuori da queste tre sessioni.
