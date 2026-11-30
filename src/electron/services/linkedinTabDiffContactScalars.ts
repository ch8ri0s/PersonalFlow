// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 44.4 — contact-entity scalar apply helpers.
 *
 * Story 44.3 shipped the relation-level diff/apply (`company`,
 * `job_title` on the `works_at` relation) in `linkedinTabDiff.ts`.
 * Story 44.4 added two more fields stored on the contact entity
 * itself (`headline`, `location`) — this module holds the apply path
 * for those scalars so the main diff file stays under the
 * `max-lines` budget.
 *
 * The relation-level and contact-level apply paths are independent —
 * they read from different stores and emit different observations —
 * but they both run inside `applyProfileDiff`'s single SQLite
 * transaction. Failures on either side roll back the entire diff.
 *
 * **Double-observation guard (Story 44.2 P10):** writes here go
 * through `entityService.updateEntity(id, EntityUpdateData)`. The
 * `EntityUpdateData` type has NO `observation` field by design —
 * Story 44.2 P10's auto-observation hook only fires when callers
 * route through `kg:entity:update` IPC with an `observation:`
 * payload. The explicit `observationRepository.create` calls below
 * are the SINGLE audit trail for diff-applied contact scalars.
 */

import { randomUUID } from 'node:crypto';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type {
  ApplyDiffDeps,
  ObservationWriteLike,
} from './linkedinTabDiffDeps';

/**
 * Identity of the contact-entity-level fields: Story 44.4's headline /
 * location, plus Story 77.2's name parts (a merged agent proposal's name).
 */
export type ContactScalarField =
  'headline' | 'location' | 'first_name' | 'last_name';

/**
 * Snapshot of the contact entity's headline + location used by both
 * the diff comparison (`computeProfileDiff`) and the apply path. The
 * read happens once per check or apply call.
 */
export interface StoredContactScalars {
  headline: string | null;
  location: string | null;
}

/**
 * Normalised input deltas after `trim → empty-to-null`. The same
 * shape used by `linkedinTabDiff.ts`'s `runApplyDiff`; defined here
 * locally as `ContactDeltas` to keep this module standalone.
 */
export interface ContactDeltas {
  headline: string | null;
  location: string | null;
  /** Story 77.2 — only the proposal-merge caller sets the name parts. */
  first_name?: string | null;
  last_name?: string | null;
}

/** Prior values of every contact scalar the apply path may write. */
type PriorContactScalars = Record<ContactScalarField, string | null>;

export interface ContactApplyOutcome {
  success: true;
  observationsCreated: number;
}

const OBSERVATION_TYPE_DIFF_APPLIED = 'linkedin_diff_applied';
const OBSERVATION_CATEGORY = 'integration';
const CONTACT_SCALAR_FIELDS: readonly ContactScalarField[] = [
  'headline',
  'location',
  'first_name',
  'last_name',
];

function deltaFor(
  deltas: ContactDeltas,
  field: ContactScalarField
): string | null {
  return deltas[field] ?? null;
}

function equalsCI(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return false;
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();
}

