/**
 * Two letters that were designed in Epistola itself, for a test of the module without the converter:
 * node letters.ts <catalog.zip>. Their fields have names of their own; most are also in the app.
 */
import { writeFileSync } from 'node:fs';
import { buildCatalog, releaseVersion } from '../../converter/src/epistola/catalog.ts';
import { expression, textBlock, type Block, type JsonSchema, type TemplateDocument } from '../../converter/src/epistola/template.ts';

const text = (value: string) => ({ type: 'text', text: value });
const line = (...content: unknown[]): Block => textBlock(content, { marginBottom: '8pt' });
const heading = (value: string): Block => textBlock([text(value)], { fontSize: '16pt', color: '#0f766e', marginBottom: '12pt' });

const customer: JsonSchema = {
  type: 'object',
  required: ['fullName'],
  properties: { fullName: { type: 'string', title: 'Full name' }, city: { type: 'string' } },
};

function letter(key: string, name: string, schema: JsonSchema, blocks: Block[]): TemplateDocument {
  return {
    key,
    name,
    schema: { type: 'object', ...schema },
    variants: [{ language: 'en_US', blocks }],
    page: { format: 'A4', orientation: 'portrait', margins: { top: 25, right: 25, bottom: 25, left: 25 } },
    documentStyles: { fontFamily: 'Liberation Sans', fontSize: '10pt' },
    images: new Map(),
    issues: [],
  };
}

const letters = [
  letter(
    'cancellation-confirmation',
    'Confirmation of cancellation',
    {
      required: ['policyNumber', 'customer', 'endDate', 'reason'],
      properties: {
        policyNumber: { type: 'string', title: 'Policy number' },
        customer,
        coverages: { type: 'array', title: 'Coverages', items: { type: 'object', properties: { name: { type: 'string', title: 'Name' } } } },
        endDate: { type: 'string', format: 'date', title: 'Last day of the policy' },
        reason: { type: 'string', title: 'Reason', description: 'Why the policy ends, in words that the customer understands' },
      },
    },
    [
      heading('Your policy ends'),
      line(text('Dear '), expression('customer.fullName'), text(',')),
      line(text('We confirm that policy '), expression('policyNumber'), text(' ends on '), expression("$formatDate(endDate, 'dd-MM-yyyy')"), text('.')),
      line(text('Reason: '), expression('reason')),
      line(text('These coverages end as well:')),
      {
        type: 'loop',
        props: { expression: { raw: 'coverages', language: 'jsonata' }, itemAlias: 'coverage' },
        slots: { body: [textBlock([text('- '), expression('coverage.name')])] },
      },
    ],
  ),
  letter(
    'welcome-letter',
    'Welcome letter',
    {
      required: ['policyNumber', 'customer', 'startDate'],
      properties: {
        policyNumber: { type: 'string', title: 'Policy number' },
        customer,
        startDate: { type: 'string', format: 'date', title: 'First day of the policy' },
      },
    },
    [
      heading('Welcome'),
      line(text('Dear '), expression('customer.fullName'), text(',')),
      line(text('Your policy '), expression('policyNumber'), text(' starts on '), expression("$formatDate(startDate, 'dd-MM-yyyy')"), text('.')),
    ],
  ),
];

const catalog = await buildCatalog(letters, {
  key: 'insurer-letters',
  name: 'Letters of the insurer',
  version: releaseVersion(),
  source: { name: 'Insurer', version: '1' },
});
writeFileSync(process.argv[2]!, catalog.file);
