# 10. An administrator links letters in the running app

Date: 2027-01-01. Status: accepted.

## Context

The module could only repeat documents that existed before: each needed a converted template and a mapping file in the app. A
new letter took a developer and a deployment. People who manage letters should be able to do that themselves.

## Decision

A letter is data in the app, not part of its model. An administrator chooses a template, and the module links its fields to
the domain model by name; what is wrong is corrected by hand. Three choices make that small:

- **The app says what letters can be about by making a specialization of `Epistola.Document`.** Its associations are the
  possible subjects. Nothing has to be registered, and the documents get the access rules of the app.
- **What the app does not know, the employee fills in on the form of Epistola.** It exists, checks what is typed against the
  template, and has a preview. Building forms in Mendix for templates that we do not know would be a second one to maintain.
- **A process gets no form.** The same letter, made by the existing action; what is missing is an error.

## Consequences

- The connector stays free of Mendix: it reads a template, matches names and collects data through small interfaces.
- Letters are not in version control, and do not move from test to production with the app. An app can create them at startup, as
  the test app does with its welcome letter.
- We depend on interactive generation, which Epistola calls alpha. Only `EpistolaDocuments` knows it.
- A mapping file remains the way for converted documents: those have expressions, sorting and captions that a list of links has not.

## Considered

- **Let the app publish its data as types in Epistola**, so that designers use them and nothing needs linking. Better for an app
  with many letters, but it starts with the app, not with the letter, and needs an Epistola newer than 2.2. It can be added.
- **A mapping editor in Studio Pro.** That keeps the developer in between.
