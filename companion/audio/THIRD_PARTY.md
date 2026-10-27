# Inventario e condizioni prima della distribuzione

Il laboratorio produce artefatti locali di sviluppo. **La distribuzione non è approvata**: devono essere completate verifica delle licenze dei pesi, sorgenti corrispondenti del codec e revisione dell'inventario del bundle effettivo. Non viene dedotta la licenza dei pesi da quella del codice.

La [ricerca karaoke del 26 ottobre](karaoke-session1.md) ha un catalogo e un
ambiente sperimentali distinti, senza aggiornamento del bundle: wav2vec2 base
inglese e Qwen dichiarano Apache-2.0 per i pesi; VoxPopuli base italiano dichiara
**CC-BY-NC-4.0**. Non trasferire la licenza del codice Transformers o WhisperX
ai checkpoint. Noto Sans della prova video dichiara OFL-1.1; font e avviso restano
negli artefatti esterni. Il nuovo ambiente Qwen comprende ulteriori dipendenze
native e web da inventariare prima di qualsiasi packaging. Le inferenze locali,
il consenso ai download e la disponibilità delle wheel non approvano una
distribuzione o modificano `releaseReady: false`.

Il [seguito karaoke del 27 ottobre](karaoke-session1-followup.md) usa soltanto
corpus pubblici esterni: JamendoLyrics EN (Cortez: BY; Jason Miller: BY-NC-SA;
Lower Loveday: BY-SA) e il sottoinsieme IT di Felipehonorato (SaraKrdt e Tufu:
CC BY). Sono le sigle dichiarate nei metadati fissati, senza dedurre una
versione CC non specificata. La licenza MIT di JamendoLyrics esclude audio e
lyrics; non la si estende a questi contenuti. Attribuzione, URL e hash sono nei
cataloghi di corpus e nel report, senza audio o testi nel checkout.

Aria Dataset pubblica annotazioni, senza distribuire l'audio corrispondente;
non è stato abbinato a esecuzioni diverse. GTSinger non è stato acquisito:
il `dataset_license.md` della revisione
`4426c862beed558b7e1cb8a4dce7e8c0c83bb208` aggiunge manleva e rappresentanza
del datore di lavoro alla CC BY-NC-SA 4.0. Non sono state accettate tali clausole
per conto dell'utente. Nessun nuovo peso, contatto con autori o pacchetto.

