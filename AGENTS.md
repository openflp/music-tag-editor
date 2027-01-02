# Agent notes

The project is Music Tag Editor. The interface is already built: change behavior, do not rewrite the skeleton.

## Boundaries

- Files and tags live only in `electron/`. The renderer calls `window.musicTagEditor`.
- Keep `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`. Do not weaken them for convenience.
- Only changed fields are written. The logic is in `shared/plan.ts` and is tested in `tests/plan.test.ts`.
- Cover art is limited to 8 MB. Paths and jobs pass through `electron/services/validate.ts`.
- Styles are CSS variables in `src/renderer/src/app/styles.css` (entry point; the rules live in `src/renderer/src/app/styles/`). Do not add inline styles in project code. The production CSP allows them only because UI libraries need them; inline scripts stay forbidden.

## Verification

Install with `npm ci` and keep install scripts on: `postinstall` applies `patches/`. Without the `node-taglib-sharp` patch, saving WMA tags overwrites audio.

After changes to main, preload, the store or the write plan:

```bash
npm run typecheck
npm test
```

After changes to the window:

```bash
npm run dev
```

Check the empty screen, dropping several files, editing a field with several files selected, different values in a multi-selection and "Save all".
