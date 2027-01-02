# 11. The app builder chooses between a page and a pop-up for the form

Date: 2027-01-02. Status: accepted.

## Context

Employees complete a letter on Epistola's form ([ADR 0010](0010-letters-are-linked-in-the-app.md)), which opened as a page of its own. Epistola
can now also let an application show it in a frame, for the addresses that its administrator allows. That is nicer for the
employee, but it takes more configuration, and not every app can have it.

## Decision

- **A constant chooses: `Epistola.FormInPopup`, off by default.** A constant differs per environment, as the configuration does.
- **The app asks Epistola each time whether its own address is allowed** (`ping`). If not, or when Epistola stays silent for five
  seconds, the letter opens as a page. So a wrong
  setting costs an employee nothing, and the pop-up works from the moment that somebody allows it.
- **Whoever can solve it, hears it.** The page *Letters* tells the administrator what is missing, with the exact address to add, and the log
  has the same. What only a browser notices, such as the content security policy of the app, comes in the log as well.
- **When the form does not say within eight seconds that it is open, the employee may choose a page.** We do not go there by ourselves: the
  browser may be asking for permission to reach Epistola at that moment.
- **A JavaScript action makes the pop-up**, with the browser's own `dialog`.

## Consequences

- Apps change nothing in their pages to switch. Their list of documents follows by itself.
- The texts of the pop-up are in `ShowForm.js`, in English and Dutch, and not with those of the other pages.
- The module asks Epistola one thing more for every letter that somebody opens.

## Considered

- **Always a pop-up when it is allowed.** The choice would then be with the administrator of Epistola, and not with who builds the app.
- **A parameter of the actions.** Every button would repeat it, and it could not differ per environment.
- **A pop-up page of Mendix with a widget for a frame.** Mendix has none of its own, so every app would have to install one.
