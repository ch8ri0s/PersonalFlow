// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.3 — opt-in profile diff helpers.
 *
 * Pure-where-possible orchestration over the existing entity / relation
 * / observation surfaces. Kept separate from the IPC handler module so
 * each helper is unit-testable without spinning up an IPC factory.
 *
 * Privacy boundary: this module orchestrates writes for fields the user
 * explicitly confirmed via the diff preview card. It does NOT read
 * LinkedIn DOM (that's the `LinkedInTabBrowserService.readProfileFields`
 * surface) and it does NOT initiate any background work — every call
 * is driven by a renderer-side user click.
 */
import { randomUUID } from 'node:crypto';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import { logger } from '../../utils/logger';
import {
  readCurrentEmployment,
  type CurrentEmployment,
} from './linkedinTabContactResolver';
import type { LinkedInProfileFieldRead } from './linkedinTabBrowserService';
import {
  applyRelationLevelChanges,
  createFirstEmployment,
  type CompanyResolver,
} from './linkedinTabDiffRelationApply';

/**
 * Single field difference detected between LinkedIn DOM and stored data.
 *
 * Story 44.3 shipped two fields (`company`, `job_title` on the
 * employment relation). Story 44.4 extends with two more fields stored
 * on the contact entity itself (`headline`, `location`).
 */
export interface LinkedInDiffEntry {
  field: 'company' | 'job_title' | 'headline' | 'location';
  stored: string | null;
  linkedin: string | null;
}

// Story 44.4 contact-scalar apply helpers live in a sibling module to
// keep this file under the max-lines budget.
import {
  applyContactLevelChanges,
  type StoredContactScalars,
} from './linkedinTabDiffContactScalars';

export type { StoredContactScalars };

/**
 * Compute the field-by-field diff between what was read from the
 * LinkedIn profile DOM and what's currently stored on the contact's
 * active employment (company / job_title — Story 44.3) and on the
 * contact entity itself (headline / location — Story 44.4).
 *
 * Semantics (AC4):
 * - Case-insensitive + whitespace-trimmed comparison.
 * - Null/empty stored value AND populated LinkedIn value = difference.
 * - Populated stored value AND null/empty LinkedIn value = NOT a
 *   difference (defensive against transient one-sided selector
 *   failures — we never propose deleting data based on a missing read).
 */
export function computeProfileDiff(params: {
  linkedin: LinkedInProfileFieldRead;
  stored: CurrentEmployment | null;
  /** Story 44.4 — contact-entity scalars. Optional for back-compat. */
  storedContact?: StoredContactScalars | null;
}): LinkedInDiffEntry[] {
  const { linkedin, stored, storedContact } = params;
  const diff: LinkedInDiffEntry[] = [];

  pushRelationFieldDiff(
    diff,
    'company',
    linkedin.company,
    stored?.company.name ?? null
  );
  pushRelationFieldDiff(
    diff,
    'job_title',
    linkedin.jobTitle,
    stored?.jobTitle ?? null
  );
  pushRelationFieldDiff(
    diff,
    'headline',
    linkedin.headline,
    storedContact?.headline ?? null
  );
  pushRelationFieldDiff(
    diff,
    'location',
    linkedin.location,
    storedContact?.location ?? null
  );
  return diff;
}

function pushRelationFieldDiff(
  diff: LinkedInDiffEntry[],
  field: LinkedInDiffEntry['field'],
  linkedinRaw: string | null,
  storedRaw: string | null
): void {
  const linkedin = trimToNull(linkedinRaw);
  const stored = trimToNull(storedRaw);
  if (linkedin && !equalsCI(linkedin, stored)) {
    diff.push({ field, stored, linkedin });
  }
}

export function trimToNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length === 0 ? null : t;
}

