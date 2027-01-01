# Working on Epistola for Mendix

Read [`docs/adr/`](docs/adr) before changing the structure, and [`docs/open-questions.md`](docs/open-questions.md) for
what is not proven.

## Rules

- **Mendix' own software stays out of this repository.** It has its own agreement. Never add files from it, never publish
  the toolbox image, and do not run it in CI: `test:module` runs on the computer of a developer. Ask the owner before you
  create an account, publish to the Marketplace or contact Mendix.
- **Mendix is the standard for how a document looks.** Do not guess a size or a notation: `module/test` prints each template
  with Mendix too. Measure there, and put the rule in a converter test.
- **Nothing disappears silently.** What the converter cannot carry over goes on the issue list.
- **`converter/src/epistola/` knows no editor.** It writes the catalog. All that is about Mendix is in `converter/src/mendix/`, and
  another editor gets a folder next to it ([ADR 0006](docs/adr/0006-one-writer-many-readers.md)).
- **The converter is free, and does not have to be perfect.** It should be honest: report what it cannot do and point to the
  support of Epistola. Do not add rules for rare cases, prices or limits.
- **The converter runs in Node and in a browser.** Only `mendix/node.ts` and `cli.ts` may use Node modules. No dependencies at run time.
- **No Mendix classes in `connector/`.** `module/javasource` implements `SourceObject` and `SourceEntity`. The build copies the connector into
  the module, so its package stays `epistola.connector`.
- **Only permissive licences in the module**: MIT, BSD or Apache ([ADR 0007](docs/adr/0007-apache-2.md)). The one exception is
  Epistola's Java client, under the EUPL ([ADR 0009](docs/adr/0009-the-official-client.md)). Never copy its code to here: change
  it in epistola-contract. Gradle accepts it only with Epistola's signature (`connector/gradle/verification-metadata.xml`); never
  turn that off. A new library also goes in [`docs/marketplace-licences.md`](docs/marketplace-licences.md).
- **Only `EpistolaDocuments` knows the client.** Its `VERSION` is that of the module; raise both at a release, and the version in
  `connector/build.gradle.kts` ([how to publish](docs/marketplace.md)).
- **Never commit a real app.** `.mpr` files hold customers' models. Tests use the fictional app in `converter/test/demo-app.ts`.
- **The mapping is a contract** between converter and connector. Raise `formatVersion` in both when it changes, and copy
  the new demo mappings to `connector/src/test/resources/epistola/`.
- **The demo app exists twice**: `converter/test/demo-app.ts` and `module/test-app/`. Change both, except for pages and
  letters: only `module/test-app/` has those.

## Commands

`mise run test`, `mise run lint`, `mise run format`, `mise run page`, `mise run module`, `mise run test-app` to try the module by
hand, `mise run marketplace`, and `mise run test:module` ([how](module/README.md)). Run `test:module` after any change to the converter, the connector
or the module.

## Conventions

Conventional Commits, signed. Every notable change gets a fragment in `changelog/unreleased/`
([how](changelog/README.md)). Material decisions get an ADR.

The controls are those of epistola-suite, in the form that epistola-nextcloud-app gave them: CI, CodeQL, gitleaks, Trivy,
Renovate and the rules on `main`. `mise run secrets`, `mise run licences`, `mise run vulnerabilities` and
`mise run changelog` run the same checks here. A library of the module is named in `connector/build.gradle.kts` and in
`module/module.scm`; a test compares the two.
