# Letters

Somebody designs a letter in Epistola. An administrator of the Mendix app links it to the data of the app, and employees can
use it at once. For a new letter, nobody opens Studio Pro and the app is not deployed again.

![A letter in Epistola's editor](images/letter-design.png)

To convert the Document Templates that an app has already, see [`module.md`](module.md). Both can be used in one app.

## Once: the developer

1. Import `Epistola.mpk`, and set the constants `Epistola.Url`, `Epistola.Tenant` and `Epistola.ApiKey` in every environment.
   Letters do not use the other constants for the catalog.
2. Make an entity for the documents in your own module, as a **specialization of `Epistola.Document`**, with an association to
   what letters are about: `PolicyDocument` with `PolicyDocument_Policy`. That association is how the module knows that
   letters can be about a policy. Give the entity access rules: employees read the members that you show.
3. On the page of the policy:
   - a button that creates a `PolicyDocument` for the policy, without committing it, and opens the page
     `Epistola.Document_New` with it;
   - a list of the documents, from a microflow that retrieves them and returns what *Update documents from Epistola* makes of
     them. That action fetches the PDFs that are ready;
   - in the list, a button to download the file when `Status` is `Done`, and one for the nanoflow
     `Epistola.ACT_Document_Continue` when it is `Waiting`.
   - **Give the page a URL**, such as `policy/{Policy/Id}`. Without it, employees come back on the home page.
4. Put `Epistola.Letter_Overview` in the menu of the administrator.
5. Give your user roles `Epistola.Administrator` (links letters) or `Epistola.User` (makes them).

`module/test-app/letters.scm` is a complete example, which `mise run test-app` starts.

The pages of the module have the standard layout of Atlas. To give `Letter_Overview` and `Letter_Edit` the layout of your app, first
turn off *Imported module* in the settings of the module: newer versions of Studio Pro show it read-only. Do that again after an
update of the module.

On the Epistola server, 2.2.2 or newer:

- turn on the feature *interactive generation* for the tenant. Epistola calls it alpha, so it may still change;
- set `epistola.generation.interactive.public-base-url` to the address at which employees reach Epistola;
- add the address of the app to the *Form return addresses* of the application that the API key belongs to.

Letters in a process need none of these three.

## A page or a pop-up

By default, employees go to a page of Epistola to complete a letter, and come back. Set the constant `Epistola.FormInPopup` to `true`
to show the form in a pop-up of the app instead: they stay on their page, and its list of documents follows by itself. You choose per
environment, and change nothing in your pages.

A pop-up also needs:

| What | Where | Without it |
| --- | --- | --- |
| A version of Epistola that can do this, newer than 2.2.2 | The Epistola server | *Letters* says so |
| The app on https | The app | *Letters* says so |
| The address of the app under *Form embedding addresses* of the application that the API key belongs to, such as `https://app.example.com` | Epistola, *Settings*, *Applications* | *Letters* says so, with the address to add |
| Epistola's public address on https | `epistola.generation.interactive.public-base-url` | *Letters* says so |
| Epistola in `frame-src`, if the app has a [content security policy](https://docs.mendix.com/howto/security/csp/) | The headers of the app | The log of the app says so |

Nobody has to wait for that: until it is complete, letters open as a page, and *Letters* tells the administrator what is missing. On a
screen narrower than 768 pixels, such as a phone, letters always open as a page.

When the app is on the internet and Epistola only on your own network, Chrome and Edge ask each employee for permission once. The
browser policy `LocalNetworkAccessAllowedForUrls` gives it for everybody.

**On your own computer**, with the app in Studio Pro on `http://localhost:8080`, Epistola needs
`epistola.generation.interactive.allow-http-localhost`, and an address on `localhost` too.

## For every new letter: the administrator

![The letters of the app, and which of them employees can choose](images/letters.png)

Under *Letters*, choose *Add a letter* and a template. The module reads which fields the template has and links those that have
the same name in the app: *Customer › Full name* gets `FullName` of the customer of the policy. Check the list, and change
what is wrong. A field without a link is for the employee.

The module only links by itself when there is one good candidate, and a choice made by hand stays. Every choice is saved at once.
It offers the attributes
of the object and of what it is associated with, up to two steps away, if their type fits. Lists come from the object itself.

Then press *Offer to employees*, or leave that for a letter that only a process makes. Under *Change* is what employees read about
the letter, what it is about, and its name in microflows. No two letters have the same name there.

Published a new version of the template? Letters use the latest release at once. If it has other fields, press *Edit*: that reads
the template again. Until then an employee sees a new field in the form, and a process gets an error if it is required.

## Every day: the employee

![Epistola's form, with the letter next to it](images/letter-form.png)

*New letter*, choose one, and Epistola's form opens with what the app knows. The employee completes it, looks at the preview and
presses *Submit*. They come back to the policy, where the PDF appears within seconds. In a pop-up, they never left it. Who leaves halfway can continue from the
list, for as long as the form is open (a day, unless the server says otherwise).

What the employee types goes in the letter, not in the app.

![The letter that the customer gets](images/letter.png)

## In a process

Use *Generate document with Epistola*, with the *name in microflows* of the letter as the document, such as `'welcome-letter'`,
and the policy as the input object. Nobody sees a form. When the app does not know something that is required, the action raises
an error that names it, and the error handling of your microflow decides: the test app makes the policy without its letter, and
says so. It also raises one when the app no longer has data that the letter needs: a letter is never made with a gap in it.

## Good to know

- **Access rules do not apply** to what a letter shows, as in every Java action. The administrator decides what goes in, and your
  page decides who may make a letter about what. Who can read a document that is not completed can also complete it.
- **Employees need to reach Epistola** with their browser, and not only the server of the app.
- **The form asks for no account in Epistola.** Its link works once and for a few minutes, and the app makes a new one for every
  *Continue*. It is in the language that the employee uses in the app.
- A scheduled event asks every minute how far open documents are, for employees who closed the tab: at most 200 at a time, those
  first that it has not asked about for the longest time. Turn on `Epistola.CollectDocuments` in the environment.
- **Starting a letter twice**, by clicking twice, makes one. That works within one server: with more, and two clicks that reach
  different servers in the same second, Epistola gets a second request that nobody completes.
- **Dates** are those that the employee sees in the app, in their time zone. A date that is not localized in the domain model, such
  as a date of birth, is the same for everybody.
- Everything that [`module.md`](module.md#what-it-does) says about waiting, and about data that leaves the app, holds here too.

## When it fails

| Message | What to do |
| --- | --- |
| `There is no letter …` | No letter has this name in microflows. Add it under *Letters* |
| `The letter … needs an object that it is about` | Pass an object of the entity that the administrator chose |
| `This letter is not for this` | The document has no object of that entity, or the letter was just withdrawn |
| `Check this letter: the app no longer has the data for …`, `The app no longer has the data for …` | An attribute was removed or renamed, or has another type. Choose another source |
| `It does not wait to be completed any more` | The form was closed, or the letter was completed in another tab. Look at the list again |
| `Epistola no longer has this document` | It waited too long. Start again |
| `Letters do not open in a pop-up yet` | The notice says what is missing ([a page or a pop-up](#a-page-or-a-pop-up)) |
| `… did not open in a pop-up (blocked)`, in the log | Add Epistola to `frame-src` in the content security policy of the app |
| `… did not open in a pop-up (silent)`, in the log | The browser of this employee cannot reach Epistola, or did not get permission for it |
| `Epistola answered 400 … is not an allowed address` | Add the address of the app to the *Form return addresses* in Epistola |

## Not yet

- A preview inside the app. Epistola's form has one.
- A choice between the variants of a template, such as languages. The default variant is used.
- Storing what the employee typed in the app, and a task for somebody when a process cannot make its letter.
- Many letters at once. Use a task queue around the action.
- Pages in other languages than English and Dutch. The names of letters and fields come from the template, and are not translated.
