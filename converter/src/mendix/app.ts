import { readBson } from './bson.ts';
import { contains, encode, hex } from '../epistola/bytes.ts';
import { openSqlite } from './sqlite.ts';

/** A Mendix model element, as stored. Its shape is Mendix's and differs per version, hence `any`. */
export type MxElement = Record<string, any>;

export interface MxAttribute {
  type: string;
  enumeration?: string;
}

export interface MxAssociation {
  /** The side that stores the reference; from there a plain reference leads to at most one object. */
  owner: string;
  target: string;
  isSet: boolean;
  ownedByBoth: boolean;
}

export interface MendixApp {
  version: string;
  storage: 'single file' | 'split files';
  /** How many parts of the model were not in the app folder. Documents may be missing too, and nobody can say which. */
  missingParts: number;
  documents: { name: string; element: MxElement }[];
  attributes: Map<string, MxAttribute>;
  associations: Map<string, MxAssociation>;
  images: Map<string, Uint8Array>;
  enumerations: Map<string, string[]>;
  /** The languages of the app, with the default language first. Empty when the file has no settings. */
  languages: string[];
  /** The texts of Mendix itself that documents use, by key. */
  systemTexts: Map<string, MxElement>;
  /** Microflow activities that generate a document. */
  usages: { microflow: string; document: string; format: string }[];
}

export interface AppFiles {
  mpr: Uint8Array;
  /** Newer apps keep each unit in its own file; the path is relative to the folder of the `.mpr`. */
  unit?: (path: string) => Uint8Array | undefined;
}

export class MissingUnitsError extends Error {}

/** A warning when a part of the app folder was not there, else null. */
export const incomplete = ({ missingParts }: MendixApp): string | null =>
  missingParts
    ? `${missingParts} ${missingParts === 1 ? 'part' : 'parts'} of this app could not be found, so documents may be missing here. Use a complete copy of the app folder.`
    : null;

/** Mendix lists start with a count marker, so only their objects are members. */
export const members = (list: unknown): MxElement[] => (Array.isArray(list) ? list.filter((item) => item !== null && typeof item === 'object') : []);

const NEEDED = [
  'Settings$LanguageSettings',
  'Texts$SystemTextCollection',
  'DocumentTemplates$DocumentTemplate',
  'DomainModels$DomainModel',
  'Images$ImageCollection',
  'Enumerations$Enumeration',
  'Projects$ModuleImpl',
  'Microflows$GenerateDocumentAction',
].map((type) => encode(`${type}\0`));

/** Mendix stores ids as .NET GUIDs: the first three groups are little-endian. */
const guid = (id: Uint8Array): string => {
  const order = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15];
  return hex(Uint8Array.from(order, (i) => id[i]!)).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
};

function* find(node: unknown, type: string): Generator<MxElement> {
  if (Array.isArray(node)) {
    for (const item of node) yield* find(item, type);
  } else if (node && typeof node === 'object' && !(node instanceof Uint8Array)) {
    if ((node as MxElement).$Type === type) yield node;
    for (const item of Object.values(node)) yield* find(item, type);
  }
}

/** A text in a language, else in the default language of the app, as Mendix does. */
export function translate(app: MendixApp, text: MxElement | null | undefined, language: string): string {
  const items = members(text?.Items).filter((item) => item.Text);
  return (items.find((item) => item.LanguageCode === language) ?? items.find((item) => item.LanguageCode === app.languages[0]) ?? items[0])?.Text ?? '';
}

