// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 50.5 — Review Inbox conflict queueing + the approve-side
 * counterpart that applies a confirmed conflict.
 *
 * `linkedinCaptureReconcile.ts`'s `reconcileCapture` auto-applies capture
 * fields LinkedIn reports that are NOT already stored ("fills") straight
 * through the diff/apply engine. Fields where LinkedIn disagrees with an
 * ALREADY-populated stored value ("conflicts") are never silently
 * overwritten — they're queued here as `contact` / `linkedin_field_conflict`
 * suggestions so a human confirms the change in the Review Inbox.
 *
 * `applyConfirmedConflict` is the other half: when the user approves one
 * of these suggestions, `SuggestionWorkflowService.executeApproval`
 * intercepts it (by `payload.kind`) and calls this instead of the
 * generic create-entity approval path, so a confirmed company change
 * still gets works_at rotation + provenance observations through the
 * SAME engine.
 */
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import {
  applyProfileDiff,
  type ApplyDiffDeps,
  type ApplyDiffResult,
  type LinkedInDiffEntry,
} from './linkedinTabDiff';
import type {
  CaptureContactData,
  LinkedInFieldConflictPayload,
  SuggestionQueueLike,
} from './linkedinCaptureReconcileTypes';

const SUGGESTION_SOURCE_CONTEXT = 'linkedin_capture';
const CONFLICT_KIND = 'linkedin_field_conflict';
const IDEMPOTENCY_SCAN_LIMIT = 200;

function equalsCI(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

function buildConflictPayload(args: {
  contactId: string;
  entry: LinkedInDiffEntry;
  capture: CaptureContactData;
  source: string;
  now: string;
}): LinkedInFieldConflictPayload {
  const { contactId, entry, capture, source, now } = args;
  return {
    kind: CONFLICT_KIND,
    entity_id: contactId,
    // `entry.field` is `LinkedInDiffEntry['field']` — a superset that
    // also includes 'headline'. Captures never populate `headline`
    // (see `captureToProfileFieldRead`), so a headline conflict can
    // never be classified here; the cast documents that invariant.
    field: entry.field as LinkedInFieldConflictPayload['field'],
    prior_value: entry.stored,
    // Classification guarantees `entry.linkedin` is non-null for a
    // conflict (computeProfileDiff only pushes a diff entry when the
    // LinkedIn value is populated — see `pushRelationFieldDiff`).
    new_value: entry.linkedin as string,
    source,
    timestamp: now,
    first_name: capture.first_name,
    last_name: capture.last_name,
  };
}

function isMatchingConflictPayload(
  payload: unknown,
  contactId: string,
  entry: LinkedInDiffEntry
): boolean {
  if (typeof payload !== 'object' || payload === null) return false;
  const p = payload as Partial<LinkedInFieldConflictPayload>;
  return (
    p.kind === CONFLICT_KIND &&
    p.entity_id === contactId &&
    p.field === entry.field &&
    equalsCI(p.new_value ?? null, entry.linkedin)
  );
}

async function isConflictAlreadyQueued(
  suggestionQueue: SuggestionQueueLike,
  contactId: string,
  entry: LinkedInDiffEntry
): Promise<boolean> {
  const existing = await suggestionQueue.findWithOptions({
    status: ['pending', 'deferred'],
    suggestionType: 'contact',
    sourceContext: SUGGESTION_SOURCE_CONTEXT,
    // Scope the scan to THIS contact (pushed into SQL via json_extract) so
    // the target's conflict is still found beyond the LIMIT when other
    // contacts have many queued suggestions — otherwise it scrolls off the
    // capped page and gets re-queued on every capture retry.
    entityId: contactId,
    limit: IDEMPOTENCY_SCAN_LIMIT,
  });
  return existing.some((suggestion) =>
    isMatchingConflictPayload(suggestion.payload, contactId, entry)
  );
}

/**
 * Queue every not-yet-queued conflict to the Review Inbox. Called
 * inside `reconcileCapture`'s transaction — a rejection here (e.g. a
 * DB error on insert) propagates so the whole reconcile rolls back
 * together with any applies already performed this call.
 */
export async function queueConflicts(args: {
  contactId: string;
  conflicts: LinkedInDiffEntry[];
  capture: CaptureContactData;
  source: string;
  now: string;
  suggestionQueue: SuggestionQueueLike;
}): Promise<number> {
  const { contactId, conflicts, capture, source, now, suggestionQueue } = args;
  let queued = 0;
  // Sequential by design: conflicts share one ambient transaction and a
  // capture has at most 3 candidate fields (company/job_title/location) —
  // not a concurrency concern.
  for (const entry of conflicts) {
    const alreadyQueued = await isConflictAlreadyQueued(
      suggestionQueue,
      contactId,
      entry
    );
    if (alreadyQueued) continue;
    const payload = buildConflictPayload({
      contactId,
      entry,
      capture,
      source,
      now,
    });
    await suggestionQueue.create({
      suggestionType: 'contact',
      payload: payload as unknown as Record<string, unknown>,
      confidence: 1,
      sourceContext: SUGGESTION_SOURCE_CONTEXT,
    });
    queued += 1;
  }
  return queued;
}

const CONFLICT_FIELD_TO_DELTA_KEY: Record<
  LinkedInFieldConflictPayload['field'],
  'applyCompany' | 'applyJobTitle' | 'applyLocation'
> = {
  company: 'applyCompany',
  job_title: 'applyJobTitle',
  location: 'applyLocation',
};

/**
 * Approve-side counterpart: push a confirmed `linkedin_field_conflict`
 * suggestion's value through the shared diff/apply engine (AC3 — a
 * confirmed company change still rotates `works_at` and records
 * provenance observations).
 */
export async function applyConfirmedConflict(
  payload: Record<string, unknown>,
  deps: ApplyDiffDeps
): Promise<ServiceResult<ApplyDiffResult>> {
  const entityId =
    typeof payload.entity_id === 'string' ? payload.entity_id : null;
  const field = payload.field;
  const newValue =
    typeof payload.new_value === 'string' ? payload.new_value : null;
  const isValidField =
    field === 'company' || field === 'job_title' || field === 'location';

  if (!entityId || !newValue || !isValidField) {
    logger.warn(
      'applyConfirmedConflict: malformed linkedin_field_conflict payload',
      { payload }
    );
    return {
      success: false,
      error: 'LINKEDIN_CAPTURE_CONFLICT_PAYLOAD_INVALID',
    };
  }

  const now = new Date().toISOString();
  const sourceLabel = `linkedin_capture_review_${now}`;
  const deltaKey = CONFLICT_FIELD_TO_DELTA_KEY[field];

  return applyProfileDiff(
    { contactId: entityId, [deltaKey]: newValue, sourceLabel },
    deps
  );
}
