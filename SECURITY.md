# Security policy

## Reporting a vulnerability

Report it privately through GitHub's
[private vulnerability reporting](https://github.com/epistola-app/epistola-mendix-app/security/advisories/new).
Do not open a public issue or pull request, and do not push a proof of concept to a public fork: either discloses the
vulnerability before there is a fix.

Say which versions of the module, Mendix and Epistola Suite are affected, how to reproduce it, and what an attacker gains.
Never send a real app: an `.mpr` file holds its owner's model. A vulnerability in Mendix itself goes to
Mendix, and one in the Suite to [epistola-suite](https://github.com/epistola-app/epistola-suite/security/policy).

## Supported versions

Security fixes go into the newest release.

## What is checked automatically

- **Every pull request**: the whole history for committed secrets (gitleaks), the code and the workflows (CodeQL), and the
  libraries in the module for critical vulnerabilities (Trivy).
- **Every day**: the same libraries and the development tools, against newly published vulnerabilities
  (`security-scan.yml`). The findings are under *Security* in this repository.
- **Renovate** proposes updates, and does not hold back a fix for a known vulnerability for the week other updates wait.
