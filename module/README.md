# Building and testing the module

The module is described in text ([ADR 0004](../docs/adr/0004-the-module-is-built-from-text.md)); the app file and the
package are results. For using it, see [`docs/module.md`](../docs/module.md).

| File | What it holds |
| --- | --- |
| `module.scm` | Constants, the Java action and its Java libraries, in the script language of the Mendix CLI |
| `javasource/epistola/actions` | The Java action. Only the part between `BEGIN USER CODE` and `END USER CODE` is ours |
| `javasource/epistola/implementation` | The link between Mendix and the connector |
| `../connector/src/main` | The connector, copied into the module as source |
| `test-app/` | A fictional insurer with four old Document Templates, microflows that print them, and a page with buttons |
| `test-app.sh`, `compose.yml` | Starts and tests that app, with an Epistola of its own |
| `test/` | The tests |
| `scripts/`, `toolbox/` | What runs in the container, and the container itself |

## Commands

```bash
mise run module          # build/package/Epistola.mpk
mise run test-app        # build what changed, and start the test app: http://127.0.0.1:4180
mise run test:module     # the same, and test it
mise run test-app:stop   # stop it, and remove its data
```

They need Podman. The first time, the toolbox downloads about 800 MB from Mendix. Using it means accepting
their agreement. **Do not publish that image.**

Epistola runs at http://127.0.0.1:4181, where you can look at the converted templates: `admin@local`, `local-dev-admin`. It is
the demo version, with a key that is the same everywhere and public, so both are reachable from your own computer only.

While working, leave the app running. Then `mise run test-app` only converts again, unless the module or the app changed, and
`mise run test:module` leaves it running too. Settings, all optional: `TEST_APP_PORT`, `EPISTOLA_PORT`, and
`EPISTOLA_SUITE_IMAGE` to try another version of Epistola.

Without a licence, Mendix stops an app after a while. `mise run test-app` starts it again.

## How the test works

The Mendix CLI makes a new app, imports the package, and adds the test app. The converter reads that app, as it would read
a customer's. Then the app runs, and `TestEndpoint.java` lets the tests start a microflow as a user with a language and a
time zone. Each template is also printed by Mendix itself. That PDF is the standard: when the two differ, the converter is
wrong, not the test.

`build/documents/` keeps every PDF, `build/app.log` the log of the app.

## Changing things

- **The action or a constant**: change `module.scm`. If the parameters changed, the build stops and shows the new Java
  skeleton. Copy it into `javasource/epistola/actions`, and keep the user code.
- **A template**: change it in `test-app/templates.scm` and in `converter/test/demo-app.ts`. They describe the same app; the
  second one lets the converter tests run without Mendix.
- **A new Mendix version**: change `MENDIX_VERSION` in `toolbox/Containerfile` and `VERSION` in `scripts/in-container.sh`.
  A package works in the version that made it and in newer ones, so stay on the oldest that you support.
