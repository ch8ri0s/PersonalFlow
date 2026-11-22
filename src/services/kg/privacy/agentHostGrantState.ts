// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 (AD-25): the one reader of an Assistant Host's state, shared by
 * the ledger gate (main) and the headless MCP gate.
 *
 * - no `agent_host_grants` row → `none`;
 * - a row whose `Consent` has `revoked_at` set → `revoked`;
 * - a row whose `Consent` is granted (and not revoked) → `enabled`;
 * - any other row (no Consent, or not granted) → `pending`.
 *
 * Throws when either store cannot be read (missing table, corrupt row,
 * failed or unreadable Consent): each gate turns that into its own
 * fail-closed refusal. Never writes.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { AgentHostGrantRow } from '../../../repositories/AgentHostGrantRepository.types';
import type { AgentHostState } from '../../../shared/agentSurface/agentHostGrant';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { HostConsent } from './ConsentService';

export interface AgentHostGrantStateDeps {
  /** The host's row, or null. May throw. */
  getRow(hostId: AssistantHostId): AgentHostGrantRow | null;
  /** `ConsentService.getHostConsent`. */
  getHostConsent(hostId: AssistantHostId): Promise<ServiceResult<HostConsent>>;
}

/** A host's state, with its row when one exists. */
export type AgentHostGrantSnapshot =
  | { state: 'none'; row: null }
  | { state: Exclude<AgentHostState, 'none'>; row: AgentHostGrantRow };

export async function loadAgentHostGrantState(
  deps: AgentHostGrantStateDeps,
  hostId: AssistantHostId
): Promise<AgentHostGrantSnapshot> {
  const row = deps.getRow(hostId);
  if (!row) return { state: 'none', row: null };

  const consent = await deps.getHostConsent(hostId);
  if (!consent?.success || !consent.data) {
    throw new Error(
      `Consent for agent host ${hostId} could not be read: ${consent?.error ?? 'unknown'}`
    );
  }
  if (consent.data.revoked_at !== null) return { state: 'revoked', row };
  if (consent.data.granted === true) return { state: 'enabled', row };
  return { state: 'pending', row };
}
