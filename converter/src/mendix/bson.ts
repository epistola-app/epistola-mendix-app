import { text, view } from '../epistola/bytes.ts';

/** Reads the parts of BSON that a Mendix model uses. Binary values stay byte arrays. Refuses a damaged file. */
export function readBson(bytes: Uint8Array): Record<string, any> {
  const data = view(bytes);
  let at = 0;

  /** Goes `size` bytes on. A size that leads back, or out of the document, would never end or read something else. */
  const skip = (size: number, smallest: number, end: number): void => {
    if (size < smallest || at + size > end) throw new Error('The app file is damaged: a part of the model has an impossible size.');
    at += size;
  };

  const name = (end: number): string => {
    const start = at;
    skip(bytes.indexOf(0, at) + 1 - at, 1, end);
    return text(bytes, start, at - 1);
  };

  const document = (limit: number): Record<string, any> => {
    const start = at;
    skip(4, 4, limit);
    const end = start + data.getInt32(start, true);
    if (end < start + 5 || end > limit) throw new Error('The app file is damaged: a part of the model has an impossible size.');
    const result: Record<string, any> = {};
    while (at < end - 1) {
      const type = bytes[at++]!;
      const key = name(end);
      result[key] = value(type, end);
    }
    at = end;
    return result;
  };

  const value = (type: number, end: number): unknown => {
    const start = at;
    switch (type) {
      case 0x01:
        at += 8;
        return data.getFloat64(start, true);
      case 0x02:
        skip(4, 4, end);
        skip(data.getInt32(start, true), 1, end);
        return text(bytes, start + 4, at - 1);
      case 0x03:
        return document(end);
      case 0x04:
        return Object.values(document(end));
      case 0x05:
        skip(5, 5, end);
        skip(data.getInt32(start, true), 0, end);
        return bytes.subarray(start + 5, at);
      case 0x08:
        at += 1;
        return bytes[start] === 1;
      case 0x09:
        at += 8;
        return new Date(Number(data.getBigInt64(start, true)));
      case 0x0a:
        return null;
      case 0x10:
        at += 4;
        return data.getInt32(start, true);
      case 0x12:
        at += 8;
        return Number(data.getBigInt64(start, true));
      default:
        throw new Error(`Unknown BSON type 0x${type.toString(16)} at ${start}`);
    }
  };

  return document(bytes.length);
}
