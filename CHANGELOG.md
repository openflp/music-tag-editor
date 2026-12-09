# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Detune (tuning offset from A = 440 Hz, in cents) in the Rhythm section of the Information tab. Shown for a single track, not written to tags.
- Screenshot and a detailed description of features, safe writing, shortcuts and privacy in the English and Russian README.
- Windows installer page with checkboxes for the Explorer context menu entries (audio files and folders) and for the desktop and Start menu shortcuts.
- A value of 0 for the "Maximum files" setting now means no limit, and the input field is wider.
- macOS disk image and Debian package builds in the release workflow.
- English and Russian README, contributing guide, security policy and issue and pull request templates.

### Changed

- Error notifications no longer disappear on a timer: they stay until closed with the cross (no timer bar either). The same error shown again replaces the previous notification instead of stacking. Success and update notifications still expire.
- The copyright holder in the license, `package.json` and the installer is now Open FLP.
- Buttons in the language pack toolbar use deterministic text centering, which fixes shifted labels in packaged builds.
- The README and architecture notes are now written in English with Russian translations.

### Fixed

- Windows installer: the Explorer context menu entries ("Open with Music Tag Editor", "Open folder with Music Tag Editor") now use a separate `icon.ico` shipped in the `resources` folder instead of icon index 0 of the exe, so the entries get the application icon.
- Refreshing the list when the source folder is gone or unavailable (deleted, unplugged drive, offline network share) no longer wipes the list and unsaved edits and no longer adds a fake row named after the folder. The list stays as it is, an error is shown, and the files reappear on the next refresh once the folder is back.
- Save status panel (`side-status`): after a write that ended with an error it kept showing "Writing N of N" with a half-filled progress bar instead of the result ("File was not written"). A late progress event from the global listener restored the progress after the write had finished; it is now applied only while saving.

### Security

- Updated `cross-spawn` to 7.1.2, `minimatch` to 11.0.12 and replaced the vulnerable `glob` 7 and `rimraf` 2 dependencies in the build toolchain.

### Removed

- Obsolete audit notes, the fix plan, the roadmap and one-off helper scripts.
