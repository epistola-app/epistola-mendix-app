import { buildCatalog, variantKey, type CatalogOptions } from '../epistola/catalog.ts';
import type { MendixApp } from './app.ts';
import { convertDocument, type MendixDocument } from './convert.ts';
import type { ObjectMapping } from './data.ts';

/** What the Mendix module needs to fill one document. Kept in the app under `resources/epistola/`. */
export interface DocumentMapping {
  formatVersion: 1;
  /** The old Document Template, for example `Policy.PolicySchedule`. */
  document: string;
  template: string;
  /** Mendix language code to Epistola variant; the first one is the default. */
  variants: Record<string, string>;
  objects: ObjectMapping[];
}

export interface Bundle {
  documents: MendixDocument[];
  mappings: DocumentMapping[];
  /** Import this in Epistola. */
  catalog: Uint8Array<ArrayBuffer>;
}

/** Converts every old Document Template in an app to one Epistola catalog plus a mapping per document. */
export async function convertApp(app: MendixApp, options: Omit<CatalogOptions, 'source'>): Promise<Bundle> {
  const converted = app.documents.map((document) => convertDocument(app, document));
  const { documents, file } = await buildCatalog(converted, { ...options, source: { name: 'Mendix', version: app.version } });
  const mappings = documents.map(({ name, key, variants, objects }): DocumentMapping => ({
    formatVersion: 1,
    document: name,
    template: key,
    variants: Object.fromEntries(variants.map(({ language }) => [language, variantKey(language)])),
    objects,
  }));
  return { documents, mappings, catalog: file };
}
