// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition Root Gate
 *
 * Story A5.1 — CI gate that verifies service construction only happens in
 * approved locations (composition root, phase-init modules, service manager),
 * not in handlers or random modules.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads real source files
vi.unmock('fs');

import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const SRC_DIR = join(__dirname, '../../../src');
const PROJECT_ROOT = join(__dirname, '../../..');

/** Recursively find .ts files (excluding tests, node_modules, .d.ts). */
function findSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      if (entry === 'node_modules' || entry === '.git') continue;
      results.push(...findSourceFiles(fullPath));
    } else if (
      entry.endsWith('.ts') &&
      !entry.endsWith('.test.ts') &&
      !entry.endsWith('.d.ts') &&
      !entry.endsWith('.spec.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Files that are ALLOWED to construct services directly.
 * Everything else must use the composition root or receive services via DI.
 */
const ALLOWED_CONSTRUCTION_PATHS = [
  // Composition root
  'src/core/composition/',
  // Phase-init modules (called by composition root)
  'src/electron/initialization/',
  'src/electron/serviceInitialization.ts',
  'src/electron/serviceManager.ts',
  // Database layer (constructs its own internals)
  'src/main/db/',
  // Initialization manager (pre-composition bootstrap)
  'src/main/initialization/',
  // Service implementations (construct their own sub-components)
  'src/services/',
  // MCP headless init (alternative composition root for MCP mode)
  'src/mcp/',
  // Scripts (dev tooling, not production paths)
  'src/scripts/',
];

/**
 * Core services that should only be constructed in approved locations.
 * We check for `new ClassName(` patterns.
 */
const GUARDED_CONSTRUCTORS = [
  'new MainDatabaseService(',
  'new CoreServiceRegistry(',
  'new ElectronAdapter(',
  'new McpAdapter(',
  'new ConsentService(',
];

const allSourceFiles = findSourceFiles(SRC_DIR);

describe('Composition Root Gate', () => {
  for (const constructor of GUARDED_CONSTRUCTORS) {
    const className = constructor.replace('new ', '').replace('(', '');

    it(`${className} is only constructed in approved locations`, () => {
      const violations: string[] = [];

      for (const file of allSourceFiles) {
        const content = readFileSync(file, 'utf-8');
        if (!content.includes(constructor)) continue;

        const relPath = relative(PROJECT_ROOT, file);
        const isAllowed = ALLOWED_CONSTRUCTION_PATHS.some((allowed) =>
          relPath.startsWith(allowed)
        );

        if (!isAllowed) {
          violations.push(relPath);
        }
      }

      expect(violations).toEqual([]);
    });
  }

  /**
   * Story 62.3 AC10 / Story 62.4 AC14 (ADR-011) — every plugin consent gate
   * receives `PluginContext.consentService`; neither a gate nor its wiring may
   * construct one. 62.3 scoped this to `src/plugins/gmail/**` because
   * `AppleContactsSyncService` still built its own; 62.4 widens it to all of
   * `src/plugins/**`, which is the set that must stay empty.
   */
  it('no ConsentService construction anywhere under src/plugins', () => {
    const pluginsDir = join(SRC_DIR, 'plugins');
    const pluginFiles = findSourceFiles(pluginsDir);

    // Guard against a vacuous pass if the tree is ever moved or renamed.
    expect(pluginFiles.length).toBeGreaterThan(0);
    expect(pluginFiles.some((file) => file.includes('plugins/gmail'))).toBe(
      true
    );
    expect(
      pluginFiles.some((file) => file.includes('plugins/apple-contacts'))
    ).toBe(true);

    const violations = pluginFiles
      .filter((file) =>
        readFileSync(file, 'utf-8').includes('new ConsentService(')
      )
      .map((file) => relative(PROJECT_ROOT, file));

    expect(violations).toEqual([]);
  });

  /**
   * Story 62.4 AC7 (FR32) — granting or revoking consent never touches
   * `macContacts.writeBackEnabled`.
   *
   * The epic's own wording ("the grant is written / the key is not modified")
   * cannot fail: `ConsentService`'s constructor is `(db, entityService,
   * auditLogService?)` — it holds no settings port at all, so no consent write
   * CAN reach that key. Asserting it against a settings mock nothing writes is
   * a tautology. These two checks can fail instead.
   *
   * They were split because `consent-backfill.ts` used to READ the key to
   * decide whether to grandfather, so (b) only forbade writes. Since DW-164
   * (epic FR32b) the toggle is no longer activation evidence and the backfill
   * must not even read it, so (b) is now full containment as well.
   */
  describe('Story 62.4 AC7 — consent writes never touch macContacts.writeBackEnabled', () => {
    const WRITE_BACK_KEY = 'macContacts.writeBackEnabled';

    it('(a) containment: the consent-writing modules never name the key', () => {
      const consentWriters = [
        ...findSourceFiles(join(SRC_DIR, 'services/kg/privacy')),
        join(SRC_DIR, 'electron/handlers/migrated/privacyHandlers.ts'),
        join(SRC_DIR, 'renderer/src/hooks/useConsent.ts'),
        join(SRC_DIR, 'renderer/src/hooks/privacy/useConsentGatedConnect.ts'),
        join(SRC_DIR, 'renderer/src/hooks/privacy/pendingConsentGrant.ts'),
        join(
          SRC_DIR,
          'renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx'
        ),
      ];

      // Guard against a vacuous pass if any of these is renamed away.
      expect(consentWriters.length).toBeGreaterThan(5);

      const violations = consentWriters
        .filter((file) => readFileSync(file, 'utf-8').includes(WRITE_BACK_KEY))
        .map((file) => relative(PROJECT_ROOT, file));

      expect(violations).toEqual([]);
    });

    it('(b) DW-164: the backfill neither reads nor writes the toggle', () => {
      const backfillFiles = findSourceFiles(
        join(SRC_DIR, 'electron/initialization')
      ).filter((file) => /consent-backfill.*\.ts$/.test(file));

      // Guard against a vacuous pass: the backfill module itself is swept.
      expect(backfillFiles.map((file) => relative(SRC_DIR, file))).toContain(
        join('electron', 'initialization', 'consent-backfill.ts')
      );

      // The literal key, but also an imported or local constant holding it
      // (`APPLE_WRITE_BACK_ENABLED_SETTING_KEY`, a `MAC_WRITE_BACK_SETTING`).
      const TOGGLE_REFERENCE =
        /writeBackEnabled|WRITE_BACK_ENABLED|WRITE_BACK_SETTING|AppleRemoteWriteGate/;
      const violations = backfillFiles
        .filter((file) => TOGGLE_REFERENCE.test(readFileSync(file, 'utf-8')))
        .map((file) => relative(PROJECT_ROOT, file));

      expect(violations).toEqual([]);
    });
  });

  /**
   * Story 70.2 (AD-22) — the agent service pack has one builder and one
   * caller: the dispatcher installer. A second call site would be a second
   * composition of what agent tools receive.
   */
  it('buildAgentSurfaceServices( is only called from the dispatcher installer', () => {
    const DEFINITION =
      'src/core/composition/agentSurface/buildAgentSurfaceServices.ts';
    const INSTALLER =
      'src/electron/main/agentDispatcher/installAgentDispatcher.ts';
    const callers = allSourceFiles
      .filter((file) =>
        readFileSync(file, 'utf-8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, '')
          .replace(/export async function buildAgentSurfaceServices\(/, '')
          .includes('buildAgentSurfaceServices(')
      )
      .map((file) => relative(PROJECT_ROOT, file));

    expect(allSourceFiles.map((f) => relative(PROJECT_ROOT, f))).toContain(
      DEFINITION
    );
    expect(callers).toEqual([INSTALLER]);
  });

  it('no direct MainDatabaseService construction in handlers', () => {
    const handlerDir = join(SRC_DIR, 'electron/handlers');
    let handlerFiles: string[] = [];
    try {
      handlerFiles = findSourceFiles(handlerDir);
    } catch {
      // If the directory doesn't exist, no violations possible
      return;
    }
    const violations: string[] = [];

    for (const file of handlerFiles) {
      const content = readFileSync(file, 'utf-8');
      if (content.includes('new MainDatabaseService(')) {
        violations.push(relative(PROJECT_ROOT, file));
      }
    }

    expect(violations).toEqual([]);
  });
});
