// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicatesFacade — workflow-tier facade for duplicate handling.
 *
 * Collapses the three existing duplicate-handling services into a single
 * `{ detect, review, merge }` surface so consumers (handlers, MCP, workflows)
 * can wire ONE dependency instead of three.
 *
 * This is the **composition layer**. It holds references to the underlying
 * services and exposes them by lifecycle phase:
 *
 *   - `detect`  — `DuplicateDetectionService` (bulk-import path,
 *                  background single-contact checks)
 *   - `review`  — `DuplicateReviewService`   (review state machine,
 *                  batch queue, decide action)
 *   - `merge`   — `EntityMergeService`        (preview, execute, undo,
 *                  snapshot, history)
 *
 * Today the namespaces are direct service references — `facade.review.X`
 * is `reviewService.X` with the same method signature. Future PRs may
 * narrow each namespace to a per-phase interface to suppress
 * not-meant-for-this-phase methods.
 *
 * @see ADR-009 (deduplication test surface) — the matching deepening
 *      that PR 3 builds on
 * @see /Users/olivier/.claude/plans/generic-sniffing-pinwheel.md
 *      (3-PR deepening plan; this is PR 3a)
 *
 * @module duplicates/DuplicatesFacade
 */

import type { DuplicateDetectionService } from '../DuplicateDetectionService';
import type { DuplicateReviewService } from '../DuplicateReviewService';
import type { EntityMergeService } from '../EntityMergeService';

/**
 * Workflow-tier facade composing the three duplicate-handling services.
 *
 * Construct via {@link createDuplicatesFacade} from the composition root
 * — that's where all three dependencies are simultaneously in scope.
 */
export class DuplicatesFacade {
  constructor(
    /** Detection: bulk-import scanning, background single-contact checks. */
    public readonly detect: DuplicateDetectionService,
    /** Review: state machine over duplicate_groups + duplicate_group_members. */
    public readonly review: DuplicateReviewService,
    /** Merge: write path with snapshots, undo, history, field-level provenance. */
    public readonly merge: EntityMergeService
  ) {}
}

/**
 * Composition-root helper. Equivalent to `new DuplicatesFacade(...)` but
 * accepts a named-options object so the wiring at the call site reads as
 * a labelled bag of services rather than a positional triplet — easier to
 * grep, less brittle if a future PR re-orders the constructor params.
 */
export function createDuplicatesFacade(deps: {
  detect: DuplicateDetectionService;
  review: DuplicateReviewService;
  merge: EntityMergeService;
}): DuplicatesFacade {
  return new DuplicatesFacade(deps.detect, deps.review, deps.merge);
}
