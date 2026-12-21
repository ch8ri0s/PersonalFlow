// SPDX-License-Identifier: EUPL-1.2
/**
 * Architecture: graph hooks never travel through the hooks barrels
 * (Story 86.8, AR1).
 *
 * `eslint.config.js` bans importing `useGraphSeed` / `useGraphNavigation`
 * through `hooks/index.ts` or `hooks/domain/index.ts` — the entry in
 * `SRC_RESTRICTED_IMPORT_PATTERNS`, so every block that sets
 * `no-restricted-imports` for a src/ subset keeps it (flat config replaces,
 * not merges, the rule). This test lints probe imports as existing files
 * under each such block and asserts: barrel imports (relative and aliased)
 * are banned, module-path imports and type-only `EntityNodeData` barrel
 * imports pass, and the barrels themselves still lint clean.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

const BARREL_BAN_MESSAGE = 'never through the hooks/ or hooks/domain/ barrel';
const NODE_PROTOCOL_MESSAGE = 'Use the node: protocol';

// ESLint cold-start (config resolution, plugin loading, the typed-lint
// program) can exceed the default 5s timeout on CI runners.
const ESLINT_TIMEOUT = { timeout: 120_000 };

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint();
});

async function restrictedImports(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.filter((m) => m.ruleId === 'no-restricted-imports');
}

const bannedLines = (messages: Awaited<ReturnType<typeof restrictedImports>>) =>
  messages
    .filter((m) => m.message.includes(BARREL_BAN_MESSAGE))
    .map((m) => m.line);

/**
 * An existing file per `no-restricted-imports` block that covers renderer
 * code, with its relative path to `src/renderer/src/`.
 */
const PROBES = [
  // src/renderer/src/*.{ts,tsx} block — the only place a bare `./hooks` is
  // the renderer barrel
  { filePath: 'src/renderer/src/App.tsx', toRoot: './' },
  // Story 86.3 layout-direction block (spreads the shared patterns)
  { filePath: 'src/renderer/src/pages/NotFound.tsx', toRoot: '../' },
  { filePath: 'src/renderer/src/stores/ui/navRailSlice.ts', toRoot: '../../' },
  // `src/**` block
  { filePath: 'src/renderer/src/hooks/app/useTheme.ts', toRoot: '../../' },
  // Where today's type-only EntityNodeData barrel import lives
  {
    filePath:
      'src/renderer/src/components/RelationshipGraph/EntityContextMenu.tsx',
    toRoot: '../../',
  },
];

