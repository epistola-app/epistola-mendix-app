# 0007: Everything here is under the Apache License 2.0

Status: accepted, 30 December 2026. [ADR 0009](0009-the-official-client.md) makes one exception, for a library.

## Context

Epistola Nederland B.V. owns this code and gives it away. The goal is that Mendix apps use Epistola, not to sell the
converter. Epistola's other plugins and client libraries are under the EUPL.

The Mendix Marketplace does not name the EUPL, but its rules exclude "restrictive or copyleft licenses"
([guidelines](https://docs.mendix.com/appstore/guidelines-content-creators/)), and even the lighter LGPL and MPL unless their use
is justified ([compliance](https://docs.mendix.com/appstore/submit-content/oss-compliance/)). MIT, BSD and Apache can be chosen.

## Decision

One licence for the converter, the connector and the module: Apache-2.0.

## Consequences

- A customer may use the code in a closed app, change it and pass it on. So may a competitor.
- What goes into the module must have a permissive licence too: MIT, BSD or Apache. That leaves out Epistola's own client
  libraries, as long as they are only under the EUPL.
- The build puts `license.txt`, `notice.txt` and `third-party-licenses.txt` in the package. It takes the last one from the
  libraries, and stops when a library holds no licence.
- For an open source licence the Marketplace asks for a public repository.
