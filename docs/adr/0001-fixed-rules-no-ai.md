# 0001: Convert by fixed rules, not with AI

Status: accepted, 30 December 2026

## Context

An old Document Template is structured data with eleven kinds of elements. Epistola's template format is structured data
as well.

## Decision

The converter translates every element by a fixed rule and reports what it has no rule for. It uses no AI.

## Consequences

- The same app always gives the same result, so a test can prove it.
- An app model never leaves the computer of the developer.
- Converting costs nothing per app.
- What falls outside the rules stays work for a person. AI could later propose a solution for an open point, such as
  custom CSS, as a separate and optional step.
