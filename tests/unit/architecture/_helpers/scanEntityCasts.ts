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
import { join } from 'node:path';

// `require()` is typed as `(name: string) => any` in this project's tsconfig,
// so the explicit `as typeof import('node:fs')` is load-bearing — without it,
// `fs.readFileSync` returns `any` and propagates implicit-any errors through
// the .split('\n').forEach loops below. Sonar's "unnecessary assertion"
// finding is a false positive against this tsconfig.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as typeof import('node:fs');

const CAST_RE = /as unknown as Entity\b|as Entity\b/;
// Exclude casts on compound Entity-derived names — these are not the canonical
// Entity type itself. Caveat: the test fires on the whole line, so a line that
// contains both `as Entity` AND one of these substrings is incorrectly excluded.
// No such line exists in the codebase today; revisit if one is introduced.
const EXCLUDE_RE = /EntityType|EntityCreateData|EntityUpdateData/;

export interface CastMatch {
  file: string;
  line: number;
  text: string;
}

export function* walkTsFiles(root: string): Generator<string> {
  for (const entry of fs.readdirSync(root)) {
    const fullPath = join(root, entry);
    const st = fs.statSync(fullPath);
    if (st.isDirectory()) yield* walkTsFiles(fullPath);
    else if (
      (entry.endsWith('.ts') || entry.endsWith('.tsx')) &&
      !entry.endsWith('.d.ts')
    ) {
      yield fullPath;
    }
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
