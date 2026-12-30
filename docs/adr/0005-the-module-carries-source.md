# 0005: The module carries the connector as source

Status: accepted, 30 December 2026

## Context

The connector is plain Java with its own build and tests. A Mendix module can hold it as a JAR in `userlib`, or as source in
`javasource`, which Mendix compiles with the app.

## Decision

The build copies the source into the module. Jackson and jsoup are managed dependencies of the module, so Mendix resolves
versions when another module uses them too.

## Consequences

- A customer can read and check all code that runs in the app.
- There is no JAR to publish, version and scan.
- The package of the connector must be `epistola.connector`, because Mendix expects the folder to match the module name.
- The connector must compile with the oldest Java version that a supported Mendix version uses: 21.
