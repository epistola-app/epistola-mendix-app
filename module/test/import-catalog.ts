/** Puts the converted test documents into a local Epistola: node import-catalog.ts <catalog.zip> */
import { readFileSync } from 'node:fs';

const { EPISTOLA_URL, EPISTOLA_TENANT, EPISTOLA_IMPORT_KEY, EPISTOLA_REGISTRY, EPISTOLA_NAMESPACE } = process.env;
const form = new FormData();
form.set('registry', EPISTOLA_REGISTRY!);
form.set('namespace', EPISTOLA_NAMESPACE!);
form.set('file', new Blob([readFileSync(process.argv[2]!)], { type: 'application/zip' }), 'catalog.zip');
const response = await fetch(`${EPISTOLA_URL}/api/tenants/${EPISTOLA_TENANT}/catalogs/import`, {
  method: 'POST',
  headers: { Authorization: `ApiKey ${EPISTOLA_IMPORT_KEY}`, Accept: 'application/vnd.epistola.v2+json, application/problem+json' },
  body: form,
});
if (!response.ok) throw new Error(`Epistola refused the catalog: ${response.status} ${await response.text()}`);
