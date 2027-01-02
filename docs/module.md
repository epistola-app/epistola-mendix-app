# Converted documents

This page is about Document Templates that an app has already. For new letters, see [`letters.md`](letters.md).

One Java action, *Generate document with Epistola*. It takes the place of Mendix' own *Generate document* activity: you
give it the objects, and it fills a file document with a PDF.

Needs Mendix 11.12 or newer and an Epistola server that the app can reach.

## Installing

1. **Convert the app.** `node src/cli.ts App.mpr --out result` in `converter/`, or the offline page. Go through the list
   it prints: *fix* means that the document differs from the original without a repair, *check* that you should look.
2. **Import `result/catalog.zip` in Epistola**, under *Catalogs*. The key of the catalog is the name of the app file.
3. **Copy `result/resources/epistola/` to the folder `resources/epistola/` of the app.** It holds one mapping per
   document: which entity, association and attribute fills which field.
4. **Import `Epistola.mpk` in the app**, and set the constants below in every environment.
5. **Replace each *Generate document* activity** by the action. Delete the old templates when you no longer use them.

Changed a template or an entity afterwards? Convert again and repeat steps 2 and 3. Every conversion gets a version of its
own, because Epistola never changes a release. After the first conversion you can also change the text and the layout in
Epistola. A new conversion does not contain those changes, so from then on change the layout only there.

## Constants

| Constant | Value |
| --- | --- |
| `Epistola.Url` | Address of the server, such as `https://epistola.example.com` |
| `Epistola.Tenant` | Key of your tenant |
| `Epistola.ApiKey` | API key that may generate documents. Set it per environment, never in the model |
| `Epistola.Registry` | Registry of the catalog. Empty for the default of the server |
| `Epistola.Namespace`, `Epistola.Catalog` | Where the catalog is |
| `Epistola.TimeoutInSeconds` | How long a microflow waits for one document. Default 60 |
| `Epistola.FormInPopup` | Only for [letters](letters.md#a-page-or-a-pop-up): whether employees complete them in a pop-up of the app. Default `false` |

## Using it in a microflow

Create a file document, call the action, and use the file.

| Parameter | Value |
| --- | --- |
| Document | Full name of the old template: `'Sales.Invoice'` |
| Input object | The object that the document is about |
| Second input object | Only for a template with two data views at the top |
| Input list | Only for a template with a list at the top |
| Target | The file document that you created |
| Language | `'nl_NL'`, or `empty` for the language of the user |

You do not have to say which object goes where: the action looks at the entity. An object of a specialization fits too.
Two objects of the same entity in one document are not possible yet.

The action commits the file. A file without a name gets the name of the document, such as `Invoice.pdf`.

## What it does

```
 microflow ─▶ GenerateDocument ─▶ mapping ─▶ data from the app ─▶ Epistola ─▶ PDF ─▶ Target
```

1. It reads `resources/epistola/<Document>.json`.
2. It follows the associations in that mapping and collects only the attributes that the document prints. It writes
   enumerations as their caption in the language of the document, dates in the time zone of the user, and HTML fields as
   formatted text.
3. It sends that data to Epistola and waits for the PDF.
4. It stores the PDF in Target, and deletes the document in Epistola.

Good to know:

- **Access rules do not apply**, as in every Java action. The mapping decides what a document holds. Check in the microflow
  whether the user may have the document.
- **The microflow waits, up to about five seconds per document.** Making the PDF takes milliseconds, but Epistola 2.2.2 looks
  for new work every five seconds. Meanwhile the microflow keeps its connection to the database of the app, and an app has a
  limited number of those. Documents that are asked for at the same time are ready at the same time, so for many
  documents use a task queue with several threads. On a server of your own, the setting is
  `epistola.generation.polling.interval-ms`.
- **Data leaves the app**: it goes to the Epistola server that you configured, and nowhere else. The action deletes the PDF
  there, but Epistola 2.2.2 keeps the data of the request, by default for about three months. Mention that in your
  processing register when documents hold personal data.
- **Certificates and proxies.** The connection uses the certificates and the proxy settings of Java, not those in the app
  settings of Mendix.

- **Licences.** The module is under the Apache License 2.0. One library in it, Epistola's Java client, is under the EUPL-1.2.
  [What that means for your app](marketplace-licences.md): nothing, unless you change that library or pass the app on.

**Support**: support+mendix@epistola.app, or [epistola.app](https://epistola.app).

## When it fails

The action raises an error, so the error handling of the microflow applies. `$latestError/Message` says what is wrong:

| Message | What to do |
| --- | --- |
| `There is no mapping for …` | The name is wrong, or step 3 was skipped |
| `Document … needs an object of …` | Pass an object of that entity; it may be empty |
| `Document … needs one …, but got 2` | Two objects fit the same place |
| `The constant Epistola.… has no value` | Set it in this environment |
| `Epistola answered 401` | The API key is wrong or has expired |
| `Epistola answered 404` | The tenant, namespace or catalog is wrong, or the catalog was not imported |
| `Epistola could not make …: generation request … failed: …` | The rest of the message says why; the number finds the request in Epistola |
| `Epistola cannot be reached` | Address, firewall or certificate |
| `Epistola did not finish … within 60 seconds` | The server is busy; raise the timeout or use a task queue |
| `Mapping of … has format …` | The module and the converter have different versions |

## How close it is to the original

The tests let a real Mendix app make four documents twice, with Mendix and with Epistola, for users in three languages and
four time zones. The words are the same. This is one of them, with Epistola on the left:

![The same policy schedule by Epistola and by Mendix](images/comparison.png)

Differences that remain:

- Rows with a condition are always shown, images from data are left out, and only PDF is possible. The converter reports
  each of these.
- Fonts: Epistola embeds Liberation Sans, Mendix refers to Helvetica on the reader's computer.
- Titles are not marked as headings for screen readers, because a heading in Epistola has a fixed size.
- The short date of six languages differs in a detail: es_MX, es_AR, bg_BG, sl_SI, sr_RS and vi_VN.
- Mendix 11.18 leaves out the number of pages in "Page 1 of 3". The converted document has it.
- In an app on Java 25, Mendix writes a comma between a Dutch date and the time. The converted document does not.
- Characters that the font does not have, such as Chinese, make a document fail.
