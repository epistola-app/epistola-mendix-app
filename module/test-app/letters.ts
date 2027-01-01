/**
 * The letters of the insurer, designed for Epistola itself: node letters.ts <catalog.zip>. Their fields have names of their
 * own; most are also in the app.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildCatalog, releaseVersion } from '../../converter/src/epistola/catalog.ts';
import { expression, type Block, type Image, type JsonSchema, type Styles, type TemplateDocument } from '../../converter/src/epistola/template.ts';

const TEAL = '#0f766e';
const INK = '#24403c';
const GREY = '#55706c';
const LINE = '0.75pt solid #d9e2df';

const text = (value: string) => ({ type: 'text', text: value });
const bold = (value: string) => ({ ...text(value), marks: [{ type: 'strong' }] });
const date = (field: string) => expression(`$formatDate(${field}, 'd MMMM yyyy')`);
const amount = (field: string, picture: string) => expression(`'€ ' & $formatLocaleNumber(${field}, '${picture}')`);

const block = (content: unknown[], styles: Styles = {}): Block => ({ type: 'text', styles, props: { content: { type: 'doc', content } } });
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
/** One paragraph of a letter. */
const line = (...content: unknown[]): Block => block([paragraph(...content)], { marginBottom: '9pt' });
const heading = (value: string): Block =>
  block([{ type: 'heading', attrs: { level: 1 }, content: [text(value)] }], { fontSize: '19pt', color: '#10312e', marginTop: '6pt', marginBottom: '12pt' });

const customer: JsonSchema = {
  type: 'object',
  required: ['fullName'],
  properties: {
    fullName: { type: 'string', title: 'Full name' },
    address: { type: 'string', title: 'Address' },
    postalCode: { type: 'string', title: 'Postal code' },
    city: { type: 'string' },
  },
};
const policyNumber: JsonSchema = { type: 'string', title: 'Policy number' };
const coverages: JsonSchema = {
  type: 'array',
  title: 'Coverages',
  items: {
    type: 'object',
    properties: {
      name: { type: 'string', title: 'Name' },
      insuredAmount: { type: 'number', title: 'Insured amount' },
      premium: { type: 'number', title: 'Premium' },
    },
  },
};

const logo: Image = { name: 'Polderwacht', type: 'image/png', content: new Uint8Array(readFileSync(new URL('logo.png', import.meta.url))) };

const columns = [
  { title: 'Cover', width: 50, value: expression('coverage.name'), align: 'left' },
  { title: 'Insured amount', width: 28, value: amount('coverage.insuredAmount', '#,##0'), align: 'right' },
  { title: 'Premium', width: 22, value: amount('coverage.premium', '#,##0.00'), align: 'right' },
];
/** What is insured, for how much. */
const coverTable: Block = {
  type: 'datatable',
  styles: { marginTop: '4pt', marginBottom: '12pt' },
  props: { expression: { raw: 'coverages', language: 'jsonata' }, itemAlias: 'coverage', borderStyle: 'none', headerEnabled: true },
  slots: {
    columns: columns.map(({ title, width, value, align }) => ({
      type: 'datatable-column',
      styles: { padding: '5pt', textAlign: align, borderBottom: LINE, fontWeight: 'bold', color: TEAL },
      props: { header: title, width },
      slots: { body: [block([paragraph(value)], { textAlign: align, fontWeight: 'normal', color: INK })] },
    })),
  },
};

const writer = [
  block([paragraph(text('Kind regards,'))], { marginTop: '18pt', marginBottom: '12pt' }),
  block([paragraph(bold('Noor Visser')), paragraph(text('Customer service, Polderwacht'))]),
];

/** Everything around the text: the logo, the address in the window of the envelope, and who sends it. */
const letterhead = (blocks: Block[]): Block[] => [
  {
    type: 'pageheader',
    props: { height: '44pt' },
    slots: { children: [{ type: 'image', props: { imageKey: 'logo', alt: 'Polderwacht', width: '119pt', height: '38pt' } }] },
  },
  {
    type: 'pagefooter',
    props: { height: '28pt' },
    slots: {
      children: [
        { type: 'separator', props: { thickness: '0.75pt', width: '100%', color: '#d9e2df', style: 'solid' } },
        block([paragraph(text('Polderwacht is a fictional insurer, for demonstrations of Epistola. Nobody is insured by this letter.'))], {
          fontSize: '8pt',
          color: GREY,
          marginTop: '5pt',
        }),
      ],
    },
  },
  {
    type: 'addressblock',
    props: { align: 'left', top: 45, sideDistance: 25, addressWidth: 85, height: 40 },
    slots: {
      address: [
        block([
          paragraph(expression('customer.fullName')),
          paragraph(expression('customer.address')),
          paragraph(expression("customer.postalCode & '  ' & customer.city")),
        ]),
      ],
      aside: [
        block([paragraph(bold('Policy')), paragraph(expression('policyNumber'))], { fontSize: '9pt', color: GREY, marginBottom: '8pt' }),
        block([paragraph(bold('Questions?')), paragraph(text('hello@polderwacht.example'))], { fontSize: '9pt', color: GREY }),
      ],
    },
  },
  ...blocks,
];

