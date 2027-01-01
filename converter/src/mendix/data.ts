import { RICH_TEXT, fieldPath, literal, type JsonSchema } from '../epistola/template.ts';
import { shortPattern } from './formats.ts';
import { members, type MendixApp, type MxElement, translate } from './app.ts';
import type { MendixIssues } from './issues.ts';

export type FieldType = 'text' | 'integer' | 'decimal' | 'boolean' | 'dateTime' | 'enumeration' | 'html';

/**
 * Where the data of a document comes from. The Mendix module reads this next to the objects it is given and
 * builds the request from it, so nobody has to model an export mapping per document.
 */
export interface ObjectMapping {
  field: string;
  entity: string;
  list: boolean;
  /** `input`: the microflow passes the object. `association`: it is retrieved over `association`. */
  source: 'input' | 'association';
  association?: string;
  attributes: { field: string; attribute: string; type: FieldType }[];
  objects: ObjectMapping[];
}

export interface Field {
  path: string;
  type: FieldType;
  dateFormat: string;
  decimals: number;
  grouping: boolean;
  /** Only there to sort on; not printed. */
  sortOnly: boolean;
}

/** A position in the data: the object that a widget reads from. */
export interface Scope {
  path: string;
  schema: JsonSchema;
  entity: string | null;
  objects: ObjectMapping[];
  attributes: ObjectMapping['attributes'];
  loops: number;
  /** Room for content, in points. */
  width: number;
}

const JSON_TYPES: Record<FieldType, string> = {
  text: 'string',
  integer: 'integer',
  decimal: 'number',
  boolean: 'boolean',
  dateTime: 'string',
  enumeration: 'string',
  html: 'object',
};
const FIELD_TYPES: Record<string, FieldType> = {
  Integer: 'integer',
  Long: 'integer',
  AutoNumber: 'integer',
  Decimal: 'decimal',
  Float: 'decimal',
  Currency: 'decimal',
  Boolean: 'boolean',
  DateTime: 'dateTime',
  Enumeration: 'enumeration',
};

export const shortName = (qualified: string): string => qualified.slice(qualified.lastIndexOf('.') + 1);

/** A name that nothing else in this object has: `name`, else `other`, else that with a number. */
const freeName = (scope: Scope, name: string, other: string): string => {
  const taken = (candidate: string) => candidate in scope.schema.properties;
  if (!taken(name)) return name;
  let result = other;
  for (let n = 2; taken(result); n++) result = `${other}_${n}`;
  return result;
};

/** Follows the domain model while the document is converted, and records the schema and the mapping. */
export class DataModel {
  readonly schema: JsonSchema = { type: 'object', properties: {} };
  readonly objects: ObjectMapping[] = [];
  readonly fields: Field[] = [];
  readonly #app: MendixApp;
  readonly #issues: MendixIssues;
  readonly #language: string;

  constructor(app: MendixApp, issues: MendixIssues, language: string) {
    this.#app = app;
    this.#issues = issues;
    this.#language = language;
  }

  root(width: number): Scope {
    return { path: '', schema: this.schema, entity: null, objects: this.objects, attributes: [], loops: 0, width };
  }

  /** Follows an entity reference. `list` holds for the last step; the domain model decides the steps before it. */
  follow(scope: Scope, ref: MxElement | null, list: boolean): Scope {
    if (!ref) return scope;
    if (ref.$Type === 'DomainModels$DirectEntityRef') return this.#enter(scope, ref.Entity, undefined, list);
    const steps = members(ref.Steps);
    return steps.reduce<Scope>((at, step, i) => {
      const association = this.#app.associations.get(step.Association);
      const toMany = association
        ? association.isSet || (!association.ownedByBoth && association.target === at.entity && association.owner !== at.entity)
        : false;
      if (!list && toMany) this.#issues.add('toMany', `${step.Association} to ${step.DestinationEntity}`);
      return this.#enter(at, step.DestinationEntity, step.Association, toMany || (list && i === steps.length - 1));
    }, scope);
  }

