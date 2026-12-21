// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.3 — relation-level apply helpers (company / job_title).
 *
 * The original `linkedinTabDiff.ts` carried both the relation-level
 * apply path (44.3) and the contact-scalar apply path (44.4). Story
 * 44.4 split each apply path into its own sibling module so the main
 * orchestrator file stays under the `max-lines` ceiling and each
 * apply surface can be reviewed in isolation.
 *
 * The helpers here handle company-rotation (end the prior `works_at`,
 * create a new one) and job-title-only updates on the existing
 * relation. Observations are emitted on BOTH the contact and the
 * relation entity, per Story 44.3 AC7.
 *
 * All operations are pure dependency injection — tests do not need
 * any electron or sqlite plumbing.
 */

import { randomUUID } from 'node:crypto';
import type { Entity, EntityType } from '../../types/kg/entity.types';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { CurrentEmployment } from './linkedinTabContactResolver';
import type {
  ApplyDiffDeps,
  EntityWriteServiceLike,
  ObservationWriteLike,
} from './linkedinTabDiffDeps';

// The relation-level apply path needs to know whether to rotate the
// works_at relation (company changed) or just patch its job_title
// (title-only change). These types are local to this module —
// `linkedinTabDiff.ts`'s `runApplyDiff` calls `applyRelationLevelChanges`
// with the four-field delta and lets this module sort out which
// branch to take.

/**
 * Story 77.2 — how a company name becomes the Company entity a `works_at`
 * points to. Default: {@link findOrCreateCompany} (exact name). A proposal
 * merge passes one that matches like approval does (id, domain, name).
 */
export type CompanyResolver = (name: string) => Promise<ServiceResult<Entity>>;

export interface RelationDeltas {
  company: string | null;
  jobTitle: string | null;
}

export interface RelationApplyOutcome {
  success: true;
  observationsCreated: number;
  relationsChanged: number;
}

const OBSERVATION_TYPE_DIFF_APPLIED = 'linkedin_diff_applied';
const OBSERVATION_CATEGORY = 'integration';

