# Changelog

English | [Русский](CHANGELOG.ru.md)

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Notifications look like macOS ones: app icon, close button in the top left corner on hover, action buttons at the bottom; the timer bar is gone.
- Updates tab: a release note that does not fit fades out instead of ending with an ellipsis.
- Logs tab: the log fills the whole page and has line numbers and highlighting; Refresh, Copy and Show file are grouped like the toolbar buttons.

### Fixed

- Settings sidebar items are no longer squashed at a large interface scale; the list scrolls instead.

## [0.2.0] - 2027-01-01

Versions 0.1.0–0.1.3 are not recommended; update to 0.2.0.

### Added

- Clearing the app cache from Settings.
- A log file for errors and updates, shown on its own Settings tab.
- Updating from the app (Windows installer build and AppImage): download with progress and cancel, then restart and install. Unsaved changes are asked about first. Versions 0.1.x have to be updated manually once.
- Find on page in the editor (`Ctrl+F`).
- A folder can be dragged from the sidebar out of the window, together with its subfolders.

### Changed

- A new version is announced by a card in the bottom left corner instead of a toast: picture, release name and an expandable description with links.
- Smaller title bar buttons; the menu button is aligned with the sidebar icons.
- Narrower side padding in the sidebar.
- The separator after undo/redo in the editor toolbar is removed.
- Close (X) buttons are round everywhere except the Settings window.
- Theme switching is a cross-fade instead of an expanding circle.
- The zoom bubble appears at the bottom of the editor.
- Changing the interface scale no longer changes the window size or its minimum size.
- Wider drop-down lists in Settings.
- The workspace folder row can be closed.
- Converted files no longer keep chapters.
- Updated dependencies, including `electron-store` 8 → 12, `vitest` 4 → 5 and `@fontsource/inter` 5 → 6.

### Fixed

- Windows: the application icon in the Explorer context menu (`icon.ico` now stores small sizes as BMP).
- At fractional interface scales: dialog and recent-folder button positioning, title bar and list offsets are snapped to physical pixels.
- Title bar buttons moving by a pixel after the press animation.
- Find bar and zoom bubble appearance animations.
- The workspace folder row could not be handled while files were loading.
- CSS linter warnings.
- Text moving vertically when the interface font is changed.
- Blurry text and lines in the sidebar track list.

## [0.1.3] - 2026-12-27

### Changed

- When you open a folder or files, recent folders are immediately replaced by a centered loading spinner.
- The editor opens without a transition animation as soon as the first tracks are read.
- Removed the blur from the recent folders list animations.

### Fixed

- Linux: the `.deb` package now includes icons in multiple sizes (16×16 to 512×512).
- Linux: fixed system theme detection.

## [0.1.2] - 2026-12-27

### Added

- Optional `.bak` backup before writing tags ("Settings → Writing"), off by default.
- CI runs the tests on Linux, Windows and macOS.
- Information tab: tempo, key and Camelot can be written to tags separately, or tempo and key together; "Scan again" computes them from the audio, ignoring the tags.
- Write preview window with a folder tree / list view; files and folders have "undo changes" and "do not write" buttons.
- Settings → Appearance: theme, interface font and window scale (80–150%).
- Light theme, with a choice of system (default), light or dark. Theme switching is animated.
- A language pack (`.json`) can be dropped onto the window: it is loaded and selected right away.
- ZIP export: all or selected tracks, keeping the folder structure or in a single folder, optionally with folder images and an M3U8 playlist. Files are taken from disk, so unsaved edits are not included. New dependency `yazl`.
- Windows 11 efficiency mode (Settings → System): while the window is minimized or hidden and nothing is playing, the app gets EcoQoS and low priority; tag writing and audio are not slowed down. Off by default. New dependency `koffi`.
- Custom scrollbar and resize handle for the comment and lyrics fields.
- The left panel can be closed by dragging the divider 40 px past its minimum width; dragging back while the button is held shows it again.
- A folder inside a compact chain can be selected by clicking it, then renamed with `F2`.
- Sticky section headings in the command palette.
- Linux `.rpm` and pacman packages; CI installs each Linux package on Ubuntu, Debian, Fedora and Arch Linux.
- README: note that the app is not tested on macOS. Third-party notices for Essentia.js (AGPL-3.0).

