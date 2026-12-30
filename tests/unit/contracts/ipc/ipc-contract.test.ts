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

import { readdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { join, relative } from 'path';
import {
  bootMain,
  PRODUCTION_HIDDEN_SOURCES,
  bootRenderer,
  instrumentPreload,
  listPreloadFunctions,
  shutdownMain,
  type MainBoot,
} from './harness';
import { createBuiltinPlugins } from '../../../../src/electron/initialization/builtinPlugins';
import type { Plugin, PluginContext } from '../../../../src/plugins/core/types';
import { runCase, type CaseOutcome, type ContractCase } from './contract';
import { allCases } from './cases';
import { scanRendererSites } from './rendererSites';
import { declaredClientChannels } from './clientChannels';
import { shell } from './electronMock';
import { systemClient } from '../../../../src/renderer/src/ipc/clients';
import {
  CHANNEL_ALLOWLIST,
  DECLARED_CLIENT_ALLOWLIST,
  HIDDEN_SOURCE_CHANNELS,
  PRELOAD_ALLOWLIST,
  SITE_ALLOWLIST,
} from './allowlist';

const cases: ContractCase[] = allCases();
let boot: MainBoot;
/** Channels registered with the AD-31 hidden-sources list active. */
let productionChannels: Set<string>;
/**
 * Channel → the one AD-31 hidden source whose list entry keeps it out of
 * production: it appears when production boots with only that source
 * unhidden. Computed, never hand-written.
 */
const hiddenGate = new Map<string, string>();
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
  const production = await bootMain(PRODUCTION_HIDDEN_SOURCES);
  productionChannels = new Set(production.channels.keys());
  await shutdownMain(production);
  for (const source of PRODUCTION_HIDDEN_SOURCES) {
    const one = await bootMain(
      PRODUCTION_HIDDEN_SOURCES.filter((s) => s !== source)
    );
    for (const channel of one.channels.keys()) {
      if (productionChannels.has(channel)) continue;
      hiddenGate.set(
        channel,
        hiddenGate.has(channel)
          ? `${hiddenGate.get(channel)}|${source}`
          : source
      );
    }
    await shutdownMain(one);
  }
  boot = await bootMain([]);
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

describe('IPC contract — external URL allowlist (system:openExternal)', () => {
  // The positive cases above prove allowed hosts reach shell.openExternal;
  // these pin that the same real path still refuses other hosts.
  it.each([
    'https://www.personalflow.ai/download/mac',
    'https://personalflow.app/',
  ])('opens %s', async (url) => {
    shell.openExternal.mockClear();
    const result = await systemClient.openExternal({ url });
    expect(result.success).toBe(true);
    expect(shell.openExternal).toHaveBeenCalledWith(url);
  });

  it.each([
    'https://example.com/download/mac',
    'https://www.personalflow.ai.evil.com/download/mac',
    // DW-1282: the shared policy refuses credentials even on an allowed host.
    'https://evil@www.personalflow.ai/download/mac',
  ])('refuses %s without opening it', async (url) => {
    shell.openExternal.mockClear();
    const result = await systemClient.openExternal({ url });
    expect(result).toMatchObject({
      success: false,
      code: 'VALIDATION_ERROR',
    });
    expect(shell.openExternal).not.toHaveBeenCalled();
  });
});

/** Registered channels with neither a case nor an allowlist reason. */
function uncoveredChannels(live: Iterable<string>): string[] {
  const covered = new Set(cases.map((c) => c.channel));
  return [...live]
    .filter((ch) => !covered.has(ch) && !CHANNEL_ALLOWLIST[ch])
    .sort();
}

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
    const missing = uncoveredChannels(live);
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

  it('every case targets a channel production registers, or a declared hidden source', () => {
    // A case proves its channel in the all-families boot. That alone would
    // accept a channel production never registers, so each case channel
    // must also be in the production boot, unless an AD-31 hidden source
    // gates it — declared in HIDDEN_SOURCE_CHANNELS and matching the gate
    // recomputed above.
    const problems: string[] = [];
    const caseChannels = new Set(
      cases.map((c) => c.channel).filter((ch) => boot.channels.has(ch))
    );
    for (const channel of [...caseChannels].sort()) {
      const declared = HIDDEN_SOURCE_CHANNELS[channel];
      const gate = hiddenGate.get(channel);
      if (productionChannels.has(channel)) {
        if (declared) {
          problems.push(
            `${channel}: registered in production, drop its HIDDEN_SOURCE_CHANNELS entry`
          );
        }
      } else if (!gate) {
        problems.push(
          `${channel}: not registered in production, and no single hidden source brings it back`
        );
      } else if (declared !== gate) {
        problems.push(
          `${channel}: not registered in production (gated by '${gate}'), declared ${declared ? `'${declared}'` : 'nowhere'}`
        );
      }
    }
    for (const channel of Object.keys(HIDDEN_SOURCE_CHANNELS)) {
      if (!caseChannels.has(channel)) {
        problems.push(
          `${channel}: HIDDEN_SOURCE_CHANNELS entry with no case on a registered channel`
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it('every case names a channel main registers (or is a known mismatch)', () => {
    const unregistered = cases
      .filter((c) => !c.knownMismatch && !boot.channels.has(c.channel))
      .map((c) => c.channel);
    expect(unregistered).toEqual([]);
  });

  it('every typed client method names a channel main registers, or has a reason', () => {
    // A client the renderer never calls makes no site, so the site checks
    // below cannot see it; read the declared methods instead (PR #1214
    // deleted contact:batch:create and left contactBatchClient pointing at it).
    const dead = declaredClientChannels().filter(
      (d) => !boot.channels.has(d.channel)
    );
    const unexplained = dead
      .filter(
        (d) => !SITE_ALLOWLIST[d.site] && !DECLARED_CLIENT_ALLOWLIST[d.site]
      )
      .map((d) => `${d.site} → ${d.channel}`)
      .sort();
    expect(
      unexplained,
      'delete the dead client method, register its channel, or add a DECLARED_CLIENT_ALLOWLIST entry'
    ).toEqual([]);
    expect(
      stale(DECLARED_CLIENT_ALLOWLIST, new Set(dead.map((d) => d.site))),
      'stale DECLARED_CLIENT_ALLOWLIST (method gone or channel now registered)'
    ).toEqual([]);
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
            hiddenGate: hiddenGate.get(r.channel) ?? null,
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

const SRC = join(__dirname, '../../../../src');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

// Runs last: it reboots main with an extra plugin, then restores the boot.
describe('IPC contract — plugin census follows the app', () => {
  it('loads exactly the plugins the app ships (createBuiltinPlugins)', () => {
    const shipped = createBuiltinPlugins()
      .map((p) => p.name)
      .sort();
    const loaded = boot.plugins
      .listPlugins()
      .map((p) => p.name)
      .sort();
    expect(shipped.length).toBeGreaterThan(0);
    expect(loaded).toEqual(shipped);
  });

  it('no code outside builtinPlugins.ts constructs a shipped Plugin class', () => {
    // A plugin registered by the composition root without going through
    // createBuiltinPlugins() would escape this census.
    const files = sourceFiles(SRC);
    const pluginClasses = files.flatMap((f) =>
      [
        ...readFileSync(f, 'utf8').matchAll(
          /class\s+(\w+)(?:\s+extends\s+[\w.]+)?\s+implements\s+[^{]*\bPlugin\b/g
        ),
      ].map((m) => m[1])
    );
    expect(pluginClasses.length).toBeGreaterThan(0);
    const outside = files
      .filter((f) => !f.endsWith(join('initialization', 'builtinPlugins.ts')))
      .flatMap((f) => {
        const text = readFileSync(f, 'utf8');
        return pluginClasses
          .filter((cls) => new RegExp(`new\\s+${cls}\\s*\\(`).test(text))
          .map((cls) => `${relative(SRC, f)}: new ${cls}(`);
      });
    expect(outside).toEqual([]);
  });

  it("a new plugin's channels surface as uncovered with no harness change", async () => {
    const extra: Plugin = {
      name: 'contract-probe',
      async onLoad(ctx: PluginContext) {
        ctx.ipcFactory.register({
          channel: 'contract-probe:ping',
          handler: async () => ({ success: true, data: null }),
        } as never);
      },
      async onUnload() {},
      async healthCheck() {
        return { ok: true };
      },
    };
    await shutdownMain(boot);
    try {
      const probe = await bootMain([], [extra]);
      try {
        expect(probe.channels.get('contract-probe:ping')?.origin).toBe(
          'plugin:contract-probe'
        );
        expect(uncoveredChannels(probe.channels.keys())).toEqual([
          'contract-probe:ping',
        ]);
      } finally {
        await shutdownMain(probe);
      }
    } finally {
      boot = await bootMain([]);
    }
  });
});
