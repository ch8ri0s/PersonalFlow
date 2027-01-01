// SPDX-License-Identifier: EUPL-1.2
/**
 * `test:ci:unit` must run the tests under tests/unit AND those next to their
 * source in src/.
 *
 * Vitest matches command-line filters as plain path text, not as globs. A glob
 * such as `src/**\/*.test.ts` matches nothing, and the run stays green because
 * the other filters still find files: 114 test files were skipped that way.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs: global setup mocks it; this gate reads the real package.json.
vi.unmock('fs');

import { readFileSync } from 'fs';
import { join } from 'path';

const { scripts } = JSON.parse(
  readFileSync(join(process.cwd(), 'package.json'), 'utf-8')
) as { scripts: Record<string, string> };

const filters = scripts['test:ci:unit']
  .split('vitest run ')[1]
  .split(/\s+/)
  .filter((argument) => !argument.startsWith('-'));

describe('test:ci:unit filters', () => {
  it('covers tests/unit and the tests next to their source', () => {
    expect(filters).toEqual(expect.arrayContaining(['tests/unit', 'src/']));
  });

  it('contains no glob, which would silently match nothing', () => {
    expect(filters.filter((filter) => /[*{}[\]?'"]/.test(filter))).toEqual([]);
  });
});
