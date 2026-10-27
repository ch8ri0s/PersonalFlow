// SPDX-License-Identifier: EUPL-1.2
/**
 * Architecture: one way out of Graph mode (Story 86.9, AD-116).
 *
 * `eslint.config.js` keeps router navigation out of the surfaces reachable in
 * Graph mode, which reach shell routes through the store's `navigateClassic`
 * instead:
 *
 * - The Graph-only surfaces — `graph-mode/`, `components/CommandPalette/`,
 *   `components/RelationshipGraph/` and `hooks/domain/useGraphNavigation.ts`
 *   — import none of `useNavigate`, `Link`, `NavLink`, `Navigate`,
 *   `useLinkClickHandler` (from `react-router-dom` or `react-router`), nor
 *   the wrapper hooks `useEntityNavigation` / `useContactNavigation` (by
 *   module path or through the hooks barrels).
 * - `components/sidebar/` bans `useNavigate` only: its Classic nav items are
 *   `<Link>`s.
 *
 * Flat config replaces — not merges — `no-restricted-imports` for the files
 * a later block matches, so these blocks must carry the bans their files
 * already had, and a later block must not drop them. This test lints probe
 * imports as an existing file in each place and asserts the bans fire, the
 * other router names stay allowed, and the src/** patterns plus the Story
 * 86.3 layout/ ban (or, for useGraphNavigation, the Story 86.8 inside-hooks/
 * barrel ban) still apply. A file outside those places keeps them all.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

const GRAPH_BAN_MESSAGE = 'Graph-only surfaces never navigate';
const USE_NAVIGATE_BAN_MESSAGE = 'never call useNavigate';
const LAYOUT_BAN_MESSAGE = 'must not import layout/';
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

type Messages = Awaited<ReturnType<typeof restrictedImports>>;

/** The distinct lines reported with a message containing `text`. */
const linesWith = (messages: Messages, text: string) => [
  ...new Set(
    messages.filter((m) => m.message.includes(text)).map((m) => m.line)
  ),
];

/** Lines 1-6 of every probe: the router imports. */
const ROUTER_PROBE = [
  /* 1 */ `import { useNavigate } from 'react-router-dom';`,
  /* 2 */ `import { useNavigate as routerNavigate } from 'react-router';`,
  /* 3 */ `import * as routerDom from 'react-router-dom';`,
  /* 4 */ `import { Link, NavLink } from 'react-router-dom';`,
  /* 5 */ `import { Navigate, useLinkClickHandler } from 'react-router';`,
  /* 6 */ `import { useLocation, useSearchParams } from 'react-router-dom';`,
];

/**
 * Lines 7-11 from outside hooks/: the navigation hooks by module path and
 * through the barrel, a barrel name that stays allowed, a node built-in.
 */
const hooksProbe = (toHooks: string) => [
  /* 7 */ `import { useEntityNavigation } from '${toHooks}/domain/useEntityNavigation';`,
  /* 8 */ `import { useContactNavigation } from '@renderer/hooks/domain/useContactNavigation';`,
  /* 9 */ `import { useContactNavigation as barrelNav } from '${toHooks}';`,
  /* 10 */ `import { useTranslation } from '${toHooks}';`,
  /* 11 */ `import * as nodePath from 'path';`,
];

/** Lines 12-13: relative and aliased layout/ imports. */
const layoutProbe = (toLayout: string) => [
  /* 12 */ `import * as relativeLayout from '${toLayout}';`,
  /* 13 */ `import * as aliasedLayout from '@renderer/layout/AppShell';`,
];

const PROBE_EXPORTS = [
  `export const probe = [useNavigate, routerNavigate, routerDom, Link, NavLink, Navigate, useLinkClickHandler, useLocation, useSearchParams, useEntityNavigation, useContactNavigation, barrelNav, useTranslation, nodePath];`,
  `export const layouts = [relativeLayout, aliasedLayout];`,
  '',
];

const surfaceProbe = (toHooks: string, toLayout: string) =>
  [
    ...ROUTER_PROBE,
    ...hooksProbe(toHooks),
    ...layoutProbe(toLayout),
    ...PROBE_EXPORTS,
  ].join('\n');

/** An existing file per Graph-only directory, with its paths to hooks/, layout/. */
const GRAPH_ONLY_PROBES = [
  {
    // The Graph rail content (Story 87.10): store actions only, no router.
    filePath: 'src/renderer/src/graph-mode/GraphRail.tsx',
    toHooks: '../hooks',
    toLayout: '../layout/railRegistry',
  },
  {
    filePath: 'src/renderer/src/graph-mode/overlays/NodeDetailOverlay.tsx',
    toHooks: '../../hooks',
    toLayout: '../../layout/AppShell',
  },
  {
    filePath:
      'src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts',
    toHooks: '../../hooks',
    toLayout: '../../layout',
  },
  {
    filePath:
      'src/renderer/src/components/RelationshipGraph/useGraphShellNavigation.ts',
    toHooks: '../../hooks',
    toLayout: '../../layout/AppShell',
  },
];

const SIDEBAR_PROBES = [
  {
    filePath: 'src/renderer/src/components/sidebar/RailFooter.tsx',
    toHooks: '../../hooks',
    toLayout: '../../layout/railRegistry',
  },
  {
    filePath: 'src/renderer/src/components/sidebar/SidebarFrame.tsx',
    toHooks: '../../hooks',
    toLayout: '../../layout',
  },
  {
    filePath: 'src/renderer/src/components/sidebar/RailGroups.tsx',
    toHooks: '../../hooks',
    toLayout: '../../layout/RailBoundary',
  },
];

