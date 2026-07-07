// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared filesystem-walking helper for architecture tests.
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

/**
 * Recursively walk a directory and return absolute paths of files matching
 * the given predicate.
 *
 * @param dir - Root directory to start walking from
 * @param matches - Predicate evaluated on the basename of each file entry
 */
export function walkFiles(
  dir: string,
  matches: (basename: string) => boolean
): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = join(dir, entry);
    if (fs.statSync(full).isDirectory()) {
      results.push(...walkFiles(full, matches));
    } else if (matches(entry)) {
      results.push(full);
    }
  }
  return results;
}

/** Read a file as UTF-8 string. Bypasses the test-time fs mock. */
export function readFileUtf8(path: string): string {
  return fs.readFileSync(path, 'utf-8');
}

/** Whether a path exists on disk. Bypasses the test-time fs mock. */
export function fileExists(path: string): boolean {
  return fs.existsSync(path);
}
