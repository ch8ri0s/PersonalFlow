// SPDX-License-Identifier: EUPL-1.2
/**
 * graphModeRelations — the single producer of `filterByRelationType` for both
 * graph hosts (Story 61.6c).
 *
 * Before this module the derivation existed twice: `GraphModeCanvas` mapped the
 * store's since-retired 3-value `GraphViewMode` inline, and the classic
 * `/network` page produced the same prop from relation-type checkboxes. Both
 * are gone (61.6c/61.6e), so both hosts now read
 * `uiStore.graphMode.graphViewMode` (typed `GraphNodeMode` since 61.6e),
 * collapse it through the pure `normalizeGraphNodeMode()`, and call
 * `relationsForMode()`.
 *
 * Two properties are load-bearing, not polish:
 *
 * 1. **Exhaustive `Record`, never `Partial`.** `undefined`/`[]` means "no
 *    filter" at every consumer (`graphFilters.ts`, `SigmaGraphCanvas`,
 *    `useExpandCollapseGraph.helpers`), so a missing key fails *open* and
 *    invisibly — which is exactly the retired third-mode bug
 *    `useGraphNodeModePersistence` documents. Keying on the 2-value
 *    `GraphNodeMode` with a total `Record` makes that state unrepresentable and
 *    turns a future third mode into a compile error.
 * 2. **Module-level arrays, returned by reference.** `filterByRelationType` is
 *    a dependency of `KnowledgeGraphView`'s `filterOptions` memo; a freshly
 *    built array per call would produce a new `filterOptions` object every
 *    render and push a new ref into the canvas. Stable references let both
 *    hosts skip `useMemo` entirely.
 *
 * Not to be confused with `MODE_RELATION_ALLOWLIST`
 * (`useExpandCollapseGraph.seedEdges.ts`): that is a graph-*construction*
 * allowlist where absent means "no restriction". This is a render-layer edge
 * filter where absent means "show everything". Merging them would change
 * seeding.
 *
 * Pure leaf: no React, no store, no IPC. Deliberately NOT re-exported from
 * `hooks/domain/index.ts` — that barrel already sits in two madge cycles, so
 * both hosts import this path directly.
 */

import type { GraphNodeMode } from './useExpandCollapseGraph.positionCache';

/** Company mode: contacts + companies joined by employment (Story 61.2). */
const WORK_RELATION_TYPES: string[] = ['works_at'];

/**
 * Tag mode is a contact↔tag-hub graph only (Story 61.2) — `works_at` no longer
 * belongs to it, and Companies are not seeded at all.
 */
const TAG_RELATION_TYPES: string[] = ['tagged_with'];

/**
 * Exhaustive by construction. Adding a `GraphNodeMode` without a value here is
 * a type error, not a silently unfiltered graph.
 *
 * Exported so the unit suite can enumerate the modes from THIS map rather than
 * from a hand-written literal: test files are excluded from both `typecheck`
 * and ESLint, so a literal mode list there would silently fail to grow when the
 * union does — the totality test would keep passing while covering only the old
 * modes. Read-only by contract; callers must not mutate it or its values.
 */
export const MODE_RELATION_TYPES: Readonly<Record<GraphNodeMode, string[]>> = {
  workRelationships: WORK_RELATION_TYPES,
  tagLinked: TAG_RELATION_TYPES,
};

/**
 * The relation types the given node mode renders. Never `undefined`, and the
 * same array reference on every call for a given mode.
 */
export function relationsForMode(mode: GraphNodeMode): string[] {
  return MODE_RELATION_TYPES[mode];
}
