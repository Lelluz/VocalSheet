<div align="center">

# 🎙️ VocalSheet

**Your songs. Your setlists. Ready for the stage.**

A local studio for singers to organize a song library, build setlists,<br>
prepare A4 lyric sheets, and rehearse with private audio tracks.

![JavaScript](https://img.shields.io/badge/JavaScript-ESM-f7df1e?style=flat-square&logo=javascript&logoColor=black)
![Vite](https://img.shields.io/badge/Built_with-Vite-646cff?style=flat-square&logo=vite&logoColor=white)
![SQLite](https://img.shields.io/badge/Storage-SQLite-003b57?style=flat-square&logo=sqlite&logoColor=white)
![Local only](https://img.shields.io/badge/Runs-locally-16803c?style=flat-square)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)

[Quick start](#quick-start) · [Features](#features) · [Musixmatch](#musixmatch) · [Audio](#audio-and-rehearsal) · [Backups](#backups) · [Development](#development)

</div>

---

> [!NOTE]
> VocalSheet runs on your own computer. No ChatGPT account, hosting service, or deployment is required. The application interface is in **Italian**; this guide keeps its Italian button names so you can find them in the app.

## Features

| | What you can do |
| --- | --- |
| 🎵 **Song library** | Create and edit songs, search by title, artist, or album, and manage lyrics, credits, and cover art. |
| 📋 **Setlists** | Build, duplicate, search, and reorder setlists with drag & drop or accessible move controls. |
| 📄 **A4 lyric sheets** | Preview automatic pagination in one or two columns, with your choice of font, size, and live notes for each setlist. |
| 🖨️ **Print & PDF** | Export a full setlist, the current page, or ranges such as `1-3, 5`, using the same pagination as the preview. |
| 🎤 **Stage mode** | Read lyrics with keyboard navigation and a responsive layout that also works on smaller screens. |
| 🎧 **Rehearsal audio** | Keep an original track and a backing track for each song, switch versions, and adjust pitch from −12 to +12 semitones. |
| 🔗 **Provider connections** | Compare lyrics from four sources and search for audio separately through YouTube Music or Deezer. |
| 🔒 **Private workspaces** | Keep each account's library and settings in local SQLite, with private media files and portable backups. |

Songs are shared by ID across your setlists: editing a library song updates every setlist that uses it. **Layout, live notes, and saved pitch belong to each setlist**, so different performances can have different settings.

New accounts start with an empty library and no setlists.

## Quick start

> [!IMPORTANT]
> **Upgrading an existing installation?** Opening the database automatically runs migration 009, even from the backup command. Stop writers and verify recovery from a private offline copy of the database and the entire media directory first. Follow the [conversion and recovery procedure](docs/conversione-brani.md) before starting any command that opens the database.

### Requirements

- **Node.js 22.9+** for the server. The full development suite requires **22.22.2+, 24.15+, or 26+** because of jsdom. Development has been verified on Windows with Node 24.16.
- **npm**, included with Node.js.
- A current browser. **Chrome, Edge, or Brave** is recommended for the Musixmatch extension and AudioWorklet pitch processing.

Run these commands from the checkout root in **PowerShell**:

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run admin:init
npm run dev
```

Open **[127.0.0.1:5173](http://127.0.0.1:5173)** and sign in with the administrator account you just created.

`admin:init` prompts for email, name, and a hidden password. It only runs when no administrator exists; there are no default credentials. Keep an existing `.env` file intact. Musixmatch does not require an API key.

### Run the local build

```powershell
npm run build
npm start
```

The app and `/api` are served together at **[127.0.0.1:3000](http://127.0.0.1:3000)** by default. Set `PORT` to configure this server's port.

| Mode | Command | Local address |
| --- | --- | --- |
| Development | `npm run dev` | `http://127.0.0.1:5173` |
| Build preview | `npm run preview` | `http://127.0.0.1:4173` |
| Built app + API | `npm start` | `http://127.0.0.1:3000` |

All servers bind to **`127.0.0.1`**. Vite uses fixed ports and reports an error if one is occupied. Press `Ctrl+C` to stop a server. These commands do not upload or publish the project.

### Local configuration

Use [.env.example](.env.example) as a reference; keep credentials in the untracked `.env` file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VOCALSHEET_DB` | `data/vocalsheet.sqlite` | Private SQLite database |
| `VOCALSHEET_MEDIA_DIR` | `data/media` | Private audio storage |
| `PORT` | `3000` | Built app server port |
| `VOCALSHEET_SECURE_COOKIE` | `0` | Cookie setting for local HTTP |
| `VOCALSHEET_DEEZER_ARL` | Empty | Optional personal Deezer session for admin downloads |
| `VOCALSHEET_YTDLP_PATH` | Automatic lookup | Optional yt-dlp executable path |
| `VOCALSHEET_FFMPEG_PATH` | Automatic lookup | Optional FFmpeg executable path |
| `VOCALSHEET_AUDIO_INSTALLER` | Local Windows lookup | Optional companion installer path |

Keep **the database and media directory together**: each media directory belongs to one installation. Both are outside `dist/` and excluded from Git. Relative paths resolve from the checkout root. Use the same paths for development, preview, the built app, and administrative commands.

Vite reads `.env` and its mode-specific variants; Node commands read `.env`. Sessions use cookies, so changing the hostname requires signing in again. Network hosting is outside this local configuration and would require a separate HTTPS setup.

## A typical workflow

1. **Build your library.** Add songs manually or open **Aggiungi brano → Cerca online**. Edit lyrics, credits, and cover art as needed.
2. **Assemble a setlist.** From a library card, press **+** to open **Aggiungi alle scalette**, select one or more destinations, and confirm. Existing entries are marked **Già presente** and are not duplicated.
3. **Prepare each performance.** Reorder songs and use **Impostazioni nella scaletta** for live notes and saved audio pitch. Adjust the setlist's page layout through **Impostazioni di impaginazione** or **A4 verticale**.
4. **Rehearse.** Open **Audio del brano**, upload or download tracks, and use the persistent player while browsing.
5. **Take it to the stage.** Use stage mode, print A4 sheets, or export selected pages to PDF.

**Le mie scalette** supports search, sorting, and pages of 20 results. The sidebar keeps up to five shortcuts, including the active setlist. Returning to the list preserves its search, sorting, and page during the current session.

### Reading, layout, and accessibility

- Setlists start with **DM Sans, 17 px, one column, and visible notes**. Duplicating a setlist also copies layout, notes, and pitch.
- Lyrics can use section headings such as `[STROFA]`, `[RITORNELLO]`, and `[BRIDGE]`.
- Preview zoom ranges from **50% to 300%**. Use the wheel over the sheet to zoom and drag with the left mouse button to pan; scroll beside the sheet to move through the document.
- With preview focus, use **+ / −**, **arrow keys**, and **Home**. **Ricentra foglio** restores the initial view. Zoom and pan do not affect print, PDF, or stage mode.
- Stage navigation supports **arrows**, **Page Up / Page Down**, and **Space**; **Esc** exits.
- Lists and sheets scroll independently on desktop and stack on mobile. Scroll areas are keyboard accessible, and the player reserves space without covering content.
- Choose **Sistema / Chiaro / Scuro** under **Impostazioni → Aspetto**. A4 sheets stay white. Motion effects respect reduced-motion preferences.

### PDF and printing

Preview, print, and PDF share pagination based on actual Canvas text measurements. Long words wrap, section headings stay with their opening lines, and continuation pages repeat the header.

> [!TIP]
> The jsPDF export embeds a double-resolution Canvas image: **PDF text is rasterized and cannot be selected**. Use **Stampa → Save as PDF** in your browser for selectable text.

The round pencil button on the A4 preview opens **Modifica testo**. Editing controls and the audio player are excluded from stage sheets, print, and PDF.

## Find and compare lyrics

1. Open **Aggiungi brano → Cerca online**. Enter a title and artist, optionally an album, then press Enter or **Cerca su LRCLIB**. No extension, external sign-in, personal key or audio software is required.
2. Choose **Cerca anche su…** to search Better Lyrics, QQ Music or KuGou. Each search starts only on request. **Rivedi** recalls the last successful search for that source in this panel. The last three sources share a service and a rate limit. A key request leaves availability unknown. You can try another source or use **Scrivila tu**.
3. Open **Anteprima** to check the full text, edition and credits. Missing metadata is marked as unconfirmed. **Verifica e modifica** opens an editable draft with the search terms filling any gaps. Confirm the details, optionally check the active setlist, then choose **Salva in libreria**. Use **Modifica cover** to add artwork yourself.
4. For an existing song, open **Modifica → Cerca testo**. Search terms do not change the song details. Keep your credits, choose the supplied ones or combine them when space permits. **Sostituisci nell’editor** changes the draft. **Salva modifiche** updates all setlists sharing the song. Esc backs out of the preview, cancels a search or returns to the editor.

Only search metadata goes to the providers. Saved lyrics remain editable with the local server running even when external services are offline. Check that you have permission to store, edit, print and export each work and keep required credits. A provider response does not establish those rights or guarantee the correct edition.

## Musixmatch

This separate, transitional import option uses a local browser extension for **Brave, Chrome, or Edge**. Sign in normally on Musixmatch in your browser; VocalSheet needs no API key, copied cookies, or Google credentials.

### Install and connect

1. After signing in to VocalSheet, open **Come installare l’estensione**, choose **Scarica estensione ZIP**, and extract it to a permanent folder.
2. Open `brave://extensions`, `chrome://extensions`, or `edge://extensions` in the same browser.
3. Enable developer mode and choose **Load unpacked**. Select the extracted `vocalsheet-musixmatch` folder containing `manifest.json`. Developers can select [`extension/musixmatch`](extension/musixmatch) directly.
4. Reload VocalSheet and open **Impostazioni → Musixmatch**.
5. Press **Collega Musixmatch**, complete any sign-in request in the opened tab, then return to VocalSheet and search.

Keep the extension folder after installation. After updating its files, reload the extension in the browser's extensions manager and reload VocalSheet.

Each VocalSheet tab uses a dedicated Musixmatch tab. Leave it open while searching or importing; other Musixmatch tabs remain available. Reloading VocalSheet can recover the link, while restarting the browser or extension may require reconnecting. **Scollega** removes the link without signing out of Musixmatch or closing its tab.

The **Aggiungi brano → Musixmatch** tab checks the connection when opened and when you return to VocalSheet. **Gestisci collegamento** opens connection controls; **Torna alla ricerca** or **Esc** returns without losing search fields or results.

### Transitional imports

- The transitional tab saves a local song with the supplied lyrics and credits. External links and track identifiers are discarded. Use **Modifica → Cerca testo** to replace lyrics. Existing songs can no longer be synchronized through the old connection.
- **Crediti / copyright** supplies attribution on preview, stage, print, and PDF. Check the credits even for partial texts and keep required attribution.
- Failed lyric retrieval offers **Riprova** or **Aggiungi senza testo**. Failed cover import offers retry or **Salva senza cover**. **Modifica cover** accepts JPEG, PNG, or WebP up to **5 MiB**, or removes the current image.

<details>
<summary><strong>Connection, privacy, and provider limits</strong></summary>

The extension navigates Musixmatch search and lyric pages and parses `__NEXT_DATA__`, preserving lyric line breaks and attribution. Canonical lyric redirects are accepted only when the returned identity matches the requested song.

Only normalized metadata and the requested lyrics return to VocalSheet. The extension does not request the `cookies` permission or send cookies, tokens, passwords, or complete provider responses to the local app or Node server. Session storage holds linked tab IDs. The bridge runs only in the main frame of marked VocalSheet pages on local HTTP `127.0.0.1` or `localhost`; provider permissions cover `https://www.musixmatch.com/*`.

Saved covers are private database BLOBs served through authenticated `/api/covers/:id` requests. Provider cover acquisition permits only the exact HTTPS CDN `s.mxmcdn.net`, with no redirects, public DNS pinned to the connection, and size, MIME, and file-signature checks. Unsaved search results may display remote images.

This option uses the extension with no implicit Node proxy fallback. Diagnostic `/api/search` and `/api/lyrics` endpoints are disabled by default; `VOCALSHEET_DIAGNOSTICS=1` enables them for authenticated administrators without sharing the browser session. Legacy `MUSIXMATCH_API_KEY` and UI `VITE_API_BASE` settings are ignored.

Musixmatch requires Internet access and may request sign-in or restrict content. The extension does not bypass site checks or guarantee that `403` responses disappear. Use lyrics you have the right to use. Library editing, setlists, and PDF export do not require Musixmatch.

</details>

## Audio and rehearsal

Each song can hold two private, immutable audio assets: an **original vocal track** and a **backing track**. The **Audio del brano** panel has three tabs:

| Tab | Purpose |
| --- | --- |
| **File salvati** | Listen to saved tracks and upload an original or backing track. |
| **Cerca e scarica** | Search YouTube Music or Deezer, download an original, or associate a catalog result. |
| **Crea una base** | Connect VocalSheet Audio, generate a backing track, preview it, and explicitly save it. |

Tabs preserve searches, selected files, and jobs. Use arrows, Home, and End to navigate them with the keyboard.

### Local files and playback

Supported formats: **MP3** and **mono/stereo 8-bit or 16-bit PCM WAV**.

| Default limit | Value |
| --- | --- |
| File size | 100 MiB |
| Track length | 2 hours |
| Audio quota | 10 GiB per account |
| Concurrent uploads | 2 per account |

Configure limits through `VOCALSHEET_AUDIO_*` in [.env.example](.env.example). Unreferenced files are physically cleaned up at startup after seven days, so disk usage may temporarily exceed the active attachment quota.

The card's **Play** button opens a persistent bottom player with version selection, position, volume, and play/pause. Browsing preserves playback; selecting another lyric sheet stops it without autoplay. Switching original/backing versions preserves position and playback state; a shorter version stops at its end. Closing the Audio panel keeps playback running. Local playback works without Internet while the server is running.

Setlist durations come only from verified, saved **original** audio. Songs without an original display **—** and contribute zero to the total, even if they have a backing track or catalog association. Editorial BPM, duration, and key fields are no longer song metadata.

### Pitch for each performance

Use **− / +** beside **PITCH** for **−12 to +12 semitones**, preserving speed and duration. Press the number to reset to zero. From a setlist, **PITCH** or **Impostazioni nella scaletta** opens the panel where **Salva nella scaletta** confirms the setting for both audio versions. A dot marks an unsaved trial; library and preview trials start at zero and remain temporary.

Pitch changes do not alter files, lyrics, or chords and do not appear on printed sheets. Web Audio/AudioWorklet support is required. If processing is unavailable, playback waits for an explicit choice to use the original. Large shifts may affect timbre and quality; assess them by listening. [Contract and verification](docs/audio.md#cambio-di-tonalità-nel-player).

### YouTube Music and Deezer

**YouTube Music** is selected whenever the panel opens. Searches show up to six candidates without automatically choosing one. **Scarica MP3** saves the selected original track; **Altre opzioni** includes association without downloading and the provider link. Deezer also offers previews when available.

| Provider | Setup | Availability notes |
| --- | --- | --- |
| **YouTube Music** | External **yt-dlp 2026.10.21+** and **FFmpeg**; no YouTube cookies. Available to authenticated users. | A real trial download is documented separately from simulated tests. |
| **Deezer** | Personal `VOCALSHEET_DEEZER_ARL` in the existing `.env`, followed by a server restart. Full downloads are restricted to local administrators; search and previews need no credentials. No Python or FFmpeg required. | Simulated download flow verified; real-service download remains unverified. Availability depends on account, region, catalog, and provider. |

YouTube tooling is looked up under `%LOCALAPPDATA%/VocalSheet/tools/` (`yt-dlp/yt-dlp.exe`, `ffmpeg/ffmpeg.exe`), then `PATH`; other systems use `~/.local/share/vocalsheet/tools/`. Override executable paths with `VOCALSHEET_YTDLP_PATH` and `VOCALSHEET_FFMPEG_PATH`, without extra arguments. Processing streams into private storage, without personal cookies or tool configuration.

Downloads atomically save the audio and selected provider association. They preserve lyric metadata, any backing track, and the other provider association. Catalog covers remain temporary. Removing an association does not replace audio, and a failed download preserves the previous file. [Provider configuration and limits](docs/audio.md).

### Generate a backing track locally

The optional **Windows VocalSheet Audio 0.4.1** companion brings model setup, connections, and jobs into one window.

1. Under **Impostazioni → Audio locale** or **Audio → Crea una base**, choose **Scarica installer Windows** if a local installer is available. Install and launch it.
2. In the companion, press **Installa modello** in step 1 and explicitly approve the model download. Wait for **Modello MDX pronto**. Update the companion if step 1 is missing.
3. Press **Collega VocalSheet Audio** in the browser, compare the origin and code, and choose **Approva** in the native window.
4. Generate from a saved original of up to **five minutes / 100 MiB**. The flow is **Collega → Genera → Ascolta e salva**.
5. Choose **Ascolta base generata**, then press Play in the player. **Salva base nel brano** explicitly confirms any replacement. You can also download or discard the result.

MDX runs on CPU and produces stereo **44.1 kHz / 256 kbit/s MP3**. Residual vocals, noise, or attenuated instruments may remain. The preview uses a bounded audio window; reopen it to restart from the beginning.

Wait for **Generazione avviata: puoi chiudere la pagina** before closing the browser. Once accepted, the companion continues processing and delivers a private draft directly to the backend. Keep the companion running: closing it interrupts inference without a checkpoint. Only delivery of an already complete result can resume after restart. Logout or session revocation invalidates the job delegation.

The header bell lists ready, unsaved drafts, including after signing back into the same account. Opening a notification selects that exact job without removing or saving it. Drafts remain until saved, discarded, or expired, and last **24 hours from receipt**. You can preview or download them without reconnecting the companion. Only confirmed audio is included in portable backups.

Generate successive tracks without discarding earlier drafts. Limits remain **one active generation** and **20 ready, unsaved drafts per account**, plus the audio quota. Each confirmed save immediately frees a draft slot. **Genera un’altra base** starts another result for the same song; a new generation requires an active companion connection.

> [!IMPORTANT]
> The companion installer is a **local development artifact**. Licensing, signing, and clean-Windows installer checks remain open; `releaseReady` is `false`. Model weights require separate consent. The project's MIT license does not grant rights to third-party models or bundled components. See [third-party materials](companion/audio/THIRD_PARTY.md), [test evidence](companion/audio/benchmark.md), and the [clean-Windows checklist](companion/audio/packaging/windows-clean.md).

<details>
<summary><strong>Companion setup and developer diagnostics</strong></summary>

The server streams the installer selected by `VOCALSHEET_AUDIO_INSTALLER`, using an absolute path or a path relative to the checkout. With no override, Windows looks for `%LOCALAPPDATA%/VocalSheet/downloads/VocalSheetAudio-setup.exe`; without `LOCALAPPDATA`, the fallback is `~/.vocalsheet/downloads/VocalSheetAudio-setup.exe`. Keep it outside the repository, `public/`, and `dist/`. Replace the file to update the download; restart the server after changing the variable. No online update lookup occurs.

`GET /api/downloads/audio-installer` also supports HEAD and requires an authenticated account after any mandatory password change. Missing or invalid installers return 503 and are shown as unavailable in the UI.

For an already prepared Python development environment, without reinstalling dependencies or downloading weights:

```powershell
$audioDev = Join-Path $env:TEMP 'vocalsheet-audio-development'
& "$audioDev/venv/Scripts/python.exe" companion/audio/entry.py --root "$audioDev/runtime" serve
```

Keep the native connection window open. Settings retain a connection exchange test up to **1 MiB** and a file-based MDX test using an installed model. These temporary test results expire five minutes after completion; revocation, logout, lease expiry, and native shutdown stop workers before cleanup. Generation/download alone does not modify a song.

The native service binds to `127.0.0.1:47831` and accepts exactly the HTTP origins `127.0.0.1:5173`, `:4173`, and `:3000`. It reports an occupied port rather than choosing another. Pairing lasts 60 seconds, the connection lease is 45 seconds, and its absolute lifetime is one hour. Reload/logout require new pairing; accepted durable jobs have a separate lifecycle. Launching the executable without arguments starts the service; `lab` opens the separate developer laboratory.

Durable generation requires `durable-mdx-v1` (introduced in 0.4.0/protocol 1); historical 0.3.0 bundles need updating. See the [companion guide](companion/audio/README.md), [local protocol](companion/audio/protocol.md), and [audio contract](docs/audio.md).

</details>

## Accounts and data safety

Each account has a private library, lyrics, covers, setlists, and settings in SQLite, plus private audio in the media directory. Existing legacy LocalStorage is ignored without being read, changed, or cleared; legacy browser backups are not imported.

**Amministrazione → Gestione utenti** lets administrators search/filter accounts, create ordinary users, change names, disable/reactivate users, reset passwords, and revoke sessions. Generated temporary passwords appear once and must be changed at first sign-in; deliver them outside the app. There is no public registration, email recovery, or Google sign-in. Administrators only see their own musical content through the app, although the machine/database owner has technical access to stored data. The last active administrator cannot be disabled in the panel.

To recover an administrator account, stop ongoing operations and run:

```powershell
npm run admin:recover
```

Enter the administrator email and new password interactively; never put passwords in shell arguments. Recovery reactivates the account and revokes its sessions. Sessions expire after **24 hours of inactivity** or **seven days absolutely**. Local cookies are `HttpOnly`, `SameSite=Lax`, and have no `Domain` attribute.

### Saves and conflicts

**Salvataggio in corso** appears only during a write and disappears after commit. Writes are serialized and revision checked. A stale tab receives a conflict while preserving input: download **Copia di emergenza** before reloading.

If the server is unavailable, edits remain in memory. **Riprova** first checks that the database has not changed. Creations are not automatically repeated; after a lost response with uncertain outcome, keep the emergency copy and reload to avoid duplicates.

The emergency copy includes covers already in memory and identifies missing covers, excluded confirmed audio, and selected files. **Only a full backup contains audio bytes.**

## Backups

### Portable account backup

Open **Impostazioni → Dati e backup**:

- **Esporta backup** streams committed account data to a **`.vsb`** archive (`vocalsheet-database-backup`, version 2), including the workspace, covers, and audio with SHA-256 hashes.
- **Importa backup** asks for confirmation and validates every attachment before replacing the workspace. Credentials and other accounts are preserved.
- Manifest limit: **100 MiB**. Cover limit: **5 MiB each**. Audio follows configured limits.
- Version 1 JSON backups remain importable without audio. Legacy LocalStorage JSON is rejected; older app versions cannot read `.vsb`.

Use the updated app to restore current setlist layout, live notes, and `pitchOffsets`; older readers may lose these fields. Migration 007 copies prior global layout and song notes into referencing setlists, removes shared `key`/`notes`, and drops notes for songs without setlist references. Equivalent conversion applies to older v1/v2 backups; previously exported files are unchanged. Migration 008 removes editorial BPM/duration. [Backup contract](docs/audio.md#contratto-del-backup-versione-2).

Migration 009 converts historical song IDs and references, including notes, pitch, selections and historical audio jobs. Both portable formats convert older songs on restore. Existing files are unchanged. Keep your original backup private and use this version to export a converted one. The portable backup excludes temporary jobs and unsaved drafts.

### Full installation snapshot

A snapshot includes all users, password hashes, sessions, database BLOBs, and audio. Store it in a private folder **outside the repository**, with owner-only permissions (Windows ACLs).

```powershell
npm run db:backup -- C:\VocalSheet-backups\installation.sqlite
```

The command uses SQLite's snapshot API, supports active WAL, and refuses existing destinations. Keep the SQLite snapshot together with its adjacent **`<snapshot>.media`** directory when audio exists; the database alone is incomplete.

To restore:

1. Stop **all** Vite/Node servers and commands using the database.
2. Preserve the current database and any `-wal` / `-shm` files in a private folder. Do not separate them while a server is running.
3. Configure `VOCALSHEET_DB` as an absent destination and `VOCALSHEET_MEDIA_DIR` as an empty directory. Keep the snapshot and its `.media` directory together, then run:

   ```powershell
   npm run db:restore -- C:\VocalSheet-backups\installation.sqlite
   ```

4. Restart and sign in. Restore checks integrity and hashes, copies attachments, and finalizes the database only at completion. Passwords and sessions return to snapshot state; use `admin:recover` if administrator sessions need revoking.

Restore refuses an existing database destination. Never copy only the main file of an open WAL database.

## Development

**Vanilla JavaScript ESM · Vite · Custom CSS · Lucide · jsPDF · SQLite / better-sqlite3**

No UI framework or TypeScript is required. Missing covers use a CSS placeholder. Fonts load from Google Fonts when online, with system-font fallback offline. Keep the local server running for offline use; VocalSheet is not a service-worker PWA.

The [lyrics search rework](docs/piano-ricerca-testi.md) provides an authenticated, read-only [backend API](docs/architecture.md#ricerca-dei-testi). Each request selects LRCLIB, Better Lyrics, QQ Music or KuGou. The last three share Better Lyrics infrastructure and can require a key on a cache miss. VocalSheet sends no key. The separate extension tab remains available during the transition. Automated tests use fixtures. See the [live checks and usage limits](docs/piano-ricerca-testi.md#sessione-2--better-lyrics-qq-music-e-kugou) before using any lyrics.

### Commands and verification

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the lockfile |
| `npm run dev` | Start local development |
| `npm test` | Run Node, API, database, model, parser, and jsdom tests |
| `npm run build` | Build locally into `dist/` |
| `npm run preview` | Preview the local build with Vite |
| `npm start` | Serve the built app and API locally |
| `npm run test:extension` | Run Playwright browser and extension tests |
| `npm run admin:init` | Create the first administrator interactively |
| `npm run admin:recover` | Recover an administrator and revoke sessions |
| `npm run db:backup -- PATH` | Create an installation snapshot |
| `npm run db:restore -- PATH` | Restore to an absent database destination |
| `npm audit` | Review dependency advisories |

Install the browser **only if missing**:

```powershell
npx playwright install chromium
```

Node tests cover pagination/Unicode, ordering, database isolation, sessions, CSRF, revisions, backups, simulated rollback, provider fixtures, and DOM flows. Browser tests cover authentication, administration, conflicts, keyboard/mobile use, offline covers, A4, print, PDF, and the actual extension against a **simulated Musixmatch site**.

Playwright starts Vite or reuses port 5173: verify any existing server belongs to this checkout. Test API requests are forwarded to temporary HTTP/SQLite servers, and browser profiles are temporary. Do not create test accounts in the personal database, clear personal storage, or import test backups there. DOM tests cannot verify real layout, and simulated provider tests do not establish real-service availability. Testing live Musixmatch requires the extension and a signed-in browser session.

### Project map

```text
src/
  main.js                 UI, state, events, player, PDF, and backups
  lyrics-search.js        Search, comparison, preview and credit selection
  style.css               Responsive styling and A4 print rules
  model.js                Validation, ordering, and page ranges
  pagination.js           Page and column layout
  data.js                 Empty initial state
  api-client.js           HTTP, CSRF, revisions, and mutation queue
  musixmatch-client.js     App-to-extension bridge
extension/musixmatch/     Unpacked browser extension
server/
  db.mjs                  SQLite and numbered migrations
  auth.mjs                Passwords, sessions, CSRF, and users
  app-api.mjs              Workspace and administration API
  lyrics/                 Read-only lyrics search, validation, and provider adapters
  covers.mjs              Restricted CDN acquisition and private BLOBs
  backups.mjs             Portable backups and restore
  cli.mjs                 Administrator tools and installation snapshots
  api.mjs                 Optional diagnostic Musixmatch proxy
  index.mjs               Local built-app server
companion/audio/          Optional Windows audio companion
public/covers/            Original SVG cover placeholders
tests/                    Logic, API, DOM, and browser tests
```

### Further reading

Most internal documentation is currently in Italian.

| Guide | Contents |
| --- | --- |
| [Architecture](docs/architecture.md) | Modules, data ownership, and application flows |
| [Decisions](docs/decisions.md) | Implemented choices and their rationale |
| [Audio contract](docs/audio.md) | Storage, providers, backups, pitch, generation, and verification limits |
| [Companion guide](companion/audio/README.md) | Windows setup, model preparation, and diagnostics |
| [Audio implementation plan](docs/piano-audio.md) | Background for the implemented audio/Deezer work |
| [Vocal removal plan](docs/piano-vocal-remover.md) | Generation phases and packaging status |
| [Karaoke implementation plan](docs/piano-karaoke.md) | Proposed lyric alignment, karaoke mode, video export, and open questions |
| [Agent instructions](AGENTS.md) | Local workflow, constraints, and proportionate checks |
| [Extension instructions](extension/musixmatch/AGENTS.md) | Additional rules for extension changes |

## License

Original VocalSheet code is available under the **[MIT License](LICENSE)**. Libraries, runtimes, codecs, and models retain their own licenses and attribution requirements. See [companion third-party materials](companion/audio/THIRD_PARTY.md) for audio packaging and distribution considerations.
