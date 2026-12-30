# Contributing to Epistola for Mendix

Thank you for your interest. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Report a vulnerability
as [SECURITY.md](SECURITY.md) says, never in an issue. **Never attach a real app to an issue or a pull request**: it holds its
owner's model.

## Getting started

Install [mise](https://mise.jdx.dev), then:

```bash
mise install                           # Node, pnpm, Java and the checks
mise run setup                         # dependencies and the Git hooks
mise run client ../epistola-contract   # until Epistola's Java client is released
mise run test
```

Read [`docs/adr/`](docs/adr) before changing anything structural.

## A change

1. Branch from `main`: `feat/…`, `fix/…`, `docs/…`, `chore/…` or `refactor/…`.
2. Add tests that fail without the change.
3. Run `mise run format`, `mise run lint` and `mise run test`.
4. Run `mise run test:module` after a change to the converter, the connector or the module. CI cannot do that, because it needs
   Mendix' own software ([how](module/README.md)). Cannot run it either? Say so in the pull request.
5. Add a changelog fragment when the change is notable: [`changelog/README.md`](changelog/README.md).
6. Open a pull request. CI must be green.

## Commits

Messages follow [Conventional Commits](https://www.conventionalcommits.org/), and a Git hook checks them; the body says why. A
second hook scans the staged changes for secrets. Sign your commits: GitHub refuses unsigned ones.

## Licence

Contributions are licensed under the project's licence, the [Apache License 2.0](LICENSE). Contributing does not transfer
copyright.
