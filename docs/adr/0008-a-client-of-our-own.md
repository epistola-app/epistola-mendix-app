# 0008: The connector has a small client of its own

Status: replaced by [ADR 0009](0009-the-official-client.md), 30 December 2026

## Context

Epistola publishes official clients. Two are for Java: one for Spring in Kotlin, one for Jakarta EE. The connector needs five
calls: generate, status, items, download and delete. Everything in the module ends up in the app of the customer, next to the
libraries of other modules.

Measured with version 2.2.0-rc.2 of the clients, with all that they need to run in a Mendix app:

| Client | Libraries | Size | What comes along |
| --- | --- | --- | --- |
| Spring | 15 | 13.5 MB | Spring, Kotlin |
| Jakarta EE | 43 | 6.4 MB | RESTEasy and what a Jakarta server normally offers |
| Our own, with jsoup | 4 | 2.9 MB | Jackson |

## Decision

A client of about 170 lines on the HTTP client of Java itself, in `EpistolaClient.java`.

## Consequences

- Fewer libraries, so less chance of a clash with another module, and fewer updates for security.
- Changes in the contract do not come by themselves. `EpistolaClientTest` pins what the contract asks of a client, such as the
  headers that say who it is, and `EpistolaIT` runs against a real Epistola. Check both at each new version of Epistola.
- The official clients are under the EUPL, which does not fit in the module ([ADR 0007](0007-apache-2.md)). That is not the main
  reason: Epistola Nederland B.V. owns both and could give them a second licence.
- The better solution in time is an official client in plain Java, without a framework:
  [epistola-contract#166](https://github.com/epistola-app/epistola-contract/issues/166). The module moves to it once it exists,
  passes the conformance suite and has a licence that fits.
