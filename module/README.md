# Building and testing the module

The module is described in text ([ADR 0004](../docs/adr/0004-the-module-is-built-from-text.md)); the app file and the
package are results. For using it, see [`docs/module.md`](../docs/module.md).

| File | What it holds |
| --- | --- |
| `module.scm` | Constants, the action that makes a document, and the Java libraries, in the script language of the Mendix CLI |
| `letters.scm` | Letters: entities, actions, pages and who may do what ([`docs/letters.md`](../docs/letters.md)) |
| `dutch.scm` | Those pages in Dutch. The build stops when a text has no translation |
| `themesource/` | The style of those pages, in the colours of the app that they are in |
| `javasource/epistola/actions`, `javascriptsource` | The actions. Only the part between `BEGIN USER CODE` and `END USER CODE` is ours |
| `javasource/epistola/implementation` | The link between Mendix and the connector |
| `../connector/src/main` | The connector, copied into the module as source |
| `test-app/` | The app of a fictional insurer: policies, three letters, and four old Document Templates to compare with Mendix. `theme/` is how it looks |
| `test-app.sh`, `compose.yml` | Starts and tests that app, with an Epistola of its own |
| `test/` | The tests |
| `marketplace.sh`, `marketplace/` | Collects what the Mendix Marketplace asks for ([how to publish](../docs/marketplace.md)), and the texts and the cover for it |
| `scripts/`, `toolbox/` | What runs in the container, and the container itself |

## Commands

```bash
mise run module          # build/package/Epistola.mpk
mise run test-app        # build what changed, and start the test app: http://127.0.0.1:4180
mise run test:module     # the same, and test it
mise run screenshots     # start it anew, and make the pictures in docs/images
mise run test-app:stop   # stop it, and remove its data
mise run marketplace     # build/marketplace: the package, the reports and the pictures for the Mendix Marketplace
```

They need Podman. The first time, the toolbox downloads about 800 MB from Mendix. Using it means accepting
their agreement. **Do not publish that image.**

The sign-in page has a button for each of the two demo users. To type it: `demo_administrator` (`Local-dev-admin-1`) and
`demo_employee` (`Local-dev-user-1`).

Epistola runs at http://127.0.0.1:4181, where you can look at the converted templates: `admin@local`, `local-dev-admin`. It is
the demo version, with a key that is the same everywhere and public, so both are reachable from your own computer only.

While working, leave the app running. Then `mise run test-app` only converts again, unless the module or the app changed, and
`mise run test:module` leaves it running too. Settings, all optional:

| Setting | For |
| --- | --- |
| `TEST_APP_PORT`, `EPISTOLA_PORT` | Other ports than 4180 and 4181 |
| `TEST_APP_NAME` | A second test app next to this one, from another working copy |
| `TEST_APP_MENDIX` | The app in another version of Mendix, such as `11.18`. The module is still made in 11.12, as for a customer |
| `EPISTOLA_SUITE_IMAGE` | Another version of Epistola |
| `TEST_APP_POPUP` | `true` completes letters in a pop-up, at http://localhost:4180. Needs an Epistola newer than 2.2.2, or the app says that it is too old |

Without a licence, Mendix stops an app after a while. `mise run test-app` starts it again. It also lets only about six people sign in at
once, and who closes the browser stays signed in for ten minutes. The tests need all six, so sign out before you run them.
In 11.18, stop the app before you test again: it also counts those of the last test for a while.

## Showing it to somebody

Start with clean data, shortly before: `mise run test-app:stop && mise run test-app`.

1. **A letter that comes by itself.** Continue as the employee, *Noor Visser*. Choose *New policy*, type the name of your guest, and
   save. Within seconds, the welcome letter is in the list. Open it.
2. **A new letter, without a developer.** Sign out, and continue as the administrator, *Ruben Bakker*. Under *Letters*, choose
   *Add a letter* and *Confirmation of cancellation*. The module has linked the fields already, and two are for the employee. Press
   *Offer to employees*.
3. **Employees have it at once.** Continue as *Noor Visser* again, open the policy, and choose *New letter*. Fill in the reason and
   the last day: the preview follows. Press *Submit*, and open the letter.
4. **Another text, without a developer either.** In Epistola (the address is below), open *Letters of the insurer*, *Templates*,
   *Confirmation of cancellation* and *Open editor*. The first time, it offers a tour. Change a sentence, wait for *Saved*, go back to
   *Letters of the insurer*, and choose *Publish*. The next letter in the app has the new text.
5. **A letter that waits.** Start another one, and go back without *Submit*. It is on the first page, under *Letters to complete*.
6. **The old templates.** Under *Old templates* is the same document by Epistola and by Mendix.

The app is in English and Dutch, which the employee chooses at the top. The letters are in English.

## How the test works

Mendix downloads the libraries of the module. The build compares them with those that Gradle accepted for the connector, where
Epistola's client needs a valid signature, and stops when one differs.

The Mendix CLI makes a new app, imports the package, and adds the test app. The converter reads that app, as it would read
a customer's. Then the app runs, and `TestEndpoint.java` lets the tests start a microflow as a user with a language and a
time zone. Each template is also printed by Mendix itself. That PDF is the standard: when the two differ, the converter is
wrong, not the test.

`show-form.test.ts` tries the pop-up with a page that plays Epistola, for what goes wrong: a form that stays silent, or an app that
blocks it. It needs no Mendix, so `mise run test:converter` and CI run it too. With `TEST_APP_POPUP=true`, `pages.test.ts` uses the pop-up
with the real form. Run it both ways after a change to how letters open.

`build/documents/` keeps every PDF, `build/app.log` the log of the app.

## Changing things

- **An action or a constant**: change `module.scm` or `letters.scm`. If the parameters changed, the build stops and shows the new Java
  or JavaScript skeleton. Copy it into the folder `actions`, and keep the user code.
- **A template**: change it in `test-app/templates.scm` and in `converter/test/demo-app.ts`. They describe the same app; the
  second one lets the converter tests run without Mendix.
- **A new Mendix version**: change `MENDIX_VERSION` in `toolbox/Containerfile`. To only try one: `TEST_APP_MENDIX`.
  A package works in the version that made it and in newer ones, so stay on the oldest that you support.
