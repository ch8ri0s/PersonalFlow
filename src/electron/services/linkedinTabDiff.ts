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
import type { Entity, EntityType } from '../../types/kg/entity.types';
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

/** Single field difference detected between LinkedIn DOM and stored data. */
export interface LinkedInDiffEntry {
  field: 'company' | 'job_title';
  stored: string | null;
  linkedin: string | null;
}

/**
 * Compute the field-by-field diff between what was read from the
 * LinkedIn profile DOM and what's currently stored on the contact's
 * active employment.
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
}): LinkedInDiffEntry[] {
  const { linkedin, stored } = params;
  const diff: LinkedInDiffEntry[] = [];

  const linkedinCompany = trimToNull(linkedin.company);
  const linkedinTitle = trimToNull(linkedin.jobTitle);
  const storedCompany = trimToNull(stored?.company.name ?? null);
  const storedTitle = trimToNull(stored?.jobTitle ?? null);

  if (linkedinCompany && !equalsCI(linkedinCompany, storedCompany)) {
    diff.push({
      field: 'company',
      stored: storedCompany,
      linkedin: linkedinCompany,
    });
  }
  if (linkedinTitle && !equalsCI(linkedinTitle, storedTitle)) {
    diff.push({
      field: 'job_title',
      stored: storedTitle,
      linkedin: linkedinTitle,
    });
  }
  return diff;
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
}

export interface ApplyDiffResult {
  observationsCreated: number;
  relationsChanged: number;
  /** True when no fields changed and only the check timestamp was recorded. */
  noChangesRecorded: boolean;
}

const OBSERVATION_TYPE_DIFF_APPLIED = 'linkedin_diff_applied';
const OBSERVATION_TYPE_DIFF_CHECKED = 'linkedin_diff_checked';
const OBSERVATION_CATEGORY = 'integration';

interface RotateCompanyResult {
  success: true;
  appliedRelationId: string;
  observationsCreated: number;
}
interface RotateCompanyFailure {
  success: false;
  error: string;
}

interface RotateCompanyArgs {
  deps: ApplyDiffDeps;
  contactId: string;
  current: CurrentEmployment;
  applyCompany: string;
  applyJobTitle: string | null;
  now: string;
  source: string;
}

async function rotateCompanyRelation(
  args: RotateCompanyArgs
): Promise<RotateCompanyResult | RotateCompanyFailure> {
  const { deps, contactId, current, applyCompany, applyJobTitle, now, source } =
    args;
  const targetCompany = await findOrCreateCompany(
    applyCompany,
    deps.entityService
  );
  if (!targetCompany.success || !targetCompany.data) {
    return {
      success: false,
      error: targetCompany.error ?? 'LINKEDIN_DIFF_COMPANY_LOOKUP_FAILED',
    };
  }
  const endResult = await deps.relationService.endRelation(
    current.relationId,
    now
  );
  if (!endResult.success) {
    return {
      success: false,
      error: endResult.error ?? 'LINKEDIN_DIFF_END_RELATION_FAILED',
    };
  }
  const newRelationResult = await deps.relationService.createRelation({
    from: contactId,
    to: targetCompany.data.id,
    type: 'works_at',
    properties: {
      is_current: true,
      valid_from: now,
      job_title: applyJobTitle ?? current.jobTitle ?? undefined,
    },
    source,
  });
  if (!newRelationResult.success || !newRelationResult.data) {
    return {
      success: false,
      error: newRelationResult.error ?? 'LINKEDIN_DIFF_CREATE_RELATION_FAILED',
    };
  }
  const observationsCreated = emitFieldAppliedObservations({
    contactId,
    relationId: newRelationResult.data.id,
    field: 'company',
    prior: current.company.name,
    next: applyCompany,
    source,
    observationRepository: deps.observationRepository,
  });
  return {
    success: true,
    appliedRelationId: newRelationResult.data.id,
    observationsCreated,
  };
}

async function updateJobTitleOnly(
  deps: ApplyDiffDeps,
  current: CurrentEmployment,
  applyJobTitle: string
): Promise<{ success: true } | { success: false; error: string }> {
  const updateResult = await deps.relationService.updateRelation(
    current.relationId,
    { properties: { job_title: applyJobTitle } }
  );
  if (!updateResult.success) {
    return {
      success: false,
      error: updateResult.error ?? 'LINKEDIN_DIFF_UPDATE_RELATION_FAILED',
    };
  }
  return { success: true };
}