function equalsCI(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

// ===========================================================================
// Apply-diff orchestrator — wraps the existing entity/relation/observation
// services into one atomic operation. Pure dependency injection — the unit
// tests do not need any electron or sqlite plumbing.
// ===========================================================================

import type {
  RelationshipServiceLike,
  EntityWriteServiceLike,
  ObservationWriteLike,
  TransactionLike,
  ApplyDiffDeps,
} from './linkedinTabDiffDeps';

// Re-exported for backward compatibility — these DI interface types moved to a
// leaf module (linkedinTabDiffDeps) to break an import cycle with the helper
// modules that consume them.
export type {
  RelationshipServiceLike,
  EntityWriteServiceLike,
  ObservationWriteLike,
  TransactionLike,
  ApplyDiffDeps,
};

export interface ApplyDiffParams {
  contactId: string;
  /** When provided, change/rotate the works_at relation's company. */
  applyCompany?: string;
  /** When provided, set the works_at relation's job_title. */
  applyJobTitle?: string;
  /** Story 44.4 — when provided, write `headline` on the contact entity. */
  applyHeadline?: string;
  /** Story 44.4 — when provided, write `location` on the contact entity. */
  applyLocation?: string;
  /**
   * Story 50.5 — override the `source` label written on every
   * observation this apply produces. Defaults to the embedded-tab
   * label (`linkedin_diff_<iso>`) when omitted, so existing callers
   * (Story 44.3/44.4's `kg:linkedin-tab:apply-diff` handler) are
   * unaffected. The capture-reconcile engine passes
   * `linkedin_capture_<iso>` (auto-fill) or
   * `linkedin_capture_review_<iso>` (confirmed Review Inbox conflict).
   */
  sourceLabel?: string;
  /**
   * Story 77.2 — a merged agent proposal's name parts, written on the
   * contact entity like headline / location.
   */
  applyFirstName?: string;
  applyLastName?: string;
  /**
   * Story 77.2 — with no current employment, create the contact's first
   * `works_at` to `applyCompany` instead of failing
   * `LINKEDIN_DIFF_NO_CURRENT_EMPLOYMENT` (the LinkedIn callers keep that).
   */
  createEmploymentIfMissing?: boolean;
  /**
   * Story 55.1 stamps `last_verified_at` on every apply. Story 77.2: a merge
   * from an unverified proposal passes `false` — it is not a verification.
   */
  markVerified?: boolean;
  /**
   * Story 77.2 — resolves `applyCompany` to a Company entity (default: exact
   * name, created when absent). A proposal merge matches like approval.
   */
  resolveCompany?: CompanyResolver;
}

export interface ApplyDiffResult {
  observationsCreated: number;
  relationsChanged: number;
  /** True when no fields changed and only the check timestamp was recorded. */
  noChangesRecorded: boolean;
}

const OBSERVATION_TYPE_DIFF_CHECKED = 'linkedin_diff_checked';
const OBSERVATION_CATEGORY = 'integration';

function recordNoChangesObservation(
  deps: ApplyDiffDeps,
  contactId: string,
  now: string,
  source: string
): void {
  deps.observationRepository.create({
    id: randomUUID(),
    entity_id: contactId,
    observation_type: OBSERVATION_TYPE_DIFF_CHECKED,
    category: OBSERVATION_CATEGORY,
    content: `linkedin_diff_checked_at = ${now}`,
    properties: {},
    confidence: 1,
    source,
  });
}

/**
 * Apply the user-confirmed diff to the contact's employment. All
 * sub-steps run inside one transaction — any failure rolls back the
 * relation rotation and observation writes together.
 *
 * No-changes path: when neither `applyCompany` nor `applyJobTitle` is
 * provided, this records only the `linkedin_diff_checked_at` timestamp
 * observation on the contact (per AC6/AC7) and returns
 * `{ noChangesRecorded: true, ... }`.
 */
export async function applyProfileDiff(
  params: ApplyDiffParams,
  deps: ApplyDiffDeps
): Promise<ServiceResult<ApplyDiffResult>> {
  return deps.transactionManager
    .withTransaction(async () => runApplyDiff(params, deps))
    .catch((error: unknown) => {
      logger.error('applyProfileDiff: transaction failed', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: 'LINKEDIN_TAB_APPLY_DIFF_FAILED',
      };
    });
}

/** Normalised input deltas after trim + empty→null collapse. */
interface ApplyDeltas {
  company: string | null;
  jobTitle: string | null;
  headline: string | null;
  location: string | null;
  first_name: string | null;
  last_name: string | null;
}

function normalizeParams(params: ApplyDiffParams): ApplyDeltas {
  return {
    company: trimToNull(params.applyCompany ?? null),
    jobTitle: trimToNull(params.applyJobTitle ?? null),
    headline: trimToNull(params.applyHeadline ?? null),
    location: trimToNull(params.applyLocation ?? null),
    first_name: trimToNull(params.applyFirstName ?? null),
    last_name: trimToNull(params.applyLastName ?? null),
  };
}

function isNoChangesRequest(d: ApplyDeltas): boolean {
  return Object.values(d).every((value) => !value);
}

type RelationOutcome =
  | { success: true; observationsCreated: number; relationsChanged: number }
  | { success: false; error: string };

/** Relation-level changes (Story 44.3 — company / job_title). */
async function applyRelationDeltas(
  params: ApplyDiffParams,
  deltas: ApplyDeltas,
  deps: ApplyDiffDeps,
  stamp: { now: string; source: string }
): Promise<RelationOutcome> {
  if (deltas.company === null && deltas.jobTitle === null) {
    return { success: true, observationsCreated: 0, relationsChanged: 0 };
  }
  const current = await readCurrentEmployment(params.contactId, {
    entityService: deps.entityService,
    relationService: deps.relationService,
  });
  if (!current) {
    if (params.createEmploymentIfMissing && deltas.company !== null) {
      return createFirstEmployment({
        contactId: params.contactId,
        company: deltas.company,
        jobTitle: deltas.jobTitle,
        deps,
        resolveCompany: params.resolveCompany,
        ...stamp,
      });
    }
    return { success: false, error: 'LINKEDIN_DIFF_NO_CURRENT_EMPLOYMENT' };
  }
  return applyRelationLevelChanges({
    contactId: params.contactId,
    deltas: { company: deltas.company, jobTitle: deltas.jobTitle },
    current,
    deps,
    resolveCompany: params.resolveCompany,
    ...stamp,
  });
}

export async function runApplyDiff(
  params: ApplyDiffParams,
  deps: ApplyDiffDeps
): Promise<ServiceResult<ApplyDiffResult>> {
  const deltas = normalizeParams(params);
  const now = new Date().toISOString();
  const source = params.sourceLabel ?? `linkedin_diff_${now}`;

  if (isNoChangesRequest(deltas)) {
    recordNoChangesObservation(deps, params.contactId, now, source);
    // Story 55.1: a no-change check still verifies the contact against the
    // source. Stamp inside the same transaction using the same `now`.
    await deps.entityService.markVerified(params.contactId, now);
    return {
      success: true,
      data: {
        observationsCreated: 1,
        relationsChanged: 0,
        noChangesRecorded: true,
      },
    };
  }

  const relationOutcome = await applyRelationDeltas(params, deltas, deps, {
    now,
    source,
  });
  if (!relationOutcome.success) return relationOutcome;

  // Contact-level changes (Story 44.4 — headline / location; 77.2 — name).
  const contactOutcome = await applyContactLevelChanges(
    params.contactId,
    deltas,
    deps,
    source
  );
  if (!contactOutcome.success) return contactOutcome;

  // Story 55.1: an applied diff (relation and/or contact-scalar change) is a
  // verification event. Stamp inside the same transaction using the same `now`.
  if (params.markVerified !== false) {
    await deps.entityService.markVerified(params.contactId, now);
  }

  return {
    success: true,
    data: {
      observationsCreated:
        relationOutcome.observationsCreated +
        contactOutcome.observationsCreated,
      relationsChanged: relationOutcome.relationsChanged,
      noChangesRecorded: false,
    },
  };
}
