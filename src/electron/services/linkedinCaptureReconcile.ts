// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 50.5 — route matched LinkedIn captures through the shared
 * diff/apply reconciliation engine (Story 44.3/44.4's embedded-tab
 * `applyProfileDiff` / `computeProfileDiff`).
 *
 * When the LinkedIn extension captures a profile that matches an
 * EXISTING contact (Story 50.3's lookup-first routing), the naive
 * behaviour is a blind `updateContact` that can silently overwrite a
 * manually-corrected `company` / `job_title` / `location` with a stale
 * or wrong LinkedIn value. `reconcileCapture` instead:
 *
 * - Auto-applies fields LinkedIn reports that are NOT currently
 *   stored ("fills") straight through the diff/apply engine — a first
 *   `works_at` relation is created when the contact has none (Branch
 *   A), `job_title` / `location` route through the existing engine
 *   otherwise (Branch B).
 * - NEVER overwrites a field where LinkedIn disagrees with an
 *   ALREADY-populated stored value ("conflicts") — those are queued to
 *   the Review Inbox instead (`linkedinCaptureReconcileConflicts.ts`)
 *   so a human confirms the change.
 * - Runs entirely inside ONE transaction: a mid-apply failure or a
 *   suggestion-queue write failure rolls back every apply AND every
 *   queued suggestion from this call together.
 *
 * `emails` / `phones` stay additive via the capture's existing
 * `add_emails` / `add_phones` residual-update path (Story 50.3) —
 * this engine never touches them. `linkedin_url` is the match key and
 * always flows through the residual update. `headline` is never
 * populated by a capture (see `captureToProfileFieldRead`) — reserved
 * for a future capture surface.
 */
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import {
  computeProfileDiff,
  runApplyDiff,
  trimToNull,
  type LinkedInDiffEntry,
} from './linkedinTabDiff';
import { readCurrentEmployment } from './linkedinTabContactResolver';
import { readStoredContactScalars } from './linkedinTabDiffContactScalars';
import {
  findOrCreateCompany,
  emitFieldAppliedObservations,
  toDateOnly,
  type EmitFieldObservationParams,
} from './linkedinTabDiffRelationApply';
import type { LinkedInProfileFieldRead } from './linkedinTabBrowserService';
import { queueConflicts } from './linkedinCaptureReconcileConflicts';
import type {
  CaptureContactData,
  ReconcileCaptureDeps,
  ReconcileCaptureResult,
} from './linkedinCaptureReconcileTypes';

export type {
  CaptureContactData,
  ReconcileCaptureDeps,
  ReconcileCaptureResult,
  SuggestionQueueLike,
  LinkedInFieldConflictPayload,
} from './linkedinCaptureReconcileTypes';
export { applyConfirmedConflict } from './linkedinCaptureReconcileConflicts';

/** Fields the diff/apply engine owns end-to-end for a matched capture. */
export const ENGINE_MANAGED_FIELDS = [
  'company',
  'job_title',
  'location',
  'headline',
] as const;

/**
 * Adapter: map a LinkedIn capture body onto the `LinkedInProfileFieldRead`
 * shape `computeProfileDiff` expects. Captures never carry `headline`
 * today — always `null` here, which `computeProfileDiff` treats as "no
 * diff possible for this field" (defensive, matches the embedded tab's
 * one-sided-selector-failure semantics).
 */
export function captureToProfileFieldRead(
  capture: CaptureContactData
): LinkedInProfileFieldRead {
  return {
    company: trimToNull(capture.company ?? null),
    jobTitle: trimToNull(capture.job_title ?? null),
    headline: null,
    location: trimToNull(capture.location ?? null),
  };
}

/**
 * Split a computed diff into "fills" (nothing stored yet — safe to
 * auto-apply) and "conflicts" (a stored value already exists and
 * disagrees — never auto-applied).
 */
export function classifyDiffEntries(diff: LinkedInDiffEntry[]): {
  fills: LinkedInDiffEntry[];
  conflicts: LinkedInDiffEntry[];
} {
  const fills: LinkedInDiffEntry[] = [];
  const conflicts: LinkedInDiffEntry[] = [];
  for (const entry of diff) {
    // Normalize the stored side with the SAME helper the LinkedIn side is
    // run through upstream (`pushRelationFieldDiff` → `trimToNull`). A
    // stored value that is only whitespace (or empty after trim) is a fill,
    // not a conflict — this keeps the fill/conflict split from ever
    // classifying a whitespace-only stored value as an already-populated
    // field the capture must not overwrite.
    const normalizedStored = trimToNull(entry.stored);
    (normalizedStored === null ? fills : conflicts).push(entry);
  }
  return { fills, conflicts };
}

function findFill(
  fills: LinkedInDiffEntry[],
  field: LinkedInDiffEntry['field']
): string | undefined {
  return fills.find((entry) => entry.field === field)?.linkedin ?? undefined;
}

/**
 * Provenance observation params collected DURING the transaction but
 * emitted AFTER it commits — see `reconcileCapture`. Deferring the write
 * keeps a provenance-write failure from rolling back an already-valid
 * data apply (the works_at relation), while still surfacing the miss via
 * `ReconcileCaptureResult.provenanceIncompleteFields`.
 */
type DeferredObservation = EmitFieldObservationParams;

interface BranchAOutcome {
  appliedFields: string[];
  /** Branch-A provenance writes, flushed after commit. */
  deferredObservations: DeferredObservation[];
}

/**
 * Branch A — the contact has no active employment and the capture
 * fills a company: create the FIRST `works_at` relation (optionally
 * seeded with the capture's job_title) rather than routing through
 * `runApplyDiff`'s rotate-existing-relation path, which requires a
 * `CurrentEmployment` to rotate FROM.
 *
 * Throws on any sub-step failure so the caller's transaction rolls
 * back cleanly — see `reconcileCapture`. Provenance observations are
 * NOT written here; their params are returned so `reconcileCapture` can
 * flush them after the transaction commits.
 */
async function createInitialEmployment(args: {
  contactId: string;
  companyName: string;
  jobTitle: string | undefined;
  now: string;
  source: string;
  deps: ReconcileCaptureDeps;
}): Promise<BranchAOutcome> {
  const { contactId, companyName, jobTitle, now, source, deps } = args;

  const companyResult = await findOrCreateCompany(
    companyName,
    deps.entityService
  );
  if (!companyResult.success || !companyResult.data) {
    throw new Error(
      companyResult.error ?? 'LINKEDIN_CAPTURE_COMPANY_LOOKUP_FAILED'
    );
  }

  const relationResult = await deps.relationService.createRelation({
    from: contactId,
    to: companyResult.data.id,
    type: 'works_at',
    properties: {
      is_current: true,
      // `start_date` (DATE-shaped YYYY-MM-DD) feeds the works_at_start_date
      // VIRTUAL column / lexicographic range index (Story 56.1 / ADR-015).
      // `valid_from` (full ISO) is kept for back-compat with existing consumers.
      start_date: toDateOnly(now),
      valid_from: now,
      job_title: jobTitle,
    },
    source,
  });
  if (!relationResult.success || !relationResult.data) {
    throw new Error(
      relationResult.error ?? 'LINKEDIN_CAPTURE_CREATE_RELATION_FAILED'
    );
  }

  const relationId = relationResult.data.id;
  const appliedFields = ['company'];
  const deferredObservations: DeferredObservation[] = [
    {
      contactId,
      relationId,
      field: 'company',
      prior: null,
      next: companyName,
      source,
      observationRepository: deps.observationRepository,
    },
  ];

  if (jobTitle) {
    appliedFields.push('job_title');
    deferredObservations.push({
      contactId,
      relationId,
      field: 'job_title',
      prior: null,
      next: jobTitle,
      source,
      observationRepository: deps.observationRepository,
    });
  }

  return { appliedFields, deferredObservations };
}

/** Branch A, extended with the (employment-independent) location fill. */
async function applyBranchA(args: {
  contactId: string;
  companyFill: string;
  titleFill: string | undefined;
  locationFill: string | undefined;
  now: string;
  source: string;
  deps: ReconcileCaptureDeps;
}): Promise<BranchAOutcome> {
  const { contactId, companyFill, titleFill, locationFill, now, source, deps } =
    args;
  const outcome = await createInitialEmployment({
    contactId,
    companyName: companyFill,
    jobTitle: titleFill,
    now,
    source,
    deps,
  });
  if (locationFill) {
    // location routes through the pre-existing runApplyDiff engine, which
    // emits its own observation inside the transaction (embedded-tab copy —
    // out of scope for the post-commit deferral).
    const locationResult = await runApplyDiff(
      { contactId, applyLocation: locationFill, sourceLabel: source },
      deps
    );
    if (!locationResult.success) {
      throw new Error(locationResult.error);
    }
    outcome.appliedFields.push('location');
  }
  return outcome;
}

/**
 * Branch B — route job_title / location fills through the existing
 * diff/apply engine. `company` is NEVER auto-applied here: the only
 * path that creates a `works_at` relation from a capture is Branch A
 * (no employment yet); an EXISTING employment's company can only
 * change via a confirmed Review Inbox conflict
 * (`applyConfirmedConflict`).
 */
async function applyBranchB(args: {
  contactId: string;
  hasCurrentEmployment: boolean;
  titleFill: string | undefined;
  locationFill: string | undefined;
  companyFill: string | undefined;
  source: string;
  deps: ReconcileCaptureDeps;
}): Promise<BranchAOutcome> {
  const {
    contactId,
    hasCurrentEmployment,
    titleFill,
    locationFill,
    companyFill,
    source,
    deps,
  } = args;

  if (titleFill && !hasCurrentEmployment && !companyFill) {
    logger.warn(
      'linkedinCaptureReconcile: job_title fill skipped — contact has no current employment to attach it to',
      { contactId }
    );
  }

  const applyJobTitle = hasCurrentEmployment ? titleFill : undefined;
  const result = await runApplyDiff(
    {
      contactId,
      applyJobTitle,
      applyLocation: locationFill,
      sourceLabel: source,
    },
    deps
  );
  if (!result.success) {
    throw new Error(result.error);
  }

  const appliedFields: string[] = [];
  if (applyJobTitle) appliedFields.push('job_title');
  if (locationFill) appliedFields.push('location');
  // Branch B routes every field through runApplyDiff, which emits its own
  // observations inside the transaction (embedded-tab copy — out of scope
  // for the post-commit deferral). No deferred observations to flush.
  return { appliedFields, deferredObservations: [] };
}

/**
 * Reconcile a matched LinkedIn capture's `company` / `job_title` /
 * `location` fields through the diff/apply engine. See the file-level
 * doc for the fills-vs-conflicts contract.
 *
 * All reads (current employment, stored contact scalars, the computed
 * diff) happen BEFORE the transaction opens — only writes (applies +
 * conflict queueing) run inside `deps.transactionManager.withTransaction`.
 */
export async function reconcileCapture(
  contactId: string,
  capture: CaptureContactData,
  deps: ReconcileCaptureDeps
): Promise<ServiceResult<ReconcileCaptureResult>> {
  const linkedin = captureToProfileFieldRead(capture);
  const [current, contactEntityResult] = await Promise.all([
    readCurrentEmployment(contactId, {
      entityService: deps.entityService,
      relationService: deps.relationService,
    }),
    deps.entityService.getEntity(contactId),
  ]);

  // A successful get with NO data means the contact is missing or
  // soft-deleted. Treating that as `{}` empty stored scalars would turn
  // every conflict into a blind fill on a deleted contact — bail instead.
  if (contactEntityResult.success && !contactEntityResult.data) {
    return { success: false, error: 'LINKEDIN_CAPTURE_ENTITY_NOT_FOUND' };
  }

  const storedContact = contactEntityResult.success
    ? readStoredContactScalars(
        (contactEntityResult.data?.properties ?? {}) as Record<string, unknown>
      )
    : null;

  const diff = computeProfileDiff({ linkedin, stored: current, storedContact });
  const { fills, conflicts } = classifyDiffEntries(diff);

  const companyFill = findFill(fills, 'company');
  const titleFill = findFill(fills, 'job_title');
  const locationFill = findFill(fills, 'location');
  const now = new Date().toISOString();
  const source = `linkedin_capture_${now}`;

  return deps.transactionManager
    .withTransaction(async () => {
      const outcome =
        current === null && companyFill
          ? await applyBranchA({
              contactId,
              companyFill,
              titleFill,
              locationFill,
              now,
              source,
              deps,
            })
          : await applyBranchB({
              contactId,
              hasCurrentEmployment: current !== null,
              titleFill,
              locationFill,
              companyFill,
              source,
              deps,
            });

      const queuedConflicts = await queueConflicts({
        contactId,
        conflicts,
        capture,
        source,
        now,
        suggestionQueue: deps.suggestionQueue,
      });

      // Return the deferred observations alongside the result so they can
      // be flushed AFTER the transaction commits (see `flushDeferred...`).
      return {
        outcome,
        conflictFields: conflicts.map((entry) => entry.field),
        queuedConflicts,
      };
    })
    .then(({ outcome, conflictFields, queuedConflicts }) => {
      // Post-commit provenance flush (AC4). The data apply already
      // committed — a failing observation write here must NOT undo it, so
      // we log loudly and surface the affected fields rather than throw.
      const provenanceIncompleteFields = flushDeferredObservations(
        contactId,
        outcome.deferredObservations
      );
      const result: ReconcileCaptureResult = {
        appliedFields: outcome.appliedFields,
        conflictFields,
        queuedConflicts,
        provenanceIncompleteFields,
      };
      return { success: true as const, data: result };
    })
    .catch((error: unknown) => {
      logger.error('reconcileCapture: transaction failed', {
        error: (error as Error).message,
      });
      return {
        success: false as const,
        error: 'LINKEDIN_CAPTURE_RECONCILE_FAILED',
      };
    });
}

/**
 * Write the Branch-A provenance observations collected during the (now
 * committed) transaction. Each write is isolated: a throw is logged loudly
 * (contact id + field) and the field is reported back so the caller can
 * surface an applied-but-unlogged field, but it never rolls back the
 * already-committed data apply. Returns the list of fields whose
 * observation write failed (empty on the happy path).
 */
function flushDeferredObservations(
  contactId: string,
  observations: DeferredObservation[]
): string[] {
  const provenanceIncompleteFields: string[] = [];
  for (const params of observations) {
    try {
      emitFieldAppliedObservations(params);
    } catch (error) {
      provenanceIncompleteFields.push(params.field);
      logger.error(
        'reconcileCapture: applied field committed but provenance observation write failed',
        {
          contactId,
          field: params.field,
          error: (error as Error).message,
        }
      );
    }
  }
  return provenanceIncompleteFields;
}
