// SPDX-License-Identifier: EUPL-1.2
/**
 * graphModeRelations — unit tests (Story 61.6c).
 *
 * The leaf is the single producer of `filterByRelationType` for both graph
 * hosts, so three properties are contractual rather than incidental:
 *
 * 1. each mode maps to its documented relation types;
 * 2. the map is TOTAL over `GraphNodeMode` — a missing key would mean
 *    `undefined`, which every downstream consumer reads as "no filter";
 * 3. repeated calls return the SAME array reference, because the result feeds
 *    `KnowledgeGraphView`'s `filterOptions` memo.
 */

import { describe, it, expect } from 'vitest';
import { MODE_RELATION_TYPES, relationsForMode } from '../graphModeRelations';
import type { GraphNodeMode } from '../useExpandCollapseGraph.positionCache';

/**
 * Derived from the production map, NOT hand-written. A literal list here would
 * be worthless as an exhaustiveness guard: this file is excluded from both
 * `npm run typecheck` and ESLint, so a stale literal would neither fail to
 * compile nor grow when `GraphNodeMode` does — the totality test would stay
 * green while covering only the modes that existed when it was written.
 * The compile-time guard is `Record<GraphNodeMode, string[]>` in the module
 * itself; this makes the runtime suite follow it automatically.
 */
const ALL_MODES = Object.keys(MODE_RELATION_TYPES) as GraphNodeMode[];

describe('relationsForMode', () => {
  it('maps Company mode to works_at only', () => {
    expect(relationsForMode('workRelationships')).toEqual(['works_at']);
  });

  it('maps Tag mode to tagged_with only', () => {
    // Story 61.2 — Tag mode is a contact↔tag-hub graph; `works_at` does not
    // belong to it and Companies are not seeded at all.
    expect(relationsForMode('tagLinked')).toEqual(['tagged_with']);
  });

  it('covers every declared mode', () => {
    // Guards the derivation above: if `MODE_RELATION_TYPES` ever loses a key,
    // every loop in this file would silently iterate a shorter list.
    expect(ALL_MODES).toContain('workRelationships');
    expect(ALL_MODES).toContain('tagLinked');
  });

  it('never returns undefined or an empty array for any mode', () => {
    // `undefined`/`[]` mean "no filter" at every consumer, so a `Partial` map
    // would fail open and invisibly.
    for (const mode of ALL_MODES) {
      const relations = relationsForMode(mode);
      expect(Array.isArray(relations)).toBe(true);
      expect(relations.length).toBeGreaterThan(0);
    }
  });

  it('returns a distinct relation set per mode', () => {
    expect(relationsForMode('workRelationships')).not.toEqual(
      relationsForMode('tagLinked')
    );
  });

  it('returns the same array reference across calls for the same mode', () => {
    // Referential stability keeps `KnowledgeGraphView`'s `filterOptions` memo
    // from churning on every render of either host.
    for (const mode of ALL_MODES) {
      expect(relationsForMode(mode)).toBe(relationsForMode(mode));
    }
  });

  it('is stable across interleaved calls for different modes', () => {
    const firstWork = relationsForMode('workRelationships');
    const firstTag = relationsForMode('tagLinked');
    relationsForMode('workRelationships');

    expect(relationsForMode('workRelationships')).toBe(firstWork);
    expect(relationsForMode('tagLinked')).toBe(firstTag);
  });
});