describe('Architecture: router navigation out of Graph-reachable surfaces (ESLint)', () => {
  it.each(GRAPH_ONLY_PROBES)(
    'bans every router navigator and the navigation hooks in $filePath, and keeps the layout/ and src/** bans',
    ESLINT_TIMEOUT,
    async ({ filePath, toHooks, toLayout }) => {
      const messages = await restrictedImports(
        surfaceProbe(toHooks, toLayout),
        filePath
      );

      // Every navigator (and the namespace import that reaches them) and
      // every way to the navigation hooks; useLocation, useSearchParams and
      // the other barrel names stay allowed.
      expect(linesWith(messages, GRAPH_BAN_MESSAGE)).toEqual([
        1, 2, 3, 4, 5, 7, 8, 9,
      ]);
      expect(
        messages.find((m) => m.message.includes(GRAPH_BAN_MESSAGE))!.message
      ).toContain('AD-116');
      expect(messages.filter((m) => m.line === 6 || m.line === 10)).toEqual([]);
      expect(linesWith(messages, NODE_PROTOCOL_MESSAGE)).toEqual([11]);
      expect(linesWith(messages, LAYOUT_BAN_MESSAGE)).toEqual([12, 13]);
    }
  );

  it.each(SIDEBAR_PROBES)(
    'bans only useNavigate in $filePath — Link stays — and keeps the layout/ and src/** bans',
    ESLINT_TIMEOUT,
    async ({ filePath, toHooks, toLayout }) => {
      const messages = await restrictedImports(
        surfaceProbe(toHooks, toLayout),
        filePath
      );

      expect(linesWith(messages, USE_NAVIGATE_BAN_MESSAGE)).toEqual([1, 2, 3]);
      expect(
        messages.find((m) => m.message.includes(USE_NAVIGATE_BAN_MESSAGE))!
          .message
      ).toContain('AD-116');
      expect(linesWith(messages, GRAPH_BAN_MESSAGE)).toEqual([]);
      expect(messages.filter((m) => m.line >= 4 && m.line <= 10)).toEqual([]);
      expect(linesWith(messages, NODE_PROTOCOL_MESSAGE)).toEqual([11]);
      expect(linesWith(messages, LAYOUT_BAN_MESSAGE)).toEqual([12, 13]);
    }
  );

  it(
    'bans every router navigator and the navigation hooks in hooks/domain/useGraphNavigation.ts, and keeps the inside-hooks/ barrel and src/** bans',
    ESLINT_TIMEOUT,
    async () => {
      const code = [
        ...ROUTER_PROBE,
        /* 7 */ `import { useEntityNavigation } from './useEntityNavigation';`,
        /* 8 */ `import { useContactNavigation } from '.';`,
        /* 9 */ `import { useContactNavigation as parentNav } from '..';`,
        /* 10 */ `import { useGraphSeed } from '.';`,
        /* 11 */ `import { useGraphSeed as seedHook } from './useGraphSeed';`,
        /* 12 */ `import * as nodePath from 'path';`,
        `export const probe = [useNavigate, routerNavigate, routerDom, Link, NavLink, Navigate, useLinkClickHandler, useLocation, useSearchParams, useEntityNavigation, useContactNavigation, parentNav, useGraphSeed, seedHook, nodePath];`,
        '',
      ].join('\n');

      const messages = await restrictedImports(
        code,
        'src/renderer/src/hooks/domain/useGraphNavigation.ts'
      );

      expect(linesWith(messages, GRAPH_BAN_MESSAGE)).toEqual([
        1, 2, 3, 4, 5, 7, 8, 9,
      ]);
      expect(linesWith(messages, BARREL_BAN_MESSAGE)).toEqual([10]);
      expect(messages.filter((m) => m.line === 6 || m.line === 11)).toEqual([]);
      expect(linesWith(messages, NODE_PROTOCOL_MESSAGE)).toEqual([12]);
    }
  );

  it.each([
    // A Classic page, a hooks/domain/ sibling, a Classic component.
    {
      filePath: 'src/renderer/src/pages/NotFound.tsx',
      toDomain: '../hooks/domain',
    },
    {
      filePath: 'src/renderer/src/hooks/domain/useGraphSeed.ts',
      toDomain: '.',
    },
    {
      filePath: 'src/renderer/src/components/Dashboard/QuickAccessSection.tsx',
      toDomain: '../../hooks/domain',
    },
  ])(
    'leaves router navigation and the navigation hooks allowed outside those places ($filePath)',
    ESLINT_TIMEOUT,
    async ({ filePath, toDomain }) => {
      const code = [
        `import { useNavigate, Link } from 'react-router-dom';`,
        `import { useEntityNavigation } from '${toDomain}/useEntityNavigation';`,
        `import * as nodePath from 'path';`,
        `export const probe = [useNavigate, Link, useEntityNavigation, nodePath];`,
        '',
      ].join('\n');

      const messages = await restrictedImports(code, filePath);

      expect(linesWith(messages, USE_NAVIGATE_BAN_MESSAGE)).toEqual([]);
      expect(linesWith(messages, GRAPH_BAN_MESSAGE)).toEqual([]);
      expect(messages.filter((m) => m.line <= 2)).toEqual([]);
      expect(linesWith(messages, NODE_PROTOCOL_MESSAGE)).toEqual([3]);
    }
  );
});
