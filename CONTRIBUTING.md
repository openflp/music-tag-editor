# Contributing

English | [Русский](CONTRIBUTING.ru.md)

Thank you for your interest in Music Tag Editor. This document describes how to report problems, propose changes and prepare a pull request.

## Reporting bugs and requesting features

Open an issue and fill in the template. For a bug, include the application version, the operating system, the audio format involved and the steps to reproduce it. Do not attach files you do not have the right to share. Report security problems privately as described in [SECURITY.md](SECURITY.md).

## Development setup

Requirements: Node.js 22.12 or newer and npm.

```bash
npm ci
npm run dev
```

## Before opening a pull request

Run the same checks as the CI pipeline:

```bash
npm run typecheck
npm run lint:css
npm run lint:consistency
npm test
npm run build
npm run test:e2e
```

After changes to the window or the interface, also start the application with `npm run dev` and check the empty screen, dropping several files, editing a field with several files selected, different values in a multi-selection and "Save all". Visual changes should be verified in an installed build as well, because the order of style layers can differ from development mode.

## Guidelines

- Keep pull requests focused on one change and describe what changed and why.
- Add or update tests when behavior changes.
- File and tag access belongs in `electron/`. The renderer talks to it only through `window.musicTagEditor`. Do not weaken `contextIsolation`, `sandbox` or the Content Security Policy.
- Only changed fields are written to a file. The logic lives in `shared/plan.ts` and is covered by `tests/plan.test.ts`.
- Paths and jobs must pass through `electron/services/validate.ts`.
- Do not use inline styles. Use the CSS variables in `src/renderer/src/app/styles.css` (the rules live in `src/renderer/src/app/styles/`).
- Add new interface text to both language packs in `shared/i18n.ts`.
- Update `CHANGELOG.md` under the "Unreleased" heading for user-visible changes.

## License

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
