/**
 * Builds a fictional insurance app with four old Document Templates, for the tests and the demo.
 * It follows the file format; Mendix Studio Pro did not make it.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

type Props = Record<string, any>;

export function writeBson(value: Props): Buffer {
  const parts: Buffer[] = [];
  const int = (n: number) => {
    const b = Buffer.alloc(4);
    b.writeInt32LE(n);
    return b;
  };
  for (const [key, v] of Object.entries(value)) {
    const add = (type: number, ...content: Buffer[]) => parts.push(Buffer.from([type]), Buffer.from(`${key}\0`), ...content);
    if (v === null || v === undefined) add(0x0a);
    else if (Buffer.isBuffer(v)) add(0x05, int(v.length), Buffer.from([0]), v);
    else if (Array.isArray(v)) add(0x04, writeBson({ ...v }));
    else if (typeof v === 'object') add(0x03, writeBson(v));
    else if (typeof v === 'boolean') add(0x08, Buffer.from([v ? 1 : 0]));
    else if (Number.isInteger(v)) add(0x10, int(v));
    else if (typeof v === 'number') {
      const b = Buffer.alloc(8);
      b.writeDoubleLE(v);
      add(0x01, b);
    } else {
      const b = Buffer.from(`${v}\0`);
      add(0x02, int(b.length), b);
    }
  }
  const body = Buffer.concat(parts);
  return Buffer.concat([int(body.length + 5), body, Buffer.from([0])]);
}

const id = () => Buffer.from(randomUUID().replaceAll('-', ''), 'hex');
const list = (...items: unknown[]) => [2, ...items];
const el = (type: string, props: Props = {}): Props => ({ $ID: id(), $Type: type, ...props });
const dt = (type: string, props: Props = {}) => el(`DocumentTemplates$${type}`, props);

interface Look {
  align?: string;
  border?: string;
  background?: string;
  color?: string;
  size?: number;
  bold?: boolean;
}

const style = (look: Look = {}): Props => {
  const s: Props = {
    BackgroundColor: look.background ?? '255;255;255',
    OverrideBackgroundColor: !!look.background,
    FontColor: look.color ?? '0;0;0',
    OverrideFontColor: !!look.color,
    FontSize: look.size ?? 10,
    OverrideFontSize: !!look.size,
    FontFamily: 'Helvetica',
    OverrideFontFamily: false,
    Bold: !!look.bold,
    OverrideFontWeight: look.bold !== undefined,
    Italic: false,
    OverrideFontStyle: false,
    CustomCss: '',
    TextAlign: look.align ?? 'Left',
  };
  for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
    s[`BorderColor${side}`] = '200;205;210';
    s[`BorderStyle${side}`] = look.border?.includes(side[0]!) ? 'Solid' : 'None';
    s[`BorderWidth${side}`] = 1;
  }
  return dt('Style', s);
};

const text = (en: string, nl?: string, de?: string) =>
  el('Texts$Text', {
    Items: [
      3,
      ...Object.entries({ en_US: en, nl_NL: nl, de_DE: de }).flatMap(([language, value]) =>
        value ? [el('Texts$Translation', { LanguageCode: language, Text: value })] : [],
      ),
    ],
  });
type Step = [association: string, entity: string];
const entityRef = (...steps: Step[]) =>
  steps.length
    ? el('DomainModels$IndirectEntityRef', {
        Steps: list(...steps.map(([a, e]) => el('DomainModels$EntityRefStep', { Association: `Policy.${a}`, DestinationEntity: `Policy.${e}` }))),
      })
    : null;
const attributeRef = (attribute: string, ...steps: Step[]) =>
  el('DomainModels$AttributeRef', { Attribute: `Policy.${attribute}`, EntityRef: entityRef(...steps) });
const format = (props: Props = {}) =>
  el('Forms$FormattingInfo', { CustomDateFormat: '', DateFormat: 'Date', DecimalPrecision: 2, EnumFormat: 'Text', GroupDigits: false, ...props });

const label = (en: string, nl?: string, look?: Look) => dt('StaticLabel', { Name: 'label', Caption: text(en, nl), Style: style(look) });
const title = (en: string, nl?: string, look?: Look) => dt('Title', { Name: 'title', Caption: text(en, nl), Style: style(look) });
const field = (attribute: string, look?: Look, steps: Step[] = [], formatting?: Props, html = false) =>
  dt('DynamicLabel', {
    Name: 'field',
    AttributeRef: attributeRef(attribute, ...steps),
    FormattingInfo: format(formatting),
    RenderHTML: html,
    Style: style(look),
  });
const cell = (widget: Props | null, look: Look = {}, span = 1) =>
  dt('TableCell', { ColSpan: span, RowSpan: 1, IsPartOfSpan: false, Style: style(look), Widget: widget });
const covered = () => dt('TableCell', { ColSpan: 1, RowSpan: 1, IsPartOfSpan: true, Style: style(), Widget: null });
const row = (cells: Props[], condition = '') =>
  dt('TableRow', { Cells: list(...cells), ConditionSettings: dt('ConditionSettings', { Attribute: condition, NewConditions: [2] }) });
const wide = (widget: Props, look?: Look) => row([cell(widget, look, 2), covered()]);
const table = (weights: number[], rows: Props[], padding = 4, look?: Look) =>
  dt('Table', { Name: 'table', CellPadding: padding, CellSpacing: 0, ColumnWeights: [1, ...weights], Rows: list(...rows), Style: style(look) });
const pair = (en: string, nl: string, widget: Props) => row([cell(label(en, nl, { bold: true })), cell(widget)]);
const dataView = (entity: string, widget: Props) =>
  dt('DataView', {
    Name: `dataView${entity}`,
    EntityRef: el('DomainModels$DirectEntityRef', { Entity: `Policy.${entity}` }),
    Microflow: '',
    Contents: dt('DataViewDropZone', { Widget: widget }),
  });
const sort = (attribute?: string, order = 'Ascending') =>
  dt('GridSortBar', { SortItems: list(...(attribute ? [dt('GridSortItem', { AttributeRef: attributeRef(attribute), SortOrder: order })] : [])) });
const column = (en: string, nl: string, attribute: string, weight: number, look: Look = {}, formatting?: Props) =>
  dt('DataGridColumn', {
    AttributeRef: attributeRef(attribute),
    Caption: text(en, nl),
    FormattingInfo: format(formatting),
    HeaderStyle: style({ border: 'B', bold: true, ...look }),
    OddRowsCell: dt('DataGridCell', { Style: style({ border: 'B', ...look }) }),
    EvenRowsCell: null,
    weight,
  });
const dataGrid = (entity: Step | string, columns: Props[], sortOn: string) =>
  dt('DataGrid', {
    Name: 'grid',
    CellPadding: 4,
    CellSpacing: 0,
    EntityRef: typeof entity === 'string' ? el('DomainModels$DirectEntityRef', { Entity: `Policy.${entity}` }) : entityRef(entity),
    Microflow: '',
    Columns: list(...columns),
    Weights: [1, ...columns.map((c) => c.weight)],
    DbSortBar: sort(sortOn),
    Style: style(),
  });
/** Mendix wants the names of the widgets in a template to be unique. */
function numberWidgets(value: unknown, seen = new Map<string, number>()): void {
  if (typeof value !== 'object' || value === null || Buffer.isBuffer(value)) return;
  if ('Name' in value) {
    const name = String(value.Name);
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    if (count > 1) value.Name = `${name}${count}`;
  }
  for (const child of Object.values(value)) numberWidgets(child, seen);
}

