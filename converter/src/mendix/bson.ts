import { text, view } from '../epistola/bytes.ts';

/** Reads the parts of BSON that a Mendix model uses. Binary values stay byte arrays. */
export function readBson(bytes: Uint8Array): Record<string, any> {
  const data = view(bytes);
  let at = 0;

  const name = (): string => {
    const end = bytes.indexOf(0, at);
    const result = text(bytes, at, end);
    at = end + 1;
    return result;
  };

  const document = (): Record<string, any> => {
    const end = at + data.getInt32(at, true);
    const result: Record<string, any> = {};
    at += 4;
    while (at < end - 1) {
      const type = bytes[at++]!;
      const key = name();
      result[key] = value(type);
    }
    at = end;
    return result;
  };

  const value = (type: number): unknown => {
    const start = at;
    switch (type) {
      case 0x01:
        at += 8;
        return data.getFloat64(start, true);
      case 0x02:
        at += 4 + data.getInt32(start, true);
        return text(bytes, start + 4, at - 1);
      case 0x03:
        return document();
      case 0x04:
        return Object.values(document());
      case 0x05:
        at += 5 + data.getInt32(start, true);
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

  return document();
}
