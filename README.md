# Epistola for Mendix

Lets a Mendix app make its documents with [Epistola](https://github.com/epistola-app/epistola-suite):

- **New letters without a developer.** An administrator of the app chooses a template that somebody designed in Epistola.
  Employees use it at once, and a process can make it by itself. [How it works](docs/letters.md).
- **The old Document Templates**, which Mendix removes in version 12, converted. [How it works](docs/module.md).

> **Status: works, not released.** Real Mendix 11.12 and 11.18 apps convert their templates and make their PDFs with the module,
> against a local Epistola Suite 2.2.2. No customer uses it yet. See
> [`docs/open-questions.md`](docs/open-questions.md).

![A policy in a Mendix app, with the letters that Epistola made for it](docs/images/policy.png)

*A policy in the [test app](#trying-it), the Mendix app of a fictional insurer. The welcome letter came by itself.*

| The administrator links a letter to the data of the app | The employee adds what the app does not know |
| --- | --- |
| ![Every field of the letter, with where the app gets it](docs/images/letter-setup.png) | ![Epistola's form, with the letter next to it](docs/images/letter-form.png) |

**An old Document Template, before and after.** Left: Epistola, after the conversion. Right: Mendix, from the original template.

![The same document by Epistola and by Mendix](docs/images/comparison.png)

## Parts

| Folder | What it is | When it runs |
| --- | --- | --- |
| [`converter/`](converter) | Reads an app file and turns every Document Template into an Epistola template plus a mapping | Once, by the developer |
| [`connector/`](connector) | Collects the data from the app, asks Epistola for the PDF and returns it | Every time the app makes a document |
| [`module/`](module) | The Mendix module: the connector as Java actions, pages for letters, and a test app | In the app |

```
 once                                              every document
 App.mpr ──▶ converter ──▶ catalog.zip ──▶ Epistola ◀── connector ◀── objects in the app
                      └──▶ mapping per document ─────────────▲
```

## How the conversion works

A Mendix app file is a database, and an old Document Template is a tree in it: a table holds rows, a row holds cells, a
cell holds a label or a field. The converter walks through that tree and gives every part its Epistola counterpart by
fixed rules. No AI, no account and no server are involved, and the same app always gives the same result
([ADR 0001](docs/adr/0001-fixed-rules-no-ai.md)).

It follows the domain model on the way. That gives the data contract of the template, and the mapping: which entity,
association and attribute fills which field. The connector reads that mapping, so nobody models export mappings.

What cannot be carried over is reported, as *fix* or *check*. The list is in
[`converter/src/mendix/issues.ts`](converter/src/mendix/issues.ts). The converter does not try to solve everything: who wants
the rest done as well, can ask Epistola for support.

### Other editors

Only the reader knows Mendix. The part that writes the catalog is general, so another editor needs a reader and nothing else
([ADR 0006](docs/adr/0006-one-writer-many-readers.md)):

| Folder | What it does |
| --- | --- |
| [`converter/src/mendix/`](converter/src/mendix) | Reads an app, turns templates into blocks, makes the mapping for the module |
| [`converter/src/epistola/`](converter/src/epistola) | Writes blocks, fields, images and languages as a catalog. Knows no editor |

## Using it

[`docs/module.md`](docs/module.md) explains the whole way, from an old template to a PDF in a microflow. The conversion alone:

```bash
mise install && mise run setup
cd converter
node src/cli.ts /path/to/App.mpr                  # what is in the app, and what needs attention
node src/cli.ts /path/to/App.mpr --out /tmp/out   # also write the catalog and the mappings
```

`mise run page` builds the same converter as one HTML file. It reads the app on the computer of the developer; its
content security policy keeps it from sending anything.

`node test/demo-app.ts /tmp/demo/Demo.mpr` makes a fictional app to try it on.

## Trying it

```bash
mise run test-app        # then open http://127.0.0.1:4180
mise run test-app:stop
```

This starts the Mendix app of a fictional insurer, with the module in it and an Epistola of its own. The sign-in page lets you
continue as an employee or as an administrator, and [this walk](module/README.md#showing-it-to-somebody) shows everything in
a few minutes. It needs [mise](https://mise.jdx.dev) and Podman, but no Studio Pro, account or key. The first time takes longer,
because it downloads about 800 MB from Mendix; using that means accepting [their agreement](module/README.md#commands).

## Support

support+mendix@epistola.app, or [epistola.app](https://epistola.app). A bug or an idea can also be an
[issue](https://github.com/epistola-app/epistola-mendix-app/issues).

## Developing

```bash
mise run test          # converter and connector
mise run lint          # formatting and types
mise run format
mise run module        # build the module package
mise run test:module   # the module in a running Mendix app
mise run screenshots   # the pictures in docs/images
mise run marketplace   # everything for the Mendix Marketplace
```

[`module/README.md`](module/README.md) explains the last four, and [`docs/marketplace.md`](docs/marketplace.md) how to publish. `test:module` also runs the connector tests that need a running
Epistola; `mise run test` skips those. Both need `pdftotext`.

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before you open a pull request, and [`SECURITY.md`](SECURITY.md) to report a
vulnerability. Never attach a real app: an `.mpr` file holds its owner's model.

## Licence

Copyright 2026 Epistola Nederland B.V. Everything here is under the [Apache License 2.0](LICENSE), and free to use
([ADR 0007](docs/adr/0007-apache-2.md)), except two fonts under the [SIL Open Font License](LICENSES/OFL-1.1.txt):
[Figtree](https://github.com/erikdkennedy/figtree) in the test app, and
[Space Grotesk](https://github.com/floriankarsten/space-grotesk) on the cover for the Marketplace. Epistola Suite has a licence of its own.

The module package also holds libraries: Jackson, jsoup, and Epistola's Java client, and a widget by Mendix. That client is under the EUPL-1.2
([what that means for an app](docs/marketplace-licences.md)). All licences are in `third-party-licenses.txt` in the package.

Epistola for Mendix is made by Epistola Nederland B.V. and is not a product of Mendix. Mendix is a trademark of its owner.
