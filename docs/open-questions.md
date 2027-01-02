# Open questions

## Needs a decision

- **The EUPL in the module.** Whether the Marketplace accepts it, disclosed and justified
  ([ADR 0009](adr/0009-the-official-client.md)), Mendix has to say: one of its pages allows that, and
  [another](https://docs.mendix.com/appstore/submit-content/governance-process/) only names licences that are not allowed.

## Needs another release

- **Epistola's Java client on Maven Central.** Mendix gets the libraries of a module there. Our own build takes 2.2.0-rc.5 from
  `packages.epistola.app`, which the app of a customer does not know. That app runs, because the package holds the library too, but
  Studio Pro shows an error. So the client is released first. Then:
  the released version in `connector/build.gradle.kts` and `module/module.scm`, and remove `packages.epistola.app` from
  `module/scripts/in-container.sh`, so that our test finds the client the way a customer does.

- **An Epistola with forms in a pop-up.** The newest, 2.2.2, cannot do that yet. The tests in a pop-up ran against a build of our own. After
  that release: name the version in [`letters.md`](letters.md#a-page-or-a-pop-up), and make it the default in `module/compose.yml`.

## Not proven

1. **Mendix 10.** The module needs 11.12, the oldest version that the Mendix CLI writes. Many apps with old templates are
   still on 9 or 10. The converter reads those, but the app must be upgraded before the module fits. A package for Mendix
   10 needs Studio Pro 10 on Windows.
2. **Studio Pro itself.** Everything was made and tested with the Mendix CLI, in 11.12 and 11.18. What to try by hand is in
   [`marketplace.md`](marketplace.md#steps).
3. **Associations between objects of one entity**, such as an employee and the manager. The connector goes from parent to
   child, as Mendix itself does; for letters that is tested. Whether the old templates did the same was not checked.
4. **Letters on more than one server.** Two servers may fetch the same PDF at once. By design that gives one document; it was tried
   on one server only.
5. **A pop-up over https**, with the app and Epistola on two sites. In the module it was tried on `localhost` only. Epistola's own tests
   cover it with another page around the form.
6. **Mendix Cloud**, and an Epistola server behind a certificate that is not public.
7. **A Studio Pro panel**: whether selecting a file works there, on Windows and macOS. The API is in beta.
8. **How a module will carry an extension.** Today that takes an add-on module; Mendix deprecates those as of 11.18 and
   removes them in 13. The documentation names no replacement for extensions.
9. **When the old templates disappear.** The documentation of Mendix says version 12, without a date. The check in Mendix
   CLI 0.9.0-beta says 11.24.

## Later

- Conditional table rows, images from data and output as Word: limits of Epistola, not of the converter.
- Letters: a preview in the app, what the employee typed back into the app, a task when a process cannot make its letter, a choice
  between variants, and pages in German ([`letters.md`](letters.md#not-yet)).
- The app shares its data with Epistola as types, so that designers use them and nothing needs linking. Needs an Epistola newer
  than 2.2 ([ADR 0010](adr/0010-letters-are-linked-in-the-app.md)).
- Documents with more than one input of the same entity.