const documentTemplate = (
  name: string,
  top: Props[],
  { header = null, footer = null, overrides = true }: { header?: Props | null; footer?: Props | null; overrides?: boolean } = {},
) => {
  numberWidgets([header, top, footer]);
  return dt('DocumentTemplate', {
    Name: name,
    Header: header,
    Footer: footer,
    MarginTopInInch: 0.7,
    MarginRightInInch: 0.8,
    MarginBottomInInch: 0.7,
    MarginLeftInInch: 0.8,
    PageWidth: '8.268',
    PageHeight: '11.693',
    ShowHeaderFooterFirstPage: true,
    Style: overrides ? { ...style(), OverrideFontSize: true, OverrideFontColor: true, OverrideFontFamily: true, OverrideFontWeight: true } : style(),
    Toplevels: list(...top),
  });
};

const GREEN = '15;118;110';
const GREY = '90;100;110';
const CUSTOMER: Step[] = [['Policy_Customer', 'Customer']];
const LOGO = readFileSync(path.join(import.meta.dirname, 'logo.png'));

function domainModel(): Props[] {
  const entity = (name: string, attributes: Record<string, string>) =>
    el('DomainModels$EntityImpl', {
      Name: name,
      Attributes: [
        3,
        ...Object.entries(attributes).map(([attribute, type]) =>
          el('DomainModels$Attribute', {
            Name: attribute,
            NewType: type.startsWith('=')
              ? el('DomainModels$EnumerationAttributeType', { Enumeration: `Policy.${type.slice(1)}` })
              : el(`DomainModels$${type}AttributeType`),
          }),
        ),
      ],
    });
  const entities: Record<string, Props> = {
    Policy: entity('Policy', {
      PolicyNumber: 'String',
      StartDate: 'DateTime',
      TotalPremium: 'Decimal',
      Frequency: '=Frequency',
      AutoRenew: 'Boolean',
      Remarks: 'String',
    }),
    Customer: entity('Customer', { FullName: 'String', BirthDate: 'DateTime', Address: 'String', PostalCode: 'String', City: 'String' }),
    Coverage: entity('Coverage', { Name: 'String', InsuredAmount: 'Decimal', Premium: 'Decimal', SortOrder: 'Integer' }),
    Claim: entity('Claim', { ClaimNumber: 'String', ReportedOn: 'DateTime', Amount: 'Decimal' }),
  };
  const association = (name: string, owner: string, target: string) =>
    el('DomainModels$Association', {
      Name: name,
      ParentPointer: entities[owner]!.$ID,
      ChildPointer: entities[target]!.$ID,
      Type: 'Reference',
      Owner: 'Default',
    });
  return [
    el('DomainModels$DomainModel', {
      Entities: [3, ...Object.values(entities)],
      Associations: [
        3,
        association('Policy_Customer', 'Policy', 'Customer'),
        association('Policy_Replaces', 'Policy', 'Policy'),
        association('Coverage_Policy', 'Coverage', 'Policy'),
        association('Claim_Policy', 'Claim', 'Policy'),
      ],
      CrossAssociations: [3],
    }),
    el('Enumerations$Enumeration', {
      Name: 'Frequency',
      Values: list(
        ...[
          ['Monthly', 'per month'],
          ['Yearly', 'per year'],
        ].map(([name, caption]) => el('Enumerations$EnumerationValue', { Name: name, Caption: text(caption!) })),
      ),
    }),
    el('Images$ImageCollection', { Name: 'Images', Images: [3, el('Images$Image', { Name: 'Logo', Image: LOGO, ImageFormat: 'Png' })] }),
  ];
}

