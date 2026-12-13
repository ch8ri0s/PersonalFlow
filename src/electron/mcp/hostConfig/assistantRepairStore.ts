// SPDX-License-Identifier: EUPL-1.2
/**
 * Main's latest launch-repair outcome per assistant host (Story 92.9), read
 * by Settings through `kg:settings:getAssistantRepairs`. In memory: the
 * launch job fills it once per run, and `kg:settings:revokeAssistant` /
 * `kg:settings:connectAssistant` replace or clear a host's outcome.
 *
 * Codes and paths only; the renderer words them. Paths never go to logs.
 *
 * Apart from that one outcome, a host can be flagged `skill_outdated`: its
 * skill is uploaded by the user (Claude Desktop), and the one PersonalFLOW
 * last handed over differs from the current skill. The flag is separate so
 * a host can show both "repaired, restart" and "a newer skill is ready". The
 * launch job sets or clears it; saving the current Skill Pack clears it.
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
    }
  /** The skill the user uploaded may be older than the current one. */
  | { host_id: AssistantHostId; status: 'skill_outdated' };

/** The one outcome of the entry kept per host. */
type EntryOutcome = Exclude<
  AssistantRepairOutcome,
  { status: 'skill_outdated' }
>;

const outcomes = new Map<AssistantHostId, EntryOutcome>();
const outdatedSkills = new Set<AssistantHostId>();

export function setAssistantRepairOutcome(outcome: EntryOutcome): void {
  outcomes.set(outcome.host_id, outcome);
}

export function clearAssistantRepairOutcome(hostId: AssistantHostId): void {
  outcomes.delete(hostId);
}

/** Flag (or clear) `hostId`'s uploaded skill as older than the current one. */
export function setSkillOutdated(
  hostId: AssistantHostId,
  outdated: boolean
): void {
  if (outdated) outdatedSkills.add(hostId);
  else outdatedSkills.delete(hostId);
}

/** Every entry outcome, then every `skill_outdated` flag. */
export function listAssistantRepairOutcomes(): AssistantRepairOutcome[] {
  return [
    ...outcomes.values(),
    ...[...outdatedSkills].map((host_id) => ({
      host_id,
      status: 'skill_outdated' as const,
    })),
  ];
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
  outdatedSkills.clear();
}
