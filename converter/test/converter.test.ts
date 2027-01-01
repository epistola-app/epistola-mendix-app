import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, it } from 'node:test';
import { incomplete, members, readApp, type MendixApp, type MxElement } from '../src/mendix/app.ts';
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

  // Sizes and page numbers come out of the file. Without a check, each of these goes on forever or fills the memory.
  it('stops at a damaged part of the model', () => {
    const damaged = (at: number, size: number) => {
      const bytes = writeBson({ text: 'abc', more: { a: 1 } });
      bytes.writeInt32LE(size, at);
      return () => readBson(bytes);
    };
    const size = 4 + 1 + 'text\0'.length; // where the size of the text is
    for (const wrong of [-size, 0, 1_000, 2 ** 31 - 1]) assert.throws(damaged(size, wrong), /The app file is damaged/, `${wrong}`);
    for (const wrong of [-1, 0, 4, 1_000]) assert.throws(damaged(0, wrong), /The app file is damaged/, `${wrong}`);
    assert.throws(() => readBson(Buffer.from([20, 0, 0, 0, 2, 65, 65, 65])), /The app file is damaged/);
  });

  it('stops at a damaged database', () => {
    const file = path.join(folder, 'damaged.db');
    const db = new DatabaseSync(file);
    db.exec('pragma page_size = 512; create table Unit(UnitID integer, Contents blob)');
    for (let i = 0; i < 200; i++) db.prepare('insert into Unit values(?,?)').run(i, Buffer.alloc(i === 7 ? 3000 : 60, 1));
    const { rootpage } = db.prepare("select rootpage from sqlite_schema where name = 'Unit'").get() as { rootpage: number };
    db.close();
    const sound = readFileSync(file);
    const rows = (change: (bytes: Buffer) => void) => () => {
      const bytes = Buffer.from(sound);
      change(bytes);
      return [...openSqlite(bytes).rows('Unit')].length;
    };
    const root = (rootpage - 1) * 512;
    assert.equal(sound[root], 5, 'the table has pages below its first one');
    assert.equal(rows(() => {})(), 200);
    const child = root + sound.readUInt16BE(root + 12); // the first cell of the root: a page number
    const leaf = (sound.readUInt32BE(child) - 1) * 512;
    const record = leaf + sound.readUInt16BE(leaf + 8);
    const damage: Record<string, (bytes: Buffer) => void> = {
      'a page that leads to itself': (bytes) => bytes.writeUInt32BE(rootpage, child),
      'a page that is used twice': (bytes) => bytes.writeUInt32BE(bytes.readUInt32BE(root + 8), child),
      'a page that does not exist': (bytes) => bytes.writeUInt32BE(99_999, child),
      'a row without an end': (bytes) => bytes.fill(0xff, record, record + 20),
      'a header larger than its row': (bytes) => bytes.fill(0x7f, record + 2, record + 3),
    };
    for (const [name, change] of Object.entries(damage)) assert.throws(rows(change), /The app file is damaged/, name);
  });

  it('refuses a name that leads to another folder', () => {
    const file = buildDemoApp(path.join(folder, 'forged', 'App.mpr'));
    const bytes = readFileSync(file);
    const at = bytes.indexOf('PolicySchedule\0');
    assert.ok(at > 0);
    for (let from = at; from >= 0; from = bytes.indexOf('PolicySchedule\0', from + 1)) bytes.write('x/../../../vic', from);
    assert.throws(() => readApp({ mpr: bytes }), /it has a document with the name "Policy.x\/..\/..\/..\/vic"/);
  });

  it('warns when a part of the app folder is missing', () => {
    const file = buildDemoApp(path.join(folder, 'partial', 'App.mpr'), { split: true });
    const complete = readAppFile(file);
    assert.equal(incomplete(complete), null);
    let lost = '';
    const partial = readApp({
      mpr: readFileSync(file),
      unit: (unit) => {
        const content = readFileSync(path.join(path.dirname(file), unit));
        if (lost || !content.includes('ClaimOverview') || !content.includes('DocumentTemplates$DocumentTemplate')) return content;
        lost = unit;
        return undefined;
      },
    });
    assert.ok(lost);
    assert.equal(partial.documents.length, 3);
    assert.match(incomplete(partial)!, /^1 part of this app could not be found, so documents may be missing/);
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
      ['Policy.Customer.FullName', 'Policy.Customer.BirthDate', 'Policy.Customer.Address', 'Policy.Customer.PostalCode', 'Policy.Customer.City'],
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

  /** A document of the demo app with something changed in it. */
  const changed = (name: string, change: (element: MxElement) => void, from: MendixApp = app) => {
    const copy = structuredClone(document(name).element);
    change(copy);
    return convertDocument(from, { name: `Policy.${name}`, element: copy });
  };
  const all = (node: any, type: string): MxElement[] =>
    node && typeof node === 'object' ? [...(node.$Type?.endsWith(type) ? [node] : []), ...Object.values(node).flatMap((v) => all(v, type))] : [];
  const printing = (node: MxElement, attribute: string) => all(node, 'DynamicLabel').find((label) => label.AttributeRef.Attribute === attribute)!;
  const sortOn = (attribute: string) => (node: MxElement) => {
    element(node, 'GridSortItem')!.AttributeRef.Attribute = attribute;
  };

  it('sorts on what Mendix sorts on', () => {
    // A JSONata order-by refuses a boolean, and the caption of a value sorts differently in every language.
    const order = (attribute: string) => changed('CustomerOverview', sortOn(attribute));
    assert.equal(raw(blocks(order('Policy.Policy.AutoRenew').variants, 'datatable')[0]), '[Policy^(<(AutoRenew ? 1 : 0))]');
    const byValue = order('Policy.Policy.Frequency');
    assert.equal(raw(blocks(byValue.variants, 'datatable')[0]), '[Policy^(<Frequency)]');
    assert.deepEqual(byValue.objects[1]!.attributes[0], { field: 'Frequency', attribute: 'Policy.Policy.Frequency', type: 'text' });
  });

  it('gives an attribute a field for each way it is used', () => {
    const both = changed('RenewalLetter', (node) => {
      printing(node, 'Policy.Customer.FullName').AttributeRef = { ...printing(node, 'Policy.Policy.Remarks').AttributeRef };
    });
    assert.deepEqual(
      both.objects[0]!.attributes.map(({ field, type }) => [field, type]),
      [
        ['Remarks', 'text'],
        ['Remarks_html', 'html'],
      ],
    );
    assert.equal(blocks(both.variants, 'richTextVariable')[0]!.props!.binding, 'Policy.Remarks_html');
    assert.match(JSON.stringify(both.variants[0]!.blocks), /"expression":"Policy.Remarks"/);
  });

  it('keeps an attribute apart from an object with the same name', () => {
    const result = changed('PolicySchedule', (node) => {
      for (const label of all(node, 'DynamicLabel'))
        if (label.AttributeRef.Attribute === 'Policy.Policy.StartDate') label.AttributeRef.Attribute = 'Policy.Policy.Customer';
    });
    const policy = result.objects[0]!;
    assert.deepEqual(
      policy.objects.map((o) => o.field),
      ['Customer', 'Coverage'],
    );
    assert.ok(policy.attributes.some((a) => a.field === 'Customer_text' && a.attribute === 'Policy.Policy.Customer'));
    assert.match(JSON.stringify(result.variants[0]!.blocks), /"expression":"Policy.Customer_text"/);
  });

  it('writes any text into an expression', () => {
    const texts = structuredClone(app);
    for (const item of members(texts.systemTexts.get('mxui.common.true')!.Items)) item.Text = 'Say "yes" \\ now';
    const result = changed(
      'PolicySchedule',
      (node) => {
        Object.assign(printing(node, 'Policy.Policy.StartDate').FormattingInfo, { DateFormat: 'Custom', CustomDateFormat: `d "of" MMMM` });
      },
      texts,
    );
    const expressions = blocks(result.variants[0]!.blocks, 'expression').map((block) => (block as any).attrs.expression as string);
    assert.ok(expressions.includes('$formatDate(Policy.StartDate, "d \\"of\\" MMMM")'), expressions.join('\n'));
    assert.ok(
      expressions.some((text) => text.includes('? "Say \\"yes\\" \\\\ now" :')),
      expressions.join('\n'),
    );
  });

  it('keeps two images apart whose names look alike', async () => {
    const logos = { ...app, images: new Map(app.images) };
    const other = Buffer.from('<svg viewBox="0 0 30 10"><path/></svg>');
    logos.images.set('Policy.Images.Lo_go', other).set('Policy.Images.LoGo', Buffer.from(other));
    const result = changed(
      'PolicySchedule',
      (node) => {
        const [cell] = all(node, 'TableCell').filter((each) => !each.Widget);
        cell!.Widget = { ...all(node, 'StaticImageViewer')[0], ImageId: 'Policy.Images.Lo_go', Width: 30 };
        all(node, 'StaticImageViewer')[0]!.ImageId = 'Policy.Images.LoGo';
      },
      logos,
    );
    const keys = blocks(result.variants[0]!.blocks, 'image').map((image) => image.props!.imageKey);
    assert.deepEqual(keys.sort(), ['policy-images-lo-go', 'policy-images-lo-go-2']);
    assert.deepEqual([...result.images.keys()].sort(), keys);
  });

  it('converts for a language with a script in its code', () => {
    const serbian = { ...app, languages: ['en_US', 'sr_Latn_RS'] };
    assert.deepEqual(
      convertDocument(serbian, document('PolicySchedule')).variants.map((variant) => variant.language),
      ['en_US', 'sr_Latn_RS'],
    );
  });

  it('reports a problem that only one language has', () => {
    const result = changed('RenewalLetter', (node) => {
      const caption = all(node, 'StaticLabel').find((label) => JSON.stringify(label.Caption).includes('automatisch'))!.Caption;
      members(caption.Items).find((item) => item.LanguageCode === 'nl_NL')!.Text = 'Voor [%CurrentUser%]';
    });
    assert.deepEqual(
      result.issues.filter((issue) => issue.kind === 'unknownToken').map((issue) => issue.subject),
      ['[%CurrentUser%], in nl_NL'],
    );
  });

  it('reports one entity that is used as a list and as one object, in either order', () => {
    for (const listFirst of [true, false]) {
      const result = changed('CustomerOverview', (node) => {
        const view = element(node, 'DataView')!;
        view.EntityRef.Entity = 'Policy.Policy';
        if (listFirst) node.Toplevels = [node.Toplevels[0], ...node.Toplevels.slice(1).reverse()];
      });
      assert.ok(
        result.issues.some((issue) => issue.kind === 'mixedCardinality'),
        `list first: ${listFirst}`,
      );
    }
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
