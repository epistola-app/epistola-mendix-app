import { IssueList, type Severity } from '../epistola/issues.ts';

/** Rules do not solve everything. Who wants the rest done as well, can ask here. */
export const SUPPORT_URL = 'https://epistola.app';
export const SUPPORT_EMAIL = 'support+mendix@epistola.app';

/** What the converter cannot carry over from Mendix. */
export const ISSUES = {
  conditionalRow: ['fix', 'Table row with a condition. The row is always shown.'],
  otherFormat: ['fix', 'A microflow makes another format than PDF. Epistola makes PDF only.'],
  dataImage: ['fix', 'Image from app data. Epistola has fixed images only.'],
  svgText: ['fix', 'SVG image with live text. Convert the text to outlines.'],
  imageFormat: ['fix', 'Image in a format Epistola does not support.'],
  imageMissing: ['fix', 'Image was not found in the app.'],
  imageSize: ['fix', 'Image does not say how large it is. Set its width and height.'],
  unknownElement: ['fix', 'Element that the converter does not know.'],
  unknownToken: ['fix', 'Mendix token that the converter does not know.'],
  mixedCardinality: ['fix', 'Used both as one object and as a list. Give one of the two its own data.'],
  htmlField: ['check', 'Field with HTML. Bold, lists and links are kept; colours, tables and images are not.'],
  microflowData: ['check', 'Data comes from a microflow. Pass its result to the Epistola action.'],
  databaseList: ['check', 'List is read from the database. Pass it to the Epistola action.'],
  paperSize: ['check', 'Paper size other than A4 or Letter. The document becomes A4.'],
  imageDescription: ['check', 'Image has no description for screen readers.'],
  unused: ['check', 'No microflow uses this document.'],
  alternatingRows: ['check', 'Alternating row colours are not kept.'],
  headerBackground: ['check', 'The background of the header row is not kept.'],
  sideBySide: ['check', 'Repeated items stand below each other instead of side by side.'],
  customCss: ['check', 'Custom CSS is not kept.'],
  toMany: ['check', 'Field follows an association to many objects.'],
  attributeMissing: ['check', 'Field is not in the domain model.'],
  unboundField: ['check', 'Field has no attribute and is left out.'],
  firstPageHeader: ['check', 'Header and footer also show on the first page.'],
} as const satisfies Record<string, readonly [Severity, string]>;

export type MendixIssues = IssueList<keyof typeof ISSUES>;

export const issueList = (): MendixIssues => new IssueList(ISSUES);
