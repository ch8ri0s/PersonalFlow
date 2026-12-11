// SPDX-License-Identifier: EUPL-1.2
/**
 * graphSearchVisibility — decides which search results are "not in this view"
 * (Story 61.4).
 *
 * Pure by design: no Sigma, graphology or React import. The single visibility
 * source is the post-`nodeReducer` `getNodeDisplayData(id)?.hidden !== true`
 * rule owned by `sigmaFocusControls.isNodeVisible`; it arrives here as an
 * injected probe so its callers (the classic Network page's search and graph
 * mode's node detail member list) share one annotation path and one set of
 * unit tests.
 *
 * Never re-derive visibility from entity type + mode — that would be a second
 * predicate to keep in sync with the reducer's filter, past-employment and
 * tag hides.
 */

/** A result row plus the badge flag the shells render. */
export type AnnotatedSearchResult<T> = T & { notInThisView: boolean };

/** Probe answering "is this entity currently visible on the canvas?". */
export type VisibilityProbe = (entityId: string) => boolean;

/** Minimal shape `annotateSearchResults` needs — every caller's rows satisfy it. */
interface Identifiable {
  id: string;
}

/**
 * Annotate every result with `notInThisView`.
 *
 * With no probe (canvas unmounted, ref not yet populated) nothing is flagged:
 * a badge that says "hidden" while the graph has not rendered would be a lie,
 * and the deliberate no-op on selection is guarded at the focus call site too.
 */
export function annotateSearchResults<T extends Identifiable>(
  results: readonly T[],
  isVisible?: VisibilityProbe
): Array<AnnotatedSearchResult<T>> {
  return results.map((result) => ({
    ...result,
    notInThisView: isVisible ? !isVisible(result.id) : false,
  }));
}
