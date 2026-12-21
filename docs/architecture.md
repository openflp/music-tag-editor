# Architecture

English | [Русский](architecture.ru.md)

The application consists of three Electron processes.

1. **Main** opens a frameless window, stores its size in `electron-store`, and sets the Content Security Policy and the menu. The title bar is drawn by `custom-electron-titlebar`. On Windows the window buttons remain the system overlay. Tags are read synchronously and quickly. Writing is delegated to the utility process in `electron/main/writer.ts`. If that process cannot start, main writes the files itself and reports the same progress.
2. **Preload** exposes a typed API: open files, read tags, write jobs, resolve a path from a `File` through `webUtils.getPathForFile`, progress, cover art, copy, history and menu commands. The custom title bar is also created there.
3. **Renderer** keeps drafts in a Zustand store. `shared/plan.ts` compares a draft with the original and with the "apply to all" flags. Unchanged fields never reach a `WriteJob`.

Writing copies the file to a temporary file, edits the copy and replaces the original. An error on one file does not cancel the rest. For a locked or read-only file the interface offers to save a copy.

## Security boundaries

- File and tag access lives only in `electron/`. The renderer calls `window.musicTagEditor`.
- The window uses `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`.
- Paths and jobs pass through `electron/services/validate.ts`. Cover art is limited to 8 MB.
- Production builds ship a CSP without `unsafe-inline`, so styles come from CSS variables in `src/renderer/src/app/styles.css` (entry point; the rules live in `src/renderer/src/app/styles/`) and not from inline styles.

## Renderer layers

- `entities/track`: labels, duration, cover art
- `features/editor`: store, dropped paths, menu and progress subscriptions
- `features/analysis`: BPM, key and detune analysis in a worker (`essentia.js` WebAssembly). Detune is the offset from A = 440 Hz in cents; for files whose BPM and key are already in the tags only the detune pass runs
- `features/settings`: settings state
- `widgets`: sidebar, form, save bar, player, settings dialog, toasts
- `app`: screen composition and design tokens

## Startup, memory and animation

- The Monaco editor (comment and lyrics) is a separate chunk loaded on first use of the tab, with a spinner until its first frame. In low memory mode (`lowMemory` setting, applied after a restart) it is never loaded: a plain `textarea` is used, the analysis worker is stopped after each job, the cover caches are smaller and Chromium starts with fewer processes.
- Typing in a field is one undo step per burst (`pushFieldUndo` in the store). The labels of the undo and redo menus are computed only when the menu is open, so the cost of a keystroke does not depend on the length of the file list.
- Only the dependencies that the main process loads at run time (`electron-store`, `music-metadata`, `node-taglib-sharp`, `custom-electron-titlebar`) are in `dependencies`. Everything the renderer needs is bundled by Vite, so it stays in `devDependencies` and does not end up in `app.asar` a second time.
- Menus, selects and the transition from the start window to the editor use CSS animations (`menu-pop-in`, `stage-rise`) and are turned off by `prefers-reduced-motion`.

