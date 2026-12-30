# 0002: One converter that reads the app file itself

Status: accepted, 30 December 2026

## Context

The converter should be a command line tool, a web page and, preferably, a panel in Mendix Studio Pro. Studio Pro has an
API for web extensions, but its documentation lists no access to Document Templates or microflows, and says that it does
not serve the `.mpr`. The C# API is only getting critical fixes.

## Decision

The converter is TypeScript without dependencies that reads the bytes of the app file, with its own small readers for
SQLite and BSON. Every form wraps that same code.

## Consequences

- It works without Studio Pro. It read public apps of Mendix 4 to 11; the ones with templates were Mendix 7 to 10.
- In a Studio Pro panel the developer has to select the app file once more.
- We maintain about 200 lines of file reading. They were compared with SQLite itself on 296 apps (94,953 rows).
- The file format belongs to Mendix and may change. Mendix 12 removes Document Templates, so this risk ends there.
