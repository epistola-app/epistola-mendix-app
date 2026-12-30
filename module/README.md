# Building and testing the module

The module is described in text ([ADR 0004](../docs/adr/0004-the-module-is-built-from-text.md)); the app file and the
package are results. For using it, see [`docs/module.md`](../docs/module.md).

| File | What it holds |
| --- | --- |
| `module.scm` | Constants, the Java action and its Java libraries, in the script language of the Mendix CLI |
| `javasource/epistola/actions` | The Java action. Only the part between `BEGIN USER CODE` and `END USER CODE` is ours |
| `javasource/epistola/implementation` | The link between Mendix and the connector |
| `../connector/src/main` | The connector, copied into the module as source |
| `test-app/` | A fictional insurer with four old Document Templates, and microflows that print them |
| `test/` | The tests |
| `scripts/`, `toolbox/` | What runs in the container, and the container itself |

## Commands

```bash
mise run client ../epistola-contract   # first, until Epistola's Java client is released
mise run module        # build/package/Epistola.mpk
mise run test:module   # build, start the test app, test, stop
```

Both need Podman. The first time, the toolbox downloads about 800 MB from Mendix. Using it means accepting
their agreement. **Do not publish that image.**

The test needs a running Epistola with a tenant for tests; [`test.sh`](test.sh) lists the variables. While working, start
the app once with `./test.sh --keep`. Then `./test.sh --rerun` converts again and tests in under a minute.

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
