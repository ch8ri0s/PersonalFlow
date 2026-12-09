// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC contract sweep: renderer client → real preload → real main handler.
 *
 * Every case drives the real renderer-facing function and checks the payload
 * the real preload hands to `ipcRenderer.invoke` against the registered
 * handler's real Zod schema (see ./contract.ts for the five checks). Known,
 * unfixed mismatches stay as `it.fails` with their reproduction. The
 * coverage guard at the bottom fails when a registered channel, an exposed
 * preload function or a renderer call site has no case and no allowlist
 * entry, so a new channel cannot skip the contract.
 *
 * Born from PR #1169: unit tests on both sides of the merge bridge passed
 * with hand-written payloads while every two-record merge was broken.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.mock('electron', async () => import('./electronMock'));
vi.mock('../../../../src/utils/userSessionManager', () => ({
  userSessionManager: {
    getCurrentUserId: vi.fn(() => 'user-1'),
    initializeCurrentUser: vi.fn(),
  },
}));
vi.mock('../../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

// The renderer-site scan reads the real source tree.
vi.unmock('fs');

import { writeFileSync } from 'fs';
import {
  bootMain,
  bootRenderer,
  instrumentPreload,
  listPreloadFunctions,
  shutdownMain,
  type MainBoot,
} from './harness';
import { runCase, type CaseOutcome, type ContractCase } from './contract';
import { allCases } from './cases';
import { scanRendererSites } from './rendererSites';
import {
  CHANNEL_ALLOWLIST,
  PRELOAD_ALLOWLIST,
  SITE_ALLOWLIST,
} from './allowlist';

const cases: ContractCase[] = allCases();
let boot: MainBoot;
/** Channels registered with the AD-31 hidden-sources list active. */
let productionChannels: Set<string>;
let preloadFunctions: string[];
const preloadCalls = new Set<string>();
const outcomes = new Map<ContractCase, CaseOutcome>();

/** Generic bridge entries, exercised by every typed client, not cases. */
const BRIDGE_FUNCTIONS = new Set([
  'invoke',
  'query',
  'on',
  'off',
  'removeAllListeners',
]);

beforeAll(async () => {
  const kg = await bootRenderer();
  preloadFunctions = listPreloadFunctions(kg);
  instrumentPreload(kg, preloadCalls);
  const production = await bootMain(true);
  productionChannels = new Set(production.channels.keys());
  await shutdownMain(production);
  boot = await bootMain(false);
});

afterAll(async () => {
  if (boot) await shutdownMain(boot);
});

const title = (c: ContractCase) =>
  `${c.channel}${c.label ? ` (${c.label})` : ''} ← ${c.site}`;

describe('IPC contract — renderer → preload → main', () => {
  for (const kase of cases) {
    const body = async () => {
      const outcome = await runCase(kase, boot.channels, boot.services);
      outcomes.set(kase, outcome);
      if (kase.knownMismatch) {
        // Pinned: once the documented problem is gone (fixed, or the case
        // broke for another reason) the body passes and it.fails reports it.
        if (!outcome.problems.some((p) => p.includes(kase.reproduces!))) return;
      }
      expect(outcome.problems, JSON.stringify(outcome.payload)).toEqual([]);
    };
    if (kase.knownMismatch) {
      it.fails(`${title(kase)} — KNOWN MISMATCH: ${kase.knownMismatch}`, body);
    } else {
      it(title(kase), body);
    }
  }
});

/** Entries naming something that no longer exists. */
function stale(allow: Record<string, string>, live: Set<string>): string[] {
  return Object.keys(allow).filter((key) => !live.has(key));
}

// Runs after the cases above (vitest runs a file's tests in order), so the
// instrumented preload has recorded every function the cases reached.
describe('IPC contract — coverage guard', () => {
  it('every known mismatch names the problem that reproduces it', () => {
    const unpinned = cases
      .filter((c) => c.knownMismatch && !c.reproduces)
      .map((c) => title(c));
    expect(unpinned).toEqual([]);
  });

  it('every registered channel has a contract case or an allowlist reason', () => {
    const covered = new Set(cases.map((c) => c.channel));
    const live = new Set(boot.channels.keys());
    const missing = [...live]
      .filter((ch) => !covered.has(ch) && !CHANNEL_ALLOWLIST[ch])
      .sort();
    expect(
      missing,
      'add a case in ./cases or an entry in ./allowlist.ts'
    ).toEqual([]);
    expect(stale(CHANNEL_ALLOWLIST, live), 'stale CHANNEL_ALLOWLIST').toEqual(
      []
    );
    const redundant = Object.keys(CHANNEL_ALLOWLIST).filter((ch) =>
      covered.has(ch)
    );
    expect(
      redundant,
      'allowlisted but covered by a case: drop the entry'
    ).toEqual([]);
  });

  it('every case names a channel main registers (or is a known mismatch)', () => {
    const unregistered = cases
      .filter((c) => !c.knownMismatch && !boot.channels.has(c.channel))
      .map((c) => c.channel);
    expect(unregistered).toEqual([]);
  });

  it('every exposed window.kg function runs in some case or has a reason', () => {
    const live = new Set(preloadFunctions);
    const missing = preloadFunctions
      .filter(
        (fn) =>
          !BRIDGE_FUNCTIONS.has(fn) &&
          !preloadCalls.has(fn) &&
          !PRELOAD_ALLOWLIST[fn]
      )
      .sort();
    expect(missing, 'add a case or a PRELOAD_ALLOWLIST entry').toEqual([]);
    expect(stale(PRELOAD_ALLOWLIST, live), 'stale PRELOAD_ALLOWLIST').toEqual(
      []
    );
    const redundantFns = Object.keys(PRELOAD_ALLOWLIST).filter((fn) =>
      preloadCalls.has(fn)
    );
    expect(
      redundantFns,
      'allowlisted but exercised by a case: drop the entry'
    ).toEqual([]);
  });

  it('every renderer IPC call site has a contract case or a reason', () => {
    const sites = scanRendererSites();
    const covered = new Set(
      cases.flatMap((c) => [c.site, ...(c.alsoSites ?? [])])
    );
    const missing = [...sites.keys()]
      .filter((s) => !covered.has(s) && !SITE_ALLOWLIST[s])
      .sort()
      .map((s) => `${s}  (${sites.get(s)!.files[0]})`);
    expect(missing, 'add a case or a SITE_ALLOWLIST entry').toEqual([]);
    expect(
      stale(SITE_ALLOWLIST, new Set(sites.keys())),
      'stale SITE_ALLOWLIST'
    ).toEqual([]);
  });

  it('every case site is a real renderer call site', () => {
    const sites = scanRendererSites();
    const phantom = cases
      .flatMap((c) =>
        [c.site, ...(c.alsoSites ?? [])].map((s) => [c, s] as const)
      )
      .filter(([, s]) => !sites.has(s))
      .map(([c, s]) => `${c.channel} ← ${s}`);
    expect(phantom).toEqual([]);
  });

  it('every window.kg site a case claims was really driven through that function', () => {
    // A `kg.ns.fn` site (own or alsoSites) is only covered if the case run
    // reached window.kg.ns.fn — not a sibling client that invokes the same
    // channel through kg.invoke.
    const unproven = cases
      .flatMap((c) => [c.site, ...(c.alsoSites ?? [])])
      .filter((s) => s.startsWith('kg.') && !s.startsWith('kg.invoke:'))
      .map((s) => s.slice('kg.'.length))
      .filter((fn) => !preloadCalls.has(fn));
    expect(unproven).toEqual([]);
  });

  // `IPC_CONTRACT_INVENTORY=<file> npx vitest run <this file>` writes the
  // channel inventory used in the PR description.
  it.runIf(Boolean(process.env.IPC_CONTRACT_INVENTORY))(
    'writes the inventory',
    () => {
      const byChannel = new Map<string, ContractCase[]>();
      for (const c of cases) {
        byChannel.set(c.channel, [...(byChannel.get(c.channel) ?? []), c]);
      }
      const rows = [...boot.channels.values()]
        .sort((a, b) => a.channel.localeCompare(b.channel))
        .map((r) => {
          const own = byChannel.get(r.channel) ?? [];
          const status = own.some((c) => c.knownMismatch)
            ? 'MISMATCH'
            : own.length
              ? 'covered'
              : CHANNEL_ALLOWLIST[r.channel]
                ? 'allowlisted'
                : 'UNCOVERED';
          return {
            channel: r.channel,
            origin: r.origin,
            production: productionChannels.has(r.channel),
            schema: Boolean(r.schema),
            status,
            sites: own.map((c) => c.site),
            reason:
              own.find((c) => c.knownMismatch)?.knownMismatch ??
              CHANNEL_ALLOWLIST[r.channel] ??
              '',
          };
        });
      const unregisteredCases = cases
        .filter((c) => !boot.channels.has(c.channel))
        .map((c) => ({
          channel: c.channel,
          site: c.site,
          reason: c.knownMismatch,
        }));
      writeFileSync(
        process.env.IPC_CONTRACT_INVENTORY!,
        JSON.stringify(
          {
            rows,
            unregisteredCases,
            uncoveredPreload: preloadFunctions.filter(
              (fn) => !BRIDGE_FUNCTIONS.has(fn) && !preloadCalls.has(fn)
            ),
            uncoveredSites: [...scanRendererSites().values()].filter(
              (s) =>
                !cases.some(
                  (c) => c.site === s.site || c.alsoSites?.includes(s.site)
                )
            ),
            preloadAllowlist: PRELOAD_ALLOWLIST,
            siteAllowlist: SITE_ALLOWLIST,
            outcomes: [...outcomes.entries()]
              .filter(([, o]) => o.problems.length)
              .map(([c, o]) => ({
                channel: c.channel,
                site: c.site,
                problems: o.problems,
              })),
          },
          null,
          2
        )
      );
    }
  );
});