function recordNoChangesObservation(
  deps: ApplyDiffDeps,
  contactId: string,
  now: string,
  source: string
): void {
  deps.observationRepository.create({
    id: randomUUID(),
    entity_id: contactId,
    type: OBSERVATION_TYPE_DIFF_CHECKED,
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

async function runApplyDiff(
  params: ApplyDiffParams,
  deps: ApplyDiffDeps
): Promise<ServiceResult<ApplyDiffResult>> {
  const applyCompany = trimToNull(params.applyCompany ?? null);
  const applyJobTitle = trimToNull(params.applyJobTitle ?? null);
  const now = new Date().toISOString();
  const source = `linkedin_diff_${now}`;

  if (!applyCompany && !applyJobTitle) {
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

  const current = await readCurrentEmployment(params.contactId, {
    entityService: deps.entityService,
    relationService: deps.relationService,
  });
  if (!current) {
    return { success: false, error: 'LINKEDIN_DIFF_NO_CURRENT_EMPLOYMENT' };
  }

  let observationsCreated = 0;
  let relationsChanged = 0;
  let appliedRelationId = current.relationId;

  // Narrow the change deltas into local `string` values where applicable.
  // Naming the narrowed values lets TS propagate the non-null type into
  // each branch without per-call `!` assertions (which Sonar S4325
  // flags as unnecessary anyway).
  const companyDelta =
    applyCompany !== null && !equalsCI(applyCompany, current.company.name)
      ? applyCompany
      : null;
  const titleDelta =
    applyJobTitle !== null && !equalsCI(applyJobTitle, current.jobTitle)
      ? applyJobTitle
      : null;

  if (companyDelta !== null) {
    const result = await rotateCompanyRelation({
      deps,
      contactId: params.contactId,
      current,
      applyCompany: companyDelta,
      applyJobTitle: titleDelta,
      now,
      source,
    });
    if (!result.success) return { success: false, error: result.error };
    appliedRelationId = result.appliedRelationId;
    observationsCreated += result.observationsCreated;
    relationsChanged = 1;
  } else if (titleDelta !== null) {
    const result = await updateJobTitleOnly(deps, current, titleDelta);
    if (!result.success) return { success: false, error: result.error };
    relationsChanged = 1;
  }

  if (titleDelta !== null) {
    observationsCreated += emitFieldAppliedObservations({
      contactId: params.contactId,
      relationId: appliedRelationId,
      field: 'job_title',
      prior: current.jobTitle,
      next: titleDelta,
      source,
      observationRepository: deps.observationRepository,
    });
  }

  return {
    success: true,
    data: { observationsCreated, relationsChanged, noChangesRecorded: false },
  };
}

interface EmitFieldObservationParams {
  contactId: string;
  relationId: string;
  field: 'company' | 'job_title';
  prior: string | null;
  next: string;
  source: string;
  observationRepository: ObservationWriteLike;
}

function emitFieldAppliedObservations(
  params: EmitFieldObservationParams
): number {
  const {
    contactId,
    relationId,
    field,
    prior,
    next,
    source,
    observationRepository,
  } = params;
  const priorRendered = prior ?? '(unset)';
  const content = `linkedin_diff applied: ${field}: "${priorRendered}" -> "${next}"`;
  const properties: Record<string, unknown> = {
    field,
    prior_value: prior,
    new_value: next,
  };
  observationRepository.create({
    id: randomUUID(),
    entity_id: contactId,
    type: OBSERVATION_TYPE_DIFF_APPLIED,
    category: OBSERVATION_CATEGORY,
    content,
    properties,
    confidence: 1,
    source,
  });
  observationRepository.create({
    id: randomUUID(),
    entity_id: relationId,
    type: OBSERVATION_TYPE_DIFF_APPLIED,
    category: OBSERVATION_CATEGORY,
    content,
    properties,
    confidence: 1,
    source,
  });
  return 2;
}

async function findOrCreateCompany(
  name: string,
  entityService: EntityWriteServiceLike
): Promise<ServiceResult<Entity>> {
  const queryResult = await entityService.queryEntities(
    { type: 'Company', properties: { name } },
    { limit: 1 }
  );
  if (
    queryResult.success &&
    queryResult.data &&
    queryResult.data.entities.length > 0
  ) {
    return { success: true, data: queryResult.data.entities[0] };
  }
  return entityService.createEntity({
    type: 'Company',
    name,
    data: { name },
    source: 'linkedin_diff',
  });
}
