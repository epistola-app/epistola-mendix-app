import {
  distinct,
  expression,
  literal,
  textBlock,
  toKey,
  type Block,
  type Image,
  type PageSettings,
  type Styles,
  type TemplateDocument,
  type Variant,
} from '../epistola/template.ts';
import { members, type MendixApp, type MxElement, translate } from './app.ts';
import { DataModel, shortName, type Field, type ObjectMapping, type Scope } from './data.ts';
import { imageSize, imageType } from '../epistola/images.ts';
import { issueList } from './issues.ts';
import type { Issue } from '../epistola/issues.ts';
import { shortPattern } from './formats.ts';
import { PT_PER_PX, background, borders, cellStyle, documentStyle, hasBorders, inherit, px, textStyles, type TextStyle } from './styles.ts';
import { contains, encode } from '../epistola/bytes.ts';

/** A converted Document Template, with what only matters in Mendix. */
export interface MendixDocument extends TemplateDocument {
  variants: MendixVariant[];
  objects: ObjectMapping[];
  fields: Field[];
  usages: { microflow: string; format: string }[];
}

export interface MendixVariant extends Variant {
  /** Fixed texts, to check that they are in the PDF. */
  texts: string[];
}

/** The numbers in a Mendix list; the first one is a count marker. */
const numbers = (list: number[] | undefined): number[] => (list ?? []).slice(1);
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
/** Line height, as a factor of the letter size. */
const LINE = 1.2;
const points = (inches: unknown): number => Number(inches ?? 0) * 72;
const lastPart = (type: string): string => type.slice(type.indexOf('$') + 1);
const isConditional = (row: MxElement): boolean => Boolean(row.ConditionSettings?.Attribute) || members(row.ConditionSettings?.NewConditions).length > 0;

/** The languages that have at least one text in the document. */
const languagesOf = (node: unknown, found = new Set<string>()): Set<string> => {
  if (Array.isArray(node)) node.forEach((item) => languagesOf(item, found));
  else if (node && typeof node === 'object' && !(node instanceof Uint8Array)) {
    const element = node as MxElement;
    if (element.$Type === 'Texts$Translation' && element.Text) found.add(element.LanguageCode);
    Object.values(element).forEach((item) => languagesOf(item, found));
  }
  return found;
};

/**
 * Converts one old Document Template, with a variant for every language of the app. Also without texts in a language,
 * Mendix writes numbers and dates the way that language does.
 */
export function convertDocument(app: MendixApp, document: { name: string; element: MxElement }): MendixDocument {
  const languages = app.languages.length ? app.languages : [...languagesOf(document.element)];
  const results = (languages.length ? languages : ['en_US']).map((language) => new Converter(app, document, language).run());
  return { ...results[0]!, variants: results.flatMap((result) => result.variants), issues: merge(results) };
}

/** The issues of all languages. What is wrong in some of them only, says in which. */
function merge(results: MendixDocument[]): Issue[] {
  const where = new Map<string, { issue: Issue; languages: string[] }>();
  for (const { issues, variants } of results) {
    for (const issue of issues) {
      const key = JSON.stringify([issue.kind, issue.subject]);
      const found = where.get(key) ?? { issue, languages: [] };
      found.languages.push(variants[0]!.language);
      where.set(key, found);
    }
  }
  return [...where.values()].map(({ issue, languages }) =>
    languages.length === results.length ? issue : { ...issue, subject: `${issue.subject}, in ${languages.join(', ')}` },
  );
}

class Converter {
  readonly #app: MendixApp;
  readonly #name: string;
  readonly #doc: MxElement;
  readonly #language: string;
  readonly #issues = issueList();
  readonly #data: DataModel;
  readonly #images = new Map<string, Image>();
  readonly #imageKeys: Map<string, string>;
  readonly #texts: string[] = [];

  constructor(app: MendixApp, document: { name: string; element: MxElement }, language: string) {
    this.#app = app;
    this.#name = document.name;
    this.#doc = document.element;
    this.#language = language;
    this.#data = new DataModel(app, this.#issues, language);
    // For the whole app, because its documents share one catalog.
    const images = [...app.images.keys()];
    const keys = distinct(images.map(toKey));
    this.#imageKeys = new Map(images.map((id, i) => [id, keys[i]!]));
  }

