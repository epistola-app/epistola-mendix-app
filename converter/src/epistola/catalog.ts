import { hex } from './bytes.ts';
import { sampleData } from './sample.ts';
import { distinct, toKey, type Block, type TemplateDocument } from './template.ts';
import { zip } from './zip.ts';

export interface CatalogOptions {
  key: string;
  name: string;
  version: string;
  /** Where the documents come from, such as Mendix 10.24.0. */
  source: { name: string; version: string };
  /** What people read about the catalog. By default, where its documents come from. */
  description?: string;
}

export interface Catalog<Document> {
  /** The documents, each with a key of its own in the catalog. */
  documents: Document[];
  /** Import this in Epistola. */
  file: Uint8Array<ArrayBuffer>;
}

const WIRE_VERSION = 7;
/** A version for a new release, such as 2027.115.93005. Epistola keeps a release as it is, so each needs its own. */
export const releaseVersion = (now = new Date()): string =>
  [now.getUTCFullYear(), (now.getUTCMonth() + 1) * 100 + now.getUTCDate(), (now.getUTCHours() * 100 + now.getUTCMinutes()) * 100 + now.getUTCSeconds()].join(
    '.',
  );

/** The code of a language as the web writes it: sr-Latn-RS for sr_Latn_RS. */
export const languageTag = (language: string): string => language.replaceAll('_', '-');

export const variantKey = (language: string): string => languageTag(language).toLowerCase();

/** Turns the block tree into the flat nodes and slots of the catalog format. */
export function templateModel(blocks: Block[], theme: string) {
  const nodes: Record<string, unknown> = {};
  const slots: Record<string, unknown> = {};
  let count = 0;
  const add = (block: Block): string => {
    const id = `n-${++count}`;
    const slotIds = Object.entries(block.slots ?? {}).map(([name, children]) => {
      const slotId = `s-${id}-${name}`;
      slots[slotId] = { id: slotId, nodeId: id, name, children: children.map(add) };
      return slotId;
    });
    nodes[id] = { id, type: block.type, slots: slotIds, ...(block.styles ? { styles: block.styles } : {}), ...(block.props ? { props: block.props } : {}) };
    return id;
  };
  const root = add({ type: 'root', slots: { children: blocks } });
  return { modelVersion: 1, root, themeRef: { type: 'override', themeId: theme }, nodes, slots };
}

/** Writes documents as one catalog that Epistola can import. */
export async function buildCatalog<Document extends TemplateDocument>(converted: Document[], options: CatalogOptions): Promise<Catalog<Document>> {
  const keys = distinct(converted.map((document) => document.key));
  const documents = converted.map((document, i) => ({ ...document, key: keys[i]! }));
  const resources: Record<string, unknown>[] = [];
  const files: Record<string, string | Uint8Array> = {};
  const themes = new Map<string, string>();
  for (const { page, documentStyles, images, name, key, schema, variants, example } of documents) {
    const look = JSON.stringify([page, documentStyles]);
    let theme = themes.get(look);
    if (!theme) {
      theme = `${toKey(options.source.name)}-${themes.size + 1}`;
      themes.set(look, theme);
      resources.push({
        type: 'theme',
        slug: theme,
        name: `${options.source.name} style ${themes.size}`,
        spacingUnit: 4,
        documentStyles,
        pageSettings: page,
        blockStylePresets: {},
      });
    }
    for (const [slug, image] of images) {
      const path = `binaries/${slug}`;
      if (files[path]) continue;
      files[path] = image.content;
      const contentHash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(image.content))));
      resources.push({ type: 'image', slug, name: image.name, mediaType: image.type, width: null, height: null, contentUrl: `./${path}`, contentHash });
    }
    resources.push({
      type: 'template',
      slug: key,
      name: name.slice(0, 90),
      themeId: theme,
      dataModel: { $schema: 'https://json-schema.org/draft/2020-12/schema', ...schema },
      dataExamples: [{ id: 'example', name: 'Fictional example', data: example ?? sampleData(schema) }],
      templateModel: templateModel(variants[0]!.blocks, theme),
      variants: variants.map(({ language, blocks }, i) => ({
        slug: variantKey(language),
        title: language,
        isDefault: i === 0,
        attributes: { 'system.locale': languageTag(language) },
        templateModel: templateModel(blocks, theme),
      })),
    });
  }

  const url = (r: Record<string, unknown>) => `resources/${r.type}/${r.slug}.json`;
  const manifest = {
    schemaVersion: WIRE_VERSION,
    catalog: {
      slug: toKey(options.key),
      name: options.name,
      description: options.description ?? `Converted from ${options.source.name} ${options.source.version}`,
    },
    publisher: { name: options.name },
    release: { version: options.version },
    resources: resources.map((r) => ({ type: r.type, slug: r.slug, name: r.name, detailUrl: `./${url(r)}` })),
  };
  return {
    documents,
    file: zip({
      'catalog.json': JSON.stringify(manifest),
      ...Object.fromEntries(resources.map((resource) => [url(resource), JSON.stringify({ schemaVersion: WIRE_VERSION, resource })])),
      ...files,
    }),
  };
}
