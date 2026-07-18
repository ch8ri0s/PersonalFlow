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
  | 'error';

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
}

/**
 * Priority order (highest first): consent_revoked > consent_expired >
 * disconnected > paused (connected but auto-sync disabled) >
 * consent_expiring (connected + expiring soon) > connected. `error` is
 * reserved for a genuinely unknown/broken state and is NEVER produced here —
 * it exists in the union purely as an honest escape hatch for callers that
 * detect a state this function cannot represent.
 */
export function computeDmaLifecycleState(
  input: DmaLifecycleStateInput
): DmaLifecycleState {
  if (input.status === 'consent_revoked') return 'consent_revoked';
  if (input.status === 'expired') return 'consent_expired';
  if (input.status === 'disconnected') return 'disconnected';

  // input.status === 'connected' from here.
  if (!input.autoSyncEnabled) return 'paused';
  if (input.consentExpiringSoon) return 'consent_expiring';
  return 'connected';
}
