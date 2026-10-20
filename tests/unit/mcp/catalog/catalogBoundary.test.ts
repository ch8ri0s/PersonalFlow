// SPDX-License-Identifier: EUPL-1.2
/**
 * Architecture pins for the agent surface (Story 69.3).
 *
 * 1. `src/mcp/catalog/**` imports only `zod` and `src/shared/agentSurface.ts`:
 *    the 70.5 stdio proxy bundles it, and a service, repository or tool-file
 *    import would drag the database into the proxy.
 * 2. No agent tool reaches the merge or delete services: no handler source
 *    names `deleteEntity`, `deleteRelation`, `EntityMergeService` or
 *    `mergeEntities`, and `AgentSurfaceServices` has no merge service.
 * 3. `legacyDataAccess` (D1) has exactly the four ledgered consumers.
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { AgentSurfaceServices } from '../../../../src/mcp/types';

// The shared setup mocks `fs` globally; CJS `require` reaches the real one.
const require_ = createRequire(import.meta.url);
const { readdirSync, readFileSync, statSync } = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const SRC = join(REPO_ROOT, 'src');
const CATALOG_DIR = join(SRC, 'mcp/catalog');
const AGENT_SURFACE = join(SRC, 'shared/agentSurface.ts');

function tsFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '__tests__') continue;
      tsFiles(full, found);
    } else if (/\.tsx?$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry)) {
      found.push(full);
    }
  }
  return found;
}

/** Module specifiers of every static and dynamic import / re-export. */
function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /\bfrom\s+['"]([^'"]+)['"]/g,
    /\bimport\s+['"]([^'"]+)['"]/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specs.push(match[1]);
  }
  return specs;
}

function rel(file: string): string {
  return relative(REPO_ROOT, file);
}

describe('catalog import boundary', () => {
  const files = tsFiles(CATALOG_DIR);

  it('scans the catalog directory', () => {
    expect(files.map(rel)).toEqual(
      expect.arrayContaining([
        'src/mcp/catalog/index.ts',
        'src/mcp/catalog/types.ts',
      ])
    );
  });

  it('imports only zod, the catalog itself and src/shared/agentSurface.ts', () => {
    const violations: string[] = [];
    for (const file of files) {
      for (const spec of importSpecifiers(readFileSync(file, 'utf8'))) {
        if (/^zod(\/v4)?$/.test(spec)) continue;
        if (!spec.startsWith('.')) {
          violations.push(`${rel(file)} → ${spec}`);
          continue;
        }
        const target = resolve(dirname(file), spec);
        const inCatalog = !relative(CATALOG_DIR, target).startsWith('..');
        const isAgentSurface =
          target === AGENT_SURFACE || `${target}.ts` === AGENT_SURFACE;
        if (!inCatalog && !isAgentSurface) {
          violations.push(`${rel(file)} → ${spec}`);
        }
      }
    }

    expect(
      violations,
      `src/mcp/catalog/** may import only zod and src/shared/agentSurface.ts (the stdio proxy bundles it): ${violations.join('; ')}`
    ).toEqual([]);
  });

  it('src/shared/agentSurface.ts imports nothing', () => {
    expect(importSpecifiers(readFileSync(AGENT_SURFACE, 'utf8'))).toEqual([]);
  });
});

describe('no agent tool reaches merge or delete services', () => {
  const FORBIDDEN =
    /\b(deleteEntity|deleteRelation|EntityMergeService|mergeEntities)\b/;
  const handlerSources = [
    ...tsFiles(join(SRC, 'mcp/plugins')).filter((f) => f.includes('/tools/')),
    join(SRC, 'mcp/toolHandlers.ts'),
    join(SRC, 'mcp/registerCatalog.ts'),
    join(SRC, 'mcp/contactRelations.ts'),
    join(SRC, 'mcp/utils.ts'),
  ];

  it('no handler or helper source names a merge or delete service', () => {
    expect(handlerSources.length).toBeGreaterThanOrEqual(18);
    const hits = handlerSources.filter((file) =>
      FORBIDDEN.test(readFileSync(file, 'utf8'))
    );

    expect(hits.map(rel)).toEqual([]);
  });

  it('AgentSurfaceServices carries no merge service, db, repository or transaction manager', () => {
    expectTypeOf<AgentSurfaceServices>().not.toHaveProperty(
      'entityMergeService'
    );
    expectTypeOf<AgentSurfaceServices>().not.toHaveProperty('db');
    expectTypeOf<AgentSurfaceServices>().not.toHaveProperty(
      'repositoryManager'
    );
    expectTypeOf<AgentSurfaceServices>().not.toHaveProperty(
      'transactionManager'
    );
    expectTypeOf<AgentSurfaceServices>().not.toHaveProperty(
      'aiSuggestionRepository'
    );
  });
});

describe('legacyDataAccess consumers (D1, removed in 70.2)', () => {
  const ALLOWED = [
    // Definition and the headless adapter.
    'src/mcp/types.ts',
    'src/mcp/plugins/maintenance/tools/crmSummary.ts',
    'src/mcp/plugins/contacts/tools/updateContact.ts',
    'src/mcp/plugins/contacts/tools/recordInteraction.ts',
    'src/mcp/plugins/contacts/tools/proposeContact.ts',
  ];

  it('only the four ledgered tools use it', () => {
    const consumers = tsFiles(SRC)
      .filter((file) => /\blegacyDataAccess\b/.test(readFileSync(file, 'utf8')))
      .map(rel)
      .sort();

    expect(consumers).toEqual([...ALLOWED].sort());
  });
});
