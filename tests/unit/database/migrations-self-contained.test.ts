// SPDX-License-Identifier: EUPL-1.2
/**
 * Guard: migrations must be self-contained.
 *
 * Migration files are loaded at runtime with native ESM (Node type
 * stripping). A relative VALUE import into the source tree
 * (`../../services/...`) does not resolve there — extensionless ESM
 * specifiers fail — so a fresh install crashes at startup with "Critical
 * services could not be initialized" (the shipped 53.6 cutover migration
 * did exactly this).
 *
 * Allowed:  node builtins, bare npm specifiers, and statement-level
 *           `import type ... from '...'` (fully erased by type stripping).
 * Rejected: any relative import that is not a statement-level type import —
 *           including `import { type X } from './x'`, which still emits a
 *           module-resolving `import {} from './x'` after stripping.
 */
import { describe, it, expect, vi } from 'vitest';

// The global vitest setup mocks fs — this guard must read the real
// migration files from disk.
vi.unmock('fs');
vi.unmock('node:fs');

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = join(__dirname, '../../../src/database/migrations');

const IMPORT_STATEMENT = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;

describe('database migrations are self-contained', () => {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.ts'));

  it('finds migration files (guard is not vacuous)', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(`${file} has no relative value imports`, () => {
      const source = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
      const violations: string[] = [];

      for (const match of source.matchAll(IMPORT_STATEMENT)) {
        const [statement, clause, specifier] = match;
        if (!specifier.startsWith('.')) continue; // builtin / npm — fine
        if (clause.trimStart().startsWith('type ')) continue; // erased
        violations.push(statement.replaceAll(/\s+/g, ' '));
      }

      expect(
        violations,
        `Relative value import(s) in ${file} — migrations run under native ` +
          `ESM against a fresh DB where these do not resolve. Inline the ` +
          `dependency or use a statement-level \`import type\`.\n` +
          violations.join('\n')
      ).toEqual([]);
    });
  }
});
