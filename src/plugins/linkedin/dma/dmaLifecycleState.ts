// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — lifecycle state derivation (Story 59.4).
 *
 * ONE place computes the honest, user-facing lifecycle state — never
 * collapsed into a generic `error` for expired/revoked/paused, per the
 * epic's "honest state, never silent errors" throughline. Callers (the
 * `linkedin:dmaGetStatus` handler, the scheduler) read this instead of
 * re-deriving the priority order themselves.
 */

export type DmaLifecycleState =
  | 'disconnected'
  | 'connected'
  | 'paused'
  | 'consent_expiring'
  | 'consent_expired'
  | 'consent_revoked'
  | 'region_blocked'
  | 'error';

/**
 * Settings key holding the ISO timestamp of the most recent HTTP-403 pull
 * refusal, or absent/null when none is outstanding. This is the DURABLE
 * signal behind the `region_blocked` lifecycle state — the 403 is detected
 * during a pull, but the card must keep reporting it on a later status read
 * (there is no renderer-side pull trigger). Cleared by a pull that reaches
 * `complete` and by a fresh OAuth connect.
 */
export const DMA_REGION_BLOCKED_AT_SETTING_KEY = 'dma_region_blocked_at';

/**
 * Settings key holding the connection count of the most recent pull that
 * stopped at the per-run cap (`PullConnectionsResult.truncated`), or
 * absent/null when the last pull was complete. Surfaced as a one-line
 * honest note in the DMA card so a silently-truncated sync is visible.
 */
export const DMA_LAST_PULL_TRUNCATED_COUNT_SETTING_KEY =
  'dma_last_pull_truncated_count';

export interface DmaLifecycleStateInput {
  /** The connector's own status — `LinkedInDmaService.getDmaStatus`'s
   * `DmaStatus['status']` (already resolves consent_revoked > expired >
   * disconnected/connected via the Integration entity marker). */
  status: 'disconnected' | 'connected' | 'expired' | 'consent_revoked';
  /** True when a granted, non-expired consent is within the warning window
   * (`isDmaConsentExpiringSoon`). Ignored unless `status === 'connected'`. */
  consentExpiringSoon: boolean;
  /** `dma_auto_sync_enabled` setting — default-enabled (connecting DMA is
   * itself the opt-in); only an explicit `false` produces `paused`. */
  autoSyncEnabled: boolean;
  /** True while `dma_region_blocked_at` is set — the last pull was refused
   * by LinkedIn with HTTP 403. Optional so every existing caller/test that
   * predates the state keeps compiling and keeps its exact behavior. */
  regionBlocked?: boolean;
}

/**
 * Priority order (highest first): consent_revoked > consent_expired >
 * disconnected > region_blocked > paused (connected but auto-sync disabled)
 * > consent_expiring (connected + expiring soon) > connected. `error` is
 * reserved for a genuinely unknown/broken state and is NEVER produced here —
 * it exists in the union purely as an honest escape hatch for callers that
 * detect a state this function cannot represent.
 *
 * `region_blocked` sits BELOW the three states that describe our own
 * consent/connection bookkeeping (a revoked/expired/absent connection
 * explains the situation on its own, and reconnecting is the remedy either
 * way) and ABOVE `paused`/`consent_expiring`: while LinkedIn is refusing
 * the request with a 403, the pause state and the expiry countdown are true
 * but not the thing the user needs to be told.
 */
export function computeDmaLifecycleState(
  input: DmaLifecycleStateInput
): DmaLifecycleState {
  if (input.status === 'consent_revoked') return 'consent_revoked';
  if (input.status === 'expired') return 'consent_expired';
  if (input.status === 'disconnected') return 'disconnected';

  // input.status === 'connected' from here.
  if (input.regionBlocked === true) return 'region_blocked';
  if (!input.autoSyncEnabled) return 'paused';
  if (input.consentExpiringSoon) return 'consent_expiring';
  return 'connected';
}
