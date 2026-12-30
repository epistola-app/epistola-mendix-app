# 0003: The converter writes the mapping, the connector follows it

Status: accepted, 30 December 2026

## Context

The usual way to send data from a Mendix app is an export mapping, modelled by hand per document. An old Document
Template already says which entities, associations and attributes it prints.

## Decision

The converter writes that down as a mapping per document. One Java action takes the name of the document and the objects,
and the connector retrieves the rest over the associations in the mapping. The core has no Mendix classes: the module
implements `SourceObject`.

## Consequences

- In a microflow, one action takes the place of *Generate document*. No mapping is modelled by hand.
- The core is tested without a Mendix runtime.
- Only the fields that the document prints or sorts on are sent.
- Dates are sent as local time in the time zone of the user. Epistola converts a time with an offset to its own zone,
  which can print the day before.
- Renaming an attribute in the app breaks the mapping. The module has to report that clearly.
- A new document made in Epistola has no mapping yet. How to make one is an open question.
