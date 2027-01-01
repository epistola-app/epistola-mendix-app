# Licences in the Epistola module for Mendix

What the module package holds, and under which licence. The package has this text as `licensing.txt`, and the full licences in
`license.txt`, `notice.txt` and `third-party-licenses.txt`.

## Components

| Component | Licence |
| --- | --- |
| The module itself, by Epistola Nederland B.V. | Apache-2.0 |
| `app.epistola.contract:client-java` | **EUPL-1.2** |
| `com.fasterxml.jackson`: `jackson-core`, `jackson-databind`, `jackson-annotations`, `jackson-datatype-jsr310` | Apache-2.0 |
| `org.jsoup:jsoup` | MIT |
| The widget *Combo box*, by Mendix, which Mendix adds because a page of the module uses it | Apache-2.0 |
| Libraries in that widget | MIT, 0BSD and Apache-2.0 |

Nothing is under the GPL, AGPL, LGPL or MPL.

## Disclosure of the EUPL-1.2 component

Mendix asks for a [justification](https://docs.mendix.com/appstore/submit-content/oss-compliance/) when a licence is copyleft.

**Which.** The Epistola Java Client, under the European Union Public Licence 1.2. This is an open source licence of the European
Commission, approved by the Open Source Initiative. Source: https://github.com/epistola-app/epistola-contract.

**Where.** It is a separate library of the module, `vendorlib/client-java-<version>.jar`, unmodified. The module calls it to send
data to Epistola and to get the PDF. No code of it is copied into the module.

**Why.** It is the official client for the service that the module connects to. Epistola Nederland B.V. owns both the client and the
module.

**What it means for an app that uses the module.**

- The licence covers the client, and changes to the client. According to the
  [explanation of the European Commission](https://interoperable-europe.ec.europa.eu/collection/eupl/how-use-eupl), linking to a
  program under the EUPL does not bring other code under it. The law of the country decides in the end.
- An app that only runs the module has to do nothing.
- Who gives the app to someone else passes on the licence and the place of the source. Both are in the files above.
- Who changes the client and gives that version to others, or offers it as a service, publishes those changes under the EUPL.
