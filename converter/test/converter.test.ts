import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, it } from 'node:test';
import { readApp, type MendixApp, type MxElement } from '../src/mendix/app.ts';
import { readBson } from '../src/mendix/bson.ts';
import { convertApp } from '../src/mendix/bundle.ts';
import type { Block } from '../src/epistola/template.ts';
import { convertDocument } from '../src/mendix/convert.ts';
import { shortPattern } from '../src/mendix/formats.ts';
import { readAppFile } from '../src/mendix/node.ts';
import { openSqlite } from '../src/mendix/sqlite.ts';
import { buildDemoApp, writeBson } from './demo-app.ts';

const folder = mkdtempSync(path.join(tmpdir(), 'epistola-mendix-'));
after(() => rmSync(folder, { recursive: true }));
const mpr = buildDemoApp(path.join(folder, 'single', 'App.mpr'));
const app = readAppFile(mpr);

const document = (name: string, from: MendixApp = app) => from.documents.find((d) => d.name === `Policy.${name}`)!;
const convert = (name: string) => convertDocument(app, document(name));
const blocks = (node: unknown, type: string): Block[] => {
  if (Array.isArray(node)) return node.flatMap((item) => blocks(item, type));
  if (!node || typeof node !== 'object') return [];
  const own = (node as Block).type === type ? [node as Block] : [];
  return [...own, ...Object.values(node).flatMap((item) => blocks(item, type))];
};
const element = (node: any, type: string): MxElement | undefined =>
  node && typeof node === 'object'
    ? node.$Type?.endsWith(type)
      ? node
      : Object.values(node)
          .map((v) => element(v, type))
          .find(Boolean)
    : undefined;
const raw = (block: Block | undefined) => (block?.props?.expression as { raw: string }).raw;

describe('reading an app', () => {
  it('reads back what was written as BSON', () => {
    const value = { text: 'Ω é', integer: -7, fraction: 1.5, yes: true, nothing: null, list: [1, { a: 'b' }], bytes: Buffer.from([1, 0, 2]) };
    assert.deepEqual(readBson(writeBson(value)), value);
  });

  it('reads tables like SQLite does, across many pages and with overflowing rows', () => {
    const file = path.join(folder, 'big.db');
    const db = new DatabaseSync(file);
    db.exec('create table Unit(UnitID blob primary key not null, Title text, Size long, Contents blob)');
    const insert = db.prepare('insert into Unit values(?,?,?,?)');
    for (let i = 0; i < 400; i++)
      insert.run(Buffer.from(`id${i}`), i % 7 ? `name é ${i}` : null, (i - 200) * 10 ** (i % 13), Buffer.alloc((i * 97) % 20000, i));
    const expected = db
      .prepare('select * from Unit')
      .all()
      .map((row) => ({ ...row }));
    db.close();
    const plain = (rows: object[]) => rows.map((row) => Object.values(row).map((v) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v)));
    const own = openSqlite(readFileSync(file));
    assert.deepEqual(own.columns('Unit'), ['UnitID', 'Title', 'Size', 'Contents']);
    assert.deepEqual(plain([...own.rows('Unit')]), plain(expected));
  });

  it('finds documents, attributes, associations, images and usage', () => {
    assert.equal(app.documents.length, 4);
    assert.equal(app.attributes.get('Policy.Policy.StartDate')?.type, 'DateTime');
    assert.equal(app.associations.get('Policy.Coverage_Policy')?.owner, 'Policy.Coverage');
    assert.ok(app.images.has('Policy.Images.Logo'));
    assert.deepEqual(
      app.usages.map((u) => u.format),
      ['PDF', 'PDF', 'DOCX', 'PDF'],
    );
  });

  it('gives the same result for an app in split files', () => {
    const split = readAppFile(buildDemoApp(path.join(folder, 'split', 'App.mpr'), { split: true }));
    assert.equal(split.storage, 'split files');
    for (const { name, element } of app.documents) {
      const short = name.replace('Policy.', '');
      assert.deepEqual(convertDocument(split, document(short, split)).variants, convertDocument(app, { name, element }).variants);
    }
  });

  it('says what to do when the folder with split files is missing', () => {
    const file = buildDemoApp(path.join(folder, 'lonely', 'App.mpr'), { split: true });
    assert.throws(() => readApp({ mpr: readFileSync(file) }), /Select the whole app folder/);
  });

  it('refuses a file that is not an app', () => {
    assert.throws(() => readApp({ mpr: Buffer.from('PK not an app, but long enough to have a header') }), /not a Mendix app file/);
  });
});

