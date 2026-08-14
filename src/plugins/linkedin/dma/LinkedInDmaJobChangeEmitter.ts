// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaJobChangeEmitter — Story 59.3.
 *
 * Turns each detected `JobChange` (from `LinkedInDmaSnapshotDiff`) into a
 * Review-Inbox event: either a coalesced evidence line appended to an
 * existing Story 55.6 email-domain hint for the same contact (AC5), or a
 * standalone `job_change` suggestion (AC3). Port-injected — no direct
 * service/repository construction happens inside this class — mirroring
 * `JobChangeHintService`'s DI shape (`JobChangeHintService.types.ts`).
 *
 * Never touches relations or entities: this class writes suggestions only
 * (AC3/AC8 — a detected change is a proposed event, never a silent edit).
 */
import { logger } from '../../../utils/logger';
import { normalizeCompanyName } from '../../../utils/normalizationUtils';
import { normalizePosition, type JobChange } from './LinkedInDmaSnapshotDiff';
// Relative import required — plugins may not import repositories directly
// (ESLint plugin boundary), but MAY construct/consume a repository shape via
// a relative import. Precedent: LinkedInDmaService.ts:39-41.
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
  SuggestionQueryOptions,
} from '../../../repositories/aiSuggestion/AISuggestion.types';
// Value import (not type-only): reuses the Story 55.6 coalescing seam
// constant. `JobChangeHintService.ts` exports it explicitly for this exact
// purpose ("Stable coalescing / Epic-59 seam").
import { JOB_CHANGE_SOURCE_CONTEXT } from '../../../services/kg/workflows/JobChangeHintService';

/** Stable coalescing / idempotency seam for THIS story's standalone events
 * (mirrors 55.6's `JOB_CHANGE_SOURCE_CONTEXT`). */
export const LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT =
  'job_change_linkedin_dma_v1';
/** A direct LinkedIn snapshot observation is stronger evidence than 55.6's
 * domain-mismatch heuristic (0.6) — LinkedIn itself reported the new
 * company/position, not an inferred contradiction. */
export const LINKEDIN_DMA_JOB_CHANGE_CONFIDENCE = 0.9;

const IDEMPOTENCY_SCAN_LIMIT = 200;

/** The slice of the AI suggestion repository this emitter needs — includes
 * `updatePayload` (new in this story) for the AC5 coalescing write. */
export interface LinkedInDmaJobChangeSuggestionRepoLike {
  create(input: CreateSuggestionInput): Promise<AISuggestionRow>;
  findWithOptions(options: SuggestionQueryOptions): Promise<AISuggestion[]>;
  updatePayload(
    id: string,
    payload: Record<string, unknown>
  ): Promise<AISuggestionRow | null>;
}

export interface LinkedInDmaJobChangeEmitterDeps {
  suggestionRepo: LinkedInDmaJobChangeSuggestionRepoLike;
}

export interface LinkedInDmaJobChangeEmitSummary {
  created: number;
  coalesced: number;
  skipped: number;
}

/** snake_case evidence block nested under `payload.linkedin_dma` — present
 * in BOTH a standalone event's payload and a coalesced 55.6 hint's payload. */
export interface LinkedInDmaEvidenceBlock extends Record<string, unknown> {
  old_company: string | null;
  old_position: string | null;
  new_company: string | null;
  new_position: string | null;
  prev_snapshot_date: string;
  next_snapshot_date: string;
  remote_id: string;
  source: 'linkedin_dma';
  dedup_key: string;
}

function buildDedupKey(entityId: string, change: JobChange): string {
  const company = normalizeCompanyName(change.newCompany ?? '');
  const position = normalizePosition(change.newPosition ?? '');
  return `${entityId}|${company}|${position}`;
}

function buildEvidenceBlock(
  change: JobChange,
  dedupKey: string
): LinkedInDmaEvidenceBlock {
  return {
    old_company: change.oldCompany,
    old_position: change.oldPosition,
    new_company: change.newCompany,
    new_position: change.newPosition,
    prev_snapshot_date: change.prevSnapshotDate,
    next_snapshot_date: change.nextSnapshotDate,
    remote_id: change.remoteId,
    source: 'linkedin_dma',
    dedup_key: dedupKey,
  };
}

export class LinkedInDmaJobChangeEmitter {
  constructor(private readonly deps: LinkedInDmaJobChangeEmitterDeps) {}

  /**
   * Emit every job change as a review event, coalescing/deduping as it goes.
   * Sequential by design (mirrors `queueConflicts` in
   * `linkedinCaptureReconcileConflicts.ts`) — one review item per detected
   * change is not a concurrency-sensitive hot path.
   */
  async emit(
    jobChanges: JobChange[]
  ): Promise<LinkedInDmaJobChangeEmitSummary> {
    const summary: LinkedInDmaJobChangeEmitSummary = {
      created: 0,
      coalesced: 0,
      skipped: 0,
    };
    for (const change of jobChanges) {
      await this.emitOne(change, summary);
    }
    return summary;
  }

