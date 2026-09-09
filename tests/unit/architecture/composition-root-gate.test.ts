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
   * Story 62.3 AC10 (ADR-011) — the Gmail consent gate receives
   * `PluginContext.consentService`; neither it nor its wiring may construct
   * one. Scoped to `src/plugins/gmail/**` deliberately rather than added to
   * GUARDED_CONSTRUCTORS' global sweep, which would go red on arrival against
   * the pre-existing `AppleContactsSyncService.ts` violation this story does
   * not own.
   */
  it('no ConsentService construction anywhere under src/plugins/gmail', () => {
    const gmailDir = join(SRC_DIR, 'plugins/gmail');
    const gmailFiles = findSourceFiles(gmailDir);

    // Guard against a vacuous pass if the plugin is ever moved or renamed.
    expect(gmailFiles.length).toBeGreaterThan(0);

    const violations = gmailFiles
      .filter((file) =>
        readFileSync(file, 'utf-8').includes('new ConsentService(')
      )
      .map((file) => relative(PROJECT_ROOT, file));

    expect(violations).toEqual([]);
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
