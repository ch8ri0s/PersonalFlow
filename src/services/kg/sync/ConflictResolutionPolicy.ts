// SPDX-License-Identifier: EUPL-1.2
/**
 * ConflictResolutionPolicy -- pure policy lookup for how a `sync_conflicts`
 * row should be resolved (Story 53.2, AC3/AC8).
 *
 * Deliberately has NO wall-clock branch (NFR-AR3): the only inputs are the
 * conflict's `source` and a per-connector policy map. There is no "newest
 * wins" option anywhere in this module -- `resolved_at`/`created_at` are
 * display/audit columns only, never read here.
 *
 * @module sync/ConflictResolutionPolicy
 */

/** The three resolution policies a connector can be configured with (AC3). */
export type ConflictResolutionPolicyValue =
  | 'prefer_local'
  | 'prefer_remote'
  | 'review';

/** The safest default -- never silently overwrite either side (AC3). */
export const DEFAULT_CONFLICT_RESOLUTION_POLICY: ConflictResolutionPolicyValue =
  'review';

/** Minimal shape `resolve()` needs from a conflict -- just its source. */
export interface ConflictSourceLookup {
  source: string;
}

/**
 * Per-connector policy configuration (Open Question 2: a settings-key-per-
 * connector map, e.g. `{ 'apple:default': 'prefer_local' }`). Absent entries
 * fall back to `review`.
 */
export type ConflictPolicyConfig = Partial<
  Record<string, ConflictResolutionPolicyValue>
>;

/**
 * Resolve which policy applies to a conflict. Pure function: same inputs,
 * same output, no I/O, no clock (AC8).
 */
export function resolve(
  conflict: ConflictSourceLookup,
  policyConfig: ConflictPolicyConfig
): ConflictResolutionPolicyValue {
  return policyConfig[conflict.source] ?? DEFAULT_CONFLICT_RESOLUTION_POLICY;
}
