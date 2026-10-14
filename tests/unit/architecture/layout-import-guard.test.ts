// SPDX-License-Identifier: EUPL-1.2
/**
 * Architecture: layout/ import direction (Story 86.3, AD-103).
 *
 * `eslint.config.js` bans `pages/`, `graph-mode/`, `components/` and
 * `stores/` from importing the renderer's `layout/`. Flat config replaces —
 * not merges — `no-restricted-imports` for the files a later block matches,
 * so a later block setting the rule would silently drop the ban (or the
 * src/** patterns it re-includes). This test lints a probe import as an
 * existing file in each banned directory and asserts both still fire.
 */
import { describe, it, expect } from 'vitest';
import { ESLint } from 'eslint';

const LAYOUT_BAN_MESSAGE = 'must not import layout/';
const NODE_PROTOCOL_MESSAGE = 'Use the node: protocol';

/** An existing file per banned directory, with its relative path to layout/. */
const PROBES = [
  { filePath: 'src/renderer/src/pages/NotFound.tsx', relative: '../layout' },
  {
    filePath: 'src/renderer/src/graph-mode/GraphModeCanvas.tsx',
    relative: '../layout/AppShell',
  },
  {
    filePath: 'src/renderer/src/components/LoadingSpinner.tsx',
    relative: '../layout/AppShell',
  },
  {
    filePath: 'src/renderer/src/stores/ui/navRailSlice.ts',
    relative: '../../layout/railRegistry',
  },
];

describe('Architecture: layout/ import guard (ESLint)', () => {
  // ESLint cold-start (config resolution, plugin loading, the typed-lint
  // program) can exceed the default 5s timeout on CI runners.
  it.each(PROBES)(
    'blocks relative and aliased layout/ imports from $filePath, and keeps the node: rule',
    { timeout: 120_000 },
    async ({ filePath, relative }) => {
      const eslint = new ESLint();
      const code = [
        `import * as relativeLayout from '${relative}';`,
        `import * as aliasedLayout from '@renderer/layout/AppShell';`,
        `import * as nodePath from 'path';`,
        `export const probe = [relativeLayout, aliasedLayout, nodePath];`,
        '',
      ].join('\n');

      const [result] = await eslint.lintText(code, { filePath });

      const restricted = result!.messages.filter(
        (m) => m.ruleId === 'no-restricted-imports'
      );
      const layoutBans = restricted.filter((m) =>
        m.message.includes(LAYOUT_BAN_MESSAGE)
      );
      expect(layoutBans.map((m) => m.line)).toEqual([1, 2]);
      expect(layoutBans[0]!.message).toContain('AD-103');

      const nodeProtocol = restricted.filter((m) =>
        m.message.includes(NODE_PROTOCOL_MESSAGE)
      );
      expect(nodeProtocol.map((m) => m.line)).toEqual([3]);
    }
  );
});