  #enter(scope: Scope, entity: string, association: string | undefined, list: boolean): Scope {
    const same = (o: ObjectMapping) => o.entity === entity && o.association === association;
    let mapping = scope.objects.find(same);
    if (!mapping) {
      const name = shortName(entity);
      const field = freeName(scope, name, `${name}_${association ? shortName(association) : 'input'}`);
      const objectSchema = { type: 'object', properties: {} };
      mapping = { field, entity, list, source: association ? 'association' : 'input', ...(association ? { association } : {}), attributes: [], objects: [] };
      scope.objects.push(mapping);
      scope.schema.properties[field] = list ? { type: 'array', items: objectSchema } : objectSchema;
    } else if (list !== mapping.list) {
      this.#issues.add('mixedCardinality', entity);
    }
    const schema = scope.schema.properties[mapping.field];
    return {
      ...scope,
      path: fieldPath(scope.path, mapping.field),
      schema: schema.items ?? schema,
      entity,
      objects: mapping.objects,
      attributes: mapping.attributes,
    };
  }

  /** The expression to sort a list on, in the order of Mendix. */
  sortKey(row: Scope, ref: MxElement): string {
    const { path, type } = this.#add(row, ref, null, { sortOnly: true });
    return type === 'boolean' ? `(${path} ? 1 : 0)` : path; // An expression sorts numbers and texts only.
  }

  /** Adds a field and returns the expression that prints it the way Mendix does. */
  field(scope: Scope, ref: MxElement, format: MxElement | null, options: { html?: boolean } = {}): { path: string; expression: string } {
    const { path, type, dateFormat, decimals, grouping } = this.#add(scope, ref, format, options);
    const integerPart = grouping ? '#,##0' : '0';
    if (type === 'dateTime') return { path, expression: `$formatDate(${path}, ${literal(dateFormat)})` };
    if (type === 'decimal') {
      return { path, expression: `$formatLocaleNumber(${path}, "${integerPart}${decimals ? `.${'0'.repeat(decimals)}` : ''}")` };
    }
    if (type === 'integer' && grouping) return { path, expression: `$formatLocaleNumber(${path}, "#,##0")` };
    if (type === 'boolean') {
      const [yes, no] = [this.#systemText('true', 'Yes'), this.#systemText('false', 'No')];
      return { path, expression: `$exists(${path}) ? (${path} ? ${literal(yes)} : ${literal(no)}) : ""` };
    }
    return { path, expression: path };
  }

  #add(scope: Scope, ref: MxElement, format: MxElement | null, options: { html?: boolean; sortOnly?: boolean }): Field {
    const target = this.follow(scope, ref.EntityRef, false);
    const attribute = this.#app.attributes.get(ref.Attribute);
    if (!attribute && !ref.Attribute.startsWith('System.')) this.#issues.add('attributeMissing', ref.Attribute);
    const name = shortName(ref.Attribute);
    const known = attribute?.type ?? (/date$/i.test(name) ? 'DateTime' : 'String');
    const shown: FieldType = options.html ? 'html' : (FIELD_TYPES[known] ?? 'text');
    // Mendix sorts on the name of a value, in every language the same. As text, the module sends that name.
    const type = options.sortOnly && shown === 'enumeration' ? 'text' : shown;
    if (options.html) this.#issues.add('htmlField', ref.Attribute);

    // One attribute can be two fields: as plain and as formatted text, or as a caption and as what to sort on.
    let mapped = target.attributes.find((a) => a.attribute === ref.Attribute && a.type === type);
    if (!mapped) {
      const suffix = type === 'html' ? 'html' : type === shown ? 'text' : 'name';
      mapped = { field: freeName(target, name, `${name}_${suffix}`), attribute: ref.Attribute, type };
      target.attributes.push(mapped);
      const captions = type === 'enumeration' && attribute?.enumeration ? this.#app.enumerations.get(attribute.enumeration) : undefined;
      target.schema.properties[mapped.field] =
        type === 'html'
          ? { $ref: RICH_TEXT }
          : {
              type: JSON_TYPES[type],
              ...(type === 'dateTime' ? { format: 'date-time' } : {}),
              ...(captions ? { description: `Caption of the value: ${captions.join(', ')}`.slice(0, 400) } : {}),
            };
    }
    const field: Field = {
      path: fieldPath(target.path, mapped.field),
      type,
      dateFormat: this.#dateFormat(format),
      decimals: format?.DecimalPrecision ?? 2,
      grouping: Boolean(format?.GroupDigits),
      sortOnly: options.sortOnly ?? false,
    };
    this.fields.push(field);
    return field;
  }

  #systemText(key: string, fallback: string): string {
    return translate(this.#app, this.#app.systemTexts.get(`mxui.common.${key}`), this.#language) || fallback;
  }

  #dateFormat(format: MxElement | null): string {
    switch (format?.DateFormat) {
      case 'Time':
        return shortPattern(this.#language, 'time');
      case 'DateTime':
        return shortPattern(this.#language, 'dateTime');
      case 'Custom':
        return format.CustomDateFormat || shortPattern(this.#language, 'date');
      default:
        return shortPattern(this.#language, 'date');
    }
  }
}
