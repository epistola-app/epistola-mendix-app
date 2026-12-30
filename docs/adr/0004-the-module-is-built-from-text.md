# 0004: The module is built from text, not kept as an app file

Status: accepted, 30 December 2026

## Context

A Mendix module normally lives in an app file, `.mpr`, that only Studio Pro can edit. Git shows no differences in it,
two people cannot merge it, and a review cannot read it. The Mendix CLI can build a model from a script.

## Decision

The module is described in scripts and Java sources under `module/`. A build makes a new app from them, checks it and
exports the module package. App files and packages are build results and are never committed.

## Consequences

- Every change is readable in Git and in a review.
- The build runs the same everywhere, in a container, without Studio Pro.
- Changes made in Studio Pro are lost at the next build. They have to go into the script.
- We depend on the Mendix CLI, which is in beta. Its version is pinned in `module/toolbox/Containerfile`.
