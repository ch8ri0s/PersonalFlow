// SPDX-License-Identifier: EUPL-1.2
/**
 * PolicyDrivenConflictSink -- the composition-root `ConflictSink` that
 * applies AC3's resolution policy at sync time.
 *
 * A conflict is ALWAYS persisted first (AC1/AC2, via `SyncConflictRepository`
 * -- same as the plain `RepositoryConflictSink`). Then, per the conflict's
 * source policy:
 *   - `review` (default): leave it `open` -- it routes to the Review Inbox.
 *   - `prefer_local` / `prefer_remote`: immediately resolve every field from
 *     that side through `ConflictResolutionService`, so it is never left
 *     open (AC3). The stored `resolution` records which policy decided it,
 *     distinct from a human's `manual` per-field choice (AC1 CHECK).
 *
 * No wall-clock branch anywhere in this module (NFR-AR3/AC8).
 *
 * @module sync/PolicyDrivenConflictSink
 */

import { logger } from '../../../utils/logger';
import type { ConflictOutcome, ConflictSink } from './SyncConnector.types';
import type { SyncConflictRepository } from './SyncConflictRepository';
import type {
  ConflictFieldChoice,
  ConflictResolutionService,
} from './ConflictResolutionService';
import {
  resolve as resolvePolicy,
  type ConflictPolicyConfig,
} from './ConflictResolutionPolicy';

export interface PolicyDrivenConflictSinkDeps {
  conflictRepo: SyncConflictRepository;
  resolutionService: ConflictResolutionService;
  policyConfig: ConflictPolicyConfig;
}

/** Every field on `payload` (excluding the identity key) mapped to `choice`. */
function wholeSideChoices(
  payload: Record<string, unknown>,
  choice: ConflictFieldChoice
): Record<string, ConflictFieldChoice> {
  const fields: Record<string, ConflictFieldChoice> = {};
  for (const key of Object.keys(payload)) {
    if (key === 'ident') continue;
    fields[key] = choice;
  }
  return fields;
}

export class PolicyDrivenConflictSink implements ConflictSink {
  /**
   * Count of conflicts this sink has auto-resolved (`prefer_local` /
   * `prefer_remote`, successful `applyResolution` calls only) since the last
   * {@link resetAutoResolvedCount} call. Review P4: the composition root
   * (`composeAppleSyncEngine.ts`) exposes this sink via
   * `AppleSyncEngineComposition.conflictSink` so callers that need to know
   * whether contact data was mutated via auto-resolution this run (the
   * `kg:change` broadcast gate in `../../../plugins/apple-contacts/index.ts`)
   * can read it -- the shared `SyncRunSummary` has no such signal.
   */
  autoResolvedCount = 0;

  constructor(private readonly deps: PolicyDrivenConflictSinkDeps) {}

  /** Reset the auto-resolved counter -- callers reset this once per engine
   * run (`runAppleSyncOnce`) so the count reflects only the run just done. */
  resetAutoResolvedCount(): void {
    this.autoResolvedCount = 0;
  }

  async record(outcome: ConflictOutcome): Promise<void> {
    this.deps.conflictRepo.upsertOpen(outcome);

    const policy = resolvePolicy(
      { source: outcome.source },
      this.deps.policyConfig
    );
    if (policy === 'review') return;

    const conflict = this.deps.conflictRepo.getOpen(
      outcome.source,
      outcome.ident
    );
    if (!conflict) return; // defensive: upsertOpen just created/refreshed it

    const choice: ConflictFieldChoice =
      policy === 'prefer_local' ? 'local' : 'remote';
    const payload: Record<string, unknown> =
      policy === 'prefer_local'
        ? conflict.localPayload
        : conflict.remotePayload;

    try {
      this.deps.resolutionService.applyResolution(conflict.id, {
        perFieldChoices: wholeSideChoices(payload, choice),
        resolution: policy,
      });
      this.autoResolvedCount += 1;
    } catch (error) {
      // Auto-resolution failed (e.g. empty per-field choices, unmapped
      // source, missing target entity). The conflict is already persisted
      // OPEN (upsertOpen above), so leave it for manual review instead of
      // letting the throw propagate out of the engine's per-item path -- there
      // it would be miscounted as a sync *failure* and pin the ENTIRE source's
      // cursor, forcing every other ident to redeliver every run (a permanent
      // stall). Failing soft here keeps the batch moving; the open conflict
      // still surfaces in the Review Inbox.
      logger.warn(
        'Auto-resolution failed; leaving conflict open for manual review',
        {
          source: outcome.source,
          ident: outcome.ident,
          policy,
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }

  async supersede(source: string, ident: string): Promise<void> {
    this.deps.conflictRepo.supersedeOpen(source, ident);
  }

  async openIdents(source: string): Promise<Set<string>> {
    return new Set(
      this.deps.conflictRepo.listOpen({ source }).map((c) => c.ident)
    );
  }
}
