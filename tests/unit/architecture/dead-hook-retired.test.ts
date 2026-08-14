// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';

// `require()` is typed as `(name: string) => any` in this project's tsconfig,
// so the explicit `as typeof import('node:fs')` is load-bearing. See MEMORY
// entry `stale-js-shadows-ts-vitest` for context.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as typeof import('node:fs');

const RENDERER_DIR = join(__dirname, '../../../src/renderer/src');

function* walkTsxFiles(root: string): Generator<string> {
  for (const entry of fs.readdirSync(root)) {
    const fullPath = join(root, entry);
    const st = fs.statSync(fullPath);
    if (st.isDirectory()) yield* walkTsxFiles(fullPath);
    else if (
      (entry.endsWith('.ts') || entry.endsWith('.tsx')) &&
      !entry.endsWith('.d.ts') &&
      !entry.includes('.test.') &&
      !entry.includes('.spec.')
    ) {
      yield fullPath;
    }
  }
}

describe('Architecture: useSemanticSearch retired in favour of useNetworkSearch', () => {
  it('useSemanticSearch has zero non-test references in src/renderer/src', () => {
    const matches: string[] = [];
    for (const file of walkTsxFiles(RENDERER_DIR)) {
      const src = fs.readFileSync(file, 'utf8');
      if (/\buseSemanticSearch\b/.test(src)) {
        matches.push(file);
      }
    }

    // Acceptable end states (per contract §10 row 8 + §11 OQ-5):
    //   (a) zero references — file deleted entirely
    //   (b) file renamed in-place to useNetworkSearch.ts, all callers updated
    // In both cases, matches must be empty.
    //
    // This test is intentionally RED on commit; Task 5 of the slice's plan
    // performs the rename via `git mv` + symbol-name swap, which turns this
    // gate GREEN.
    expect(
      matches,
      `unexpected useSemanticSearch refs (expected during slice Tasks 3-4, turns green at Task 5):\n${matches.join('\n')}`
    ).toEqual([]);
  });
});
