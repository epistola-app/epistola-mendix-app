## What and why

<!-- What changes, and why. Link issues: Closes #123. -->

## How it was tested

<!-- The commands you ran and what they proved. -->

## Checklist

- [ ] `mise run test` and `mise run lint` pass
- [ ] `mise run test:module` passes, when the converter, the connector or the module changed: CI does not run it
- [ ] A changelog fragment under `changelog/unreleased/` (see `changelog/README.md`), or the PR is labelled `no-changelog`
- [ ] A material decision has an ADR in `docs/adr/`
- [ ] No real app, API key or file from Mendix' own software is added
- [ ] Commits follow [Conventional Commits](https://www.conventionalcommits.org/)
