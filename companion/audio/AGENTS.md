# VocalSheet Audio

Questo componente è separato da Node, SQLite e dall'estensione Musixmatch.

- Leggi `README.md` in questa cartella prima di modificarlo.
- Esegui i test con `python -m unittest discover -s tests -v` da questa cartella. I test del motore reale sono comandi separati, richiedono consenso al download e non sono fixture simulate.
- Non usare file personali come fixture versionate. Input, pesi, ambienti e pacchetti vanno fuori dal repository; le prove usano directory temporanee.
- I candidati del benchmark non sono modelli approvati per la distribuzione. Mantieni distinta l'evidenza sintetica, reale e su macchina pulita.
- Non abilitare download automatici del motore o accesso di rete del worker. Catalogo firmato, hash e consenso precedono l'installazione dei pesi.
- Non leggere `.env`, DB, media o profili del browser.
- Per il primo rilascio locale l'utente ha scelto MDX con i limiti noti e autorizzato il passaggio alle fasi 2–5 del [piano](../../docs/piano-vocal-remover.md). Non richiedere nuovi confronti o approvazioni d'ascolto come condizione generica per l'integrazione; conserva i test tecnici e di sicurezza pertinenti. Licenze e collaudo del pacchetto restano verifiche distinte prima della distribuzione, senza dichiararle eseguite.
