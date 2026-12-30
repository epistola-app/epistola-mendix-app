import { concat, text, view } from '../epistola/bytes.ts';

export type SqlValue = string | number | Uint8Array | null;
export type Row = Record<string, SqlValue>;

/**
 * Reads whole tables from a SQLite file, and nothing else. A Mendix `.mpr` is a SQLite database, and a
 * browser has no SQLite. Format: https://www.sqlite.org/fileformat.html
 */
export function openSqlite(file: Uint8Array) {
  if (text(file, 0, 15) !== 'SQLite format 3') throw new Error('This is not a Mendix app file (.mpr).');
  const data = view(file);
  const pageSize = data.getUint16(16) === 1 ? 65536 : data.getUint16(16);
  const usable = pageSize - file[20]!;
  if (data.getUint32(56) !== 1) throw new Error('The app file uses a text encoding other than UTF-8.');

  const varint = (at: number): [value: number, next: number] => {
    let value = 0;
    for (let i = 0; i < 8; i++) {
      const byte = file[at + i]!;
      value = value * 128 + (byte & 0x7f);
      if (byte < 0x80) return [value, at + i + 1];
    }
    return [value * 256 + file[at + 8]!, at + 9];
  };

  /** The payload of a table row. What does not fit on the page continues in a chain of overflow pages. */
  const payload = (at: number, size: number): Uint8Array => {
    const largest = usable - 35;
    if (size <= largest) return file.subarray(at, at + size);
    const smallest = Math.floor(((usable - 12) * 32) / 255) - 23;
    const fitting = smallest + ((size - smallest) % (usable - 4));
    const local = fitting <= largest ? fitting : smallest;
    const parts = [file.subarray(at, at + local)];
    let next = data.getUint32(at + local);
    for (let left = size - local; left > 0; left -= usable - 4) {
      const start = (next - 1) * pageSize;
      next = data.getUint32(start);
      parts.push(file.subarray(start + 4, start + 4 + Math.min(left, usable - 4)));
    }
    return concat(parts);
  };

  const record = (bytes: Uint8Array): SqlValue[] => {
    const source = view(bytes);
    const types: number[] = [];
    const read = (at: number): [number, number] => {
      let value = 0;
      for (let i = 0; i < 9; i++) {
        const byte = bytes[at + i]!;
        value = value * 128 + (byte & 0x7f);
        if (byte < 0x80) return [value, at + i + 1];
      }
      return [value, at + 9];
    };
    const [headerSize, first] = read(0);
    for (let at = first; at < headerSize;) {
      const [type, next] = read(at);
      types.push(type);
      at = next;
    }
    let at = headerSize;
    return types.map((type) => {
      const start = at;
      if (type === 0) return null;
      if (type === 8) return 0;
      if (type === 9) return 1;
      if (type >= 12) {
        at += Math.floor((type - 12) / 2);
        return type % 2 ? text(bytes, start, at) : bytes.subarray(start, at);
      }
      const size = [0, 1, 2, 3, 4, 6, 8, 8][type]!;
      at += size;
      if (type === 7) return source.getFloat64(start);
      let value = source.getInt8(start);
      for (let i = 1; i < size; i++) value = value * 256 + bytes[start + i]!;
      return value;
    });
  };

  function* records(page: number): Generator<SqlValue[]> {
    const start = (page - 1) * pageSize;
    const header = page === 1 ? start + 100 : start;
    const cells = data.getUint16(header + 3);
    const interior = file[header] === 0x05;
    if (!interior && file[header] !== 0x0d) throw new Error(`Unexpected page type ${file[header]} in the app file.`);
    for (let i = 0; i < cells; i++) {
      const cell = start + data.getUint16(header + (interior ? 12 : 8) + i * 2);
      if (interior) {
        yield* records(data.getUint32(cell));
      } else {
        const [size, afterSize] = varint(cell);
        const [, afterRowId] = varint(afterSize);
        yield record(payload(afterRowId, size));
      }
    }
    if (interior) yield* records(data.getUint32(header + 8));
  }

  const tables = new Map<string, { root: number; columns: string[] }>();
  for (const [type, name, , root, sql] of records(1)) {
    if (type !== 'table' || !String(sql).includes('(')) continue;
    const body = String(sql).slice(String(sql).indexOf('(') + 1, String(sql).lastIndexOf(')'));
    const columns = body
      .split(/,(?![^(]*\))/)
      .map((part) =>
        part
          .trim()
          .split(/[\s(]/)[0]!
          .replace(/["'`[\]]/g, ''),
      )
      .filter((column) => !/^(primary|unique|check|foreign|constraint)$/i.test(column));
    tables.set(String(name), { root: Number(root), columns });
  }

  return {
    columns: (table: string): string[] => tables.get(table)?.columns ?? [],
    *rows(table: string): Generator<Row> {
      const found = tables.get(table);
      if (!found) throw new Error(`The app file has no table ${table}.`);
      for (const values of records(found.root)) {
        yield Object.fromEntries(found.columns.map((column, i) => [column, values[i] ?? null]));
      }
    },
  };
}
