# 0006: One writer, a reader per editor

Status: accepted, 30 December 2026

## Context

The converter started with Mendix. Other editors hold templates that could move to Epistola as well. Most of the work after
reading is the same for each: themes, languages, images, fictional data for the preview, keys, versions and the catalog file.

## Decision

`converter/src/epistola/` writes and knows no editor. `converter/src/mendix/` reads. A reader returns a `TemplateDocument`: blocks
per language, a schema for the data, the page, images and a list of open points.

There is **no neutral format in between**. The blocks are those of Epistola itself. A format that covers every editor would be
a third language to maintain, and Epistola decides what is possible anyway.

There is also **no registry of readers**, and the command and the page still take a Mendix app only. That choice belongs with the
second reader, because only then is it clear what they share.

## Proof

- The split changed nothing for Mendix: the catalog and the mappings of nine public apps and the demo app are the same, byte for
  byte.
- 43 public letters in Word went through the same writer with a reader of about ten lines on top of an earlier trial. Epistola
  printed 42; one has Arabic text, for which it has no font. Two of the 20,030 words were missing. The layout was not compared.
- `converter/test/epistola.test.ts` holds a tiny reader for plain text, and fails when the writer gets to know an editor.

## Consequences

- A new editor costs a folder with a reader and its own list of open points. How a document looks stays the hard part: for
  Mendix that took measuring in its own PDFs.
- The mapping for the connector belongs to Mendix. Other systems send data by the schema, through the API of Epistola.
- Once a second reader is there, the converter no longer belongs in a repository for Mendix. It can move as it is.
