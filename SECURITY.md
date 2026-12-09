# Security Policy

## Supported versions

Security fixes are released for the latest published version only. Please update to the newest release before reporting a problem.

## Reporting a vulnerability

Do not open a public issue for a security problem.

Use GitHub private vulnerability reporting: open the repository, go to the Security tab and choose "Report a vulnerability". Include:

- a description of the problem and its impact;
- the affected version and operating system;
- steps or a sample file that reproduce it.

You can expect an acknowledgement of your report, and a fix or an explanation once the report has been assessed. Please allow time for a fix to be released before disclosing details publicly.

## Scope

Relevant areas include handling of untrusted audio files and cover images, the isolation between the renderer and the main process, path and input validation, and the installer. Vulnerabilities in third-party dependencies are tracked through Dependabot alerts and fixed by updating the dependency.
