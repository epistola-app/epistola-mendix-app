import type { Issue } from './issues.ts';

/*
 * A template on its way to Epistola. A reader of an editor makes these; catalog.ts writes them. Blocks are those of
 * Epistola itself, so there is no format in between: a reader says directly what Epistola should show.
 */

export type Styles = Record<string, unknown>;

export type JsonSchema = Record<string, any>;

/** A block of a template, before it gets its ids. */
export interface Block {
  type: string;
  styles?: Styles;
  props?: Record<string, unknown>;
  slots?: Record<string, Block[]>;
}

export interface Image {
  name: string;
  type: ImageType;
  content: Uint8Array;
}

export type ImageType = 'image/png' | 'image/jpeg' | 'image/svg+xml';

export interface PageSettings {
  format: 'A4' | 'Letter';
  orientation: 'portrait' | 'landscape';
  /** In millimetres. */
  margins: { top: number; right: number; bottom: number; left: number };
}

/** The template in one language. */
export interface Variant {
  /** Such as nl_NL. */
  language: string;
  blocks: Block[];
}

export interface TemplateDocument {
  /** What the document is called in the editor that it comes from. */
  name: string;
  key: string;
  /** The first one is the default. */
  variants: Variant[];
  /** The data that the document needs. */
  schema: JsonSchema;
  /** Fictional data to show it with in the editor. By default, something that fits the schema. */
  example?: object;
  page: PageSettings;
  /** For everything that a block does not set. */
  documentStyles: Styles;
  /** By key; an image block refers to it with `imageKey`. */
  images: Map<string, Image>;
  issues: Issue[];
}

/** The type of a field with formatted text. */
export const RICH_TEXT = 'https://epistola.app/schemas/richtext-block-v1.json';

/** A key that Epistola accepts: 3 to 50 letters, digits and single dashes. Leaves room for a number behind it. */
export function toKey(name: string): string {
  const key = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, 45)
    .replace(/-$/, '');
  return key.length < 3 ? `document-${key}`.replace(/-$/, '') : key;
}

/** The same keys, all different: what comes back gets a number. */
export function distinct(keys: string[]): string[] {
  const taken = new Set<string>();
  return keys.map((own) => {
    let key = own;
    for (let n = 2; taken.has(key); n++) key = `${own}-${n}`;
    taken.add(key);
    return key;
  });
}

const RESERVED = new Set(['and', 'or', 'in', 'true', 'false', 'null', 'function']);

/** The path of a field inside `path`, as an expression understands it. */
export const fieldPath = (path: string, name: string): string => {
  const segment = /^[A-Za-z_]\w*$/.test(name) && !RESERVED.has(name) ? name : `\`${name}\``;
  return path ? `${path}.${segment}` : segment;
};

/** A fixed text as it stands in an expression, whatever it contains. */
export const literal = (text: string): string => JSON.stringify(text);

/** A value inside a text. */
export const expression = (value: string) => ({ type: 'expression', attrs: { expression: value, isNew: false } });

/** One paragraph. `content` holds texts, expressions and line breaks. */
export const textBlock = (content: unknown[], styles: Styles = {}): Block => ({
  type: 'text',
  styles,
  props: { content: { type: 'doc', content: [{ type: 'paragraph', content }] } },
});
