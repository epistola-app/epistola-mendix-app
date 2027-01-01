# Epistola for Mendix

Lets your Mendix app make its letters and other documents with [Epistola](https://epistola.app).

- **New letters without a developer.** Somebody designs a template in Epistola. An administrator of your app links its fields to
  the data of the app, and employees can use it at once. A process can make the same letter by itself.
- **The old Document Templates**, which Mendix removes in version 12, converted to Epistola.

## What you need

- Studio Pro 11.12 or newer.
- An Epistola Suite server, version 2.2.2 or newer, that your app can reach, and an API key for it. Epistola is open source.
  How to get it is on [epistola.app](https://epistola.app).

## Getting started

1. Import this package in your app.
2. Set the constants `Epistola.Url`, `Epistola.Tenant` and `Epistola.ApiKey` in every environment. Keep the key out of the model.
3. Follow the guide for what you want to do:
   - [new letters](https://github.com/epistola-app/epistola-mendix-app/blob/main/docs/letters.md)
   - [old Document Templates](https://github.com/epistola-app/epistola-mendix-app/blob/main/docs/module.md)

## Your data

The module sends the data that a document needs to the Epistola server that you configured, and nowhere else. Epistola Nederland
B.V. receives nothing, unless that server is theirs.

## Support

support+mendix@epistola.app, or [epistola.app](https://epistola.app). The source code is on
[GitHub](https://github.com/epistola-app/epistola-mendix-app); report a vulnerability
[privately](https://github.com/epistola-app/epistola-mendix-app/blob/main/SECURITY.md).

## Licence

Copyright 2026 Epistola Nederland B.V. Under the Apache License 2.0 (`license.txt`). The package also holds libraries and a widget of
others. `licensing.txt` names them, and `third-party-licenses.txt` has their licences. One library, Epistola's Java client, is under
the EUPL-1.2; your app does not have to do anything for that.

Epistola for Mendix is made by Epistola Nederland B.V. and is not a product of Mendix. Mendix is a trademark of its owner.
