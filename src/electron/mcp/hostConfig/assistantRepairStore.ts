// SPDX-License-Identifier: EUPL-1.2
/**
 * Main's latest launch-repair outcome per assistant host (Story 92.9), read
 * by Settings through `kg:settings:getAssistantRepairs`. In memory: the
 * launch job fills it once per run, and `kg:settings:revokeAssistant` /
 * `kg:settings:connectAssistant` replace or clear a host's outcome.
 *
 * Codes and paths only; the renderer words them. Paths never go to logs.
 */
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { RegistrationFailureCode } from './hostConfigWriter';
import type { UnregisterAssistantResult } from './unregisterAssistant';

export type AssistantRepairOutcome =
  /** An enabled host's stale entry was rewritten: restart the assistant. */
  | { host_id: AssistantHostId; status: 'repaired' }
  /** An enabled host's entry could not be checked or rewritten. */
  | {
      host_id: AssistantHostId;
      status: 'repair_failed';
      code: RegistrationFailureCode;
      path: string | null;
    }
  /** A revoked host's removal left something behind (92.8's result). */
  | {
      host_id: AssistantHostId;
      status: 'removal_failed';
      removal: UnregisterAssistantResult;
    };

const outcomes = new Map<AssistantHostId, AssistantRepairOutcome>();

export function setAssistantRepairOutcome(
  outcome: AssistantRepairOutcome
): void {
  outcomes.set(outcome.host_id, outcome);
}

export function clearAssistantRepairOutcome(hostId: AssistantHostId): void {
  outcomes.delete(hostId);
}

export function listAssistantRepairOutcomes(): AssistantRepairOutcome[] {
  return [...outcomes.values()];
}

/** Whether a removal left a failed step (the leftover Settings shows). */
export function removalLeftSomething(
  removal: UnregisterAssistantResult
): boolean {
  return (
    removal.server.status === 'failed' || removal.skills.status === 'failed'
  );
}

/**
 * Record a revoke's removal: a failed step is kept as the host's leftover,
 * anything else clears the host's outcome.
 */
export function recordRemovalOutcome(removal: UnregisterAssistantResult): void {
  if (removalLeftSomething(removal)) {
    setAssistantRepairOutcome({
      host_id: removal.host_id,
      status: 'removal_failed',
      removal,
    });
  } else {
    clearAssistantRepairOutcome(removal.host_id);
  }
}

/** Tests only: forget every outcome. */
export function resetAssistantRepairStore(): void {
  outcomes.clear();
}
