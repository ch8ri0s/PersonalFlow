// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent surface boundary (Story 70.2, AD-22).
 *
 * - `src/mcp/**` and `src/electron/main/agentDispatcher/**` import nothing
 *   from `repositories`, `database` or `main/db`, apart from the shrink-only
 *   allowlist below (each entry with its exit story).
 * - The pack builder, the dispatcher and every agent tool file contain no
 *   `as any`.
 * - `AgentSurfaceServices` keys name no db, repository, intelligence,
 *   integration or csv member, and no raw read service (Story 72.5).
 *
 * Source scans read the real tree through CJS require because the shared
 * setup mocks `fs` (tests/setup/vitest.setup.base.ts).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require_ = createRequire(import.meta.url);
const { readdirSync, readFileSync, statSync } = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

/** Source without comments, so prose cannot satisfy or trip a scan. */
function code(file: string): string {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const rel = (file: string) => relative(REPO_ROOT, file);

/**
 * (file, imported module) pairs allowed to reach the data layer. May only
 * shrink. All exit with 70.8, which retires the headless database path.
 */
const DATA_LAYER_ALLOWLIST: ReadonlyArray<[string, string, string]> = [
  ['src/mcp/consent.ts', '../database/dbWriterLock', '70.8'],
  [
    'src/mcp/headlessInit.ts',
    '../repositories/AggregationRuleRepository',
    '70.8',
  ],
  ['src/mcp/headlessInit.ts', '../repositories/AISuggestionRepository', '70.8'],
  [
    'src/mcp/headlessInit.ts',
    '../repositories/ContactSourceRecordRepository',
    '70.8',
  ],
  ['src/mcp/types.ts', '../main/db/MainDatabaseService', '70.8'],
  ['src/mcp/types.ts', '../repositories/AISuggestionRepository', '70.8'],
  ['src/mcp/types.ts', '../repositories/RepositoryManager', '70.8'],
];

const DATA_LAYER = /(^|\/)(repositories|database|main\/db)(\/|$)/;

const SCANNED = [
  ...walk(join(REPO_ROOT, 'src/mcp')),
  ...walk(join(REPO_ROOT, 'src/electron/main/agentDispatcher')),
];

function importsOf(source: string): string[] {
  const specs = [
    ...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g),
    ...source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...source.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
  ];
  return specs.map((m) => m[1]);
}

describe('agent surface boundary', () => {
  it('scans a real tree (guard against a vacuous pass)', () => {
    expect(SCANNED.some((f) => f.endsWith('src/mcp/headlessInit.ts'))).toBe(
      true
    );
    expect(
      SCANNED.some((f) => f.endsWith('agentDispatcher/agentDispatcher.ts'))
    ).toBe(true);
  });

  it('reaches repositories, database or main/db only through the allowlist', () => {
    const found: Array<[string, string]> = [];
    for (const file of SCANNED) {
      for (const spec of importsOf(code(file))) {
        if (spec.startsWith('.') && DATA_LAYER.test(spec)) {
          found.push([rel(file), spec]);
        }
      }
    }
    expect(found.sort()).toEqual(
      DATA_LAYER_ALLOWLIST.map(([file, spec]) => [file, spec]).sort()
    );
  });

  it('has no `as any` in the pack builder, the dispatcher or any agent tool', () => {
    const files = [
      join(
        REPO_ROOT,
        'src/core/composition/agentSurface/buildAgentSurfaceServices.ts'
      ),
      ...walk(join(REPO_ROOT, 'src/electron/main/agentDispatcher')),
      ...walk(join(REPO_ROOT, 'src/mcp/plugins')).filter((f) =>
        f.includes('/tools/')
      ),
    ];
    expect(files.length).toBeGreaterThan(18);
    const offenders = files.filter((f) => /\bas\s+any\b/.test(code(f)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('keeps AgentSurfaceServices to service members', () => {
    const source = code(join(REPO_ROOT, 'src/mcp/catalog/types.ts'));
    const body =
      /export interface AgentSurfaceServices\s*\{([\s\S]*?)\n\}/.exec(
        source
      )?.[1];
    expect(body, 'AgentSurfaceServices not found').toBeDefined();
    const keys = [...body!.matchAll(/^\s*(\w+)\??\s*:/gm)].map((m) => m[1]);
    // Story 72.5: every read is an `agentReadService` method; the raw read
    // services live inside it and are no longer pack members.
    expect(keys.length).toBeGreaterThanOrEqual(6);
    expect(keys).toContain('agentReadService');
    expect(keys).toContain('tagNormalizationService');
    for (const raw of [
      'entityService',
      'searchService',
      'noteFileService',
      'duplicateDetectionService',
      'crmSummaryService',
      'insightsService',
    ]) {
      expect(keys).not.toContain(raw);
    }
    const forbidden = keys.filter((key) =>
      /^db$|database|repositor|intelligence|integration|csv/i.test(key)
    );
    expect(forbidden).toEqual([]);
  });
});