  run(): MendixDocument {
    const doc = this.#doc;
    const base = documentStyle(doc.Style);
    const page = this.#page();
    this.#customCss(doc.Style);
    const paperWidth = page.orientation === 'landscape' ? 11.693 : 8.268;
    const scope = this.#data.root((paperWidth - Number(doc.MarginLeftInInch) - Number(doc.MarginRightInInch)) * 72);

    const blocks: Block[] = [];
    for (const [zone, type] of [
      [doc.Header, 'pageheader'],
      [doc.Footer, 'pagefooter'],
    ] as const) {
      if (!zone?.Widget) continue;
      // Mendix prints the header and the footer in the margin of the page. In Epistola they have a place of their own, so
      // that place gets the height of the margin. A footer stands at the bottom of it.
      const height = type === 'pageheader' ? points(doc.MarginTopInInch) - points(zone.TopMargin) : points(doc.MarginBottomInInch) - points(zone.BottomMargin);
      const free = Math.floor(height - this.#height(zone.Widget, base));
      blocks.push({
        type,
        ...(type === 'pagefooter' && free > 0 ? { styles: { paddingTop: `${free}pt` } } : {}),
        props: { height: `${Math.max(Math.round(height), 1)}pt` },
        slots: { children: this.#widget(zone.Widget, scope, base) },
      });
    }
    if (!doc.ShowHeaderFooterFirstPage && (doc.Header || doc.Footer)) this.#issues.add('firstPageHeader', this.#name);
    for (const top of members(doc.Toplevels)) blocks.push(...this.#widget(top.Widget ?? top, scope, base));

    const usages = this.#app.usages.filter((usage) => usage.document === this.#name);
    for (const { microflow, format } of usages) if (format !== 'PDF') this.#issues.add('otherFormat', `${microflow} makes ${format}`);
    if (!usages.length) this.#issues.add('unused', this.#name);

    return {
      name: this.#name,
      key: toKey(shortName(this.#name)),
      variants: [{ language: this.#language, blocks, texts: this.#texts }],
      schema: this.#data.schema,
      objects: this.#data.objects,
      fields: this.#data.fields,
      page,
      documentStyles: { fontSize: `${base.size}pt`, lineHeight: LINE, color: base.color },
      images: this.#images,
      issues: this.#issues.items,
      usages: usages.map(({ microflow, format }) => ({ microflow, format })),
    };
  }

  /** Mendix stores sizes as text, in inches. */
  #page(): PageSettings {
    const doc = this.#doc;
    const width = Number(doc.PageWidth);
    const height = Number(doc.PageHeight);
    const is = (short: number, long: number) => Math.abs(Math.min(width, height) - short) < 0.1 && Math.abs(Math.max(width, height) - long) < 0.1;
    const letter = is(8.5, 11);
    const mm = (inches: unknown) => Math.round(Number(inches) * 25.4);
    if (!letter && !is(8.268, 11.693)) this.#issues.add('paperSize', `${mm(width)} × ${mm(height)} mm`);
    return {
      format: letter ? 'Letter' : 'A4',
      orientation: width > height ? 'landscape' : 'portrait',
      margins: {
        top: mm(doc.Header?.Widget ? doc.Header.TopMargin : doc.MarginTopInInch),
        right: mm(doc.MarginRightInInch),
        bottom: mm(doc.Footer?.Widget ? doc.Footer.BottomMargin : doc.MarginBottomInInch),
        left: mm(doc.MarginLeftInInch),
      },
    };
  }

  /** About how high a part of the document becomes, when no text needs a second line. */
  #height(widget: MxElement | null | undefined, parent: TextStyle): number {
    if (!widget) return 0;
    const style = widget.Style ? inherit(parent, widget.Style) : parent;
    if (widget.$Type.endsWith('ImageViewer')) return widget.Height * PT_PER_PX;
    if (!widget.$Type.endsWith('$Table')) return style.size * LINE;
    const inset = widget.CellPadding + widget.CellSpacing / 2;
    return sum(
      members(widget.Rows).map((row) => Math.max(...members(row.Cells).map((cell) => this.#height(cell.Widget, cellStyle(style, cell.Style)))) + 2 * inset),
    );
  }

  #customCss(style: MxElement | null): void {
    if (style?.CustomCss?.trim()) this.#issues.add('customCss', style.CustomCss.trim().slice(0, 80));
  }

  // --- Widgets

  #widget(widget: MxElement | null | undefined, scope: Scope, parent: TextStyle): Block[] {
    if (!widget) return [];
    const style = widget.Style ? inherit(parent, widget.Style) : parent;
    this.#customCss(widget.Style);
    switch (lastPart(widget.$Type)) {
      case 'StaticLabel':
      case 'Title': {
        // A title is a paragraph too: a heading in Epistola has a fixed size, whatever the template says.
        const caption = translate(this.#app, widget.Caption, this.#language);
        if (!caption.trim()) return [];
        this.#texts.push(caption);
        return [this.#text(this.#inline(caption), style, widget.Style)];
      }
      case 'DynamicLabel': {
        if (!widget.AttributeRef) {
          this.#issues.add('unboundField', widget.Name);
          return [];
        }
        const field = this.#data.field(scope, widget.AttributeRef, widget.FormattingInfo, { html: widget.RenderHTML });
        if (widget.RenderHTML) return [{ type: 'richTextVariable', styles: textStyles(style), props: { binding: field.path } }];
        return [this.#text([expression(field.expression)], style, widget.Style)];
      }
      case 'LineBreak':
        return [space(style.size * LINE)];
      case 'PageBreak':
        return [{ type: 'pagebreak' }];
      case 'StaticImageViewer':
        return this.#image(widget, scope);
      case 'DynamicImageViewer':
        this.#issues.add('dataImage', widget.Name ?? 'image');
        return [];
      case 'DataView':
        this.#source(widget, true);
        return this.#widget(widget.Contents?.Widget, this.#data.follow(scope, widget.EntityRef, false), parent);
      case 'Table':
        return this.#unfoldTable(widget, scope, style);
      case 'DataGrid':
        return this.#dataGrid(widget, scope, style);
      case 'TemplateGrid': {
        this.#source(widget, false);
        const list = this.#list(widget, scope);
        if (widget.NumberOfColumns > 1) this.#issues.add('sideBySide', `${widget.NumberOfColumns} columns`);
        if (widget.EvenRowsDropZone) this.#issues.add('alternatingRows', this.#name);
        return [{ type: 'loop', props: list.props, slots: { body: this.#widget(widget.OddRowsDropZone?.Widget, list.row, style) } }];
      }
      default:
        this.#issues.add('unknownElement', widget.$Type);
        return [];
    }
  }

  #text(content: unknown[], style: TextStyle, own: MxElement | null): Block {
    return textBlock(content, { ...textStyles(style), ...background(style), ...borders(own) });
  }

  /** Splits a caption into text, line breaks and the tokens that Mendix fills in. */
  #inline(caption: string): unknown[] {
    const now = shortPattern(this.#language, 'dateTime');
    const tokens: Record<string, string> = {
      pageNumber: 'sys.pages.current',
      totalPageCount: 'sys.pages.total',
      CurrentDateTime: `$formatDate(sys.render.time, ${literal(now)})`,
    };
    return caption
      .split(/(\[%\w+%\]|\r?\n)/)
      .filter(Boolean)
      .map((part) => {
        if (/^\r?\n$/.test(part)) return { type: 'hard_break' };
        const token = part.match(/^\[%(\w+)%\]$/)?.[1];
        if (token && tokens[token]) return expression(tokens[token]);
        if (token) this.#issues.add('unknownToken', part);
        return { type: 'text', text: part };
      });
  }

  #image(widget: MxElement, scope: Scope): Block[] {
    const content = this.#app.images.get(widget.ImageId);
    const type = content && imageType(content);
    if (!content) this.#issues.add('imageMissing', widget.ImageId || widget.Name);
    else if (!type) this.#issues.add('imageFormat', widget.ImageId);
    // One such image makes Epistola refuse the whole document, so it is left out and reported.
    else if (type === 'image/svg+xml' && contains(content, encode('<text'))) this.#issues.add('svgText', widget.ImageId);
    else {
      const key = this.#imageKeys.get(widget.ImageId)!;
      this.#images.set(key, { name: widget.ImageId, type, content });
      this.#issues.add('imageDescription', widget.ImageId);
      const size = imageSize(content, type);
      if (!size && !(widget.Width && widget.Height)) this.#issues.add('imageSize', widget.ImageId);
      const [ownWidth, ownHeight] = size ?? [120, 120];
      // 0 means "own size" in Mendix. An image never grows wider than the cell it stands in.
      const scale = widget.Height && !widget.Width ? widget.Height / ownHeight : widget.Width && !widget.Height ? widget.Width / ownWidth : 1;
      let width = (widget.Width || ownWidth * scale) * PT_PER_PX;
      let height = (widget.Height || ownHeight * scale) * PT_PER_PX;
      if (width > scope.width) {
        height *= scope.width / width;
        width = scope.width;
      }
      return [{ type: 'image', props: { imageKey: key, alt: shortName(widget.ImageId), width: `${width.toFixed(1)}pt`, height: `${height.toFixed(1)}pt` } }];
    }
    return [];
  }

  // --- Lists

  #source(widget: MxElement, single: boolean): void {
    if (widget.Microflow) this.#issues.add('microflowData', widget.Microflow);
    else if (!single && widget.EntityRef?.$Type === 'DomainModels$DirectEntityRef') this.#issues.add('databaseList', widget.EntityRef.Entity);
  }

  #list(widget: MxElement, scope: Scope) {
    const target = this.#data.follow(scope, widget.EntityRef, true);
    const name = shortName(target.entity ?? 'item');
    const itemAlias = `${name[0]!.toLowerCase()}${name.slice(1)}Row${scope.loops || ''}`;
    const row: Scope = { ...target, path: itemAlias, loops: scope.loops + 1 };
    // The template sorts, so the fields to sort on have to be in the data as well.
    const order = members(widget.DbSortBar?.SortItems).map((item) => {
      return `${item.SortOrder === 'Descending' ? '>' : '<'}${this.#data.sortKey({ ...row, path: '' }, item.AttributeRef)}`;
    });
    const raw = `[${target.path}${order.length ? `^(${order.join(', ')})` : ''}]`;
    return { row, props: { expression: { raw, language: 'jsonata' }, itemAlias } };
  }

  #dataGrid(widget: MxElement, scope: Scope, style: TextStyle): Block[] {
    this.#source(widget, false);
    const list = this.#list(widget, scope);
    const weights = numbers(widget.Weights);
    const columns = members(widget.Columns).map((column, i): Block => {
      const own = column.OddRowsCell?.Style ?? null;
      const cell = own ? cellStyle(style, own) : style;
      const header = translate(this.#app, column.Caption, this.#language);
      const field = column.AttributeRef ? this.#data.field(list.row, column.AttributeRef, column.FormattingInfo) : null;
      if (header.trim()) this.#texts.push(header);
      if (own) {
        this.#customCss(own);
        this.#customCss(column.HeaderStyle);
        if (inherit(style, column.HeaderStyle).background !== cell.background) this.#issues.add('headerBackground', this.#name);
      }
      if (column.EvenRowsCell && looks(column.EvenRowsCell.Style) !== looks(own)) this.#issues.add('alternatingRows', this.#name);
      return {
        type: 'datatable-column',
        styles: { ...textStyles(cell), ...background(cell), ...borders(own), padding: `${widget.CellPadding}pt` },
        props: { header, width: weights[i] ?? 10 },
        slots: { body: field ? [this.#text([expression(field.expression)], { ...cell, background: null }, null)] : [] },
      };
    });
    return [
      {
        type: 'datatable',
        styles: { ...borders(widget.Style), marginBottom: '0pt' },
        props: { ...list.props, borderStyle: 'none', headerEnabled: true },
        slots: { columns },
      },
    ];
  }

  // --- Tables

  #conditions(table: MxElement, row: MxElement): void {
    if (isConditional(row)) this.#issues.add('conditionalRow', `${table.Name}, row ${members(table.Rows).indexOf(row) + 1}`);
  }

  /**
   * Mendix documents use tables for page layout. Rows over the full width become separate blocks and empty rows
   * become white space; only what really stands side by side stays a table. That keeps the editor readable.
   */
  #unfoldTable(table: MxElement, scope: Scope, style: TextStyle): Block[] {
    const rows = members(table.Rows);
    if (hasBorders(table.Style) || rows.some((row) => members(row.Cells).some((cell) => cell.RowSpan > 1))) {
      return [this.#table(table, scope, style, rows)];
    }
    const columns = numbers(table.ColumnWeights).length;
    const inset = table.CellPadding + table.CellSpacing / 2;
    const result: Block[] = [];
    let group: MxElement[] = [];
    let gap = 0;
    const place = (block: Block) => {
      if (gap && (block.type === 'loop' || block.type === 'pagebreak')) result.push(space(gap));
      else if (gap) block.styles = { ...block.styles, marginTop: `${gap}pt` };
      gap = 0;
      result.push(block);
    };
    const closeGroup = () => {
      if (group.length) place(this.#table(table, scope, style, group));
      group = [];
    };
    for (const row of rows) {
      const cells = members(row.Cells).filter((cell) => !cell.IsPartOfSpan);
      const plain = cells.every((cell) => !hasBorders(cell.Style) && !cell.Style.OverrideBackgroundColor);
      if (plain && cells.every((cell) => !cell.Widget || cell.Widget.$Type.endsWith('$LineBreak'))) {
        this.#conditions(table, row);
        closeGroup();
        gap += Math.round(style.size * LINE + 2 * inset);
        continue;
      }
      const cell = cells[0]!;
      if (cells.length > 1 || (cell.ColSpan !== columns && columns > 1)) {
        group.push(row);
        continue;
      }
      this.#conditions(table, row);
      closeGroup();
      this.#customCss(cell.Style);
      const own = cellStyle(style, cell.Style);
      const children = this.#widget(cell.Widget, { ...scope, width: scope.width - 2 * inset }, { ...own, background: null });
      const box: Styles = { ...(inset ? { padding: `${inset}pt` } : {}), ...borders(cell.Style), ...background(own) };
      const [only] = children;
      if (!Object.keys(box).length) children.forEach(place);
      else if (children.length === 1 && only!.type === 'text' && !only!.styles?.backgroundColor) place({ ...only!, styles: { ...only!.styles, ...box } });
      else place({ type: 'container', styles: { ...box, marginBottom: '0pt' }, slots: { children } });
    }
    closeGroup();
    if (gap) result.push(space(gap));
    return result;
  }

  #table(table: MxElement, scope: Scope, style: TextStyle, rows: MxElement[]): Block {
    const weights = numbers(table.ColumnWeights);
    const inset = table.CellPadding + table.CellSpacing / 2;
    const cellStyles: Record<string, Styles> = {};
    const merges: unknown[] = [];
    const slots: Record<string, Block[]> = {};
    rows.forEach((row, i) => {
      this.#conditions(table, row);
      const cells = members(row.Cells);
      const empty = cells.every((cell) => !cell.Widget);
      cells.forEach((cell, j) => {
        slots[`cell-${i}-${j}`] = []; // Epistola wants a slot for every cell, also for empty and merged ones.
        if (cell.IsPartOfSpan) return;
        this.#customCss(cell.Style);
        const own = cellStyle(style, cell.Style);
        cellStyles[`${i}-${j}`] = {
          padding: `${inset}pt`,
          ...borders(cell.Style),
          ...background(own),
          ...(empty ? { minHeight: `${Math.round(style.size * LINE)}pt` } : {}),
        };
        if (cell.ColSpan > 1 || cell.RowSpan > 1) merges.push({ row: i, col: j, rowSpan: cell.RowSpan, colSpan: cell.ColSpan });
        const share = sum(weights.slice(j, j + cell.ColSpan)) / sum(weights);
        const width = scope.width * share - 2 * inset;
        slots[`cell-${i}-${j}`] = this.#widget(cell.Widget, { ...scope, width }, { ...own, background: null });
      });
    });
    return {
      type: 'table',
      styles: { ...borders(table.Style), marginBottom: '0pt' },
      props: { rows: rows.length, columns: weights.length, columnWidths: weights, headerRows: 0, merges, cellStyles },
      slots,
    };
  }
}

const space = (points: number): Block => ({
  type: 'container',
  styles: { minHeight: `${Math.round(points)}pt`, marginBottom: '0pt' },
  slots: { children: [] },
});

/** A style without its id, to compare how two styles look. */
const looks = (style: MxElement | null): string => JSON.stringify({ ...style, $ID: undefined });
