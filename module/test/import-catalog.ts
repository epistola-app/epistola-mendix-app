/** Puts catalogs into the Epistola of the test app: node import-catalog.ts <catalog.zip>... */
import { readFileSync } from 'node:fs';

const { EPISTOLA_URL, EPISTOLA_IMPORT_KEY } = process.env;
for (const file of process.argv.slice(2)) {
  const form = new FormData();
  form.set('registry', 'exchange.epistola.app');
  form.set('namespace', 'demo');
  form.set('file', new Blob([readFileSync(file)], { type: 'application/zip' }), 'catalog.zip');
  const response = await fetch(`${EPISTOLA_URL}/api/tenants/demo/catalogs/import`, {
    method: 'POST',
    headers: { Authorization: `ApiKey ${EPISTOLA_IMPORT_KEY}`, Accept: 'application/vnd.epistola.v2+json, application/problem+json' },
    body: form,
  });
  if (!response.ok) throw new Error(`Epistola refused ${file}: ${response.status} ${await response.text()}`);
}
