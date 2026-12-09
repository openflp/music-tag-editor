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
- Production builds ship a CSP without `unsafe-inline`, so styles come from CSS variables in `src/renderer/src/app/styles.css` and not from inline styles.

## Renderer layers

- `entities/track`: labels, duration, cover art
- `features/editor`: store, dropped paths, menu and progress subscriptions
- `features/analysis`: BPM and key analysis in a worker
- `features/settings`: settings state
- `widgets`: sidebar, form, save bar, player, settings dialog, toasts
- `app`: screen composition and design tokens
