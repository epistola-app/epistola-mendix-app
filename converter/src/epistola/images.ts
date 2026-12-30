import { text, view } from './bytes.ts';
import type { ImageType } from './template.ts';

export const imageType = (bytes: Uint8Array): ImageType | null => {
  if (bytes[0] === 0x89) return 'image/png';
  if (bytes[0] === 0xff) return 'image/jpeg';
  return /^\s*(<\?xml|<svg|<!--)/.test(text(bytes, 0, 60)) ? 'image/svg+xml' : null;
};

/** Width and height in pixels. */
export const imageSize = (bytes: Uint8Array, type: ImageType): [number, number] => {
  const data = view(bytes);
  if (type === 'image/png') return [data.getUint32(16), data.getUint32(20)];
  if (type === 'image/jpeg') {
    for (let at = 2; at < bytes.length - 9; at += 2 + data.getUint16(at + 2)) {
      if (bytes[at + 1]! >= 0xc0 && bytes[at + 1]! <= 0xc3) return [data.getUint16(at + 7), data.getUint16(at + 5)];
    }
  }
  const box = text(bytes, 0, 2000).match(/viewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/);
  return box ? [Number(box[1]), Number(box[2])] : [120, 120];
};
