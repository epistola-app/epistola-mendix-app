import { concat, text, view } from '../epistola/bytes.ts';

export type SqlValue = string | number | Uint8Array | null;
export type Row = Record<string, SqlValue>;

/**
 * Reads whole tables from a SQLite file, and nothing else. A Mendix `.mpr` is a SQLite database, and a
 * browser has no SQLite. Format: https://www.sqlite.org/fileformat.html
 *
 * A damaged file gives an error. Sizes and page numbers come out of the file itself, so none is used before it is checked:
 * otherwise a few wrong bytes make this run forever, or fill the memory.
 */
export function openSqlite(file: Uint8Array) {
  if (text(file, 0, 15) !== 'SQLite format 3') throw new Error('This is not a Mendix app file (.mpr).');
  const data = view(file);
  const pageSize = data.getUint16(16) === 1 ? 65536 : data.getUint16(16);
  const usable = pageSize - file[20]!;
  if (data.getUint32(56) !== 1) throw new Error('The app file uses a text encoding other than UTF-8.');

  const check = (sound: boolean): void => {
    if (!sound) throw new Error('The app file is damaged: its database cannot be read.');
  };
  check(pageSize >= 512 && usable >= 480);

  const varint = (bytes: Uint8Array, at: number): [value: number, next: number] => {
    let value = 0;
    for (let i = 0; i < 8; i++) {
      check(at + i < bytes.length);
      const byte = bytes[at + i]!;
      value = value * 128 + (byte & 0x7f);
      if (byte < 0x80) return [value, at + i + 1];
    }
    check(at + 8 < bytes.length);
    return [value * 256 + bytes[at + 8]!, at + 9];
  };

  /** Where a page starts. In one table, every page is used once. */
  const open = (page: number, used: Set<number>): number => {
    check(page >= 1 && page * pageSize <= file.length && !used.has(page));
    used.add(page);
    return (page - 1) * pageSize;
  };

  /** The payload of a table row. What does not fit on the page continues in a chain of overflow pages. */
  const payload = (at: number, size: number, used: Set<number>): Uint8Array => {
    const largest = usable - 35;
    check(size <= file.length && at + Math.min(size, 4) <= file.length);
    if (size <= largest) return file.subarray(at, at + size);
    const smallest = Math.floor(((usable - 12) * 32) / 255) - 23;
    const fitting = smallest + ((size - smallest) % (usable - 4));
    const local = fitting <= largest ? fitting : smallest;
    const parts = [file.subarray(at, at + local)];
    let next = data.getUint32(at + local);
    for (let left = size - local; left > 0; left -= usable - 4) {
      const start = open(next, used);
      next = data.getUint32(start);
      parts.push(file.subarray(start + 4, start + 4 + Math.min(left, usable - 4)));
    }
    return concat(parts);
  };

  const record = (bytes: Uint8Array): SqlValue[] => {
    const source = view(bytes);
    const types: number[] = [];
    const [headerSize, first] = varint(bytes, 0);
    check(headerSize <= bytes.length);
    for (let at = first; at < headerSize;) {
      const [type, next] = varint(bytes, at);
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
        check(at <= bytes.length);
        return type % 2 ? text(bytes, start, at) : bytes.subarray(start, at);
      }
      const size = [0, 1, 2, 3, 4, 6, 8, 8][type] ?? 0;
      at += size;
      check(size > 0 && at <= bytes.length);
      if (type === 7) return source.getFloat64(start);
      let value = source.getInt8(start);
      for (let i = 1; i < size; i++) value = value * 256 + bytes[start + i]!;
      return value;
    });
  };

  function* records(page: number, used = new Set<number>()): Generator<SqlValue[]> {
    const start = open(page, used);
    const header = page === 1 ? start + 100 : start;
    const cells = data.getUint16(header + 3);
    const interior = file[header] === 0x05;
    if (!interior && file[header] !== 0x0d) throw new Error(`Unexpected page type ${file[header]} in the app file.`);
    for (let i = 0; i < cells; i++) {
      const cell = start + data.getUint16(header + (interior ? 12 : 8) + i * 2);
      if (interior) {
        yield* records(data.getUint32(cell), used);
      } else {
        const [size, afterSize] = varint(file, cell);
        const [, afterRowId] = varint(file, afterSize);
        yield record(payload(afterRowId, size, used));
      }
    }
    if (interior) yield* records(data.getUint32(header + 8), used);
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
