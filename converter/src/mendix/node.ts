import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readApp, type MendixApp } from './app.ts';

/** Reads an app from disk, in either of the two ways Mendix stores it. */
export const readAppFile = (mpr: string): MendixApp =>
  readApp({
    mpr: readFileSync(mpr),
    unit: (unit) => {
      const file = path.join(path.dirname(mpr), unit);
      return existsSync(file) ? readFileSync(file) : undefined;
    },
  });
