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
import type {
  Entity,
  EntityType,
  EntityUpdateData,
} from '../../types/kg/entity.types';
import type {
  CreateRelationOptions,
  Relation,
} from '../../services/kg/RelationshipService.types';
import type { ServiceResult } from '../../types/services';
import type { ObservationCreateData } from '../../repositories/ObservationRepository';
import { logger } from '../../utils/logger';
import {
  readCurrentEmployment,
  type CurrentEmployment,
  type EntityLookupLike,
  type RelationQueryLookupLike,
} from './linkedinTabContactResolver';
import type { LinkedInProfileFieldRead } from './linkedinTabBrowserService';
import { applyRelationLevelChanges } from './linkedinTabDiffRelationApply';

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

function trimToNull(value: string | null | undefined): string | null {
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

export interface RelationshipServiceLike extends RelationQueryLookupLike {
  endRelation(
    id: string,
    asOfDate: string,
    userId?: string
  ): Promise<ServiceResult<Relation>>;
  createRelation(
    options: CreateRelationOptions
  ): Promise<ServiceResult<Relation>>;
  updateRelation(
    id: string,
    updates: { properties?: Record<string, unknown> },
    userId?: string
  ): Promise<ServiceResult<Relation>>;
}

export interface EntityWriteServiceLike extends EntityLookupLike {
  createEntity(options: {
    type: EntityType;
    name?: string;
    data: Record<string, unknown>;
    userId?: string;
    confidence?: number;
    source?: string;
  }): Promise<ServiceResult<Entity>>;
  queryEntities(
    filters: { type?: EntityType; properties?: Record<string, unknown> },
    options?: { limit?: number }
  ): Promise<ServiceResult<{ entities: Entity[] }>>;
  /**
   * Story 44.4: update a contact entity's scalar properties
   * (headline / location).
   *
   * Story 44.2 P10 hooked `kg:entity:update` to auto-write an audit
   * observation when the IPC caller attaches an `observation:` payload.
   * `EntityUpdateData` deliberately has NO `observation` field — the
   * apply-diff handler writes observations explicitly inside its own
   * transaction, and this type prevents the double-write that would
   * happen if the IPC payload shape leaked into this surface.
   */
  updateEntity(
    id: string,
    updates: EntityUpdateData
  ): Promise<ServiceResult<Entity>>;
}

export interface ObservationWriteLike {
  create(observation: ObservationCreateData): void;
}

export interface TransactionLike {
  withTransaction<T>(fn: () => Promise<T>): Promise<T>;
}

export interface ApplyDiffDeps {
  entityService: EntityWriteServiceLike;
  relationService: RelationshipServiceLike;
  observationRepository: ObservationWriteLike;
  transactionManager: TransactionLike;
}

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
}

function normalizeParams(params: ApplyDiffParams): ApplyDeltas {
  return {
    company: trimToNull(params.applyCompany ?? null),
    jobTitle: trimToNull(params.applyJobTitle ?? null),
    headline: trimToNull(params.applyHeadline ?? null),
    location: trimToNull(params.applyLocation ?? null),
  };
}

function isNoChangesRequest(d: ApplyDeltas): boolean {
  return !d.company && !d.jobTitle && !d.headline && !d.location;
}

async function runApplyDiff(
  params: ApplyDiffParams,
  deps: ApplyDiffDeps
): Promise<ServiceResult<ApplyDiffResult>> {
  const deltas = normalizeParams(params);
  const now = new Date().toISOString();
  const source = `linkedin_diff_${now}`;

  if (isNoChangesRequest(deltas)) {
    recordNoChangesObservation(deps, params.contactId, now, source);
    return {
      success: true,
      data: {
        observationsCreated: 1,
        relationsChanged: 0,
        noChangesRecorded: true,
      },
    };
  }

  // Relation-level changes (Story 44.3 — company / job_title).
  const needsCurrent = deltas.company !== null || deltas.jobTitle !== null;
  let relationOutcome:
    | { success: true; observationsCreated: number; relationsChanged: number }
    | { success: false; error: string } = {
    success: true,
    observationsCreated: 0,
    relationsChanged: 0,
  };
  if (needsCurrent) {
    const current = await readCurrentEmployment(params.contactId, {
      entityService: deps.entityService,
      relationService: deps.relationService,
    });
    if (!current) {
      return { success: false, error: 'LINKEDIN_DIFF_NO_CURRENT_EMPLOYMENT' };
    }
    relationOutcome = await applyRelationLevelChanges({
      contactId: params.contactId,
      deltas: { company: deltas.company, jobTitle: deltas.jobTitle },
      current,
      deps,
      now,
      source,
    });
  }
  if (!relationOutcome.success) return relationOutcome;

  // Contact-level changes (Story 44.4 — headline / location).
  const contactOutcome = await applyContactLevelChanges(
    params.contactId,
    deltas,
    deps,
    source
  );
  if (!contactOutcome.success) return contactOutcome;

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