function equalsCI(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

/**
 * Narrow a full ISO timestamp (`2026-07-12T09:30:00.000Z`) to a DATE-shaped
 * `YYYY-MM-DD` string. `works_at`'s `properties.start_date` feeds the
 * `works_at_start_date` VIRTUAL column and its lexicographic range index
 * (Story 56.1 / ADR-015 / migration 20260712000000), which compares dates as
 * strings — so the stored value MUST be date-only, never a full timestamp.
 * Exported so the capture-reconcile engine derives the SAME shape.
 */
export function toDateOnly(isoTimestamp: string): string {
  return isoTimestamp.slice(0, 10);
}

interface RotateCompanyArgs {
  deps: ApplyDiffDeps;
  resolveCompany?: CompanyResolver;
  contactId: string;
  current: CurrentEmployment;
  applyCompany: string;
  applyJobTitle: string | null;
  now: string;
  source: string;
}

interface RotateCompanyResult {
  success: true;
  appliedRelationId: string;
  observationsCreated: number;
}

async function rotateCompanyRelation(
  args: RotateCompanyArgs
): Promise<RotateCompanyResult | { success: false; error: string }> {
  const { deps, contactId, current, applyCompany, applyJobTitle, now, source } =
    args;
  const targetCompany = await (
    args.resolveCompany ??
    ((name: string) => findOrCreateCompany(name, deps.entityService))
  )(applyCompany);
  if (!targetCompany.success || !targetCompany.data) {
    return {
      success: false,
      error: targetCompany.error ?? 'LINKEDIN_DIFF_COMPANY_LOOKUP_FAILED',
    };
  }
  // Story 77.2: a resolver may match the current employer under another
  // name (same domain) — then there is nothing to rotate.
  if (targetCompany.data.id === current.company.id) {
    return {
      success: true,
      appliedRelationId: current.relationId,
      observationsCreated: 0,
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
      // `start_date` (DATE-shaped) feeds the works_at_start_date VIRTUAL
      // column / range index (Story 56.1); `valid_from` kept for back-compat.
      start_date: toDateOnly(now),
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

export interface EmitFieldObservationParams {
  contactId: string;
  relationId: string;
  field: 'company' | 'job_title';
  prior: string | null;
  next: string;
  source: string;
  observationRepository: ObservationWriteLike;
}

/**
 * Emit a single audit observation for an applied relation-level field
 * (`company` or `job_title`). The `observations` table FKs
 * `entity_id → entities(id)`, so we can't write a second observation
 * keyed by the works_at relation UUID — relations live in a different
 * table. The `relation_id` traceability we used to record on the
 * relation-side observation is now embedded in `properties.relation_id`
 * on the contact-side observation, which keeps the audit complete and
 * the FK satisfied.
 *
 * Exported (Story 50.5) so the capture-reconcile engine can emit the
 * SAME observation shape (`field` / `prior_value` / `new_value` /
 * `relation_id`, `linkedin_diff_applied`) for matched-capture applies —
 * existing consumers of this file are unaffected, this is an additive
 * export only.
 */
export function emitFieldAppliedObservations(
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
    relation_id: relationId,
  };
  observationRepository.create({
    id: randomUUID(),
    entity_id: contactId,
    observation_type: OBSERVATION_TYPE_DIFF_APPLIED,
    category: OBSERVATION_CATEGORY,
    content,
    properties,
    confidence: 1,
    source,
  });
  return 1;
}

function companyNameMatches(entity: Entity, name: string): boolean {
  const wanted = name.trim().toLocaleLowerCase();
  if (!wanted) return false;
  const column = (entity.name ?? '').trim().toLocaleLowerCase();
  const raw =
    entity.properties && typeof entity.properties === 'object'
      ? (entity.properties as { name?: unknown }).name
      : undefined;
  const fromProps =
    typeof raw === 'string' ? raw.trim().toLocaleLowerCase() : '';
  // When properties.name is present it is authoritative — a LIMIT 1 row
  // whose entities.name matches but JSON name does not must not become the
  // employer. Legacy rows with only the column name still match via column.
  if (fromProps) return fromProps === wanted;
  return column === wanted;
}

/**
 * Look up a Company entity by exact name, creating one when absent.
 *
 * Exported (Story 50.5) so the capture-reconcile engine's Branch A
 * (create the contact's FIRST works_at relation from a matched
 * capture) reuses the exact same lookup-or-create semantics as the
 * embedded-tab rotation path — no divergent company-matching logic.
 */
export async function findOrCreateCompany(
  name: string,
  entityService: EntityWriteServiceLike,
  /** Story 77.2: the creating caller's source and extra data (domain). */
  create: {
    source?: string;
    data?: Record<string, unknown>;
    userId?: string;
  } = {}
): Promise<ServiceResult<Entity>> {
  const key = name.trim();
  if (!key) {
    return { success: false, error: 'INVALID_COMPANY_NAME' };
  }

  const queryResult = await entityService.queryEntities(
    { type: 'Company' as EntityType, properties: { name: key } },
    { limit: 1 }
  );
  if (!queryResult.success) {
    return {
      success: false,
      error: queryResult.error ?? 'COMPANY_LOOKUP_FAILED',
    };
  }

  const hits = queryResult.data?.entities;
  const candidate = hits && hits.length > 0 ? hits[0] : undefined;
  // `properties.name` must actually match. A dropped allowlist filter (or
  // LIMIT 1 on an unfiltered Company scan) used to return the first company
  // in the graph and attach the contact's works_at to the wrong employer.
  if (candidate && companyNameMatches(candidate, key)) {
    return { success: true, data: candidate };
  }
  return entityService.createEntity({
    type: 'Company' as EntityType,
    name: key,
    data: { ...create.data, name: key },
    source: create.source ?? 'linkedin_diff',
    ...(create.userId ? { userId: create.userId } : {}),
  });
}

/**
 * Apply Story 44.3's relation-level deltas (company / job_title).
 *
 * Reads the current employment, computes which deltas (if any)
 * actually differ from the stored values after case-insensitive
 * comparison, then rotates the relation (company change) OR patches
 * the existing relation's `job_title` property. Each applied field
 * emits TWO observations — one on the contact, one on the relation.
 */
export async function applyRelationLevelChanges(args: {
  contactId: string;
  deltas: RelationDeltas;
  current: CurrentEmployment;
  deps: ApplyDiffDeps;
  now: string;
  source: string;
  resolveCompany?: CompanyResolver;
}): Promise<RelationApplyOutcome | { success: false; error: string }> {
  const { contactId, deltas, current, deps, now, source } = args;

  const companyDelta =
    deltas.company !== null && !equalsCI(deltas.company, current.company.name)
      ? deltas.company
      : null;
  const titleDelta =
    deltas.jobTitle !== null && !equalsCI(deltas.jobTitle, current.jobTitle)
      ? deltas.jobTitle
      : null;

  let observationsCreated = 0;
  let relationsChanged = 0;
  let appliedRelationId = current.relationId;

  if (companyDelta !== null) {
    const result = await rotateCompanyRelation({
      deps,
      resolveCompany: args.resolveCompany,
      contactId,
      current,
      applyCompany: companyDelta,
      applyJobTitle: titleDelta,
      now,
      source,
    });
    if (!result.success) return result;
    appliedRelationId = result.appliedRelationId;
    observationsCreated += result.observationsCreated;
    relationsChanged = 1;
  } else if (titleDelta !== null) {
    const result = await updateJobTitleOnly(deps, current, titleDelta);
    if (!result.success) return result;
    relationsChanged = 1;
  }

  if (titleDelta !== null) {
    observationsCreated += emitFieldAppliedObservations({
      contactId,
      relationId: appliedRelationId,
      field: 'job_title',
      prior: current.jobTitle,
      next: titleDelta,
      source,
      observationRepository: deps.observationRepository,
    });
  }

  return { success: true, observationsCreated, relationsChanged };
}

/**
 * Story 77.2 — the contact has no current employment and the caller opted
 * in (`createEmploymentIfMissing`): create its FIRST `works_at` to the named
 * company (looked up by exact name, created when absent) instead of failing
 * with `LINKEDIN_DIFF_NO_CURRENT_EMPLOYMENT`. One `company` observation on
 * the contact, the same shape as a rotation's. Same semantics as the
 * capture-reconcile engine's Branch A, without its deferred observations.
 */
export async function createFirstEmployment(args: {
  contactId: string;
  company: string;
  jobTitle: string | null;
  deps: ApplyDiffDeps;
  now: string;
  source: string;
  resolveCompany?: CompanyResolver;
}): Promise<RelationApplyOutcome | { success: false; error: string }> {
  const { contactId, company, jobTitle, deps, now, source } = args;
  const companyResult = await (
    args.resolveCompany ??
    ((name: string) => findOrCreateCompany(name, deps.entityService))
  )(company);
  if (!companyResult.success || !companyResult.data) {
    return {
      success: false,
      error: companyResult.error ?? 'COMPANY_LOOKUP_FAILED',
    };
  }
  const relationResult = await deps.relationService.createRelation({
    from: contactId,
    to: companyResult.data.id,
    type: 'works_at',
    properties: {
      is_current: true,
      start_date: toDateOnly(now),
      valid_from: now,
      ...(jobTitle ? { job_title: jobTitle } : {}),
    },
    source,
  });
  if (!relationResult.success || !relationResult.data) {
    return {
      success: false,
      error: relationResult.error ?? 'CREATE_WORKS_AT_FAILED',
    };
  }
  const observationsCreated = emitFieldAppliedObservations({
    contactId,
    relationId: relationResult.data.id,
    field: 'company',
    prior: null,
    next: company,
    source,
    observationRepository: deps.observationRepository,
  });
  return { success: true, observationsCreated, relationsChanged: 1 };
}
