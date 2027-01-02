# Music Tag Editor

English | [Русский](README.ru.md)

[![CI](https://github.com/openflp/music-tag-editor/actions/workflows/ci.yml/badge.svg)](https://github.com/openflp/music-tag-editor/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/openflp/music-tag-editor)](https://github.com/openflp/music-tag-editor/releases/latest)
[![Stars](https://img.shields.io/github/stars/openflp/music-tag-editor?style=flat)](https://github.com/openflp/music-tag-editor/stargazers)

A free desktop editor for audio file tags and cover art. It runs on Windows, macOS and Linux and is built with Electron, React and TypeScript.
 
![Music Tag Editor: a track open in the editor, light theme](docs/images/screenshot.png)

Drop a folder or a few files onto the window, edit the tags of one track or of the whole selection, and save. Only the fields you actually changed are written to disk, so the rest of the file stays untouched.

> [!WARNING]
> Versions **0.1.0–0.1.3** are not recommended. Install **0.2.0** or newer. Those versions cannot update themselves, so this one update is manual.

## Table of contents

- [Features](#features)
- [How it works](#how-it-works)
- [Installation](#installation)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Building from source](#building-from-source)
- [Project structure](#project-structure)
- [Contributing](#contributing)
- [License](#license)

## Features

- Edit tags for one file or a whole selection: title, artist, album, album artist, genre, year, track and disc numbers, comment and lyrics.
- Bulk editing: a value typed with several files selected is written to all of them; fields you do not touch keep their individual values.
- Only changed fields are written. Untouched tags and the rest of the file stay as they were.
- Cover art: PNG, JPEG, WebP or GIF up to 8 MB.
- Safe writing: the file is copied to a temporary file, the copy is edited, then it replaces the original. A failure on one file does not cancel the others. For a locked or read-only file the editor offers to save a copy.
- Undo and redo for edits, and an "Undo all" action.
- BPM and musical key analysis (essentia.js) and a built-in player.
- Folder tree and flat list views, sticky parent folders, compact folder chains; each folder in a chain can be selected and renamed with `F2`.
- Files deleted from disk can only be removed from the list.
- A preview window before writing several files (can be turned off).
- Export: file information, covers, renaming by template and a ZIP archive with an optional M3U8 playlist.
- Light, dark and system themes, interface font and scale (80–150%).
- Text operators and sequential numbering for bulk edits.
- Interface in English and Russian, plus custom language packs loaded from JSON files.
- Configurable keyboard shortcuts.
- Optional update check against GitHub releases. The Windows installer build and the AppImage can download and install an update when you ask; other packages link to the release page.
- Windows installer with optional "Open with" entries in the Explorer context menu for audio files and folders.

### Supported formats

MP3, WAV, OGG, OGA, Opus, FLAC, M4A, AAC, AIF, AIFF and WMA.

## How it works

The window has a file list on the left and the editor on the right.

1. **Add files.** Drag audio files or folders onto the window, use the **+** button, or press `Ctrl+O` (files) or `Ctrl+Shift+O` (folder). On Windows you can also use the "Open with" entry in Explorer. By default the number of files is not limited. To set a limit, turn on **Settings → Application → Limit the number of files** and choose the maximum.
2. **Select tracks.** Click a track, or select several with `Shift` / `Ctrl` and `Ctrl+A`. Hold the pointer over a file for a second to see a preview card with its cover, tags and path. The list can be filtered, and the file name badge shows the format.
3. **Edit tags.** The editor has three tabs:
   - **Main**: cover art, title, artist, genre, track number and total, album, album artist, year, disc number and total, comment, lyrics and additional tags (composers, publisher, ReplayGain, MusicBrainz IDs and others).
   - **Information**: details about the file (size, format, bit rate, sample rate, duration), the audio stream, rhythm (BPM and key) and the raw tags. Sections can be reordered.
   - **Export**: file information, covers, renaming by template and ZIP archives.
4. **Edit many files at once.** With several files selected, a value you type applies to all of them; a field you leave alone keeps each file’s own value. Text operators and sequential numbering help with renaming titles and numbering tracks in bulk.
5. **Save.** Press `Ctrl+S` or the apply button in the top right corner. When several files are written, a preview window opens first; turn off **Ask before writing several files** in the settings to write right away. Progress and the result are reported per file.

### Safe writing

Tags are never written into the original file directly. The editor copies the file to a temporary file, edits the copy and only then replaces the original. If one file fails (for example, it is locked by another program or is read-only), the other files are still saved, and for the failed one the editor offers to save a copy instead.

Only the fields that differ from the original are written. If you did not touch the lyrics or the cover, they are left exactly as they were.

### Cover art

Hover over the cover to replace, remove, view or save it. Supported image formats are PNG, JPEG, WebP and GIF, up to 8 MB.

### Undo and redo

Every edit goes into a history. Use `Ctrl+Z` to undo, `Ctrl+Y` to redo (`Ctrl+Shift+Z` on macOS) and `Ctrl+Alt+Z` to undo all unsaved changes at once.

### Renaming and templates

The **Renaming** section of the **Export** tab builds new file names from tags. The new names are applied when you save.

- **Mask** sets the file name. The extension is kept.
- **Folder** moves the file. A relative path such as `%artist%/%album%` starts from the file's own folder. Leave it empty to keep the file where it is.
- Fields: `%artist%`, `%title%`, `%album%`, `%albumartist%`, `%genre%`, `%year%`, `%track%` (two digits), `%disc%`, `%filename%` (current name) and `%n%` (sequential number). You can also define your own operators in the settings.
- Options: replace spaces with `_`, convert to lowercase, transliterate Cyrillic.
- Built-in templates:

| Template       | Mask                 | Folder             |
| -------------- | -------------------- | ------------------ |
| 01. Title      | `%track%. %title%`   |                    |
| Artist - Title | `%artist% - %title%` |                    |
| Artist / Album | `%track%. %title%`   | `%artist%/%album%` |

You can save the current mask and folder as your own template, then update, rename or delete it.

An existing file is never overwritten.

### Exporting lists and covers

Choose all files or only the selected ones, then save the list as **M3U8**, **CSV** or **TXT**. The toolbar also copies the list to the clipboard and saves covers into the track folders (`cover`, `folder` or `front`). Existing images are not overwritten.

### ZIP archive

The **ZIP archive** section packs the tracks as they are on disk, so save your changes first.

- **Folders**: keep the folder structure or put everything in one level. Files with the same name get a number.
- **Images**: optionally add the images found in the track folders.
- **Playlist**: optionally add `playlist.m3u8`.

### BPM, musical key and detune

The editor can detect the tempo (BPM), the musical key and the detune of a track with essentia.js. Analysis runs in a background worker, so the interface stays responsive. The results are shown in the **Rhythm** section of the **Information** tab.

Detune is the offset of the track's tuning from the standard A = 440 Hz, in cents (1 cent is 1/100 of a semitone). For example, `+28 ¢ (A = 447.2 Hz)` means the track is tuned about a quarter of a semitone sharp. The value is folded into the range from −50 to +50 cents, because a tuning estimate cannot tell a track that is 40 cents flat from one that is 60 cents sharp. Detune is only shown, it is not written to tags. It is measured for a single selected track; for a group of files the row is empty. If BPM and key are already stored in the tags, only the detune is measured.

### Player

A built-in player lets you listen to a track while editing its tags. Toggle it with `Ctrl+Shift+B`.

By default the sound fades in and out over about 0.4 seconds when you press play, pause or switch to another track. If you prefer instant response, turn off **Settings → Playback → Smooth start and stop**. A very short ramp (30 ms) is kept in that case so that stopping does not produce a click.

### Languages

The interface is available in English and Russian. You can also load your own language pack from a JSON file in the settings; the file is validated before it is applied.

### Settings

- hardware acceleration on or off;
- low memory mode (see below);
- background throttling;
- keep the window always on top;
- restore the window size and position on start;
- menu bar mode;
- theme, interface font and scale;
- efficiency mode on Windows 11;
- confirmation before writing several files;
- optional limit on the number of files in the list;
- keyboard shortcuts for every command.

### Low memory mode

Turn it on in **Settings → Application → Low memory mode** and restart the app. It trades a few conveniences for a smaller memory footprint:

- the tempo and key analysis worker is stopped as soon as it finishes, so its memory is returned to the system (the next analysis starts it again, which takes a moment);
- the cover thumbnail and full cover caches are much smaller (80 and 2 entries instead of 600 and 6);
- Chromium runs without a separate audio process and with a smaller young generation in V8.

In a test with three tracks the application used about 10 MB less when idle and about 85 MB less after analyzing a track, which is roughly 20%. With a list of 300 files the saving was about 20 MB. Numbers depend on the system, so treat them as an estimate. Hardware acceleration is a separate setting and is not changed by this mode.

### Privacy and security

- The application works offline. Network requests are made only for updates: checking the list of releases on GitHub and, after you press **Download**, downloading the new version. Nothing is downloaded or installed without your action.
- The window runs with `contextIsolation` and `sandbox` enabled and `nodeIntegration` disabled, and the Content Security Policy does not allow inline scripts; inline styles are allowed because UI libraries need them.
- All file paths and write jobs are validated in the main process before they are used.

## Keyboard shortcuts

All shortcuts can be changed in the settings. The list below shows the defaults; on macOS `Ctrl` means `Cmd`.

| Action                     | Shortcut             |
| -------------------------- | -------------------- |
| New (pick files or folder) | `Ctrl+N`             |
| Open files                 | `Ctrl+O`             |
| Open folder                | `Ctrl+Shift+O`       |
| Save                       | `Ctrl+S`             |
| Undo / Redo                | `Ctrl+Z` / `Ctrl+Y`  |
| Undo all changes           | `Ctrl+Alt+Z`         |
| Select all files           | `Ctrl+A`             |
| Remove selected from list  | `Delete`             |
| Clear the list             | `Ctrl+Shift+W`       |
| Command palette            | `Ctrl+K`             |
| Rename file or folder      | `F2`                 |
| Settings                   | `Ctrl+,`             |
| Switch tab                 | `Ctrl+1`, `Ctrl+3`, `Ctrl+4`, `Ctrl+Tab` |
| Show or hide the sidebar   | `Ctrl+B`             |
| Show or hide the player    | `Ctrl+Shift+B`       |
| Reveal file in folder      | `Ctrl+Shift+E`       |
| Copy file / path / list    | `Ctrl+C` / `Ctrl+Shift+C` / `Ctrl+Alt+Shift+C` |
| Previous / next file       | `Alt+Left` / `Alt+Right` |
| Window always on top       | `Ctrl+Shift+T`       |
| Full screen                | `F11`                |

## Installation

> **Note:** macOS 13 Ventura or later is required. Use the `x64` build on Intel Macs and the `arm64` build on Apple Silicon.

> **Note:** the app is not tested on macOS. A macOS build is provided, but it may have bugs.

Download the build for your system from the [Releases](https://github.com/openflp/music-tag-editor/releases) page.

| System  | Package                                        |
| ------- | ---------------------------------------------- |
| Windows | NSIS installer (`.exe`), x64                   |
| macOS   | Disk image (`.dmg`), x64 and arm64             |
| Linux   | `AppImage`, `.deb`, `.rpm` and pacman package, x64 |

Notes:

- Builds are not signed with a developer certificate (macOS builds are ad-hoc signed). Windows SmartScreen may show a warning, and macOS blocks the first launch (allow it in System Settings → Privacy & Security → Open Anyway).
- AppImage: make the file executable (`chmod +x <file>.AppImage`) and run it.
- Debian and Ubuntu: `sudo apt install ./<file>.deb`.
- Fedora: `sudo dnf install ./<file>.rpm`.
- Arch Linux: `sudo pacman -U ./<file>.pacman`.

## Building from source

Requirements: Node.js 22.12 or newer and npm.

```bash
git clone https://github.com/openflp/music-tag-editor.git
cd music-tag-editor
npm ci
npm run dev
```

Available scripts:

| Command                | Description                                  |
| ---------------------- | -------------------------------------------- |
| `npm run dev`          | Start the app in development mode            |
| `npm run build`        | Build the main, preload and renderer bundles |
| `npm run typecheck`    | Run the TypeScript compiler without emitting |
| `npm run lint:css`     | Check the style sheets with stylelint        |
| `npm test`             | Run the unit tests (Vitest)                  |
| `npm run test:e2e`     | Build the app and run the end-to-end tests (Playwright) |
| `npm run dist:win`     | Build the Windows installer                  |
| `npm run dist:mac`     | Build the macOS disk image                   |
| `npm run dist:linux`   | Build the AppImage and the `.deb` package    |

Installers are written to the `release` directory. Build each platform on its own operating system.

Pushing a `v*` tag runs the CI builds for Windows, macOS (Intel and Apple Silicon), Ubuntu, Debian, Fedora and Arch Linux and creates a draft release, which is published manually. The `.rpm` and pacman packages are built with `npx electron-builder --linux rpm pacman --x64` after `npm run build`.

## Project structure

```
electron/   Main process, preload script and file services (tags, library, settings)
shared/     Code shared by main and renderer: types, write plan, translations
src/        Renderer (React, Zustand, Tailwind CSS)
tests/      Unit tests and audio fixtures
e2e/        End-to-end tests (Playwright)
build/      Installer resources (NSIS script)
docs/       Documentation
```

See [docs/architecture.md](docs/architecture.md) for details.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. To report a security issue, follow [SECURITY.md](SECURITY.md).

## License

Copyright (c) 2026 Open FLP. The source code of this project is released under the [MIT License](LICENSE).

BPM and key analysis uses [Essentia.js](https://github.com/MTG/essentia.js) by the Music Technology Group (Universitat Pompeu Fabra), licensed under [AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html). Builds that include it must also comply with the AGPL-3.0. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
