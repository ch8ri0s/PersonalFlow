// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared scanner helper for Entity-cast architecture tests.
 *
 * Uses CommonJS `require('fs')` to bypass the global `fs` mock applied by
 * `tests/setup/vitest.setup.base.ts`. The ESM `import { readdirSync } from 'fs'`
 * returns a mocked module that yields no entries.
 *
 * @see MEMORY note `vitest-fs-mock-combined-runs`
 */
import { join } from 'path';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const CAST_RE = /as unknown as Entity\b|as Entity\b/;
const EXCLUDE_RE = /EntityType|EntityCreateData|EntityUpdateData/;

export interface CastMatch {
  file: string;
  line: number;
  text: string;
}

export function* walkTsFiles(root: string): Generator<string> {
  for (const entry of fs.readdirSync(root)) {
    const path = join(root, entry);
    const st = fs.statSync(path);
    if (st.isDirectory()) yield* walkTsFiles(path);
    else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) yield path;
  }
}

/**
 * Scan for `as Entity` / `as unknown as Entity` casts in TypeScript source files.
 *
 * @param root - Absolute path to scan (pass `join(__dirname, '../../../src')`)
 */
export function scanCasts(root: string): CastMatch[] {
  const matches: CastMatch[] = [];
  for (const file of walkTsFiles(root)) {
    const src = fs.readFileSync(file, 'utf8');
    src.split('\n').forEach((text, idx) => {
      if (CAST_RE.test(text) && !EXCLUDE_RE.test(text)) {
        matches.push({ file, line: idx + 1, text: text.trim() });
      }
    });
  }
  return matches;
}

/**
 * Find all `export interface Entity` declarations in TypeScript source files.
 *
 * @param root - Absolute path to scan (pass `join(__dirname, '../../../src')`)
 */
export function findEntityInterfaces(root: string): string[] {
  const found: string[] = [];
  for (const file of walkTsFiles(root)) {
    const src = fs.readFileSync(file, 'utf8');
    src.split('\n').forEach((text, idx) => {
      if (/^export interface Entity\b/.test(text)) {
        found.push(`${file}:${idx + 1}`);
      }
    });
  }
  return found;
}
