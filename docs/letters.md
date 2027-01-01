# Letters

Somebody designs a letter in Epistola. An administrator of the Mendix app links it to the data of the app, and employees can
use it at once. For a new letter, nobody opens Studio Pro and the app is not deployed again.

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

On the Epistola server, 2.2.2 or newer:

- turn on the feature *interactive generation* for the tenant. Epistola calls it alpha, so it may still change;
- set `epistola.generation.interactive.public-base-url` to the address at which employees reach Epistola;
- add the address of the app to the *Form return addresses* of the application that the API key belongs to.

Letters in a process need none of these three.

## For every new letter: the administrator

Under *Letters*, choose *Add a letter* and a template. The module reads which fields the template has and links those that have
the same name in the app: *Customer › Full name* gets `FullName` of the customer of the policy. Check the list, and change
what is wrong. A field without a link is for the employee.

The module only links by itself when there is one good candidate, and a choice made by hand stays. It offers the attributes
of the object and of what it is associated with, up to two steps away, if their type fits. Lists come from the object itself.

Then check *Employees can choose this letter*, or leave it off for a letter that only a process makes.

Published a new version of the template? Letters use the latest release at once. If it has other fields, press *Edit*: that reads
the template again. Until then an employee sees a new field in the form, and a process gets an error if it is required.

## Every day: the employee

*New letter*, choose one, and Epistola's form opens with what the app knows. The employee completes it, looks at the preview and
presses *Submit*. They come back to the policy, where the PDF appears within seconds. Who leaves halfway can continue from the
list, for as long as the form is open (a day, unless the server says otherwise).

What the employee types goes in the letter, not in the app.

## In a process

Use *Generate document with Epistola*, with the *name in microflows* of the letter as the document, such as `'welcome-letter'`,
and the policy as the input object. Nobody sees a form. When the app does not know something that is required, the action raises
an error that names it, and the error handling of your microflow decides: the test app makes the policy without its letter, and
says so.

## Good to know

- **Access rules do not apply** to what a letter shows, as in every Java action. The administrator decides what goes in, and your
  page decides who may make a letter about what. Who can read a document that is not completed can also complete it.
- **Employees need to reach Epistola** with their browser, and not only the server of the app.
- **The form asks for no account in Epistola.** Its link works once and for a few minutes, and the app makes a new one for every
  *Continue*. It is in the language that the employee uses in the app.
- A scheduled event asks every minute how far open documents are, at most 200 at a time, for employees who closed the tab. Turn on
  `Epistola.CollectDocuments` in the environment.
- Everything that [`module.md`](module.md#what-it-does) says about waiting, and about data that leaves the app, holds here too.

## When it fails

| Message | What to do |
| --- | --- |
| `There is no letter …` | No letter has this name in microflows. Add it under *Letters* |
| `The letter … needs an object that it is about` | Pass an object of the entity that the administrator chose |
| `This letter is not for this` | The document has no object of that entity, or the letter was just withdrawn |
| `Check this letter: the app no longer has the data for …` | An attribute was removed or renamed. Choose another source |
| `Epistola no longer has this document` | It waited too long. Start again |
| `Epistola answered 400 … is not an allowed address` | Add the address of the app to the *Form return addresses* in Epistola |

## Not yet

- A preview inside the app. Epistola's form has one.
- A choice between the variants of a template, such as languages. The default variant is used.
- Storing what the employee typed in the app, and a task for somebody when a process cannot make its letter.
- Many letters at once. Use a task queue around the action.
- Pages in other languages than English.
