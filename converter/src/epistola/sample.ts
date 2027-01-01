import type { JsonSchema } from './template.ts';

const REALISTIC: [RegExp, string[]][] = [
  [/first.?name|voornaam/i, ['Sanne', 'Noor', 'Milan']],
  [/last.?name|surname|achternaam/i, ['de Vries', 'Bakker', 'Jansen']],
  [/full.?name|owner|person/i, ['Sanne de Vries', 'Noor Bakker', 'Milan Jansen']],
  [/city|town|plaats/i, ['Utrecht', 'Zwolle', 'Breda']],
  [/postal|zip/i, ['3511 AB', '8011 CD', '4811 EF']],
  [/country/i, ['Netherlands']],
  [/address|street|location/i, ['Voorbeeldstraat 12', 'Testlaan 8', 'Demoweg 3']],
  [/mail/i, ['sanne@example.com']],
  [/phone/i, ['030 000 00 00']],
  [/(number|code|id$)/i, ['2027-0042', '2027-0043', '2027-0044']],
  [/(descr|desc$|text)/i, ['Fictional example text.']],
  [/name|label|title/i, ['Example A', 'Example B', 'Example C']],
];

/** Fictional data for a schema, so a converted document has a preview in the editor from the start. */
export function sampleData(schema: JsonSchema, name = '', index = 0): unknown {
  if (schema.$ref) return richText('Fictional formatted text.');
  switch (schema.type) {
    case 'object':
      return Object.fromEntries(Object.entries(schema.properties as Record<string, JsonSchema>).map(([key, value]) => [key, sampleData(value, key, index)]));
    case 'array':
      return [0, 1].map((i) => sampleData(schema.items, name, i));
    case 'boolean':
      return index % 2 === 0;
    case 'integer':
      return 3 + index;
    case 'number':
      return 1250.5 + index * 310;
  }
  const day = `2027-01-${String(4 + index * 7).padStart(2, '0')}`;
  if (schema.format === 'date') return day;
  if (schema.format === 'date-time') return `${day}T11:00:00Z`;
  const captions = schema.description?.replace(/^.*?: /, '').split(', ');
  const values = captions ?? REALISTIC.find(([pattern]) => pattern.test(name))?.[1] ?? ['Example'];
  return values[index % values.length];
}

export const richText = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