### Changed

- Player audio moved from the `<audio>` element to howler.js (HTML5 mode). `data:` was added to `media-src` in the CSP.
- Large files were split into modules without behaviour changes; `styles.css` is now an entry point that imports the files in `app/styles/`.
- The maximum width of the left panel went from 350 to 560 px.
- The "…" menu moved from the title bar to the editor toolbar and gained "Copy file / path" and "Remove from list".
- Folder tree: sticky parent folders (up to 6, at most a third of the list height); clicking one scrolls to it, clicking its chevron also collapses it.
- Folder tree: compact folders. A chain of expanded folders without files is shown as one row; roots are not merged.
- Folder tree: context menu for folders and every chain segment (expand or collapse, show in file manager, copy path, close a root folder).
- List view shows the file count and a "Clear" button; bulk actions there apply to all files in the list, while the tree view keeps them within the current folder.
- The tree / list switch moved to the title bar.
- Sidebar: nesting indent of 20 px, reworked animations, highlighted guide line to the selected file, guide lines shown only on hover or focus.
- Blue accent colour (hue 210°).
- Settings window rebuilt: full-height sidebar with icons and three tab groups, a title bar over the content area, no dividers or card outlines.
- Typography values (weight, line height, letter spacing) moved to CSS variables; better wrapping of headings and paragraphs.
- Package builds run only for `v*` tags, one job per system; the separate macOS test job was removed, and Windows tests now block package builds.

### Fixed

- The window can be closed from the crash screen.
- An unhandled promise rejection no longer replaces the interface with the crash screen.
- A paused write no longer blocks the queue after a renderer crash.
- Closing while the window is loading or has crashed waits for active writes.
- Files are read in the main process only if the reader process never started.
- If restoring a hard-linked file fails, the error shows where the backup is.
- Saving tags to a WMA file no longer overwrites the audio data.
- WAV: the artist from RIFF INFO is read and written as Artist rather than Album artist; trailing null characters are removed.
- Rename errors and the "Missing on disk" mark are translated.
- Renaming during a background folder refresh no longer brings the old name back or marks the renamed file as missing.
- "Save copy" works for a read-only file.
- A folder opened through a symbolic link or junction stays in the folder list, so refresh and watching work.
- Undo after writing restores a replaced or removed cover.
- The "Maximum files" limit applies to the whole list, not to one addition; refreshing loaded files and saving covers to folders are not limited by it.
- Title bar buttons no longer move when the scale changes.
- Tempo and key analysis no longer starts while scrolling through the list, skips files longer than 20 minutes and does not hang after a failure.
- AIFF and WMA show that the player and analysis do not support them.
- A damaged settings file no longer prevents the app from starting.
- Copying many files works on Windows; on macOS the files themselves are copied.
- Language packs now translate strings that were hard-coded (export tab, additional tags, errors). Save the template again to see the new keys.
- Selecting a language pack such as `zh-cn` no longer fails with `Invalid language tag`.
- Window buttons no longer show above the drag and drop overlay (Windows and macOS).
- Folder tree: the guide line no longer moves up with the rows when a folder is collapsed, and guide lines no longer flash at the end of the animation.
- Sidebar: expanding a folder no longer turns on the top shadow.
- The scrollbar thumb stays within its track in low areas.
- Tag writing: a batch is not written twice after the writer process fails; the name mask and manual numbers are not applied twice; fractional BPM is written as an integer; edits made during writing are kept.
- Replacing or removing a cover keeps other pictures; several artists and genres are shown with "; " and are not lost.
- Disk writes are queued; the writer process exits after a batch; "Save copy" does not change the original; reloading the window asks about unsaved edits.
- The lyrics limit went from 8,000 to 100,000 characters.
- Toolbar and row button animations no longer jump.
- Tree view: the extra divider lines were removed (the shadow stays).
- Clicking any segment of a compact chain no longer cuts off the rest of the chain.
- Sticky folders no longer lag or flicker while scrolling.
- The unsaved-changes dot of a folder is placed and animated like the one for files; a horizontal scrollbar appears for deep nesting.
- The tree / list switch is clickable again with a long file name, and the name no longer shifts or overflows the title bar.
- A focus outline no longer appears on a mouse-selected element after pressing `F2` or a digit.
- "Reset → All files" is disabled for a single file, like "Apply".
- Files missing from disk can only be removed from the list.
- Spacing of the analysis error message and alignment of the key hints in the command palette.