/** Reads what the converter needs from an app. Never writes. */
export function readApp(files: AppFiles): MendixApp {
  const db = openSqlite(files.mpr);
  const split = !db.columns('Unit').includes('Contents');
  const parents = new Map<string, string>();
  const units: [id: string, element: MxElement][] = [];
  let missing = 0;
  for (const row of db.rows('Unit')) {
    const id = row.UnitID as Uint8Array;
    parents.set(hex(id), row.ContainerID instanceof Uint8Array ? hex(row.ContainerID) : '');
    const name = guid(id);
    const contents = split ? files.unit?.(`mprcontents/${name.slice(0, 2)}/${name.slice(2, 4)}/${name}.mxunit`) : (row.Contents as Uint8Array | null);
    if (!contents) missing++;
    else if (NEEDED.some((type) => contains(contents, type))) units.push([hex(id), readBson(contents)]);
  }
  if (split && missing === parents.size) {
    throw new MissingUnitsError('This app keeps its model in the folder mprcontents. Select the whole app folder.');
  }

  const modules = new Map(units.filter(([, e]) => e.$Type === 'Projects$ModuleImpl').map(([id, e]) => [id, e.Name as string]));
  const moduleOf = (id: string): string => {
    for (let at: string | undefined = id, depth = 0; at && depth < 60; at = parents.get(at), depth++) {
      const name = modules.get(at);
      if (name) return name;
    }
    return '?';
  };

  const app: MendixApp = {
    version: String([...db.rows('_MetaData')][0]?._ProductVersion ?? 'unknown'),
    storage: split ? 'split files' : 'single file',
    missingParts: split ? missing : 0,
    documents: [],
    attributes: new Map(),
    associations: new Map(),
    images: new Map(),
    enumerations: new Map(),
    languages: [],
    systemTexts: new Map(),
    usages: [],
  };
  const entities = new Map<string, string>();
  for (const [id, unit] of units) {
    const module = moduleOf(id);
    const name = `${module}.${unit.Name}`;
    switch (unit.$Type) {
      case 'DomainModels$DomainModel':
        for (const entity of members(unit.Entities)) {
          entities.set(hex(entity.$ID), `${module}.${entity.Name}`);
          for (const attribute of members(entity.Attributes)) {
            // Before Mendix 7 the type was a plain name, with the enumeration next to it.
            const type = attribute.NewType ?? attribute.Type;
            app.attributes.set(`${module}.${entity.Name}.${attribute.Name}`, {
              type: (type?.$Type ?? String(type)).replace(/^DomainModels\$|AttributeType$/g, ''),
              enumeration: type?.Enumeration || attribute.Enumeration || undefined,
            });
          }
        }
        break;
      case 'Settings$ProjectSettings':
        for (const settings of find(unit, 'Settings$LanguageSettings')) {
          const codes = (settings.Languages as unknown[]).slice(1).map((language) => (language as MxElement).Code ?? language);
          app.languages = [...new Set([settings.DefaultLanguageCode, ...codes])];
        }
        break;
      case 'Texts$SystemTextCollection':
        for (const { InternalKey, Text } of members(unit.SystemTexts)) {
          if (/^mxui\.common\.(true|false)$/.test(InternalKey)) app.systemTexts.set(InternalKey, Text);
        }
        break;
      case 'Images$ImageCollection':
        for (const image of members(unit.Images)) app.images.set(`${name}.${image.Name}`, image.Image);
        break;
      case 'Enumerations$Enumeration':
        app.enumerations.set(
          name,
          members(unit.Values).map((v) => members(v.Caption?.Items)[0]?.Text || v.Name),
        );
        break;
      case 'DocumentTemplates$DocumentTemplate':
        // The name becomes the name of a file. Mendix allows no other characters, so this is a damaged or a forged app.
        if (!/^\w+\.\w+$/.test(name)) throw new Error(`The app file is damaged: it has a document with the name ${JSON.stringify(name)}.`);
        app.documents.push({ name, element: unit });
        break;
      case 'Microflows$Microflow':
        for (const action of find(unit, 'Microflows$GenerateDocumentAction')) {
          app.usages.push({ microflow: name, document: action.DocumentTemplate, format: action.DocumentType });
        }
    }
  }
  for (const [id, unit] of units) {
    if (unit.$Type !== 'DomainModels$DomainModel') continue;
    const add = (association: MxElement, target: string | undefined) =>
      app.associations.set(`${moduleOf(id)}.${association.Name}`, {
        owner: entities.get(hex(association.ParentPointer)) ?? '?',
        target: target ?? '?',
        isSet: association.Type === 'ReferenceSet',
        ownedByBoth: association.Owner === 'Both',
      });
    for (const a of members(unit.Associations)) add(a, entities.get(hex(a.ChildPointer)));
    for (const a of members(unit.CrossAssociations)) add(a, a.Child);
  }
  return app;
}
