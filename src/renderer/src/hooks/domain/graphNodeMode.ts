// SPDX-License-Identifier: EUPL-1.2
/**
 * graphNodeMode — the graph node mode type and its default (DW-337).
 *
 * A leaf with no imports, so the UI store, graph components and the graph
 * hooks can all share it without depending on a hook internal such as the
 * position cache.
 */

/**
 * The two graph node modes Epic 61 exposes. Since Story 61.6e this is also
 * the store's `graphMode.graphViewMode` type — the legacy 3-value
 * `GraphViewMode` is gone. Stale persisted values of the retired third mode
 * are collapsed by `normalizeGraphNodeMode`.
 */
export type GraphNodeMode = 'workRelationships' | 'tagLinked';

/** Mode used when nothing is persisted, or when a stored value is unusable. */
export const DEFAULT_GRAPH_NODE_MODE: GraphNodeMode = 'workRelationships';