describe('converting a document', () => {
  const policy = convert('PolicySchedule');

  it('makes a variant per language, with its own texts and date format', () => {
    const [en, nl, de] = policy.variants.map((v) => JSON.stringify(v.blocks));
    assert.deepEqual(
      policy.variants.map((v) => v.language),
      ['en_US', 'nl_NL', 'de_DE'],
    );
    assert.match(en!, /Policy schedule/);
    assert.match(en!, /M\/d\/yyyy/);
    assert.match(nl!, /Polisblad/);
    assert.match(nl!, /dd-MM-yyyy/);
    assert.doesNotMatch(nl!, /Policy schedule/);
    // Without a translation: the text of the default language, with the notation of the language itself.
    assert.match(de!, /Policy schedule/);
    assert.match(de!, /dd\.MM\.yyyy/);
  });

  it('prints yes and no as the app does', () => {
    const [en, nl, de] = policy.variants.map((v) => JSON.stringify(v.blocks));
    assert.match(en!, /\\"Yes\\" : \\"No\\"/);
    assert.match(nl!, /\\"Ja\\" : \\"Nee\\"/);
    assert.match(de!, /\\"Yes\\"/);
  });

  it('follows the domain model: a reference is an object, the reverse is a list', () => {
    const fields = policy.schema.properties.Policy.properties;
    assert.equal(fields.Customer.type, 'object');
    assert.equal(fields.Coverage.type, 'array');
    assert.equal(fields.TotalPremium.type, 'number');
    assert.equal(fields.StartDate.format, 'date-time');
  });

  it('records where the module gets every field', () => {
    const [root] = policy.objects;
    assert.equal(root!.source, 'input');
    assert.equal(root!.entity, 'Policy.Policy');
    const customer = root!.objects.find((o) => o.field === 'Customer')!;
    assert.deepEqual([customer.source, customer.association, customer.list], ['association', 'Policy.Policy_Customer', false]);
    assert.deepEqual(
      customer.attributes.map((a) => a.attribute),
      ['Policy.Customer.FullName', 'Policy.Customer.Address', 'Policy.Customer.PostalCode', 'Policy.Customer.City'],
    );
    const coverage = root!.objects.find((o) => o.field === 'Coverage')!;
    assert.equal(coverage.list, true);
    assert.ok(coverage.attributes.some((a) => a.field === 'SortOrder' && a.type === 'integer'));
  });

  it('describes exactly the same fields in the mapping as in the schema', () => {
    const fromSchema = (s: any): any =>
      s.items
        ? fromSchema(s.items)
        : s.properties
          ? Object.fromEntries(
              Object.entries(s.properties)
                .sort()
                .map(([k, v]) => [k, fromSchema(v)]),
            )
          : true;
    const fromMapping = (o: any): any =>
      Object.fromEntries([...o.attributes.map((a: any) => [a.field, true]), ...o.objects.map((c: any) => [c.field, fromMapping(c)])].sort());
    for (const { name } of app.documents) {
      const result = convertDocument(app, document(name.replace('Policy.', '')));
      assert.deepEqual(fromMapping({ attributes: [], objects: result.objects }), fromSchema(result.schema));
    }
  });

  it('keeps the sort order', () => {
    assert.equal(raw(blocks(policy.variants, 'datatable')[0]), '[Policy.Coverage^(<SortOrder)]');
    assert.equal(raw(blocks(convert('ClaimOverview').variants, 'loop')[0]), '[Policy.Claim^(>ReportedOn)]');
  });

  it('gives every table cell a slot, also an empty or merged one', () => {
    for (const table of blocks(policy.variants, 'table')) {
      assert.equal(Object.keys(table.slots!).length, Number(table.props!.rows) * Number(table.props!.columns));
    }
  });

  it('keeps an image within its cell', () => {
    const copy = structuredClone(document('PolicySchedule').element);
    element(copy, 'StaticImageViewer')!.Width = 4000;
    const [image] = blocks(convertDocument(app, { name: 'Policy.PolicySchedule', element: copy }).variants, 'image');
    const { width, height } = image!.props as { width: string; height: string };
    assert.ok(parseFloat(width) < 300);
    assert.ok(Math.abs(parseFloat(width) / parseFloat(height) - 150 / 48) < 0.05);
  });

  it('compares paper sizes as numbers, though Mendix stores them as text', () => {
    assert.equal(policy.page.orientation, 'portrait');
    const landscape = { ...document('ClaimOverview').element, PageWidth: '11.693', PageHeight: '8.268' };
    assert.equal(convertDocument(app, { name: 'x', element: landscape }).page.orientation, 'landscape');
  });

  it('reports what it cannot convert', () => {
    const fixes = (name: string) =>
      convert(name)
        .issues.filter((i) => i.severity === 'fix')
        .map((i) => i.kind)
        .sort();
    assert.deepEqual(fixes('RenewalLetter'), ['conditionalRow', 'otherFormat']);
    assert.deepEqual(fixes('PolicySchedule'), []);
  });
});

