# Music Tag Editor

Desktop editor for audio tags and cover art: Electron, React, TypeScript, Zustand, Tailwind CSS.

Shared agent rules (boundaries and verification) live in AGENTS.md:

@../AGENTS.md

## Where things are

- `electron/main/index.ts`: window, menu, IPC handlers, reader and writer processes.
- `electron/services/tag-io.ts`: tag reading and safe writing.
- `electron/services/validate.ts`: checks for IPC arguments.
- `shared/`: types, write plan, file name templates, translations.
- `src/renderer/src/features/editor/model/store.ts`: editor state and the save flow.
- `docs/architecture.md`: how the parts fit together.

## Commands

```bash
npm ci
npm run dev
npm run typecheck
npm run lint:css
npm run lint:consistency
npm test
npm run build
npm run test:e2e   # builds, then runs e2e/ with Playwright (Linux without a display: xvfb-run -a)
```

CI runs `typecheck`, `lint:css`, `lint:consistency`, `test` and `build`. Run all five before finishing a change.

## Rules

- A new window API method goes into `shared/types.ts`, the preload script and `src/renderer/src/shared/api/window.ts` together.
- Never write tags into the original file directly: keep the temporary copy and replace flow in `tag-io.ts`.
- Interface strings go into `shared/i18n.ts` in both Russian and English.
- Keep the paired documents in sync: `README.md` and `README.ru.md`, `CHANGELOG.md` and `CHANGELOG.ru.md`, `docs/architecture.md` and `docs/architecture.ru.md`.
- Do not create or push `v*` tags unless asked: a tag publishes a release.