| Parte | Versione fissata | Evidenza / attività rimasta |
| --- | --- | --- |
| Audio Separator | 0.47.1 | [Repository upstream](https://github.com/nomadkaraoke/python-audio-separator/tree/v0.47.1), codice MIT; crediti a UVR e agli autori originali richiesti. |
| Runtime CPython | Patch effettiva registrata nella build (finora 3.13.1) | `licenses/runtime/Python-LICENSE.txt` copia l'avviso dell'interprete usato, distinto dai pacchetti pip. Restano da revisionare gli avvisi delle librerie incorporate. |
| PyInstaller | 6.22.0 | [GPL con eccezione per i bundle](https://pyinstaller.org/en/v6.22.0/license.html): l'eccezione non esonera dalle licenze delle dipendenze. Avviso conservato nell'inventario. |
| imageio-ffmpeg | 0.6.0 | [Wrapper BSD 2-Clause](https://github.com/imageio/imageio-ffmpeg/blob/v0.6.0/LICENSE), distinto dall'eseguibile FFmpeg. |
| FFmpeg privato | 7.1 essentials Gyan, incluso nella wheel imageio-ffmpeg | `-version` conferma `--enable-gpl --enable-version3 --enable-static`, MP3 `libmp3lame`; `-L` dichiara GPL versione 3 o successiva. Dimensione 87.638.016 byte; SHA-256 fissato nel worker. Recuperati GPL integrale, README Gyan e snapshot sorgente FFmpeg; restano da completare corrispondenza alla build, script, patch, sorgenti e avvisi delle librerie collegate. Vedi il seguito della revisione del 23 ottobre. |
| UVR MDX Karaoke 2 | `UVR_MDXNET_KARA_2.onnx` | [File upstream](https://github.com/TRvlvr/model_repo/releases/tag/all_public_uvr_models); il wrapper accredita UVR/MIT, ma la verifica della licenza specifica dei pesi rimane aperta. Nessun file pesi incluso nel bundle. |
| BS RoFormer ViperX 317 | `model_bs_roformer_ep_317_sdr_12.9755.ckpt` | Stesso repository upstream; non è stata individuata una licenza esplicita associata a questi pesi. Candidato per prove locali autorizzate, nessuna redistribuzione dei pesi. |

Le configurazioni MDX sono fissate nel catalogo firmato; quella RoFormer proviene dal [repository Music Source Separation Training](https://github.com/ZFTurbo/Music-Source-Separation-Training), con hash della YAML verificato. Non si eseguono configurazioni della pagina o download impliciti della libreria. Gli hash completi sono in `vocalsheet_audio/assets/catalog.json` nel sorgente, `_internal/vocalsheet_audio/assets/catalog.json` nel bundle.

Torch, ONNX Runtime, NumPy, SciPy, Librosa, SoundFile/libsndfile, samplerate e le altre dipendenze transitive sono fissate in `requirements-win-cpu.lock`. `tools/build.py` raccoglie i file LICENSE/LICENCE/COPYING/NOTICE disponibili nell'ambiente e genera `dependency-inventory.json`. `binary-inventory.json` registra patch Python, avviso del runtime, hash/dimensione e dichiarazioni FFmpeg; tutti questi file sono coperti dal manifest del pacchetto. Questi metadati sono un inventario da revisionare, non una dichiarazione di conformità già conclusa. La raccolta non comprende automaticamente tutti gli avvisi dei componenti binari incorporati. L'inventario pip comprende anche strumenti di build: non dimostra da solo quali componenti siano effettivamente incorporati.

## Verifica upstream del 22 ottobre 2026

La revisione riguarda i due file e gli hash del catalogo corrente. Non sono stati scaricati altri pesi, modificato il catalogo firmato o contattati gli autori.

- **MDX Karaoke 2:** il [README ufficiale UVR, commit `a5f8845`](https://github.com/Anjok07/ultimatevocalremovergui/blob/a5f88453bfb2b38b05a965bcf67727243e0cbf19/README.md#license) chiede agli sviluppatori che usano i propri modelli di rispettare MIT e accreditare UVR e sviluppatori. È un'evidenza primaria a favore di quei modelli, ma non elenca il file/hash specifico. L'[issue upstream 2185](https://github.com/Anjok07/ultimatevocalremovergui/issues/2185) contiene una richiesta per **lo stesso SHA-256** del nostro MDX, senza risposta dei titolari alla data della verifica. I due commenti sono di partecipanti con associazione GitHub `NONE`: non sono concessioni o divieti dei titolari. Per chiudere il punto serve una conferma applicabile a `UVR_MDXNET_KARA_2.onnx`, SHA-256 `bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4`, su titolarità, uso in applicazioni terze, download su consenso, eventuale redistribuzione e attribuzioni. Non usare licenze aggiunte da mirror come concessioni dell'autore.
- **ViperX 317:** il [repository di hosting, commit `cbcb9aa`](https://github.com/TRvlvr/model_repo/tree/cbcb9aad93abdde6172bba60e4e1281cf4fe91aa) contiene soltanto `README.rd` e `update_patches.txt`, senza LICENSE. La disponibilità dell'asset pubblico non basta a concederne la distribuzione. Il [titolare di MSST chiarisce nell'issue 90](https://github.com/ZFTurbo/Music-Source-Separation-Training/issues/90) di non poter decidere la licenza di tutti i modelli collegati; la [MIT del codice MSST](https://github.com/ZFTurbo/Music-Source-Separation-Training/blob/6fdad13686bb7e84d029ec66f9dbe76e65c93ebf/LICENSE) non chiude il punto sui pesi ViperX. Serve una concessione del titolare per `model_bs_roformer_ep_317_sdr_12.9755.ckpt`, SHA-256 `5b84f37e8d444c8cb30c79d77f613a41c05868ff9c9ac6c7049c00aefae115aa`, con gli stessi ambiti e avvisi. In alternativa occorre valutare un candidato con termini espliciti, ripetendo le misure prima della scelta.
- **Codec e binari:** la BSD del wrapper imageio non copre il codec. Lo [script imageio-ffmpeg 0.6.0](https://github.com/imageio/imageio-ffmpeg/blob/v0.6.0/tasks.py) copia gli eseguibili da imageio-binaries; il binario locale verificato identifica Gyan/GCC 14.2.0. Le [indicazioni FFmpeg](https://ffmpeg.org/legal.html) richiedono attenzione a sorgenti esatti e librerie esterne; la checklist LGPL non è una certificazione della nostra build GPL statica. Prima del rilascio servono il materiale sorgente corrispondente **a questo hash**, le configurazioni/script e gli avvisi delle librerie abilitate, non il solo archivio FFmpeg 7.1 generico. L'inventario locale non trova file di licenza nelle distribuzioni Cython 3.3.0, flatbuffers 25.12.19 e samplerate 0.1.0: occorre determinarne l'effettiva inclusione e raccogliere gli avvisi dalle rispettive sorgenti. Per tqdm l'avviso esiste come `LICENCE` ed è ora conservato.

**Esito:** chiuse le omissioni di raccolta dell'avviso Python e dei nomi `LICENCE`; identificata la dichiarazione GPL del codec. Rimangono aperti i diritti specifici dei pesi e la conformità dell'intero pacchetto. Il download diretto su consenso non viene considerato una soluzione automatica ai diritti mancanti.

I segnali sintetici del benchmark sono generati dal codice originale del progetto. Il file reale fornito dall'utente viene elaborato soltanto nella directory di prova locale, senza copiarlo nel checkout o nel bundle; la sua disponibilità non concede diritti di redistribuzione. Nessun audio di canzoni proveniente dai test upstream viene incorporato come fixture.

## Materiali locali della fase 6 — 23 ottobre 2026

La prima raccolta del 23 ottobre usa esclusivamente l'ambiente Windows/CPU già fissato nel lock, senza nuove consultazioni upstream o download. Conserva gli avvisi LICENSE/LICENCE/COPYING/NOTICE disponibili, i METADATA delle distribuzioni con dichiarazioni/riferimenti e SHA-256 di ciascun materiale. `license-review.json` elenca le distribuzioni senza avviso e i controlli aperti; `packaged-binaries.json` identifica DLL/PYD/EXE effettivamente confezionati con dimensione/hash, senza attribuire automaticamente una licenza dal nome del file. `build-inputs.json`, il lock e il manifest consentono di identificare gli input e i byte prodotti. L'inventario dell'ambiente e quello dei binari hanno ambiti diversi; la successiva riconciliazione è riportata sotto.

In quella prima raccolta non erano stati acquisiti sorgenti corrispondenti del codec, nuove concessioni per MDX o materiali mancanti dalle sorgenti upstream. Cython/flatbuffers/samplerate erano privi di avvisi nell'ambiente; il seguito distingue il recupero dei testi dalla revisione dei componenti incorporati di Python e delle librerie native, dalle attribuzioni e dalla licenza applicativa da definire. I file METADATA sono evidenze disponibili, non sostituti automatici dei testi mancanti. RoFormer rimane escluso dal percorso del servizio; il laboratorio storico resta nel bundle di sviluppo, senza pesi.

Gli artefatti e gli hash prodotti sono registrati nel [benchmark della fase 6](benchmark.md#confezionamento-locale--fase-6). Il flag `releaseReady` resta falso. [Installer e collaudo Windows pulito](packaging/windows-clean.md) sono preparati separatamente, non eseguiti né approvati da queste prove locali.

Il [report del pacchetto locale](benchmarks/package-local-2026-10-23.json) identifica l'artefatto effettivamente verificato: 73 distribuzioni inventariate, 325 file nativi, 265 avvisi e 338 materiali includendo METADATA. Gli avvisi mancanti restano i tre elencati sopra. Il manifest e gli inventari del bundle hanno hash registrati nel report; il superamento dei controlli tecnici non cambia i punti aperti di questa revisione.

## Seguito della revisione del 23 ottobre 2026

Partenza dal commit `6282850`, senza modificare il bundle storico o il suo report. Il [dossier di revisione](benchmarks/package-license-review-2026-10-23.json) lega le nuove evidenze al manifest `60c53b2c98dcf6b5d28cd2856da28dd699af64a5705aa4eb2331ee21d64b4991`. Consultate soltanto fonti pubbliche primarie e verificati artefatti di sviluppo già identificati; nessun contatto con gli autori, download di pesi o strumenti, accesso a credenziali o nuovi confronti.

### MDX: diritti sul file preciso ancora aperti

Ricontrollati il [README UVR fissato](https://github.com/Anjok07/ultimatevocalremovergui/blob/a5f88453bfb2b38b05a965bcf67727243e0cbf19/README.md#license), l'[issue 2185](https://github.com/Anjok07/ultimatevocalremovergui/issues/2185) e i relativi [commenti via API pubblica](https://api.github.com/repos/Anjok07/ultimatevocalremovergui/issues/2185/comments). I rami correnti UVR e model_repo risultano ancora ai commit `a5f8845` e `cbcb9aa`, senza LICENSE alla radice; la [release dei modelli](https://github.com/TRvlvr/model_repo/releases/tag/all_public_uvr_models) ha descrizione vuota e nessun digest API per l'asset MDX. Risultano ancora due commenti, entrambi con associazione `NONE`, senza una risposta dei titolari applicabile a `UVR_MDXNET_KARA_2.onnx`, SHA-256 `bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4`. La dichiarazione generale MIT è un'evidenza favorevole, ma questa ricerca non chiude titolarità, termini per applicazioni terze, download su consenso, redistribuzione e attribuzioni del file preciso. L'assenza di una risposta non dimostra un divieto; non viene neppure trasformata in una concessione. Cache e catalogo firmato sono invariati. ViperX resta escluso, senza nuova valutazione.

### FFmpeg: materiali recuperati e limiti della corrispondenza

Il codec locale coincide con il [blob imageio fissato](https://github.com/imageio/imageio-binaries/blob/f8f64710ea88e7e4a352c0f7d8c0deac9f5fd685/ffmpeg/ffmpeg-win-x86_64-v7.1.exe): il Git blob SHA-1 calcolato sui byte locali è `2f7e6546b8648db9a1e2a7270d02e4569e3fd546`, uguale all'identificatore dell'API, oltre allo SHA-256 già verificato. Non è stato scaricato un altro eseguibile. La [release primaria Gyan 7.1](https://github.com/GyanD/codexffmpeg/releases/tag/7.1) indica il sorgente FFmpeg `b08d7969c550a804a59511c7b83f2dd8cc0499b8`.

Dallo ZIP `ffmpeg-7.1-essentials_build.zip` sono stati letti via HTTP Range soltanto gli ultimi 65.536 byte, contenenti indice e materiali testuali compressi: recuperati integralmente LICENSE e README. Dimensione e CRC32 dell'EXE nello ZIP coincidono con il locale, ma **CRC32 non prova identità crittografica**: il legame diretto col binario Gyan resta un'evidenza parziale. Il README riporta configurazione e versioni di numerose librerie esterne, fra cui LAME 3.100, x264 `v0.164.3192`, x265 `4.0-6-ga009ec077` e rubberband `v1.8.1`; non sostituisce i loro sorgenti, patch, script e avvisi.

È stato acquisito fuori dal repository lo [snapshot sorgente FFmpeg del commit indicato](https://github.com/FFmpeg/FFmpeg/tree/b08d7969c550a804a59511c7b83f2dd8cc0499b8), 15.900.622 byte, SHA-256 `02fa6d9827da3b6786e4df821218cc036db2b4481e7f48267c2dcda695633afc`, con 8.669 voci e `configure`. I testi GPL e LICENSE coincidono con quelli fissati nel checkout. Lo snapshot del solo FFmpeg **non è dichiarato il sorgente corrispondente completo del binario statico**: non sono stati verificati tutti gli input Gyan, eventuali patch e script, né le revisioni/sorgenti/avvisi di tutte le librerie collegate. L'albero del repository Gyan e gli asset della release esaminati non forniscono da soli quel dossier completo. Le [indicazioni ufficiali FFmpeg](https://ffmpeg.org/legal.html) e il [LICENSE del commit](https://github.com/FFmpeg/FFmpeg/blob/b08d7969c550a804a59511c7b83f2dd8cc0499b8/LICENSE.md) restano riferimenti per la revisione; la checklist LGPL non viene applicata come certificazione della build GPL statica.

### Avvisi recuperati e inclusione effettiva

I dieci materiali originali, con URL, commit o membro ZIP, dimensione e SHA-256, sono in [packaging/notices/sources.json](packaging/notices/sources.json). Gli attributi Git locali preservano le terminazioni originali. La build li verifica e copia **offline** in `licenses/upstream`; associa i materiali pip solo alla stessa coppia nome/versione. L'inventario continua a indicare le assenze nell'ambiente e distingue i supplementi. Il testo GPL integrale, LICENSE FFmpeg e README/LICENSE Gyan sono collegati anche dall'inventario runtime. Questo chiude le omissioni testuali specifiche, senza attestare la conformità complessiva.

| Distribuzione | Fonte della versione esatta | Inclusione nel bundle storico e limite |
| --- | --- | --- |
| Cython 3.3.0 | [Commit del tag 3.3.0](https://github.com/cython/cython/tree/bcd04a2966842d80de6ecff4e68e8d892bec5ef7): LICENSE Apache 2.0, COPYING Pyrex/output compilato e avviso IPython incorporato | **17 PYD e 64 moduli PYZ**, quindi incluso anche come codice del compilatore. L'eccezione per l'output compilato non elimina gli avvisi del compilatore confezionato. |
| flatbuffers 25.12.19 | [LICENSE del tag](https://github.com/google/flatbuffers/blob/7e163021e59cca4f8e1e35a7c828b5c6b7915953/LICENSE), Apache 2.0 | Nessun modulo Python o binario autonomo osservato. Torch conserva propri avvisi flatbuffers: non si deduce versione o assenza di codice nativo incorporato dalla sola distribuzione pip. |
| samplerate 0.1.0 | [LICENSE MIT del wrapper](https://github.com/tuxu/python-samplerate/blob/13363fce09cb7b7a1881f234c0e952a91062d425/LICENSE.rst) e [README delle DLL](https://github.com/tuxu/python-samplerate/blob/13363fce09cb7b7a1881f234c0e952a91062d425/samplerate/_samplerate_data/README.md) | Nessun modulo PYZ o DLL autonoma osservato. La MIT del wrapper non dimostra termini o sorgenti delle DLL libsamplerate della wheel; il README documenta una costruzione MXE, senza risolvere tutti gli input. Prima di includerle in futuro occorre una verifica specifica. |

### Riconciliazione dei 325 file nativi

`tools/reconcile-bundle.py` verifica l'intero manifest e l'inventario nativo, confronta ogni file con la sorgente indicata nel COLLECT TOC della medesima build e associa i percorsi ai RECORD delle distribuzioni installate. Rifiuta sorgenti alterate, inventari discordanti e duplicati. Controlla anche la corrispondenza dei nomi PYZ nei due EXE con il TOC: 6.726 moduli per ciascuno. Il TOC è analizzato come dato, senza eseguirlo; nel report non finiscono percorsi del profilo. Le associazioni indicano provenienza tecnica locale, non licenze o autenticità delle wheel.

| Provenienza verificata per byte | File | Revisione rimasta |
| --- | ---: | --- |
| Distribuzioni dell'ambiente fissato | 247 | Componenti statici, sorgenti e avvisi incorporati non si deducono dal RECORD. |
| Installazione CPython 3.13.1 | 28 | Comprende anche OpenSSL, Tcl/Tk, SQLite, libffi e zlib: non sono tutti codice CPython coperto automaticamente dalla sola PSF. |
| Eseguibili generati da PyInstaller | 2 | Bootloader e codice congelato; eccezione PyInstaller distinta dalle dipendenze. |
| PATH della macchina di build | **48** | **7 DLL dalla directory ImageMagick e 41 da Windows Performance Toolkit**, inclusi runtime MSVC/UCRT. Il match dei byte non ne autorizza la redistribuzione. |

L'ultima categoria è un nuovo blocco concreto del dossier: le DLL sono state prelevate da installazioni della macchina, non da un input di ridistribuzione fissato e revisionato. Le risorse versione lette con `Get-Item ... .VersionInfo` dichiarano Microsoft Corporation: sette file `14.42.34433.0`, 39 `10.0.26100.3916` e due `10.0.22000.194`. Sono metadati dei file, senza verifica di firma/autenticità o diritti. Non si attribuisce loro la licenza di ImageMagick o del Toolkit soltanto perché provengono da quelle directory. Prima del rilascio occorre verificare titolarità, versioni dichiarate e diritti dei file precisi oppure predisporre una build con input controllati e verificarla nuovamente. La prova precedente con PATH ripulito riguardava **l'esecuzione**, non la provenienza della build.

**Esito:** raccolta materiale reale e riconciliazione completate nei limiti descritti; MDX, sorgente corrispondente completo FFmpeg, avvisi/diritti dei componenti nativi e licenza applicativa restano aperti. Nessuna nuova build eseguibile o distribuzione: il test del raccoglitore produce materiali in una directory esterna separata. Nessun compilatore `ISCC` trovato nel PATH o nei tre percorsi standard verificati, nessuna installazione automatica. Installer, firma, upgrade/rollback e Windows pulito restano **NON ESEGUITI**; `releaseReady: false`.

## Bundle di sviluppo 0.4.0: input controllati

Il seguito dopo 5-bis ricostruisce gli eseguibili localmente, senza modificare il dossier storico o consultarne nuovamente le fonti remote. Riutilizza e verifica i dieci materiali fissati; aggiunge al pacchetto lo snapshot FFmpeg già acquisito e ricontrollato per dimensione/hash, in `licenses/source`, con `source-review.json` che ne dichiara incompleta la corrispondenza al codec statico. Non sono nuove concessioni per MDX, conferme di titolarità o sorgenti completi Gyan/librerie collegate. Nessun contatto con autori, download di pesi/strumenti o distribuzione.

Il PATH di PyInstaller contiene soltanto CPython e System32. Rispetto ai 325 file nativi storici, la build controllata ne raccoglie **283**: **247** da distribuzioni pip, **30** dall'installazione CPython, **2** EXE generati e **4** da `%SystemRoot%/System32`. Le 41 DLL UCRT/API raccolte dal Toolkit non sono più nel pacchetto; i due `vcruntime140*.dll` vengono ora dall'installazione Python, mentre i quattro file sotto restano dipendenze della macchina. Non si dichiara verificata la compatibilità su Windows privo degli strumenti di sviluppo.

| Sorgente tecnica dei byte | SHA-256 | Revisione |
| --- | --- | --- |
| System32/MSVCP140_1.dll | `bfad5aef4c63a669e3c140655cdfdf395b6c979b400a447bd5dcb65ed8826c3d` | Input di ridistribuzione ufficiale e diritti ancora da verificare. |
| System32/MSVCP140_ATOMIC_WAIT.dll | `640b2aefced484d0368eea5bdd06addd0658a3a70a49256e560d6923b404a479` | Stessa lacuna. |
| System32/VCOMP140.DLL | `55aba23cdcd6484fbb06f4155b8ca75adfce7a881f10afd0c49457165e677164` | Stessa lacuna. |
| System32/msvcp140.dll | `0f885b509a685d2bbfa652fed26b5fb31d88fbdab0a978c641d1c7b8aa460aa9` | Stessa lacuna. |

`Get-AuthenticodeSignature` sui quattro input restituisce `Valid`, firmatari Microsoft Windows o Microsoft Windows Software Compatibility Publisher. Questa è una verifica tecnica locale delle firme, **non una licenza di ridistribuzione** né un'attestazione del pacchetto applicativo, che resta non firmato. `native-inputs.json`/TOC registrano provenienze e hash; il dossier finale conserva anche versioni dichiarate e firmatari. I 30 file CPython includono componenti incorporati distinti dalla PSF; i RECORD pip non autenticano le wheel e non identificano tutte le dipendenze statiche. Disponibilità testuale degli avvisi, provenienza tecnica locale e autorizzazione restano separate.

Per il rilascio rimangono aperti: diritti sul preciso hash MDX, sorgenti corrispondenti completi/avvisi del codec, componenti nativi incorporati e quattro DLL System32, licenza e attribuzioni dell'applicazione, installer/firma e Windows pulito. Nessun `ISCC` disponibile nei percorsi controllati: installazione, disinstallazione e upgrade/rollback restano NON ESEGUITI. [Nuove evidenze del bundle](benchmark.md#bundle-040-dopo-la-fase-5-bis); fase 6 aperta, `releaseReady: false`.

## Preparazione della distribuzione dopo il collaudo nativo

Il seguito da `f2f1578` mantiene l'obiettivo dell'installer distribuibile e non riclassifica i report storici. Il [nuovo dossier](benchmarks/package-release-review-2026-10-23.json) aggiunge una provenienza ufficiale per le quattro DLL: le copie in **Visual Studio 2022 Community/VC/Redist/MSVC/14.44.35112/x64**, directory `Microsoft.VC143.CRT` e `Microsoft.VC143.OpenMP`, corrispondono esattamente a dimensioni/hash del bundle precedente e hanno firme Microsoft valide. Il nuovo bundle usa questi input espliciti, senza DLL ambientali, e include la licenza MIT scelta dall'utente per il codice originale VocalSheet. I bundle precedenti restano invariati. È risolta la lacuna tecnica dell'input disponibile soltanto in System32; restano applicabili le condizioni della licenza Visual Studio del distributore. La [REDIST list ufficiale](https://learn.microsoft.com/en-us/visualstudio/releases/2022/redistribution#visual-c-runtime-files) include i file di quelle directory, escludendo `debug_nonredist`; non si deduce l'abilitazione dell'utente dalla sola installazione di Visual Studio.

Ricontrollata l'[issue MDX 2185](https://github.com/Anjok07/ultimatevocalremovergui/issues/2185): ora sono presenti **tre** commenti, incluso uno del 23 ottobre sullo stesso hash e sul download con consenso. Tutti hanno associazione GitHub `NONE`; non è comparsa una risposta dei titolari. Restano distinti la dichiarazione generale MIT nel README ufficiale e la conferma specifica richiesta dal dossier. Non sono stati contattati gli autori e non sono usate licenze aggiunte da mirror.

Acquisito su autorizzazione esplicita [Inno Setup 6.7.3](https://github.com/jrsoftware/issrc/releases/tag/is-6_7_3), 10.592.232 byte, SHA-256 `9c73c3bae7ed48d44112a0f48e66742c00090bdb5bef71d9d3c056c66e97b732`, firma Authenticode valida Pyrsys B.V.; installazione portable esclusivamente temporanea. La [licenza della stessa versione](https://github.com/jrsoftware/issrc/blob/is-6_7_3/license.txt) consente l'uso commerciale alle condizioni riportate; nessun acquisto eseguito. `tools/build-installer.py` richiede un compilatore locale e il suo hash espliciti; non acquisisce strumenti. L'installer di sviluppo è ora realmente compilato e installato sul computer di sviluppo; i collaudi e gli hash sono nel nuovo dossier. La prima compilazione è fallita per percorsi Torch oltre MAX_PATH; la copia integra del bundle in una directory temporanea più corta ha consentito la compilazione, e lo strumento ora rifiuta preventivamente quei percorsi.

La licenza MIT dell'applicazione non modifica i diritti delle dipendenze o dei pesi. Rimangono aperti la conferma specifica MDX, i sorgenti corrispondenti completi FFmpeg e gli avvisi dei componenti incorporati. Su decisione successiva dell'utente **firma e collaudo su Windows pulito sono esclusi dal lavoro richiesto**: rimangono NON ESEGUITI, inclusi upgrade/rollback nell'ambiente dedicato, e non verranno richiesti certificati o VM come condizione del collaudo locale. Non è quindi attestato il supporto di un installer firmato o senza prerequisiti su altre macchine. `releaseReady: false`.

### Richieste upstream autorizzate

L'utente ha autorizzato l'invio delle due bozze, revocando per queste richieste il precedente divieto di contatto. Inviata tramite Gmail a `builds@gyan.dev` la richiesta sui sorgenti dell'EXE FFmpeg 7.1 con hash `2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3`: archivio corrispondente completo o ricette/patch/revisioni delle librerie statiche e collegamento crittografico con l'artefatto Gyan. L'indirizzo è indicato nella sezione notes del [sito ufficiale](https://www.gyan.dev/ffmpeg/builds/). Nessun allegato, audio, acquisto o richiesta di build personalizzata; invio confermato dal connettore, risposta non ancora verificata.

La richiesta MDX **non è stata inviata**: il controllo del browser è stato interrotto da Computer Use perché l'URL corrente non era verificabile con sufficiente certezza; nessun bypass. Nessun connettore GitHub utilizzabile, `gh` assente e nessuna email pubblica nel profilo ufficiale Anjok07 verificato. La bozza per l'[issue 2185](https://github.com/Anjok07/ultimatevocalremovergui/issues/2185) chiede la licenza e l'avviso copyright per `UVR_MDXNET_KARA_2.onnx`, SHA-256 `bf32e15105a09c0f7dddd2b67346146334d6f3ecb399ed7638eba2ab07cbf5f4`, senza ridistribuire o ospitare i pesi, con download ufficiale solo dopo consenso e attribuzione UVR/Anjok07/aufr33. La bozza integrale resta negli artefatti temporanei indicati dal report. L'autorizzazione all'invio non equivale a un invio riuscito o a una risposta dei titolari.