function documents(): Props[] {
  const heading = (en: string, nl: string) => [
    row([
      cell(dt('StaticImageViewer', { Name: 'logo', ImageId: 'Policy.Images.Logo', Width: 150, Height: 0 })),
      cell(field('Policy.PolicyNumber', { align: 'Right', color: GREY }), { align: 'Right' }),
    ]),
    row([cell(dt('LineBreak', { Name: 'br' })), cell(null)]),
    wide(label(en, nl, { size: 18, color: GREEN, bold: true })),
  ];
  const footer = () =>
    dt('FooterDropZone', {
      BottomMargin: 0,
      Widget: table(
        [70, 30],
        [
          row([
            cell(label('Fictional example. No rights can be derived.', 'Fictief voorbeeld. Hieraan zijn geen rechten te ontlenen.', { size: 8, color: GREY })),
            cell(label('Page [%pageNumber%] of [%totalPageCount%]', 'Pagina [%pageNumber%] van [%totalPageCount%]', { size: 8, align: 'Right' })),
          ]),
        ],
        2,
      ),
    });
  const grouped = { GroupDigits: true };
  return [
    documentTemplate(
      'PolicySchedule',
      [
        dataView(
          'Policy',
          table(
            [60, 40],
            [
              ...heading('Policy schedule', 'Polisblad'),
              wide(
                table(
                  [35, 65],
                  [
                    pair('Policyholder', 'Verzekeringnemer', field('Customer.FullName', {}, CUSTOMER)),
                    pair('Date of birth', 'Geboortedatum', field('Customer.BirthDate', {}, CUSTOMER)),
                    pair('Address', 'Adres', field('Customer.Address', {}, CUSTOMER)),
                    pair(
                      'City',
                      'Plaats',
                      table([30, 70], [row([cell(field('Customer.PostalCode', {}, CUSTOMER)), cell(field('Customer.City', {}, CUSTOMER))])], 0),
                    ),
                    pair('Start date', 'Ingangsdatum', field('Policy.StartDate')),
                    pair('Automatic renewal', 'Automatisch verlengen', field('Policy.AutoRenew')),
                  ],
                ),
                { background: '240;249;247' },
              ),
              row([cell(null), cell(null)]),
              wide(label('Coverage', 'Dekking', { size: 13, color: GREEN, bold: true })),
              wide(
                dataGrid(
                  ['Coverage_Policy', 'Coverage'],
                  [
                    column('Cover', 'Onderdeel', 'Coverage.Name', 50),
                    column('Insured amount', 'Verzekerd bedrag', 'Coverage.InsuredAmount', 28, { align: 'Right' }, grouped),
                    column('Premium', 'Premie', 'Coverage.Premium', 22, { align: 'Right' }, grouped),
                  ],
                  'Coverage.SortOrder',
                ),
              ),
              row([
                cell(label('Total premium', 'Totale premie', { bold: true })),
                cell(
                  table([50, 50], [row([cell(field('Policy.TotalPremium', { bold: true, align: 'Right' }, [], grouped)), cell(field('Policy.Frequency'))])], 0),
                ),
              ]),
            ],
          ),
        ),
      ],
      { footer: footer() },
    ),
    documentTemplate(
      'ClaimOverview',
      [
        dataView(
          'Policy',
          table(
            [60, 40],
            [
              ...heading('Claim overview', 'Schadeoverzicht'),
              wide(
                dt('TemplateGrid', {
                  Name: 'claims',
                  CellPadding: 0,
                  CellSpacing: 0,
                  NumberOfColumns: 1,
                  EntityRef: entityRef(['Claim_Policy', 'Claim']),
                  Microflow: '',
                  DbSortBar: sort('Claim.ReportedOn', 'Descending'),
                  EvenRowsDropZone: null,
                  Style: style(),
                  OddRowsDropZone: dt('TemplateGridDropZone', {
                    Widget: table(
                      [40, 60],
                      [
                        pair('Claim number', 'Schadenummer', field('Claim.ClaimNumber')),
                        pair('Reported on', 'Gemeld op', field('Claim.ReportedOn', {}, [], { DateFormat: 'DateTime' })),
                        pair('Amount', 'Bedrag', field('Claim.Amount')),
                      ],
                      3,
                      { border: 'TRBL' },
                    ),
                  }),
                }),
              ),
            ],
          ),
        ),
      ],
      { footer: footer() },
    ),
    documentTemplate(
      'RenewalLetter',
      [
        title('Renewal of your policy', 'Verlenging van uw polis', { size: 16, color: GREEN }),
        dataView(
          'Policy',
          table(
            [100],
            [
              row([cell(field('Customer.FullName', {}, CUSTOMER))]),
              row([cell(label('Your policy renews automatically.', 'Uw polis wordt automatisch verlengd.'))], 'Policy.Policy.AutoRenew'),
              row([cell(field('Policy.Remarks', {}, [], {}, true))]),
            ],
          ),
        ),
      ],
      {
        header: dt('HeaderDropZone', {
          TopMargin: 0.3,
          Widget: table([100], [row([cell(label('Insurer Ltd.', 'Verzekeraar bv', { size: 8, color: GREY }))])]),
        }),
      },
    ),
    // Sets no style of its own, and has the notations of dates, times and booleans.
    documentTemplate(
      'CustomerOverview',
      [
        dataView(
          'Customer',
          table(
            [100],
            [
              row([
                cell(
                  dt('StaticLabel', {
                    Name: 'label',
                    Caption: text('Policies of this customer', 'Polissen van deze klant', 'Policen dieses Kunden'),
                    Style: style({ size: 16, bold: true }),
                  }),
                ),
              ]),
              row([cell(field('Customer.FullName'))]),
            ],
          ),
        ),
        dataGrid(
          'Policy',
          [
            column('Policy', 'Polis', 'Policy.PolicyNumber', 20),
            column('Date', 'Datum', 'Policy.StartDate', 20),
            column('Written', 'Voluit', 'Policy.StartDate', 25, {}, { DateFormat: 'Custom', CustomDateFormat: 'd MMMM yyyy' }),
            column('Time', 'Tijd', 'Policy.StartDate', 15, {}, { DateFormat: 'Time' }),
            column('Renews', 'Verlengt', 'Policy.AutoRenew', 20),
          ],
          'Policy.PolicyNumber',
        ),
      ],
      { overrides: false },
    ),
  ];
}

