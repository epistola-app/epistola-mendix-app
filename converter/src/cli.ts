#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { SUPPORT_EMAIL, SUPPORT_URL, convertApp, incomplete, releaseVersion } from './index.ts';
import { readAppFile } from './mendix/node.ts';

const USAGE = `Converts the old Document Templates of a Mendix app to Epistola. Changes nothing in the app.

  node src/cli.ts <App.mpr>                 lists the documents and what needs attention
  node src/cli.ts <App.mpr> --out <folder>  also writes catalog.zip and a mapping per document

  --catalog <key>      key of the Epistola catalog (default: the name of the app file)
  --version <version>  version of the catalog release (default: the date and time)`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, catalog: { type: 'string' }, version: { type: 'string' }, help: { type: 'boolean' } },
});
const [mpr] = positionals;
if (values.help || !mpr) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 2);
}

const app = readAppFile(mpr);
const name = values.catalog ?? path.basename(mpr, '.mpr');
const { documents, mappings, catalog } = await convertApp(app, { key: name, name, version: values.version ?? releaseVersion() });
console.log(`Mendix ${app.version}: ${documents.length} old Document Template(s).`);
const warning = incomplete(app);
if (warning) console.error(`\nWARNING: ${warning}`);
for (const document of documents) {
  const fixes = document.issues.filter((issue) => issue.severity === 'fix').length;
  console.log(`\n${document.name}: ${fixes ? `${fixes} to fix` : 'converted'}`);
  for (const issue of document.issues) console.log(`  ${issue.severity.padEnd(5)} ${issue.message} (${issue.subject})`);
}
if (documents.some((document) => document.issues.length))
  console.log(`\nNeed help with these points? Epistola offers support: ${SUPPORT_EMAIL} or ${SUPPORT_URL}`);
if (values.out && documents.length) {
  const folder = path.join(values.out, 'resources', 'epistola');
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(values.out, 'catalog.zip'), catalog);
  for (const mapping of mappings) writeFileSync(path.join(folder, `${mapping.document}.json`), `${JSON.stringify(mapping, null, 2)}\n`);
  console.log(`\nWritten to ${values.out}: catalog.zip for Epistola, resources/epistola for the app.`);
}
