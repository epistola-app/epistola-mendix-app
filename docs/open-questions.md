# Open questions

## Needs a decision

1. **Where to ask for support.** The converter now points to https://epistola.app. A page or a number for this purpose would
   be better; it is one line in `converter/src/epistola/issues.ts`.
2. **The EUPL in the module.** Whether the Marketplace accepts it, disclosed and justified
   ([ADR 0009](adr/0009-the-official-client.md)), we hear when we submit the module.

## Needs another release

- **Epistola's Java client on Maven Central.** Mendix gets the libraries of a module there, so the module cannot be released
  before [epistola-contract#167](https://github.com/epistola-app/epistola-contract/pull/167) is. Then: the released version in
  `connector/build.gradle.kts` and `module/module.scm`, and remove `scripts/client.sh`, the task `client`, and what reads
  `build/maven` in `connector/build.gradle.kts`, `module/build.sh`, `module/test.sh` and `module/scripts/in-container.sh`, and
  `.github/actions/java-client` with its three uses.

## Not proven

1. **Mendix 10.** The module needs 11.12, the oldest version that the Mendix CLI writes. Many apps with old templates are
   still on 9 or 10. The converter reads those, but the app must be upgraded before the module fits. A package for Mendix
   10 needs Studio Pro 10 on Windows.
2. **Newer versions.** The package imports into 11.18 without model errors. It was compiled and run in 11.12 only.
3. **Associations between objects of one entity**, such as an employee and the manager. The connector goes from parent to
   child; whether the old templates did the same was not checked.
4. **Mendix Cloud**, and an Epistola server behind a certificate that is not public.
5. **A Studio Pro panel**: whether selecting a file works there, on Windows and macOS. The API is in beta.
6. **How a module will carry an extension.** Today that takes an add-on module; Mendix deprecates those as of 11.18 and
   removes them in 13. The documentation names no replacement for extensions.
7. **When the old templates disappear.** The documentation of Mendix says version 12, without a date. The check in Mendix
   CLI 0.9.0-beta says 11.24.

## Later

- Conditional table rows, images from data and output as Word: limits of Epistola, not of the converter.
- Mappings for new documents, made in Epistola instead of converted.
- Documents with more than one input of the same entity.
- For the Marketplace: checksums. The list of components is in
  [`marketplace-licences.md`](marketplace-licences.md).
