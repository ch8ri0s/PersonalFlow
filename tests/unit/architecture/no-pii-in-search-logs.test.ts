// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';

// `require()` is typed as `(name: string) => any` in this project's tsconfig,
// so the explicit `as typeof import('node:fs')` is load-bearing. See MEMORY
// entry `stale-js-shadows-ts-vitest` for context.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as typeof import('node:fs');

// Files in scope: the hook + its direct callers on the Network page.
// Add new consumers here as they appear in subsequent tasks/slices.
//
// Paths are relative to repo root (the test resolves them via `join(__dirname, '../../../', ...)`).
const FILES_IN_SCOPE = [
  'src/renderer/src/hooks/domain/useNetworkSearch.ts',
  'src/renderer/src/pages/Network/helpers/searchHelper.ts',
];

// Permitted log payload keys (metadata only — never the raw query string)
const PERMITTED_METADATA_KEYS = [
  'queryLength',
  'resultCount',
  'durationMs',
  'lane',
  'fallbackUsed',
];

// Regex: matches `logger.X(...query...)` UNLESS the next char after `query`
// is `L` (i.e., the legitimate `queryLength` key). Mirrors the contract §6
// regex example verbatim.
const FORBIDDEN_QUERY_LOG_RE =
  /logger\.(info|debug|error|warn)\([^)]*query[^L]/;

describe('Architecture: No PII in search logs', () => {
  it.each(FILES_IN_SCOPE)('%s does not log raw query strings', (relPath) => {
    const absPath = join(__dirname, '../../../', relPath);

    // TDD skip-when-absent: files in scope land in Tasks 5-6 and 11.
    // Until they exist, the regex check is a no-op for that file —
    // the gate activates the moment the file appears.
    if (!fs.existsSync(absPath)) {
      return;
    }

    const src = fs.readFileSync(absPath, 'utf8');
    expect(src).not.toMatch(FORBIDDEN_QUERY_LOG_RE);
  });

  it('permitted metadata key list is documented as a constant', () => {
    expect(PERMITTED_METADATA_KEYS).toEqual([
      'queryLength',
      'resultCount',
      'durationMs',
      'lane',
      'fallbackUsed',
    ]);
  });
});
