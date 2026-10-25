// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { ESLint } from 'eslint';

describe('Architecture: Entity import guard (ESLint)', () => {
  // ESLint cold-start (config resolution, plugin loading, typed program build)
  // timed out at 30s on a loaded CI runner during the full suite; match the
  // 120s the other ESLint guard tests use.
  it(
    'ESLint blocks `import { Entity }` from IEntityRepository',
    { timeout: 120_000 },
    async () => {
      // Use the ESLint Node API directly instead of spawning `npx eslint` —
      // avoids the PATH-resolution security concern (Sonar S4036) of invoking
      // executables by bare name through a subprocess shell.
      const eslint = new ESLint({
        // Mirror the CLI's `--no-ignore`: the fixture's path is in the
        // top-level `ignores` block of eslint.config.js so the main lint pass
        // skips it; this test must bypass that and run the rule against it.
        ignore: false,
      });

      const results = await eslint.lintFiles([
        'tests/fixtures/entity-import-guard/fixture-bad-import.ts',
      ]);

      expect(results).toHaveLength(1);
      const fileResult = results[0]!;
      expect(fileResult.errorCount).toBeGreaterThan(0);

      const restrictedImportMessage = fileResult.messages.find(
        (m) => m.ruleId === 'no-restricted-imports'
      );
      expect(restrictedImportMessage).toBeDefined();
      expect(restrictedImportMessage!.message).toContain(
        'canonical Knowledge Graph shape'
      );
    }
  );
});
