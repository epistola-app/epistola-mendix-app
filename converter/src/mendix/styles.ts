import type { Styles } from '../epistola/template.ts';
import type { MxElement } from './app.ts';

/** The text style in force at a point in the document. */
export interface TextStyle {
  color: string;
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  align: string;
  background: string | null;
}

/** Mendix prints images and borders at 120 pixels per inch. */
export const PT_PER_PX = 0.6;

export const px = (pixels: number): string => `${Math.round(pixels * PT_PER_PX * 100) / 100}pt`;

const color = (rgb: string): string =>
  `#${rgb
    .split(';')
    .map((part) => Number(part).toString(16).padStart(2, '0'))
    .join('')}`;

const FONTS: Record<string, string> = { Times: 'source-serif-4', Courier: 'jetbrains-mono' };
const SIDES = ['Top', 'Right', 'Bottom', 'Left'];

/** What Mendix prints when a template sets nothing. The values that the template shows then do not count. */
const DEFAULTS: TextStyle = { color: '#000000', font: 'Helvetica', size: 12, bold: false, italic: false, align: 'Left', background: null };

/** Everything that a style does not explicitly override comes from around it. The alignment of a text does not count. */
export const inherit = (parent: TextStyle, style: MxElement): TextStyle => ({
  color: style.OverrideFontColor ? color(style.FontColor) : parent.color,
  font: style.OverrideFontFamily ? style.FontFamily : parent.font,
  size: style.OverrideFontSize ? style.FontSize : parent.size,
  bold: style.OverrideFontWeight ? style.Bold : parent.bold,
  italic: style.OverrideFontStyle ? style.Italic : parent.italic,
  align: parent.align,
  background: style.OverrideBackgroundColor ? color(style.BackgroundColor) : null,
});

/** A cell sets its own alignment, also inside a cell with another one. */
export const cellStyle = (parent: TextStyle, style: MxElement): TextStyle => ({ ...inherit(parent, style), align: style.TextAlign });

export const documentStyle = (style: MxElement): TextStyle => ({ ...cellStyle(DEFAULTS, style), background: null });

export const borders = (style: MxElement | null): Styles =>
  Object.fromEntries(
    SIDES.filter((side) => style && style[`BorderStyle${side}`] !== 'None').map((side) => [
      `border${side}`,
      `${px(style![`BorderWidth${side}`])} ${style![`BorderStyle${side}`].toLowerCase()} ${color(style![`BorderColor${side}`])}`,
    ]),
  );

export const hasBorders = (style: MxElement): boolean => Object.keys(borders(style)).length > 0;

export const textStyles = (style: TextStyle): Styles => ({
  fontSize: `${style.size}pt`,
  color: style.color,
  textAlign: style.align.toLowerCase(),
  ...(style.bold ? { fontWeight: '700' } : {}),
  ...(style.italic ? { fontStyle: 'italic' } : {}),
  ...(FONTS[style.font] ? { fontFamily: { slug: FONTS[style.font], catalogKey: 'system' } } : {}),
  marginTop: '0pt',
  marginBottom: '0pt',
});

export const background = (style: TextStyle): Styles => (style.background ? { backgroundColor: style.background } : {});
