// SPDX-License-Identifier: EUPL-1.2
/**
 * ConsentService public types, split out of `ConsentService.ts` (Story 71.3)
 * so the service stays under the file-size limit. `ConsentService.ts`
 * re-exports every one of them; import from there.
 */
import type { ConsentAuditAction } from './consentAuditMetadata';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';

/** Known integration types */
export type IntegrationType =
  | 'gmail'
  | 'mac_contacts'
  | 'linkedin'
  | 'outlook'
  | 'ai_cloud_anthropic'
  | 'ai_cloud_openai'
  | 'ai_cloud_mistral'
  /**
   * Story 71.3 (AD-25): one Consent per Assistant Host, keyed on
   * `(agent_host, host_id)`. Only the host methods
   * (`grantHostConsent` / `revokeHostConsent` / `getHostConsent`) read or
   * write it; every generic method refuses it, and `getAllConsents` never
   * lists it (it is not an integration of the Privacy panel).
   */
  | 'agent_host';

/** The integration type of every Assistant Host consent (Story 71.3). */
export const AGENT_HOST_INTEGRATION: IntegrationType = 'agent_host';

/**
 * How a consent record came to exist (Story 62.1, FR18).
 *
 * `user_granted` means a human clicked Allow. `grandfathered` means the
 * startup backfill inferred consent from an integration that was already
 * connected before consent-on-activation existed — the app must never claim
 * the user clicked something they did not.
 */
export type ConsentSource = 'user_granted' | 'grandfathered';

/** Consent state for a single integration */
export interface IntegrationConsent {
  integration_type: IntegrationType;
  granted: boolean;
  scopes: string[];
  granted_at: string | null;
  revoked_at: string | null;
  /** Provenance of the grant (Story 62.1). */
  source: ConsentSource;
  /**
   * Set only by {@link ConsentService.getAllConsents} on a placeholder for an
   * integration whose stored row could not be read (Epic 62 retro item 23).
   * Its `granted: false` is NOT a decision. The renderer's status cards (via
   * `consentBlocked.ts`) and the Settings consent row map the marker to
   * `CONSENT_UNAVAILABLE` / "Could not verify", matching that integration's
   * own gate. `useConsent().hasConsent` does not read the marker and treats
   * the placeholder as not granted; it has no production caller, since the
   * connect disclosure gate reads `privacyClient.hasConsent` fresh.
   */
  unreadable?: boolean;
}

/** The consent of one Assistant Host (Story 71.3). */
export interface HostConsent extends IntegrationConsent {
  host_id: AssistantHostId;
}

/** Outcome of an audit-only decline (Story 62.2). No Consent entity exists. */
export interface ConsentDecline {
  integration_type: IntegrationType;
  scopes: string[];
  declined_at: string;
}

/** Audit log entry for consent changes */
export interface ConsentAuditEntry {
  id: string;
  integration_type: IntegrationType;
  /** `null` only on an {@link ConsentAuditEntry.unreadable} row. */
  action: ConsentAuditAction | null;
  scopes: string[];
  timestamp: string;
  /**
   * Set only by {@link ConsentService.getConsentHistory} on a row whose stored
   * `metadata_json` could not be decoded (DW-183): missing, not a JSON object,
   * an unknown action, or scopes that are not a string array. Its
   * `action: null` and `scopes: []` are NOT a recorded decision — they only
   * fill the shape. The row is kept, not dropped: a missing corrupt `revoke`
   * after a `grant` would make the trail read as "still granted".
   */
  unreadable?: boolean;
}
