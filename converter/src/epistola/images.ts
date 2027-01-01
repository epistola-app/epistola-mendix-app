import { text, view } from './bytes.ts';
import type { ImageType } from './template.ts';

export const imageType = (bytes: Uint8Array): ImageType | null => {
  if (bytes[0] === 0x89) return 'image/png';
  if (bytes[0] === 0xff) return 'image/jpeg';
  return /^\s*(<\?xml|<svg|<!--)/.test(text(bytes, 0, 60)) ? 'image/svg+xml' : null;
};

/** Width and height in pixels, or null when the image does not say. */
export const imageSize = (bytes: Uint8Array, type: ImageType): [number, number] | null => {
  const data = view(bytes);
  if (type === 'image/png') return bytes.length < 24 ? null : [data.getUint32(16), data.getUint32(20)];
  if (type === 'image/jpeg') {
    for (let at = 2; at < bytes.length - 9; at += 2 + data.getUint16(at + 2)) {
      if (bytes[at + 1]! >= 0xc0 && bytes[at + 1]! <= 0xc3) return [data.getUint16(at + 7), data.getUint16(at + 5)];
    }
    return null;
  }
  const svg = text(bytes, 0, 5000).match(/<svg\b[^>]*>/)?.[0] ?? '';
  const attribute = (name: string) => svg.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`))?.[1]?.trim() ?? '';
  // Its own size goes first. A percentage is of something that we do not know.
  const [width, height] = ['width', 'height'].map((name) => pixels(attribute(name)));
  if (width && height) return [width, height];
  const box = attribute('viewBox')
    .split(/[\s,]+/)
    .map(Number);
  if (!(box[2]! > 0 && box[3]! > 0)) return null;
  const ratio = box[2]! / box[3]!;
  return width ? [width, width / ratio] : height ? [height * ratio, height] : [box[2]!, box[3]!];
};

/** What a browser makes of a length in an SVG. */
const UNITS: Record<string, number> = { '': 1, px: 1, pt: 96 / 72, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 };
const pixels = (length: string): number => {
  const [, number, unit] = length.match(/^(\d*\.?\d+)\s*([a-z]*)$/) ?? [];
  return Number(number ?? 0) * (UNITS[unit ?? ''] ?? 0);
};
