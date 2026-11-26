// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-343: the `src/plugins/**` lint block must keep every shared `src/**`
 * `no-restricted-imports` pattern (`SRC_RESTRICTED_IMPORT_PATTERNS`).
 *
 * Flat config replaces — not merges — the same rule key, so the plugin block
 * restates the shared list and adds the plugin-boundary patterns. A
 * hand-written copy once dropped the `IEntityRepository` `Entity` ban
 * (DW-235); this compares the effective configs so that cannot recur.
 */
import { describe, it, expect } from 'vitest';
import { ESLint } from 'eslint';

type RestrictedImports = [unknown, { patterns?: unknown[] }?];

async function restrictedPatterns(
  eslint: ESLint,
  file: string
): Promise<unknown[]> {
  const config = (await eslint.calculateConfigForFile(file)) as {
    rules?: Record<string, RestrictedImports>;
  };
  const rule = config.rules?.['no-restricted-imports'];
  return rule?.[1]?.patterns ?? [];
}

describe('Architecture: plugin lint block keeps the shared patterns', () => {
  it(
    'every src/** no-restricted-imports pattern also applies to src/plugins/**',
    { timeout: 120_000 },
    async () => {
      const eslint = new ESLint();
      // Anchor: a plain src/** file. No narrower block (services, renderer
      // layout…) adds patterns of its own, so its list is exactly
      // SRC_RESTRICTED_IMPORT_PATTERNS. If a src/utils/** block ever adds a
      // pattern, move the anchor to another plain src/** file.
      const shared = await restrictedPatterns(eslint, 'src/utils/logger.ts');
      // One file per plugin (and a handlers/ file where one exists): a later
      // per-plugin block that sets the rule with a hand-written list would
      // replace the shared patterns for that plugin alone.
      const pluginFiles = [
        'src/plugins/apple-contacts/index.ts',
        'src/plugins/apple-contacts/handlers/macContactHandlers.ts',
        'src/plugins/calendar/index.ts',
        'src/plugins/calendar-core/CalendarSyncCoordinator.ts',
        'src/plugins/gmail/index.ts',
        'src/plugins/gmail/handlers/gmailScanSuggestions.ts',
        'src/plugins/linkedin/index.ts',
        'src/plugins/linkedin/handlers/linkedinHandlers.ts',
        'src/plugins/oauth-core/index.ts',
        'src/plugins/outlook/index.ts',
        'src/plugins/outlook/handlers/outlookHandlers.ts',
      ];

      // Guard against a vacuous pass if the rule shape changes.
      expect(shared.length).toBeGreaterThan(0);
      const missingByFile: Record<string, unknown[]> = {};
      for (const file of pluginFiles) {
        const plugin = await restrictedPatterns(eslint, file);
        const missing = shared.filter(
          (pattern) =>
            !plugin.some(
              (candidate) =>
                JSON.stringify(candidate) === JSON.stringify(pattern)
            )
        );
        if (missing.length > 0) missingByFile[file] = missing;
        // The plugin block adds its boundary patterns on top.
        expect(plugin.length).toBeGreaterThan(shared.length);
      }
      expect(missingByFile).toEqual({});
    }
  );
});
