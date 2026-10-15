// SPDX-License-Identifier: EUPL-1.2
/**
 * Field-presence predicates for Epic 49 gap analysis.
 *
 * One definition of "the graph knows X" for email, phone, LinkedIn and
 * company/role, shared by `GapAnalysisService` and the legacy
 * `InsightsService` insight rules so the two never disagree on the same
 * contact. A value counts as present only when it carries real content: a
 * blank string, `['']` or `[{ value: '' }]` is absence, not data.
 */

import type { Relation } from '../RelationshipService.types';

/** Object keys that may hold the actual value inside an array entry. */
const VALUE_KEYS = [
  'value',
  'address',
  'email',
  'number',
  'phone',
  'url',
  'profile_url',
] as const;

/** True for a non-blank string, or an array holding at least one such value. */
export function hasMeaningfulValue(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.some(hasMeaningfulValue);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return VALUE_KEYS.some((key) => hasMeaningfulValue(record[key]));
  }
  return false;
}

function anyPresent(
  properties: Record<string, unknown>,
  keys: readonly string[]
): boolean {
  return keys.some((key) => hasMeaningfulValue(properties[key]));
}

function hasOutgoing(
  entityId: string,
  relations: Relation[],
  type: string
): boolean {
  return relations.some(
    (r) => r.relation_type === type && r.from_entity_id === entityId
  );
}

/** A `has_social_profile` relation counts as LinkedIn only when it says so. */
function isLinkedinProfileRelation(r: Relation): boolean {
  const props = (r.properties ?? {}) as Record<string, unknown>;
  return [props.platform, props.url, props.profile_url].some(
    (v) => typeof v === 'string' && /linkedin/i.test(v)
  );
}

export function hasEmail(
  entityId: string,
  properties: Record<string, unknown>,
  relations: Relation[]
): boolean {
  return (
    hasOutgoing(entityId, relations, 'has_email') ||
    anyPresent(properties, ['emails', 'email'])
  );
}

export function hasPhone(
  entityId: string,
  properties: Record<string, unknown>,
  relations: Relation[]
): boolean {
  return (
    hasOutgoing(entityId, relations, 'has_phone') ||
    anyPresent(properties, ['phones', 'phone'])
  );
}

export function hasLinkedin(
  entityId: string,
  properties: Record<string, unknown>,
  relations: Relation[]
): boolean {
  return (
    relations.some(
      (r) =>
        r.relation_type === 'has_social_profile' &&
        r.from_entity_id === entityId &&
        isLinkedinProfileRelation(r)
    ) || anyPresent(properties, ['linkedin_url', 'linkedin'])
  );
}

export function hasRole(properties: Record<string, unknown>): boolean {
  return anyPresent(properties, ['job_title', 'title', 'current_position']);
}

export function hasTypedCompany(properties: Record<string, unknown>): boolean {
  return anyPresent(properties, ['company', 'company_name', 'company_id']);
}
