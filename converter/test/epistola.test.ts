import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { buildCatalog, languageTag, releaseVersion, variantKey } from '../src/epistola/catalog.ts';
import { imageSize } from '../src/epistola/images.ts';
import { IssueList } from '../src/epistola/issues.ts';
import { sampleData } from '../src/epistola/sample.ts';
import { distinct, expression, fieldPath, textBlock, toKey, type TemplateDocument } from '../src/epistola/template.ts';

const folder = path.join(import.meta.dirname, '../src/epistola');

/** The smallest reader there can be: a letter in plain text, with its fields between braces. */
function readLetter(name: string, text: string): TemplateDocument {
  const issues = new IssueList({ emptyField: ['fix', 'Field without a name.'] });
  const properties: Record<string, unknown> = {};
  const inline = (line: string) =>
    line.split(/(\{.*?\})/).flatMap((part): object[] => {
      const field = part.match(/^\{(.*)\}$/)?.[1];
      if (field === '') issues.add('emptyField', line);
      if (!field) return part && field !== '' ? [{ type: 'text', text: part }] : [];
      properties[field] = { type: 'string' };
      return [expression(fieldPath('', field))];
    });
  return {
    name,
    key: toKey(name),
    variants: [{ language: 'nl_NL', blocks: text.split('\n').map((line) => textBlock(inline(line))) }],
    schema: { type: 'object', properties },
    page: { format: 'A4', orientation: 'portrait', margins: { top: 20, right: 20, bottom: 20, left: 20 } },
    documentStyles: { fontSize: '11pt' },
    images: new Map(),
    issues: issues.items,
  };
}

describe('the general part', () => {
  const letters = [readLetter('Welkomstbrief', 'Beste {voornaam},\nWelkom op {in}. {}'), readLetter('Welkomstbrief', 'Dag {voornaam}')];
  const options = { key: 'Brieven', name: 'Brieven', version: '1.0.0', source: { name: 'Plain text', version: '1' } };

  it('knows no editor', () => {
    for (const file of readdirSync(folder)) {
      const code = readFileSync(path.join(folder, file), 'utf8');
      assert.doesNotMatch(code, /from '\.\.\//, `${file} uses a file outside this folder`);
      assert.doesNotMatch(code.replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), /mendix/i, `${file} has a rule for Mendix`);
    }
  });

  it('writes a catalog for a reader that has nothing to do with Mendix', async () => {
    const { documents, file } = await buildCatalog(letters, options);
    const content = new TextDecoder().decode(file); // The files in this zip are not compressed.
    assert.deepEqual(
      documents.map((document) => document.key),
      ['welkomstbrief', 'welkomstbrief-2'],
    );
    assert.equal(letters[1]!.key, 'welkomstbrief', 'the input stays as it was');
    assert.match(content, /"description":"Converted from Plain text 1"/);
    assert.match(content, /"slug":"plain-text-1","name":"Plain text style 1"/);
    assert.match(content, /"system.locale":"nl-NL"/);
    assert.match(content, /"voornaam":"Sanne"/, 'a preview has fictional data');
    assert.equal(content.match(/"type":"theme","slug"/g)!.length, 2, 'letters that look the same share a theme: in the list and in its own file');
  });

  it('lets a reader say what people see in the editor', async () => {
    const { file } = await buildCatalog([{ ...letters[0]!, example: { voornaam: 'Tess' } }], { ...options, description: 'Letters for customers' });
    const content = new TextDecoder().decode(file);
    assert.match(content, /"description":"Letters for customers"/);
    assert.match(content, /"data":\{"voornaam":"Tess"\}/);
  });

  it('makes example data that fits the schema', () => {
    const properties = { city: { type: 'string' }, start: { type: 'string', format: 'date' }, made: { type: 'string', format: 'date-time' } };
    assert.deepEqual(sampleData({ type: 'object', properties }), { city: 'Utrecht', start: '2027-01-04', made: '2027-01-04T11:00:00Z' });
  });

  it('makes keys that Epistola accepts', () => {
    const names = ['PolicySchedule', 'Één brief', 'A4', '合同', '-', '21 brief buiten behandeling stellen aanvraag (AVG)', 'x'.repeat(80)];
    assert.deepEqual(names.map(toKey).slice(0, 6), [
      'policy-schedule',
      'een-brief',
      'document-a4',
      'document',
      'document',
      '21-brief-buiten-behandeling-stellen-aanvraag',
    ]);
    for (const name of names) assert.match(`${toKey(name)}-12`, /^(?=.{3,50}$)[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('gives names with the same key a number', () => {
    assert.deepEqual(distinct(['logo', 'seal', 'logo', 'logo-2', 'logo']), ['logo', 'seal', 'logo-2', 'logo-2-2', 'logo-3']);
  });

  it('writes the code of a language as the web does', () => {
    assert.equal(languageTag('sr_Latn_RS'), 'sr-Latn-RS');
    assert.equal(variantKey('sr_Latn_RS'), 'sr-latn-rs');
  });

  it('reads how large an image is', () => {
    const svg = (tag: string) => imageSize(new TextEncoder().encode(`<?xml version="1.0"?><!-- Logo -->${tag}<path/></svg>`), 'image/svg+xml');
    assert.deepEqual(svg('<svg viewBox="0 0 300 50">'), [300, 50]);
    assert.deepEqual(svg("<svg viewBox='0,0,300,50'>"), [300, 50]);
    assert.deepEqual(svg('<svg width="300" height="50">'), [300, 50]);
    assert.deepEqual(svg('<svg width="72pt" height="36pt" viewBox="0 0 10 10">'), [96, 48]);
    assert.deepEqual(svg('<svg width="100%" height="100%" viewBox="0 0 30 10">'), [30, 10]);
    assert.deepEqual(svg('<svg width="60" viewBox="0 0 30 10">'), [60, 20]);
    assert.equal(svg('<svg stroke-width="3">'), null);
  });

  it('writes paths that an expression understands', () => {
    assert.equal(fieldPath('', 'name'), 'name');
    assert.equal(fieldPath('customer', 'first name'), 'customer.`first name`');
    assert.equal(fieldPath('customer', 'in'), 'customer.`in`');
  });

  it('reports each problem once', () => {
    assert.deepEqual(letters[0]!.issues, [{ kind: 'emptyField', severity: 'fix', message: 'Field without a name.', subject: 'Welkom op {in}. {}' }]);
  });

  it('gives every conversion a version of its own', () => {
    assert.equal(releaseVersion(new Date('2027-01-05T09:30:07Z')), '2027.105.93007');
    assert.equal(releaseVersion(new Date('2027-01-05T00:00:07Z')), '2027.105.7');
  });
});