function readScalarProperty(
  props: Record<string, unknown>,
  key: ContactScalarField
): string | null {
  const v = props[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/**
 * Read `headline` + `location` off a contact entity's `properties` for
 * diff comparison. Story 44.2's `kg:linkedin-tab:check-updates` handler
 * has its own copy of this exact logic (`readContactScalars` in
 * `linkedinTabHandlers.ts`) — left untouched to avoid churning the
 * embedded-tab handler file. This export (Story 50.5) gives the
 * capture-reconcile engine the same read without duplicating it a
 * second time.
 */
export function readStoredContactScalars(
  properties: Record<string, unknown> | null | undefined
): StoredContactScalars {
  return {
    headline: readScalarProperty(properties ?? {}, 'headline'),
    location: readScalarProperty(properties ?? {}, 'location'),
  };
}

function buildPropertyUpdates(
  deltas: ContactDeltas,
  prior: PriorContactScalars
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  for (const field of CONTACT_SCALAR_FIELDS) {
    const next = deltaFor(deltas, field);
    if (next !== null && !equalsCI(next, prior[field])) {
      updates[field] = next;
    }
  }
  return updates;
}

interface EmitParams {
  contactId: string;
  field: ContactScalarField;
  prior: string | null;
  next: string;
  source: string;
  observationRepository: ObservationWriteLike;
}

function emitContactScalarObservation(params: EmitParams): void {
  const priorRendered = params.prior ?? '(unset)';
  params.observationRepository.create({
    id: randomUUID(),
    entity_id: params.contactId,
    observation_type: OBSERVATION_TYPE_DIFF_APPLIED,
    category: OBSERVATION_CATEGORY,
    content: `linkedin_diff applied: ${params.field}: "${priorRendered}" -> "${params.next}"`,
    properties: {
      field: params.field,
      prior_value: params.prior,
      new_value: params.next,
    },
    confidence: 1,
    source: params.source,
  });
}

function emitAllAppliedObservations(args: {
  contactId: string;
  deltas: ContactDeltas;
  prior: PriorContactScalars;
  propertyUpdates: Record<string, unknown>;
  source: string;
  observationRepository: ObservationWriteLike;
}): number {
  let count = 0;
  for (const field of CONTACT_SCALAR_FIELDS) {
    if (!(field in args.propertyUpdates)) continue;
    const next = deltaFor(args.deltas, field);
    if (next === null) continue;
    emitContactScalarObservation({
      contactId: args.contactId,
      field,
      prior: args.prior[field],
      next,
      source: args.source,
      observationRepository: args.observationRepository,
    });
    count += 1;
  }
  return count;
}

/**
 * Apply the contact-level scalars (Story 44.4's headline / location; Story
 * 77.2's first / last name).
 *
 * Reads the contact entity once for prior values, applies any deltas
 * in a SINGLE `entityService.updateEntity` call (so the kg:change
 * broadcast fires once rather than per-field), and emits one
 * contact-side observation per applied field. No relation-side
 * observation — these fields are not on the works_at relation.
 */
export async function applyContactLevelChanges(
  contactId: string,
  deltas: ContactDeltas,
  deps: ApplyDiffDeps,
  source: string
): Promise<ContactApplyOutcome | { success: false; error: string }> {
  if (CONTACT_SCALAR_FIELDS.every((f) => deltaFor(deltas, f) === null)) {
    return { success: true, observationsCreated: 0 };
  }

  const entityResult = await deps.entityService.getEntity(contactId);
  if (!entityResult.success || !entityResult.data) {
    return { success: false, error: 'LINKEDIN_DIFF_CONTACT_NOT_FOUND' };
  }
  const storedProps = (entityResult.data.properties ?? {}) as Record<
    string,
    unknown
  >;
  const prior: PriorContactScalars = {
    headline: readScalarProperty(storedProps, 'headline'),
    location: readScalarProperty(storedProps, 'location'),
    first_name: readScalarProperty(storedProps, 'first_name'),
    last_name: readScalarProperty(storedProps, 'last_name'),
  };

  const propertyUpdates = buildPropertyUpdates(deltas, prior);
  if (Object.keys(propertyUpdates).length === 0) {
    return { success: true, observationsCreated: 0 };
  }

  const updateResult = await deps.entityService.updateEntity(contactId, {
    properties: propertyUpdates,
  });
  if (!updateResult.success) {
    return {
      success: false,
      error: updateResult.error ?? 'LINKEDIN_DIFF_UPDATE_CONTACT_FAILED',
    };
  }

  const observationsCreated = emitAllAppliedObservations({
    contactId,
    deltas,
    prior,
    propertyUpdates,
    source,
    observationRepository: deps.observationRepository,
  });
  return { success: true, observationsCreated };
}

// Re-export `ServiceResult` so consumers can declare matching error
// shapes without importing from the deep types path twice.
export type { ServiceResult };
