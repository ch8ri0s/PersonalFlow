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
    (entry.stored === null ? fills : conflicts).push(entry);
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
 * Branch A — the contact has no active employment and the capture
 * fills a company: create the FIRST `works_at` relation (optionally
 * seeded with the capture's job_title) rather than routing through
 * `runApplyDiff`'s rotate-existing-relation path, which requires a
 * `CurrentEmployment` to rotate FROM.
 *
 * Throws on any sub-step failure so the caller's transaction rolls
 * back cleanly — see `reconcileCapture`.
 */
async function createInitialEmployment(args: {
  contactId: string;
  companyName: string;
  jobTitle: string | undefined;
  now: string;
  source: string;
  deps: ReconcileCaptureDeps;
}): Promise<string[]> {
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
    properties: { is_current: true, valid_from: now, job_title: jobTitle },
    source,
  });
  if (!relationResult.success || !relationResult.data) {
    throw new Error(
      relationResult.error ?? 'LINKEDIN_CAPTURE_CREATE_RELATION_FAILED'
    );
  }

  const appliedFields = ['company'];
  emitFieldAppliedObservations({
    contactId,
    relationId: relationResult.data.id,
    field: 'company',
    prior: null,
    next: companyName,
    source,
    observationRepository: deps.observationRepository,
  });

  if (jobTitle) {
    appliedFields.push('job_title');
    emitFieldAppliedObservations({
      contactId,
      relationId: relationResult.data.id,
      field: 'job_title',
      prior: null,
      next: jobTitle,
      source,
      observationRepository: deps.observationRepository,
    });
  }

  return appliedFields;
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
}): Promise<string[]> {
  const { contactId, companyFill, titleFill, locationFill, now, source, deps } =
    args;
  const appliedFields = await createInitialEmployment({
    contactId,
    companyName: companyFill,
    jobTitle: titleFill,
    now,
    source,
    deps,
  });
  if (locationFill) {
    const locationResult = await runApplyDiff(
      { contactId, applyLocation: locationFill, sourceLabel: source },
      deps
    );
    if (!locationResult.success) {
      throw new Error(locationResult.error);
    }
    appliedFields.push('location');
  }
  return appliedFields;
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
}): Promise<string[]> {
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
  return appliedFields;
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
      const appliedFields =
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

      const result: ReconcileCaptureResult = {
        appliedFields,
        conflictFields: conflicts.map((entry) => entry.field),
        queuedConflicts,
      };
      return result;
    })
    .then((data) => ({ success: true, data }))
    .catch((error: unknown) => {
      logger.error('reconcileCapture: transaction failed', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: 'LINKEDIN_CAPTURE_RECONCILE_FAILED',
      };
    });
}
