# 0009: The connector uses Epistola's official client, under the EUPL

Status: accepted, 30 December 2026. Replaces [ADR 0008](0008-a-client-of-our-own.md) and makes one exception to
[ADR 0007](0007-apache-2.md).

## Context

There is now an official client in plain Java, `app.epistola.contract:client-java`
([epistola-contract#167](https://github.com/epistola-app/epistola-contract/pull/167)). It needs Jackson and nothing else, and passes
the conformance suite. It is under the EUPL-1.2, a copyleft licence, and Epistola Nederland B.V. wants to keep it so.

The Marketplace does not name the EUPL. Its [guidelines](https://docs.mendix.com/appstore/guidelines-content-creators/) say "you
must not use any restrictive or copyleft licenses, such as GNU GPL v2 or v3". Its
[compliance page](https://docs.mendix.com/appstore/submit-content/oss-compliance/) leaves room for one that is "explicitly disclosed
and justified". Other licences that the EUPL names as compatible, such as the MPL, LGPL and EPL, are on the list of that page
too, so choosing one of them would not help.

## Decision

The connector uses `client-java`, unmodified and as a library of its own. Our own code stays under the Apache License 2.0. We
tell Mendix about the EUPL when we submit the module, with [this text](../marketplace-licences.md).

## Consequences

- Changes in the contract, and in how a client should behave, come with a new version of the client.
- The package holds the licence of the client, and its `notice.txt` says where the source is. The EUPL asks for both.
- **Never copy code from the client into this repository, and never change it here.** It would then no longer be a separate
  work under its own licence. Change it in epistola-contract.
- Only `EpistolaDocuments` knows the client. If the Marketplace does not accept it, nothing else has to change.
- The module cannot be released before the client is on Maven Central, because Mendix gets its libraries there. Until then
  we build with a pre-release from Epistola's own registry, `packages.epistola.app`.