describe('Architecture: graph hooks barrel guard (ESLint)', () => {
  it.each(PROBES)(
    'bans barrel imports of the graph hooks from $filePath, allows module paths and type-only barrel imports',
    ESLINT_TIMEOUT,
    async ({ filePath, toRoot }) => {
      const code = [
        /* 1 */ `import { useGraphSeed } from '${toRoot}hooks/domain';`,
        /* 2 */ `import { useGraphNavigation } from '${toRoot}hooks';`,
        /* 3 */ `import { useGraphSeed as aliasSeed } from '@renderer/hooks/domain/index';`,
        /* 4 */ `import { useGraphNavigation as aliasNav } from '@/renderer/src/hooks';`,
        /* 5 */ `export { useGraphSeed as reexportedSeed } from '${toRoot}hooks/domain';`,
        /* 6 */ `import { useGraphNavigation as slashNav } from '${toRoot}hooks/';`,
        /* 7 */ `import { useGraphSeed as seedHook } from '${toRoot}hooks/domain/useGraphSeed';`,
        /* 8 */ `import { useGraphNavigation as navHook } from '@renderer/hooks/domain/useGraphNavigation';`,
        /* 9 */ `import type { EntityNodeData } from '${toRoot}hooks/domain';`,
        /* 10 */ `import type { EntityNodeData as BarrelNode } from '${toRoot}hooks';`,
        /* 11 */ `import * as nodePath from 'path';`,
        `export type ProbeNodes = [EntityNodeData, BarrelNode];`,
        `export const probe = [useGraphSeed, useGraphNavigation, aliasSeed, aliasNav, slashNav, seedHook, navHook, nodePath];`,
        '',
      ].join('\n');

      const messages = await restrictedImports(code, filePath);

      expect(bannedLines(messages)).toEqual([1, 2, 3, 4, 5, 6]);
      expect(
        messages.find((m) => m.message.includes(BARREL_BAN_MESSAGE))!.message
      ).toContain('Story 86.8');
      // The shared patterns stay intact alongside the new entry.
      expect(
        messages
          .filter((m) => m.message.includes(NODE_PROTOCOL_MESSAGE))
          .map((m) => m.line)
      ).toEqual([11]);
    }
  );

  // Inside hooks/ the barrels are `.`, `..`, `./domain` and `../domain`.
  it.each([
    {
      filePath: 'src/renderer/src/hooks/app/useTheme.ts',
      banned: ['../domain', '..', '../domain/index', '../index', '../domain/'],
      allowed: '../domain/useGraphSeed',
      typeOnly: '../domain',
    },
    {
      filePath: 'src/renderer/src/hooks/domain/useGraphDeclutterDisclosure.ts',
      banned: ['.', './index', './', '..', '../'],
      allowed: './useGraphSeed',
      typeOnly: '.',
    },
    {
      filePath: 'src/renderer/src/hooks/useUnifiedData.ts',
      banned: ['./domain', '.', './domain/index', './index', './domain/'],
      allowed: './domain/useGraphSeed',
      typeOnly: './domain',
    },
  ])(
    'bans the inside-hooks/ barrel forms from $filePath',
    ESLINT_TIMEOUT,
    async ({ filePath, banned, allowed, typeOnly }) => {
      const code = [
        ...banned.map(
          (source, i) =>
            `import { ${i % 2 === 0 ? 'useGraphSeed' : 'useGraphNavigation'} as banned${i} } from '${source}';`
        ),
        `import { useGraphSeed as seedHook } from '${allowed}';`,
        `import type { EntityNodeData } from '${typeOnly}';`,
        `import * as nodePath from 'path';`,
        `export type ProbeNode = EntityNodeData;`,
        `export const probe = [${banned.map((_, i) => `banned${i}`).join(', ')}, seedHook, nodePath];`,
        '',
      ].join('\n');

      const messages = await restrictedImports(code, filePath);

      expect(bannedLines(messages)).toEqual(banned.map((_, i) => i + 1));
      expect(
        messages
          .filter((m) => m.message.includes(NODE_PROTOCOL_MESSAGE))
          .map((m) => m.line)
      ).toEqual([banned.length + 3]);
    }
  );

  it(
    "does not mistake a component's own hooks/ dir for the renderer barrel",
    ESLINT_TIMEOUT,
    async () => {
      // `./hooks` outside src/renderer/src/ names a sibling hooks/ dir, and
      // `export *` from a matched path would be rejected outright.
      const messages = await restrictedImports(
        [`export * from './hooks';`, ''].join('\n'),
        'src/renderer/src/components/ContactIntelligence/index.ts'
      );
      expect(bannedLines(messages)).toEqual([]);
    }
  );

  it(
    'leaves the barrels themselves (which keep re-exporting the hooks) lint-clean',
    ESLINT_TIMEOUT,
    async () => {
      const results = await eslint.lintFiles([
        'src/renderer/src/hooks/index.ts',
        'src/renderer/src/hooks/domain/index.ts',
      ]);

      for (const result of results) {
        const bans = result.messages.filter((m) =>
          m.message.includes(BARREL_BAN_MESSAGE)
        );
        expect(bans, result.filePath).toEqual([]);
      }
      expect(results).toHaveLength(2);
    }
  );
});
