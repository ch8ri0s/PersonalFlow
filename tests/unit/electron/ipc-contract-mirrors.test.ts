// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC mirror gate (issue #745).
 *
 * PersonalFLOW keeps the same channel name in three places that must agree —
 * the renderer contract, the main-process handler registry, and the preload
 * allowlist. Nothing throws when they drift: `createIPCClient` turns a call to
 * an unregistered channel into `{ success: false, code: 'IPC_ERROR' }`, so the
 * feature degrades silently rather than failing loudly.
 *
 * That single root cause produced five separate findings in the 2026-08-09
 * feature-alignment audit (#736, #743, #745, #747, #750). This gate exists so
 * the class cannot recur.
 *
 * It is a RATCHET against `ipc-mirror-baseline.json`, because 45 pre-existing
 * violations would make a hard-fail gate unsatisfiable — and an unsatisfiable
 * gate gets deleted. New drift fails; fixing old drift also fails until the
 * baseline is shrunk in the same change.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require_ = createRequire(import.meta.url);
const {
  compareToBaseline,
  extractDeclaredChannels,
  extractRegisteredChannels,
  findUnservedChannels,
  isTemplateMarker,
  normalizeChannel,
  // eslint-disable-next-line @typescript-eslint/no-var-requires
} = require_('../../../scripts/lib/ipc-mirrors.cjs');

describe('IPC contract mirrors', () => {
  it('extracts both mirrors (guards the extractor itself against silently matching nothing)', () => {
    const declared = extractDeclaredChannels();
    const registered = extractRegisteredChannels();

    // If a refactor changes the `Channel:` doc-comment convention or the
    // factory registration shape, extraction would quietly return an empty
    // map and every assertion below would pass vacuously. These floors make
    // that failure loud instead.
    expect(declared.size).toBeGreaterThan(50);
    expect(registered.size).toBeGreaterThan(200);

    // A channel known to be served end-to-end, as a positive control.
    expect(registered.has('relationship:getEngagementSuggestions')).toBe(true);
  });

  it('ignores templated channel markers, which name no single channel', () => {
    expect(isTemplateMarker('contact:quick:METHOD')).toBe(true);
    expect(isTemplateMarker('window.kg.navigation.${methodName}')).toBe(true);
    expect(isTemplateMarker('relationship:getEngagementSuggestions')).toBe(
      false
    );
    expect(normalizeChannel('kg:relation:promoteInferred.')).toBe(
      'kg:relation:promoteInferred'
    );
  });

  it('declares no NEW channel without a main-process handler', () => {
    const { added } = compareToBaseline();

    expect(
      added,
      added.length === 0
        ? ''
        : [
            '',
            'These channels are declared in the renderer IPC contract but no',
            'main-process handler serves them. Calling one returns',
            "{ success: false, code: 'IPC_ERROR' } — the feature fails silently.",
            '',
            ...added.map((c: string) => `  - ${c}`),
            '',
            'Fix: register a handler (see src/electron/CLAUDE.md, 5-step ritual),',
            'or delete the declaration from src/renderer/src/ipc/operations/.',
            '',
          ].join('\n')
    ).toEqual([]);
  });

  it('keeps the baseline honest — a fixed violation must be removed from it', () => {
    const { removed } = compareToBaseline();

    expect(
      removed,
      removed.length === 0
        ? ''
        : [
            '',
            'These channels are listed in ipc-mirror-baseline.json but are no',
            'longer violations. Delete them from the baseline in this change.',
            '',
            ...removed.map((c: string) => `  - ${c}`),
            '',
            'A baseline that keeps fixed entries silently absorbs new drift as',
            'old entries are resolved, which is how ratchets stop ratcheting.',
            '',
          ].join('\n')
    ).toEqual([]);
  });

  it('keeps every baseline attribution pointing at a remaining entry', () => {
    // A `prefix:*` or exact attribution whose channels were all fixed is an
    // orphan: it explains nothing and survives the ratchet unnoticed (the
    // `tag:*` note outlived its 12 channels after Lot Q; DW-343).
    const baseline = require_('../../../ipc-mirror-baseline.json') as {
      attribution: Record<string, string>;
      unservedChannels: string[];
    };
    const orphans = Object.keys(baseline.attribution).filter((key) =>
      key.endsWith(':*')
        ? !baseline.unservedChannels.some((c) => c.startsWith(key.slice(0, -1)))
        : !baseline.unservedChannels.includes(key)
    );
    expect(orphans).toEqual([]);
  });

  it('has no phantom relationship:* declarations (the #745 regression case)', () => {
    const declared = extractDeclaredChannels();
    const unserved = new Set(
      findUnservedChannels().map((v: { channel: string }) => v.channel)
    );

    for (const channel of declared.keys()) {
      if (channel.startsWith('relationship:')) {
        expect(unserved.has(channel)).toBe(false);
      }
    }
  });
});