### Removed

- The format converter; FFmpeg is no longer used. Renaming, lists, covers and ZIP remain.
- The Monaco editor: comment and lyrics are plain text fields; the `monaco-editor` dependency is gone.

## [0.1.1] - 2026-12-13

### Added

- File preview in the sidebar: hold the pointer over a file for about a second and a card with the cover, title, artist, album, format, duration, bitrate, sample rate, size and the full path (long paths wrap at the folder separators) appears. A neighbouring file is shown faster (about 0.25 s). The card hides on scroll, click, drag, key press and when the pointer leaves the list.
- Tooltips for the buttons on the Updates page (Check, Open releases, Open release and the version links).

### Changed

- The application icon is now drawn in the accent colour (taken from the repository).
- Settings → Updates: the status icon is removed from the card; the state is shown by the title and the colour of the card.
- Check on the Updates page: repeated clicks no longer start extra checks. A click while a check is running is ignored, the spinner stays for at least 0.6 s, and the button is inactive for 4 s after a check (its tooltip says so). After a failed check the main process rejects new attempts for 15 s instead of asking GitHub again.
- Menu checkboxes and radio items no longer reserve a column on the right. The tick follows the label of a checked item, and the keyboard shortcut stays at the right edge, aligned with the other items.

### Fixed

- The undo and redo history menu (right click on the buttons) is as wide as its content, up to 380 px, so longer step names fit.

## [0.1.0] - 2026-12-11

First public release.

### Added

- Smooth transition from the start window to the editor: the start window fades out, then the header and the form slide in. Disabled with the system "reduce motion" setting.
- Animation for dropdown menus, the menu bar, submenus, context menus and select lists (fade, a small shift from the anchor side and a slight scale). Disabled with "reduce motion".
- A spinner is shown in the comment and lyrics fields while the Monaco editor is loading on the first open of the tab (it stays until the editor draws its first frame, so there is no empty frame in between).
- Player: the setting "Smooth start and stop" (Settings → Playback, on by default). When off, play, pause and track switching react almost instantly (a 30 ms ramp is kept against clicks) instead of fading over 0.4 s.
- Low memory mode (Settings → Application, applied after a restart): plain text boxes instead of Monaco for the comment and lyrics, the analysis worker is stopped when it finishes, smaller cover caches, and a lighter Chromium configuration. In a test it saves about 20% of memory.
- Detune (tuning offset from A = 440 Hz, in cents) in the Rhythm section of the Information tab. Shown for a single track, not written to tags.
- Screenshot and a detailed description of features, safe writing, shortcuts and privacy in the English and Russian README.
- Windows installer page with checkboxes for the Explorer context menu entries (audio files and folders) and for the desktop and Start menu shortcuts.
- A value of 0 for the "Maximum files" setting now means no limit, and the input field is wider.
- macOS disk image and Debian package builds in the release workflow.
- English and Russian README, contributing guide, security policy and issue and pull request templates.

### Changed