/** Measured in PDFs that Mendix made of the demo app; module/test compares them with those of Epistola. */
describe('drawing like Mendix', () => {
  const english = (name: string, type: string) => blocks(convert(name).variants[0]!.blocks, type);
  const saying = (name: string, text: string) => english(name, 'text').find((block) => JSON.stringify(block.props ?? '').includes(text))!;

  it('writes dates and times in the short notation of the language', () => {
    const notations = {
      en_US: 'M/d/yyyy, h:mm a',
      nl_NL: 'dd-MM-yyyy HH:mm',
      de_DE: 'dd.MM.yyyy, HH:mm',
      fr_FR: 'dd/MM/yyyy HH:mm',
      sv_SE: 'yyyy-MM-dd HH:mm',
    };
    for (const [language, notation] of Object.entries(notations)) assert.equal(shortPattern(language, 'dateTime'), notation);
    assert.equal(shortPattern('nl_NL', 'date'), 'dd-MM-yyyy');
    assert.equal(shortPattern('en_US', 'time'), 'h:mm a');
  });

  it('prints an image at 120 pixels per inch', () => {
    assert.equal(english('PolicySchedule', 'image')[0]!.props!.width, '90.0pt');
  });

  it('uses 12 points when the template sets no size', () => {
    assert.equal(saying('PolicySchedule', 'Policyholder').styles!.fontSize, '10pt');
    assert.equal(english('CustomerOverview', 'datatable-column')[0]!.styles!.fontSize, '12pt');
  });

  it('gives a title the size of the template', () => {
    assert.equal(saying('RenewalLetter', 'Renewal of your policy').styles!.fontSize, '16pt');
    assert.doesNotMatch(JSON.stringify(convert('RenewalLetter').variants), /"heading"/);
  });

  it('aligns by the cell, not by the text in it', () => {
    assert.equal(saying('PolicySchedule', 'PolicyNumber').styles!.textAlign, 'right');
    assert.equal(saying('PolicySchedule', 'TotalPremium').styles!.textAlign, 'left');
  });

  it('prints the header and the footer in the margin', () => {
    const footer = english('PolicySchedule', 'pagefooter')[0]!;
    assert.equal(footer.props!.height, '50pt'); // 0.7 inch
    assert.equal(footer.styles!.paddingTop, '36pt'); // the rest is one line of 8 points with a padding of 2
    const { page } = convert('RenewalLetter');
    assert.deepEqual([page.margins.top, page.margins.bottom], [8, 18]); // 0.3 inch above the header, 0.7 inch below
  });
});

describe('the catalog', () => {
  it('is a valid zip that is the same every time', async () => {
    const options = { key: 'Demo App', name: 'Demo App', version: '1.0.0' };
    const { catalog, mappings } = await convertApp(app, options);
    assert.deepEqual((await convertApp(app, options)).catalog, catalog);
    const file = path.join(folder, 'catalog.zip');
    writeFileSync(file, catalog);
    assert.match(execFileSync('unzip', ['-t', file], { encoding: 'utf8' }), /No errors detected/);
    const manifest = JSON.parse(execFileSync('unzip', ['-p', file, 'catalog.json'], { encoding: 'utf8' }));
    assert.equal(manifest.catalog.slug, 'demo-app');
    assert.deepEqual(
      manifest.resources.filter((r: any) => r.type === 'template').map((r: any) => r.slug),
      mappings.map((m) => m.template),
    );
    assert.deepEqual(mappings[0]!.variants, { en_US: 'en-us', nl_NL: 'nl-nl', de_DE: 'de-de' });
  });
});
