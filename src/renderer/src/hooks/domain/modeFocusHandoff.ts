// SPDX-License-Identifier: EUPL-1.2
/**
 * modeFocusHandoff — what happens to the focused node when the graph node
 * mode is switched (Story 61.4).
 *
 * Pure by design: no Sigma, graphology or React import, so every row of the
 * decision matrix is unit-testable without a renderer.
 *
 * Node ids are raw entity ids and are identical in both modes
 * (`useGraphSeed.toSigmaNode` uses `entity.id`), so a decision can name a node
 * id with no cross-mode mapping.
 */

/**
 * Entity types both modes seed, and therefore the only types whose focus can
 * survive a mode switch. Company mode seeds Contacts + Companies
 * (`useGraphSeed.fetchWorkSeedNodes`); Tag mode seeds Contacts + Tags
 * (`fetchTagSeedNodes`, mirrored by `MODE_ENTITY_ALLOWLIST`). Contacts are the
 * intersection.
 */
export const MODE_PORTABLE_ENTITY_TYPES: readonly string[] = ['Contact'];

export type ModeFocusDecision =
  | { action: 'refocus'; nodeId: string }
  | { action: 'reset' }
  | { action: 'none' };

export interface ModeSwitchFocusInput {
  /** Focused node id captured at focus time, or `null` when nothing is focused. */
  focusedNodeId: string | null | undefined;
  /** Entity type captured alongside it; may be absent for an unlabelled node. */
  focusedEntityType?: string | null;
}

/**
 * Decide the handoff.
 *
 * Fails **CLOSED**: an absent, empty or unrecognised entity type yields
 * `reset`, never `refocus`. Story 61.2 shipped a mode allowlist that failed
 * open and it was a review finding — a `refocus` on a type the new mode does
 * not seed would target a node that is not there.
 */
export function decideModeSwitchFocus({
  focusedNodeId,
  focusedEntityType,
}: ModeSwitchFocusInput): ModeFocusDecision {
  if (!focusedNodeId) return { action: 'none' };

  const type = focusedEntityType?.trim().toLowerCase();
  if (!type) return { action: 'reset' };

  const portable = MODE_PORTABLE_ENTITY_TYPES.some(
    (allowed) => allowed.toLowerCase() === type
  );
  return portable
    ? { action: 'refocus', nodeId: focusedNodeId }
    : { action: 'reset' };
}
