# Publishing on the Mendix Marketplace

What to do, and the texts to fill in. Mendix' own pages: [submitting](https://docs.mendix.com/appstore/submit-content/),
[guidelines](https://docs.mendix.com/appstore/guidelines-content-creators/),
[review](https://docs.mendix.com/appstore/submit-content/governance-process/) and
[licences](https://docs.mendix.com/appstore/submit-content/oss-compliance/). They are of December 2026 and differ in places; where they
do, we give both what they ask for.

## Steps

1. **Release Epistola's Java client** on Maven Central, and use that version ([open questions](open-questions.md#needs-another-release)).
   Before that, Studio Pro reports error CE9804 after an import.
2. **Choose the version**, in `module/module.scm`, `connector/build.gradle.kts` and `EpistolaDocuments`. A test compares them. The
   Marketplace reads it from the package.
3. **Test**: `mise run test`, `mise run test:module`, and the same in the newest long-term version of Mendix:
   `TEST_APP_MENDIX=11.18 mise run test:module`.
4. **Try it in Studio Pro**, in the newest long-term version, with an app that is not ours:
   - import `Epistola.mpk`; there are no errors, and the app runs;
   - the package is accepted with the texts that our build adds to it, and with `README.md` among them;
   - a newer *Combo box* in the app is not replaced by the older one in the package;
   - follow [`letters.md`](letters.md) from the start, as somebody who does not know the module.
5. **Collect everything**: `mise run marketplace` fills `module/build/marketplace/`. For a package that Studio Pro exported:
   `mise run marketplace -- /path/to/Epistola.mpk`. It gets the same texts, and the same checks.
6. **Make the release on GitHub**, with that package and its checksum.
7. **Submit it**, with what is below. *Public* cannot be changed afterwards, and neither can the type.

Mendix reviews within five working days and may ask for changes. Afterwards it scans the newest version every week, and expects an
update within 30 days when it finds a vulnerability, or when the module no longer fits the current versions of Studio Pro.

## What is in the folder

| File | For |
| --- | --- |
| `Epistola.mpk` | The upload |
| `Epistola.mpk.sha256` | The checksum that the guidelines ask for |
| `vulnerabilities.txt` | Known vulnerabilities in the Java libraries, by Trivy. Mendix refuses a score of 7.0 or higher |
| `malware.txt` | The virus scan, by ClamAV on your own computer. Mendix recommends VirusTotal, which gets the file and may share it |
| `code.txt` | What CodeQL still finds in the code of the module, without the tests. Empty is good |
| `mendix-review.txt` | What Mendix' own check says about the module |
| `pictures/` | The cover and the screenshots, in this order |

`mendix-review.txt` has two warnings that we keep:

- **CW8438, no access rule on `Epistola.Document`.** By design: every app makes a specialization with access rules of its own.
- **CW0040, a message in a data source.** It tells the administrator why the list of templates is empty.

## The form

| Field | Value |
| --- | --- |
| Name | Epistola Document Generation |
| Type | Module |
| Visibility | Public |
| Source | The file. The other way, a link to GitHub, wants a repository with the name of the component |
| Studio Pro version | 11.12 |
| Category, industry | Choose from the lists: documents, and not one industry but all |
| License | Apache 2.0 |
| Website | https://epistola.app |
| Contact | support+mendix@epistola.app |
| Repository | https://github.com/epistola-app/epistola-mendix-app |
| Cover | `pictures/cover.jpg`. It also fits the other size that Mendix names, 600 x 240 |
| Personal data | Epistola Nederland B.V. collects none with the module. See [Data](#features-and-limitations) below |
| Third-party software | [`marketplace-licences.md`](marketplace-licences.md), with the explanation of the EUPL |

## The texts

### Tagline

> Letters and PDFs without a developer: design them in Epistola, link them to your app, and use them at once. Also converts old Document Templates.

### About

> Your app knows the customer, the policy and the amounts. Epistola turns that into a letter that looks right.
>
> Somebody from your organisation designs the letter in Epistola's editor in the browser. An administrator of your app links it to the
> data of the app, and the module already links the fields with the same name. From then on, employees choose the letter, fill in what the
> app does not know, see the preview, and get a PDF. A process can make the same letter by itself. For a new letter or another
> text, nobody opens Studio Pro and nothing is deployed.
>
> Do you still have Document Templates? Mendix removes them in version 12. A free converter turns them into Epistola templates, with the
> data that they use, and tells you what needs attention.
>
> Epistola is open source. You need an Epistola Suite server that your app can reach: see https://epistola.app.
>
> Copyright 2026 Epistola Nederland B.V. Apache License 2.0. The package holds Epistola's Java client under the EUPL-1.2, and Jackson,
> jsoup and the Combo box widget under the Apache License 2.0 and the MIT licence. Epistola for Mendix is not a product of Mendix.

### Typical usage scenario

> - **Letters to customers**: a confirmation, a decision, a reminder. Employees make them from the page of the customer or the case.
> - **Letters in a process**: a microflow or a workflow makes the letter, such as a welcome letter for a new policy.
> - **Leaving Document Templates** before you upgrade to Mendix 12.

### Features and limitations

> Features
>
> - Administrators add and change letters in the running app.
> - Fields are linked to attributes of an object and of the objects it is associated with, up to two steps away. Lists work too.
> - Employees complete a letter in a form with a preview, and can finish it later.
> - One Java action makes a document in a microflow: *Generate document with Epistola*.
> - Dates, numbers and enumerations are in the language and the time zone of the user.
> - The pages are in English and Dutch.
>
> Limitations
>
> - The result is a PDF. Other formats are not possible.
> - A document takes up to about five seconds, and the microflow waits for it. Use a task queue for many documents.
> - Letters that employees complete use a feature that Epistola calls alpha, so it may still change.
> - Access rules do not apply to what a letter shows. The administrator decides that, and your page decides who may make it.
> - Tables with conditional rows and images from data are not converted from a Document Template. The converter reports them.
>
> Data
>
> The module sends the data of a document to the Epistola server that you configured, and to nobody else. It deletes the PDF there once
> your app has it. Epistola keeps the data of the request, by default for about three months.

### Dependencies

> Studio Pro 11.12 or newer. Epistola Suite 2.2.2 or newer, with an API key. The module uses Atlas and has no other modules to install. Mendix
> downloads the Java libraries by itself.

### Installation

> 1. Import the module.
> 2. Set the constants `Epistola.Url`, `Epistola.Tenant` and `Epistola.ApiKey` in every environment. Keep the key out of the model.
> 3. Give your user roles `Epistola.Administrator` or `Epistola.User`.
> 4. Put the page `Epistola.Letter_Overview` in the menu of the administrator.

### Configuration

> - New letters: https://github.com/epistola-app/epistola-mendix-app/blob/main/docs/letters.md
> - Old Document Templates: https://github.com/epistola-app/epistola-mendix-app/blob/main/docs/module.md

### Known bugs

> https://github.com/epistola-app/epistola-mendix-app/issues

### Frequently asked questions

> **Does it cost anything?** The module and the converter are free. Epistola itself is open source, but not free of cost: the organisations
> that use it fund its development. See https://epistola.app.
>
> **Do employees need an account in Epistola?** No. They complete a letter with a link that works once.
>
> **Can I try it without Studio Pro?** Yes, with the example app of a fictional insurer:
> https://github.com/epistola-app/epistola-mendix-app#trying-it
>
> **Who helps me?** support+mendix@epistola.app

### Release notes of the first version

> The first version: letters that administrators add in the running app, documents in a microflow, and a converter for old Document
> Templates.
