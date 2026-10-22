# Inventario e condizioni prima della distribuzione

Il laboratorio produce artefatti locali di sviluppo. **La distribuzione non è approvata**: devono essere completate verifica delle licenze dei pesi, sorgenti corrispondenti del codec e revisione dell'inventario del bundle effettivo. Non viene dedotta la licenza dei pesi da quella del codice.

| Parte | Versione fissata | Evidenza / attività rimasta |
| --- | --- | --- |
| Audio Separator | 0.47.1 | [Repository upstream](https://github.com/nomadkaraoke/python-audio-separator/tree/v0.47.1), codice MIT; crediti a UVR e agli autori originali richiesti. |
| Runtime CPython | 3.13.1 nella prima build | Licenza PSF e avvisi delle librerie del runtime da conservare; build successiva deve registrare la patch effettiva. |
| PyInstaller | 6.22.0 | GPL con eccezione per i bundle; conservare la licenza e verificare il bundle prodotto. |
| imageio-ffmpeg | 0.6.0 | [Wrapper BSD 2-Clause](https://github.com/imageio/imageio-ffmpeg/blob/v0.6.0/LICENSE), distinto dall'eseguibile FFmpeg. |
| FFmpeg privato | 7.1 essentials Gyan, incluso nella wheel imageio-ffmpeg | `-version` conferma `--enable-gpl --enable-version3`, MP3 `libmp3lame`. Dimensione 87.638.016 byte; SHA-256 fissato nel worker. Prima di distribuire raccogliere licenze, sorgenti corrispondenti e configurazione di questa build; il solo link al sito non sostituisce tale lavoro. |
| UVR MDX Karaoke 2 | `UVR_MDXNET_KARA_2.onnx` | [File upstream](https://github.com/TRvlvr/model_repo/releases/tag/all_public_uvr_models); il wrapper accredita UVR/MIT, ma la verifica della licenza specifica dei pesi rimane aperta. Nessun file pesi incluso nel bundle. |
| BS RoFormer ViperX 317 | `model_bs_roformer_ep_317_sdr_12.9755.ckpt` | Stesso repository upstream; non è stata individuata una licenza esplicita associata a questi pesi. Candidato per prove locali autorizzate, nessuna redistribuzione dei pesi. |

Le configurazioni MDX sono fissate nel catalogo firmato; quella RoFormer proviene dal [repository Music Source Separation Training](https://github.com/ZFTurbo/Music-Source-Separation-Training), con hash della YAML verificato. Non si eseguono configurazioni della pagina o download impliciti della libreria. Gli hash completi sono in `vocalsheet_audio/assets/catalog.json` nel sorgente, `_internal/vocalsheet_audio/assets/catalog.json` nel bundle.

Torch, ONNX Runtime, NumPy, SciPy, Librosa, SoundFile/libsndfile, samplerate e le altre dipendenze transitive sono fissate in `requirements-win-cpu.lock`. `tools/build.py` raccoglie i file LICENSE/COPYING/NOTICE disponibili nell'ambiente e genera `dependency-inventory.json`; questi metadati sono un inventario da revisionare, non una dichiarazione di conformità già conclusa. La raccolta non comprende automaticamente tutti gli avvisi dei componenti binari incorporati.

I segnali sintetici del benchmark sono generati dal codice originale del progetto. Il file reale fornito dall'utente viene elaborato soltanto nella directory di prova locale, senza copiarlo nel checkout o nel bundle; la sua disponibilità non concede diritti di redistribuzione. Nessun audio di canzoni proveniente dai test upstream viene incorporato come fixture.