/** What the editor shows in the fields. */
const example = {
  policyNumber: '2027-0042',
  customer: { fullName: 'Sanne de Vries', address: 'Voorbeeldstraat 12', postalCode: '3511 AB', city: 'Utrecht' },
  startDate: '2027-01-05',
  endDate: '2027-02-28',
  reason: 'You are moving abroad, and the house is sold.',
  coverages: [
    { name: 'Buildings', insuredAmount: 350000, premium: 245 },
    { name: 'Contents', insuredAmount: 65000, premium: 118.4 },
  ],
};

function letter(key: string, name: string, schema: JsonSchema, blocks: Block[]): TemplateDocument {
  return {
    key,
    name,
    schema: { type: 'object', ...schema },
    example: Object.fromEntries(Object.entries(example).filter(([field]) => field in schema.properties)),
    variants: [{ language: 'en_US', blocks: letterhead(blocks) }],
    page: { format: 'A4', orientation: 'portrait', margins: { top: 20, right: 25, bottom: 18, left: 25 } },
    documentStyles: { fontFamily: { slug: 'inter', catalogKey: 'system' }, fontSize: '10pt', lineHeight: '1.5', color: INK },
    images: new Map([['logo', logo]]),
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
        policyNumber,
        customer,
        coverages,
        endDate: { type: 'string', format: 'date', title: 'Last day of the policy' },
        reason: { type: 'string', title: 'Reason', description: 'Why the policy ends, in words that the customer understands' },
      },
    },
    [
      heading('Your policy ends'),
      line(text('Dear '), expression('customer.fullName'), text(',')),
      line(
        text('We confirm that policy '),
        expression('policyNumber'),
        text(' ends on '),
        date('endDate'),
        text('. After that day you are no longer insured with us.'),
      ),
      line(text('Reason: '), expression('reason')),
      line(text('This cover ends as well:')),
      coverTable,
      line(text('Did you pay for the time after that day? Then you get that money back within two weeks.')),
      ...writer,
    ],
  ),
  letter(
    'proof-of-insurance',
    'Proof of insurance',
    {
      required: ['policyNumber', 'customer', 'startDate', 'coverages'],
      properties: { policyNumber, customer, startDate: { type: 'string', format: 'date', title: 'First day of the policy' }, coverages },
    },
    [
      heading('Proof of insurance'),
      line(
        text('We declare that the home of '),
        expression('customer.fullName'),
        text(' at '),
        expression("customer.address & ' in ' & customer.city"),
        text(' is insured with us.'),
      ),
      line(text('The insurance started on '), date('startDate'), text(', under policy '), expression('policyNumber'), text(', and covers:')),
      coverTable,
      line(text('You can show this letter to your bank, your landlord or the association of owners.')),
      ...writer,
    ],
  ),
  letter(
    'welcome-letter',
    'Welcome letter',
    {
      required: ['policyNumber', 'customer', 'startDate'],
      properties: { policyNumber, customer, startDate: { type: 'string', format: 'date', title: 'First day of the policy' }, coverages },
    },
    [
      heading('Welcome to Polderwacht'),
      line(text('Dear '), expression('customer.fullName'), text(',')),
      line(text('Your policy '), expression('policyNumber'), text(' starts on '), date('startDate'), text('. From that day your home is insured for:')),
      coverTable,
      line(text('You do not have to do anything now. The policy renews itself every year, and you can stop it on any day that you like.')),
      line(text('Something damaged? Report it within three days, with a photo if you have one. We call you back on the same day.')),
      ...writer,
    ],
  ),
];

const catalog = await buildCatalog(letters, {
  key: 'insurer-letters',
  name: 'Letters of the insurer',
  version: releaseVersion(),
  source: { name: 'Polderwacht', version: '1' },
  description: 'What Polderwacht sends to its customers. Change a letter here, and publish it: the app uses it at once.',
});
writeFileSync(process.argv[2]!, catalog.file);
