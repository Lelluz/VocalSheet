# VocalSheet Audio

Questo componente è separato da Node, SQLite e dall'estensione Musixmatch.

- Leggi `README.md` in questa cartella prima di modificarlo.
- Esegui i test con `python -m unittest discover -s tests -v` da questa cartella. I test del motore reale sono comandi separati, richiedono consenso al download e non sono fixture simulate.
- Non usare file personali come fixture versionate. Input, pesi, ambienti e pacchetti vanno fuori dal repository; le prove usano directory temporanee.
- I candidati del benchmark non sono modelli approvati per la distribuzione. Mantieni distinta l'evidenza sintetica, reale e su macchina pulita.
- Non abilitare download automatici del motore o accesso di rete del worker. Catalogo firmato, hash e consenso precedono l'installazione dei pesi.
- Non leggere `.env`, DB, media o profili del browser. Nessuna integrazione frontend prima del superamento della fase 1 del piano.