- Smaller installer: only the packages the main process loads at run time (`electron-store`, `music-metadata`, `node-taglib-sharp`, `custom-electron-titlebar`) stay in `dependencies`. Everything the renderer needs is already bundled by Vite and moved to `devDependencies`, so it is no longer packed into `app.asar` a second time (`app.asar` went from about 256 MB to about 42 MB). Checked on a packaged build: tags are read and written, analysis, settings and the Monaco chunk work.
- The strings for expanding and collapsing sections in the Information tab and the "could not refresh the list" message moved into the language packs (they were hard-coded, so custom language packs could not translate them).
- New script `npm run lint:css`; the CI pipeline and CONTRIBUTING use it. Documentation: screenshot refreshed, architecture notes updated (analysis, low memory mode, undo bursts, dependencies, animations).
- Removed the unused `RhythmBar` component.
- Settings → Updates is rebuilt: a status card (not checked yet, checking, up to date, newer version available, error) with the current version, the time of the last check and context buttons (the newest version is opened with one button), and a list of releases with version, date and badges instead of a table.
- The Monaco editor is now loaded as a separate chunk only when the Comment or Lyrics tab is opened, which lowers memory use at startup for everyone (about 30 MB less when idle in a test).
- Error notifications no longer disappear on a timer: they stay until closed with the cross (no timer bar either). The same error shown again replaces the previous notification instead of stacking. Success and update notifications still expire.
- The copyright holder in the license, `package.json` and the installer is now Open FLP.
- Buttons in the language pack toolbar use deterministic text centering, which fixes shifted labels in packaged builds.
- The README and architecture notes are now written in English with Russian translations.

### Fixed

- Menu bar mode: with one menu open (for example File), hovering another one (Edit) closed the whole menu instead of switching to it. The menu that was closing treated the focus moving to the neighbour as a click outside. Moving between menus of the same bar no longer closes it.
- The Monaco loading spinner flashed for a moment on every switch between tabs. It is now shown only while the editor loads for the first time.
- Text in buttons (for example "Check" and "Open releases" in the settings) sat 1–3 px below the centre and shifted at different screen scales. The label was trimmed to cap height with `text-box` and moved by a fixed `top: 1px`, which was tuned for one button size and one scale (the Languages page already needed its own override). The label is now a line as high as the button's inner area, with no `text-box` and no `top` offset, so every `.btn` is centred the same way. Buttons with another height set `--btn-h`.
- Settings: the "Maximum files" stepper had a different width from the select below it (138 px against 132 px). Both now use one `--settings-control-w` width.
- Typing lag in the fields of the Main tab and in other text fields (file name mask, folder, numbers) with long file lists. On every keystroke the editor took a full snapshot of the drafts of all files and recalculated the labels of all undo and redo steps for the top bar, so the cost grew with the list size. Now a series of typing in one field is a single undo step (a pause of more than 1.2 s or another action starts a new one), and the step labels are calculated only when the history menu is opened. With 1500 files the input handler time dropped from about 35 ms to about 11 ms per keystroke (from 41 to 15 ms with all files selected), and long tasks while typing almost disappeared.
- Windows installer: the Explorer context menu entries ("Open with Music Tag Editor", "Open folder with Music Tag Editor") now use a separate `icon.ico` shipped in the `resources` folder instead of icon index 0 of the exe, so the entries get the application icon.
- Refreshing the list when the source folder is gone or unavailable (deleted, unplugged drive, offline network share) no longer wipes the list and unsaved edits and no longer adds a fake row named after the folder. The list stays as it is, an error is shown, and the files reappear on the next refresh once the folder is back.
- Save status panel (`side-status`): after a write that ended with an error it kept showing "Writing N of N" with a half-filled progress bar instead of the result ("File was not written"). A late progress event from the global listener restored the progress after the write had finished; it is now applied only while saving.

### Security

- Updated `cross-spawn` to 7.1.2, `minimatch` to 11.0.12 and replaced the vulnerable `glob` 7 and `rimraf` 2 dependencies in the build toolchain.

### Removed

- Obsolete audit notes, the fix plan, the roadmap and one-off helper scripts.
