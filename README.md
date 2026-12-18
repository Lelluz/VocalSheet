<div align="center">

<img src="public/favicon.svg" width="56" height="56" alt="">

# VocalSheet

**A local rehearsal studio for singers.**

Build a setlist, rehearse in your key, and take your lyrics on stage or print them on A4.

[Quick start](#quick-start) · [First setlist](#your-first-setlist) · [Lyrics](#find-and-compare-lyrics) · [Audio](#audio-and-rehearsal) · [Backups](#backups) · [Development](#development)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/setlist-dark.png">
  <img src="docs/setlist-light.png" alt="Paper Boats is selected in Sunset Sessions. Its A4 lyric sheet appears on the right, and the player is paused at 1:21 with pitch set to −2 semitones." width="100%">
</picture>

## One song, two shows

In the example above, *Paper Boats* is two semitones lower for **Sunset Sessions**. Add it to **Acoustic Duo** and you can sing it in the original key there. Fix a lyric once and both sheets update. Each show keeps its own pitch settings, cues and page layout.

| When you’re… | VocalSheet helps you… |
| --- | --- |
| **Writing** | Find songs by title, artist or album. Type your own lyrics or compare versions from four catalogs. |
| **Rehearsing** | Switch between the vocal and backing tracks at the same point in the song. Try a new key at the same tempo. |
| **Preparing a show** | Drag songs into order or use the move controls. Check the running time and preview page breaks. |
| **On stage** | Turn pages with the keyboard, print a full set or export just the pages that changed. |

VocalSheet runs on your computer. Each local account has a private library. With the server running, you can edit songs and play saved tracks offline. The interface is **in Italian**, so this guide uses the labels you’ll see on screen.

## Quick start

> [!WARNING]
> **Upgrading an existing library?** Follow the [conversion and recovery guide](docs/conversione-brani.md) first. Even starting Vite or running `npm run db:backup` can trigger migration 009. Before opening the database with this version, stop all processes that write to it, make a private offline copy of the database, sidecar files and entire media directory, and verify that you can restore it.

For a **fresh installation**, we recommend **Node.js 24** (24.15 or later), npm and a current browser. Open PowerShell in the repository root and run the following commands.

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run admin:init
npm run dev
```

1. At the administrator prompt, enter your email, name and a password of 12–1,024 characters. Password input is hidden. `admin:init` creates the first administrator only. There are no default credentials.
2. Open **[http://127.0.0.1:5173](http://127.0.0.1:5173)** and sign in. The library and setlists start empty.
3. Keep the terminal open while you work. Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop the server. Next time, only run `npm run dev`.

<details>
<summary><strong>Node.js requirements, local builds and configuration</strong></summary>

The [server](package.json) requires Node.js 22.9 or later. For the full test suite, jsdom requires 22.22.2+ on Node 22, 24.15+ on Node 24, or Node 26+. For pitch processing, use a browser with AudioWorklet support, such as Chrome, Edge or Brave.

| Mode | Command | Default address |
| --- | --- | --- |
| Development | `npm run dev` | `http://127.0.0.1:5173` |
| Preview | `npm run build` then `npm run preview` | `http://127.0.0.1:4173` |
| Built app and API | `npm run build` then `npm start` | `http://127.0.0.1:3000` |

All three servers bind to `127.0.0.1`. Vite stops if its port is busy. Check which process owns the port before restarting. Switching hostnames can require a new sign-in.

Use [.env.example](.env.example) as a reference. Keep credentials in the untracked `.env`. Vite also reads mode-specific environment files. Use the same database and media paths across servers and administrative commands.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VOCALSHEET_DB` | `data/vocalsheet.sqlite` | Accounts, songs, setlists, settings and cover art |
| `VOCALSHEET_MEDIA_DIR` | `data/media` | Private audio files paired with this database |
| `PORT` | `3000` | Port for `npm start` |
| `VOCALSHEET_SECURE_COOKIE` | `0` | Keep at `0` for local HTTP |
| `VOCALSHEET_DEEZER_ARL` | Empty | Optional personal Deezer session for administrator downloads |
| `VOCALSHEET_YTDLP_PATH`, `VOCALSHEET_FFMPEG_PATH` | Automatic lookup | Optional executable paths without arguments |
| `VOCALSHEET_AUDIO_INSTALLER` | Local lookup | Optional Windows companion installer |

Keep the database and media directory together, outside `public/` and `dist/`. Each media directory belongs to one installation. Relative paths resolve from the repository root.

</details>

## Your first setlist

1. **Name the show.** Select **Nuova scaletta** (new setlist), enter a name and choose **Crea scaletta**.
2. **Add a song.** Select **Aggiungi un brano → Scrivila tu**. Enter the title, artist and lyrics, then choose **Crea brano**. Put headings like `[VERSE 1]` and `[CHORUS]` on their own lines.
3. **Add a cue.** Open the sliders on the song card, enter a note such as *Guitar intro · 4 bars* under **Note per il live** and choose **Salva nella scaletta**. Long notes appear abbreviated on the sheet.
4. **Check the page.** Select **A4 verticale** to choose a font, size, one or two columns, and whether to show notes. The pencil on the sheet edits the shared lyrics.
5. **Perform or print.** Select **Schermo intero** at the top right of **Anteprima A4** to enter stage mode. Choose the printer icon (**Stampa**) to print or **Esporta PDF** to export the entire set, the current page or a range such as `1-3, 5`.

To reuse a song, open **Libreria brani**, press **+** on its card and select one or more setlists. **Già presente** marks existing entries. Duplicating a setlist copies its layout, cues and pitch settings. Removing a song from a setlist keeps it in the library but clears its settings for that show. Deleting it from the library removes it from every setlist.

> [!TIP]
> **Need selectable text?** Choose the printer icon and use your browser’s *Save as PDF*. The built-in PDF export renders each page as an image. Preview, print and export all use the same page breaks.

<details>
<summary><strong>Keyboard shortcuts and reading preferences</strong></summary>

| Where | Action | Keys |
| --- | --- | --- |
| Stage or reader | Next page | <kbd>→</kbd>, <kbd>Page Down</kbd> or <kbd>Space</kbd> |
| Stage or reader | Previous page | <kbd>←</kbd> or <kbd>Page Up</kbd> |
| Stage | Exit | <kbd>Esc</kbd> |
| Focused A4 preview | Zoom, pan or recenter | <kbd>+</kbd> / <kbd>−</kbd>, arrow keys or <kbd>Home</kbd> |

Use the wheel over the sheet to zoom from 50% to 300%, drag to pan, or scroll beside the sheet to move through the document. **Ricentra foglio** resets the view. Zoom and pan leave stage mode, printing and PDF output unchanged.

New setlists use DM Sans at 17 px, one column and visible notes. Choose **Impostazioni → Aspetto** to follow your system theme or switch between light and dark. The A4 sheet stays white. On smaller screens the song list and preview stack vertically.

</details>

## Find and compare lyrics

Open **Aggiungi brano → Cerca online**. Type any combination of title, artist and album in the search box and press **Enter** or **Cerca**. LRCLIB accepts keywords in any order, such as `my one and only love hartman`.

To compare versions, select **Better Lyrics**, **QQ Music** or **KuGou**. In the same box, enter the title alone or separate the details with spaced hyphens, as in `Title - Artist - Album`. The album is optional. **Rivedi** recalls the last successful search for each source while the panel is open. The lyrics services do not include cover art in their search results.

- **New song** — Select the eye icon (**Anteprima**) to check the edition and credits. Choose **Verifica e modifica**, confirm any missing details, optionally select the active setlist and press **Salva in libreria**.
- **Existing song** — Select the pencil on the library card and choose **Cerca testo**. Keep your credits, use the supplied ones or combine them. **Sostituisci nell’editor** changes the draft. **Salva modifiche** updates every setlist that uses the song.

For existing songs, both lyrics and timing searches start with `Title - Artist` on LRCLIB. You can add the album to narrow the search. If VocalSheet has the LRCLIB ID, **Cerca la versione importata** retrieves that edition directly. When it appears in the list, it comes first with the label **Versione importata**. Other results are ranked locally using the words, title, artist, album and recording length. Timing searches compare the markers that transfer to your saved words. Check the recording even when the ID matches.

VocalSheet sends only the metadata needed for each search you request. Better Lyrics, QQ Music and KuGou share one service and rate limit. Some searches require a key that VocalSheet does not supply. Try LRCLIB or enter the lyrics manually. See the [provider checks and limits](docs/piano-ricerca-testi.md).

Use material you have permission to store, edit, print and export. **Crediti / copyright** appears on screen and on exported sheets.

### Find cover art

When you select **Verifica e modifica** for a new song, VocalSheet searches Deezer by title and artist. If it finds no clear match, it tries YouTube Music via yt-dlp. Album and duration help distinguish editions locally. YouTube thumbnails can be video stills. Check the preview, choose **Altre cover** for alternatives or **Senza cover** to skip. If you edit the title, artist or album, select **Cerca cover online** to refresh the suggestion.

**Salva in libreria** saves the song even if the image is unavailable. If you save during a slow search, VocalSheet waits up to four more seconds for a suggestion. The cover is shared by all setlists and stored privately in your local database and backups.

- **Libreria brani → Modifica cover** lets you search online or upload a JPEG, PNG or WebP file up to 5 MiB. Confirm with **Salva cover**.
- **Recupera copertine mancanti** searches the whole library, skipping existing artwork and ambiguous results. You can stop the run and keep the covers already saved.
- In **Audio del brano → Cerca e scarica**, select a result’s thumbnail to use it without downloading or linking the audio. Downloading an MP3 also tries to fill an empty cover. Existing images are preserved.

### Save and recover synchronized lyrics

1. Save the lyrics and attach the vocal recording as **Traccia con voce**. Go to **Modifica brano → Sincronizzazione → Cerca sincronizzazione online**. The comparison uses the saved words. Any draft stays in the editor.
2. Choose a single source or **Confronta fonti** to search LRCLIB and Unison together by `Title - Artist`. Under **Includi altre fonti**, add a song link or track ID from Apple Music for Paxsenix and optionally one of Better Lyrics, QQ Music or KuGou. Only the numeric track ID goes to Paxsenix. If you select Unison individually, you can also look up the associated YouTube Music video by ID. Unison and Paxsenix are timing sources only. Check the [terms, availability and results for 22 songs](docs/karaoke-cataloghi.md).
3. **Solo parole e frammenti** narrows the list. **Parola per parola** means every singable word in your saved text has a start. Check explicit ends, missing lines and warnings. Expand **Catalogo e marcatori** for the source counts. A dash means an unknown boundary. LRCLIB Lyricsfile and LRC remain separate.
4. Choose **Confronta tempi** to open **Verifica**. Use the mini player or expand **Confronta verso per verso** and select a timestamp. Switch **Versione in ascolto** during playback to compare versions on the same track. Each result keeps its trial delay in milliseconds while you navigate back and forth. Positive values move the lyrics later. You can select **Salva sincronizzazione** without playing the track. **Sostituisci sincronizzazione** discards previous corrections.
5. Return to **Sincronizzazione → Brano** to inspect **Versi e tempi salvati** or download an LRC. **Parziale** on an export means some lines have no usable start. The original LRC also works for the backing track by default. A verified adjustment enables a separate LRC for that track. Keep a full backup to preserve words, line ends, corrections and maps.

All setlists share the timing. Changing even spaces or line breaks can invalidate it. **Annulla** keeps your draft. **Salva ed elimina sincronizzazione** removes the timing and backing map across setlists. Removing the vocal recording keeps both. A different vocal recording shows **Da verificare**. Use **Cerca testo** separately to change the words.

For **SimpMusic**, choose it under **Fonte dei tempi** and open the title and artist search or the linked YouTube Music video. Copy **Synced lyrics** from [SimpMusic Lyrics](https://lyrics.simpmusic.org/), paste it into VocalSheet and choose **Confronta tempi**. VocalSheet parses the LRC locally. If only line starts are available, use **Testo integrale** to jump to them and **Crea o correggi manualmente** to add ends for highlighting.

This [timing workflow](docs/karaoke-fase2.md) runs without the audio companion. Online timing availability varies by service and recording.

### Sing from a setlist

Select a song and open **Karaoke** (the microphone beside **Solo lettura**). Click or tap a lyric in the singing view or **Testo integrale** to jump to its start. Playback continues if the track is playing and stays paused otherwise. In **Testo integrale**, selecting the timestamp also starts playback. Use ← and → to browse songs, Space to play or pause outside controls and Esc to return to the same A4 page and zoom.

Select **Base senza voce** in the player to sing along immediately. Uploaded and locally generated backing tracks use the original timestamps, even if the files differ slightly in length. Switching either way keeps your position and playback state. Later timing edits apply to both tracks in all three modes.

Choose **Modalità di canto** above the lyrics. Your account remembers the choice across songs and sessions.

- **Parole automatiche** (default) follows saved times and estimates missing word boundaries locally. The caption under the lyrics tells you when a boundary is estimated.
- **Parole precise** follows saved word starts. For [LRCLIB words](docs/karaoke-parole-lrclib.md) with a start only, the highlight can run to the next word in the same line or the explicit line end for the final word, up to 1.5 seconds apart. Uncertain intervals stay blank. A fully timed phrase with no usable words lights up as a whole.
- **Frasi** highlights whole lines with a known start and end.

The current word fills with color as you sing. Reduced motion keeps a static highlight. **Schermo intero** gives the lyrics more room and keeps the player available. [How word timing works](docs/karaoke-canto.md) explains pauses, long notes and partial timing. Estimates stay out of the editor, saved timing, LRC and backups. Updated readers support the optional mode preference in portable backups.

- **Ascolto** adjusts when lyrics appear during playback. If they appear too early, choose **Ritarda**. If they appear too late, choose **Anticipa**. Each press shifts the lyrics by 50 ms. You can also drag the slider, enter milliseconds or choose **Azzera** to reset. This applies across songs until you exit karaoke and leaves saved timings unchanged.
- **Cerca sincronizzazione online** opens the same comparison as the song editor. Once saved, the lyrics, timings and audio work with just the local server.
- In **Crea o correggi manualmente**, select a lyric and drag across the lane below the waveform to place it. Drag a verse to move it or pull its edges to adjust its timing. A dashed block has a missing boundary. During playback you can also use **Segna inizio** and **Segna fine**, or **Attiva marcatura** to mark starts with Space. Expand **Parole e frammenti** to edit individual times. Use **Salva correzioni** before leaving. Drafts live in memory.
- For a different intro, tempo or arrangement, open **Regola sincronizzazione base**. Pair matching musical points, using separate sections for cuts. Listen with **Prova sulla base**, choose **Verificata** and save. **Personalizzata** marks an active adjustment. Switching versions outside its sections pauses playback. **Incompatibile** keeps the backing track available for listening only. Use **Ripristina sincronizzazione originale** in the same editor to clear the adjustment or that choice. Removing the vocal recording keeps the saved timing and any adjustment.

See the [karaoke guide](docs/karaoke-fase3.md) for looping, shifts, device delay, partial coverage and recovery after conflicts.

## Audio and rehearsal

Select the waveform on a song card to open **Audio del brano → File salvati**. Choose **Carica file** to attach an **original** or a **backing track**. The round button on a saved file or song card plays and pauses the track. Use the version selector in the bottom player to switch tracks at the same point in the song. Playback continues as you browse. Selecting another lyric sheet stops it.

Use **− / +** to try a shift of up to **12 semitones** in either direction. Press the number to reset. From a setlist, open **PITCH → Salva nella scaletta** to keep the setting for both tracks. A dot marks an unsaved change. Library trials are temporary. Pitch changes leave the files, lyrics and chords intact.

**How long is the set?** VocalSheet adds up the verified lengths of saved originals. A song with only a backing track or catalog link shows **—** and adds zero to the total.

<details>
<summary><strong>File formats and limits</strong></summary>

Upload MP3 or mono/stereo PCM WAV at 8 or 16 bits. Defaults are 100 MiB and two hours per file, 10 GiB of audio per account and two simultaneous uploads per account. Adjust the `VOCALSHEET_AUDIO_*` values in [.env.example](.env.example) through your private `.env`. Startup cleanup removes unreferenced files older than seven days, so disk usage can temporarily exceed the active quota.

Switching tracks preserves the position and playback state. A shorter track stops at its end. If your browser cannot process pitch, choose explicitly whether to play the original. Large shifts can change the timbre. See [pitch processing and tests](docs/audio.md#cambio-di-tonalità-nel-player).

</details>

<details>
<summary><strong>Optional catalog downloads · YouTube Music and Deezer</strong></summary>

Open **Cerca e scarica** and press **Enter** or the magnifying glass to search. When Deezer offers a preview, use the round play button beside the result to listen. Choose **Scarica MP3** to save an original. The chain icon beside **Scarica MP3** links the catalog entry without downloading. The external link icon opens the track on YouTube Music or Deezer in a new tab. A successful download saves the audio and provider link together. It preserves the lyrics, backing track and other provider link. A failed download leaves the existing file in place.

| Provider | Search | Full download |
| --- | --- | --- |
| YouTube Music | External yt-dlp 2026.10.21+ | Also requires FFmpeg. Available to signed-in users without YouTube cookies. |
| Deezer | Public search and previews where available | Local administrators only. Set a personal `VOCALSHEET_DEEZER_ARL` in `.env` and restart the server. |

On Windows, VocalSheet looks for `yt-dlp/yt-dlp.exe` and `ffmpeg/ffmpeg.exe` under `%LOCALAPPDATA%/VocalSheet/tools/`, then checks `PATH`. Other systems use `~/.local/share/vocalsheet/tools/`. You can override both paths in `.env`.

Availability varies by account, region and catalog. The [audio guide](docs/audio.md) distinguishes a live YouTube Music trial from simulated tests. Full Deezer downloads remain unverified against the live service.

</details>

<details>
<summary><strong>Optional Windows companion · Generate a backing track locally</strong></summary>

**VocalSheet Audio 0.4.1 is a development build.** Licensing, signing and [clean Windows checks](companion/audio/packaging/windows-clean.md) remain open. The installer is available only if a local administrator has supplied it. The model requires a separate download and explicit consent.

1. In **Impostazioni → Audio locale**, choose **Scarica installer Windows** if available. Install and launch the companion.
2. Select **Installa modello**, approve the download and wait for **Modello MDX pronto**.
3. Choose **Collega VocalSheet Audio** in the browser. Compare the origin and code, then choose **Approva** in the companion.
4. Open **Audio del brano → Crea una base** and generate from a saved original of up to five minutes and 100 MiB. Keep the companion running. Wait for **Generazione avviata: puoi chiudere la pagina** before closing the browser.
5. Open the bell notification, choose **Ascolta base generata** and press play. Select **Salva base nel brano** to save the result. You can also download or discard the draft.

MDX runs on the CPU and produces stereo 44.1 kHz, 256 kbit/s MP3. Some vocals may remain. Closing the companion interrupts processing. Only delivery of an already completed result can resume after a restart. Signing out or revoking the originating session invalidates the job authorization.

Each account can have one active generation and up to 20 ready drafts within its quota. Drafts expire 24 hours after receipt. Opening a notification leaves the draft available. Save important results before backing up.

**Installer setup.** Set `VOCALSHEET_AUDIO_INSTALLER` to a trusted local executable outside the repository and restart the server. The default is `%LOCALAPPDATA%/VocalSheet/downloads/VocalSheetAudio-setup.exe`, falling back to `~/.vocalsheet/downloads/VocalSheetAudio-setup.exe` without `LOCALAPPDATA`. The authenticated download endpoint returns HTTP 503 for a missing or invalid installer.

The companion listens on `127.0.0.1:47831` and accepts local HTTP origins on ports 5173, 4173 and 3000 only. Pair again after a reload or sign-out. See the [companion setup guide](companion/audio/README.md), [protocol](companion/audio/protocol.md) and [test results](companion/audio/benchmark.md).

</details>

## Accounts and data safety

Each account has its own songs, setlists, artwork, settings and audio. Administrators manage accounts through **Amministrazione → Gestione utenti**. They can create users, reset passwords and revoke sessions. The app keeps other users’ libraries private, though the machine owner can access the underlying files. There is no public registration.

<details>
<summary><strong>Passwords and administrator recovery</strong></summary>

Temporary passwords appear once and must be changed on first sign-in. Sessions expire after 24 hours of inactivity or seven days in total. The app protects the last active administrator from being disabled.

To recover an existing administrator, stop ongoing operations and run `npm run admin:recover`. Enter the email and new password at the prompts. Recovery reactivates the account and revokes its sessions. Keep passwords out of command arguments.

</details>

**If a save fails**, keep the tab open. Unsaved edits live in memory. **Riprova** checks for changes before retrying. If another tab has saved changes or you’re unsure whether a new song was created, download **Copia di emergenza** before reloading. The emergency copy includes cached covers and lists missing attachments. It contains **no audio files**.

## Backups

| What you need | What to keep |
| --- | --- |
| Move one account’s music | A portable `.vsb` archive with the saved workspace, covers, confirmed audio, timing and backing maps |
| Recover the whole installation | A private SQLite snapshot and its adjacent `.media` directory, including all users’ saved audio |
| Recover unsaved text edits after a conflict | An emergency copy from the affected tab. Audio, timing and maps are excluded |

### Portable account backup

Go to **Impostazioni → Dati e backup → Esporta backup**. Save any generated tracks you want to keep first. Unsaved drafts, temporary jobs and regenerable videos are excluded. Use the updated app to read archives containing synchronized lyrics. The previous v2 reader rejects the new optional field.

After confirmation and validation, **Importa backup** replaces the current account’s workspace, including its audio and timing. Credentials and other accounts stay intact. **Export the current workspace first**, especially before importing an older archive or a version 1 JSON file, which contains neither audio nor timing.

<details>
<summary><strong>Format and compatibility</strong></summary>

The [version 2 archive](docs/audio.md#contratto-del-backup-versione-2) uses `vocalsheet-database-backup`, a 100 MiB manifest limit and SHA-256 checks for attachments. The normal cover and audio limits apply. Use the current app to preserve per-setlist layout, notes and pitch. Versions that only support JSON cannot read `.vsb`.

Older v1 and v2 imports convert historical song IDs and references. Legacy song notes move to the setlists that use the song. Notes for songs outside any setlist have no destination and are dropped. Older editorial key, BPM and duration fields are removed. Keep the original file and export a fresh archive after conversion. VocalSheet leaves legacy browser storage untouched and rejects its old backups.

</details>

### Full installation snapshot

> [!IMPORTANT]
> For a pre-upgrade recovery copy, follow the [offline procedure](docs/conversione-brani.md) before opening the database. The snapshot command can trigger migrations. Snapshots include password hashes and sessions, and exclude unsaved audio drafts.

<details>
<summary><strong>Create and restore an installation snapshot</strong></summary>

Choose a new destination outside the repository in a private directory with owner-only permissions. SQLite snapshots support an active write-ahead log (WAL). The command refuses to overwrite an existing destination.

```powershell
npm run db:backup -- C:\VocalSheet-backups\installation.sqlite
```

Keep `installation.sqlite` and its adjacent `installation.sqlite.media` directory together. The database alone is incomplete when it references audio.

1. Stop all servers, the companion and any commands using the database.
2. Preserve the current database, any `-wal` and `-shm` files, and the complete media directory together in a private location.
3. Set `VOCALSHEET_DB` to a new file path that does not exist and `VOCALSHEET_MEDIA_DIR` to an empty directory.
4. Run the restore command from the repository root.

```powershell
npm run db:restore -- C:\VocalSheet-backups\installation.sqlite
```

Restore checks database integrity and attachment hashes before finalizing the database. Restart the server and sign in. Passwords and sessions return to their snapshot state. Use `npm run admin:recover` if you need to revoke an administrator’s sessions.

</details>

## Development

VocalSheet uses **vanilla JavaScript modules**, Vite, custom CSS, Lucide icons, jsPDF and SQLite through better-sqlite3. The browser loads fonts from Google Fonts when online and falls back to system fonts offline.

| Command | What it checks |
| --- | --- |
| `npm test` | Node tests for the model, pagination, database, API, authentication, backups, providers and jsdom flows |
| `npm run build` | Local production build in `dist/` |
| `npm run test:browser` | Playwright flows including sign-in, keyboard and mobile use, A4 layout, print, PDF and lyrics |
| `npm audit` | Dependency advisories |

Install Chromium with `npx playwright install chromium` only if missing. Playwright starts Vite or reuses `127.0.0.1:5173`. Check that any running server belongs to this checkout. Use an isolated copy without personal configuration and a temporary database/media pair, since starting Vite can run migrations. Browser tests use temporary profiles and forward API requests to temporary servers. Provider fixtures do not establish live service availability.

### Explore the code

| Area | Start here |
| --- | --- |
| Library and setlists | [UI and actions](src/main.js) · [Workspace model](src/model.js) · [Save queue](src/api-client.js) |
| Lyrics and sheets | [Search panel](src/lyrics-search.js) · [Provider adapters](server/lyrics/) · [Pagination](src/pagination.js) · [Print CSS](src/style.css) |
| Rehearsal | [Player](src/audio-player.js) · [Pitch](src/audio-pitch.js) · [Audio storage](server/audio-storage.mjs) · [Windows companion](companion/audio/) |
| Karaoke | [Singing view](src/karaoke-view.js) · [Manual editor](src/karaoke-editor.js) · [Timing and map validation](src/karaoke.js) |
| Server and data | [API](server/app-api.mjs) · [Authentication](server/auth.mjs) · [Database](server/db.mjs) · [Backups](server/backups.mjs) · [CLI](server/cli.mjs) |

Most technical guides are in Italian. Start with the [architecture](docs/architecture.md), [design decisions](docs/decisions.md), [audio guide](docs/audio.md) or [local development instructions](AGENTS.md).

<details>
<summary><strong>Companion diagnostics and design notes</strong></summary>

If you already have the Windows development environment described in the [companion guide](companion/audio/README.md), start the local service from the repository root.

```powershell
$audioDev = Join-Path $env:TEMP 'vocalsheet-audio-development'
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py --root "$audioDev/runtime" serve
```

Keep the native window open. The connection and file-based MDX tests in settings use temporary results that expire after five minutes. Generating a track from a saved song requires a companion with `durable-mdx-v1` support.

For background, see the [audio integration plan](docs/piano-audio.md), [vocal separation plan](docs/piano-vocal-remover.md) and [karaoke plan](docs/piano-karaoke.md). The [timing experiment](docs/karaoke-fase1.md) runs separately from the app.

</details>

## License

VocalSheet’s original code is available under the [MIT License](LICENSE). Libraries, codecs, runtimes and models retain their own licenses. See the [companion’s third-party notices](companion/audio/THIRD_PARTY.md).