const microflow = (name: string, document: string, type: string) =>
  el('Microflows$Microflow', {
    Name: name,
    ObjectCollection: el('Microflows$MicroflowObjectCollection', {
      Objects: list(
        el('Microflows$ActionActivity', { Action: el('Microflows$GenerateDocumentAction', { DocumentTemplate: `Policy.${document}`, DocumentType: type }) }),
      ),
    }),
  });

/** `split`: the way newer Mendix versions store an app, with each unit in its own file. */
export function buildDemoApp(mpr: string, { split = false } = {}): string {
  const folder = path.dirname(mpr);
  rmSync(mpr, { force: true });
  mkdirSync(folder, { recursive: true });
  const db = new DatabaseSync(mpr);
  db.exec(`create table _MetaData(_ProductVersion text);
    insert into _MetaData values('${split ? '11.12.0' : '10.24.0'}');
    create table Unit(UnitID blob primary key not null, ContainerID blob${split ? '' : ', Contents blob'})`);
  const store = (unit: Props, container: Buffer) => {
    if (!split) {
      db.prepare('insert into Unit values(?,?,?)').run(unit.$ID, container, writeBson(unit));
      return;
    }
    db.prepare('insert into Unit values(?,?)').run(unit.$ID, container);
    const h: Buffer = unit.$ID;
    const flip = (from: number, to: number) => Buffer.from(h.subarray(from, to)).reverse().toString('hex');
    const name = [flip(0, 4), flip(4, 6), flip(6, 8), h.toString('hex', 8, 10), h.toString('hex', 10)].join('-');
    const target = path.join(folder, 'mprcontents', name.slice(0, 2), name.slice(2, 4));
    mkdirSync(target, { recursive: true });
    writeFileSync(path.join(target, `${name}.mxunit`), writeBson(unit));
  };
  const module = el('Projects$ModuleImpl', { Name: 'Policy' });
  store(module, id());
  const settings = [
    el('Settings$ProjectSettings', {
      Settings: list(el('Settings$LanguageSettings', { DefaultLanguageCode: 'en_US', Languages: [3, 'en_US', 'nl_NL', 'de_DE'] })),
    }),
    el('Texts$SystemTextCollection', {
      SystemTexts: list(
        el('Texts$SystemText', { InternalKey: 'mxui.common.true', Text: text('Yes', 'Ja') }),
        el('Texts$SystemText', { InternalKey: 'mxui.common.false', Text: text('No', 'Nee') }),
      ),
    }),
  ];
  const flows = [
    microflow('ACT_Policy_Print', 'PolicySchedule', 'PDF'),
    microflow('ACT_Claims_Print', 'ClaimOverview', 'PDF'),
    microflow('ACT_Renewal_Send', 'RenewalLetter', 'DOCX'),
    microflow('ACT_Customer_Print', 'CustomerOverview', 'PDF'),
  ];
  for (const unit of [...settings, ...domainModel(), ...documents(), ...flows]) store(unit, module.$ID);
  db.close();
  return mpr;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(buildDemoApp(process.argv[2]!, { split: process.argv.includes('--split') }));