  private async emitOne(
    change: JobChange,
    summary: LinkedInDmaJobChangeEmitSummary
  ): Promise<void> {
    const entityId = change.entityId;
    const dedupKey = buildDedupKey(entityId, change);

    // AC7 no-resurrection guard, part 1: this emitter's OWN standalone
    // events, ALL statuses (pending/approved/dismissed/deferred/archived all
    // count — `status` is deliberately omitted from the query below).
    if (await this.alreadyEmittedStandalone(entityId, dedupKey)) {
      summary.skipped++;
      return;
    }
    // AC7 no-resurrection guard, part 2: evidence already coalesced into a
    // 55.6 hint, ALL statuses.
    if (await this.alreadyCoalescedIntoHint(entityId, dedupKey)) {
      summary.skipped++;
      return;
    }

    const coalesceTarget = await this.findCoalesceTarget(entityId);
    if (coalesceTarget) {
      await this.coalesceInto(coalesceTarget, change, dedupKey);
      summary.coalesced++;
    } else {
      await this.createStandalone(entityId, change, dedupKey);
      summary.created++;
    }

    // PII-safe: entityId + a deterministic key, never a raw name/company
    // string (mirrors JobChangeHintService's "log the DOMAIN only" note).
    logger.info('linkedin dma job-change event emitted', {
      workflow: LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
      entityId,
      dedupKey,
    });
  }

  /**
   * Scan A: this emitter's own standalone events. `entityId` is pushed into
   * SQL (`json_extract(payload, '$.entity_id')`) because the standalone
   * payload carries a top-level `entity_id` key (unlike a 55.6 hint, which
   * only has `contact_id`).
   */
  private async alreadyEmittedStandalone(
    entityId: string,
    dedupKey: string
  ): Promise<boolean> {
    const existing = await this.deps.suggestionRepo.findWithOptions({
      suggestionType: 'job_change',
      sourceContext: LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
      entityId,
      limit: IDEMPOTENCY_SCAN_LIMIT,
    });
    return existing.some(
      (s) => extractEvidence(s.payload)?.dedup_key === dedupKey
    );
  }

  /**
   * Scan B: evidence already coalesced into a 55.6 hint. A 55.6 payload has
   * no top-level `entity_id` (only `contact_id`, nested — see
   * `JobChangeHintPayload`), so the `entityId` SQL pushdown can't scope this
   * scan; it filters by `sourceContext` only and JS-filters `contact_id`.
   */
  private async alreadyCoalescedIntoHint(
    entityId: string,
    dedupKey: string
  ): Promise<boolean> {
    const existing = await this.deps.suggestionRepo.findWithOptions({
      suggestionType: 'job_change',
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
      limit: IDEMPOTENCY_SCAN_LIMIT,
    });
    return existing.some((s) => {
      const payload = s.payload as { contact_id?: unknown };
      return (
        payload.contact_id === entityId &&
        extractEvidence(s.payload)?.dedup_key === dedupKey
      );
    });
  }

  /**
   * AC5 coalesce target: a PENDING 55.6 hint for the same entity that has no
   * `linkedin_dma` evidence block yet (once a hint carries one, a later,
   * different job change for the same contact creates its own standalone
   * event rather than overwriting the first coalesce — the coalesce is
   * first-writer-wins by design here).
   *
   * Judgment call (Open Question 2, final): coalesce on `entity_id` ALONE —
   * 55.6's `sender_domain` and LinkedIn's reported company NAME are not
   * reliably comparable (different casing/legal-suffix conventions, and
   * 55.6 never resolves a domain to a normalized company name at all).
   * 55.6 also emits at most one pending hint per (contact, domain), and one
   * review item per contact's possible job change is the intended UX — not
   * one item per evidentiary source.
   */
  private async findCoalesceTarget(
    entityId: string
  ): Promise<AISuggestion | null> {
    const pending = await this.deps.suggestionRepo.findWithOptions({
      status: 'pending',
      suggestionType: 'job_change',
      sourceContext: JOB_CHANGE_SOURCE_CONTEXT,
      limit: IDEMPOTENCY_SCAN_LIMIT,
    });
    const match = pending.find((s) => {
      const payload = s.payload as { contact_id?: unknown };
      return payload.contact_id === entityId && extractEvidence(s.payload) === null;
    });
    return match ?? null;
  }

  private async coalesceInto(
    target: AISuggestion,
    change: JobChange,
    dedupKey: string
  ): Promise<void> {
    const evidence = buildEvidenceBlock(change, dedupKey);
    await this.deps.suggestionRepo.updatePayload(target.id, {
      ...target.payload,
      linkedin_dma: evidence,
    });
  }

  private async createStandalone(
    entityId: string,
    change: JobChange,
    dedupKey: string
  ): Promise<void> {
    const evidence = buildEvidenceBlock(change, dedupKey);
    // contact_id + current_company mirror 55.6's payload keys so the
    // renderer card + 55.6's `suppressJobChangeHint` degrade gracefully on a
    // standalone event; `sender_domain` is intentionally absent, so
    // `suppressJobChangeHint` no-ops safely on dismiss (see the dismissal
    // note in `SuggestionWorkflowService.suppressJobChangeHint` — a
    // standalone event needs no suppression row of its own; the persistent
    // dismissed/approved row found by scans A/B above IS the suppression).
    const payload = {
      kind: 'linkedin_dma_job_change',
      entity_id: entityId,
      contact_id: entityId,
      current_company: change.oldCompany,
      linkedin_dma: evidence,
    };
    await this.deps.suggestionRepo.create({
      suggestionType: 'job_change',
      payload,
      confidence: LINKEDIN_DMA_JOB_CHANGE_CONFIDENCE,
      sourceContext: LINKEDIN_DMA_JOB_CHANGE_SOURCE_CONTEXT,
    });
  }
}

function extractEvidence(
  payload: Record<string, unknown>
): LinkedInDmaEvidenceBlock | null {
  const evidence = (payload as { linkedin_dma?: unknown }).linkedin_dma;
  return typeof evidence === 'object' && evidence !== null
    ? (evidence as LinkedInDmaEvidenceBlock)
    : null;
}
