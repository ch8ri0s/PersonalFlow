// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 — the one person-to-person relation vocabulary.
 *
 * The single source for the IPC Zod enum (`relationSchemas.ts`), the MCP
 * vocabulary (`link-contacts`' type enum) and the `RelationType` union. Drift
 * tests fail when any of them lists a person type this module lacks (or the
 * reverse).
 *
 * One row per relation: a symmetric type is read in both directions, and
 * `reports_to(A,B)` is the same fact as `manages(B,A)`. `RelationshipValidator`
 * refuses a create whose reverse or inverse is already current.
 *
 * Keep this module pure (no node, electron, service or JSON imports) so the
 * renderer, main and the MCP catalog can all import it.
 */

export const PERSON_RELATION_TYPES = [
  'knows',
  'colleague_of',
  'classmate_of',
  'neighbor_of',
  'family_of',
  'reports_to',
  'manages',
  'mentored_by',
  'referred_by',
  'introduced_by',
] as const;

export type PersonRelationType = (typeof PERSON_RELATION_TYPES)[number];

/** Types that hold the same fact whichever endpoint is `from`. */
export const SYMMETRIC_PERSON_RELATION_TYPES: ReadonlySet<PersonRelationType> =
  new Set<PersonRelationType>([
    'knows',
    'colleague_of',
    'classmate_of',
    'neighbor_of',
    'family_of',
  ]);

/** Directed types whose reverse direction is another type (same fact). */
export const INVERSE_PERSON_RELATION: Readonly<
  Partial<Record<PersonRelationType, PersonRelationType>>
> = {
  reports_to: 'manages',
  manages: 'reports_to',
};

const INVERSE_LOOKUP: ReadonlyMap<PersonRelationType, PersonRelationType> =
  new Map(
    Object.entries(INVERSE_PERSON_RELATION) as Array<
      [PersonRelationType, PersonRelationType]
    >
  );

/** Side of a relation a contact is on: the `from` or the `to` endpoint. */
export type PersonRelationSide = 'from' | 'to';

/**
 * English wording used by main-process messages (no i18n there), read as
 * "<from name> <phrase.from> <to name>". `to` is the wording from the `to`
 * contact's side ("Ben manages Ana" for `reports_to(Ana, Ben)`). UI text comes
 * from the `relationTypes.<type>.<side>` i18n keys instead.
 */
export const PERSON_RELATION_PHRASES: Readonly<
  Record<PersonRelationType, { from: string; to: string }>
> = {
  knows: { from: 'knows', to: 'knows' },
  colleague_of: { from: 'is a colleague of', to: 'is a colleague of' },
  classmate_of: { from: 'is a classmate of', to: 'is a classmate of' },
  neighbor_of: { from: 'is a neighbor of', to: 'is a neighbor of' },
  family_of: { from: 'is family of', to: 'is family of' },
  reports_to: { from: 'reports to', to: 'manages' },
  manages: { from: 'manages', to: 'reports to' },
  mentored_by: { from: 'is mentored by', to: 'mentors' },
  referred_by: { from: 'was referred by', to: 'referred' },
  introduced_by: { from: 'was introduced by', to: 'introduced' },
};

export function isPersonRelationType(
  value: unknown
): value is PersonRelationType {
  return (
    typeof value === 'string' &&
    (PERSON_RELATION_TYPES as readonly string[]).includes(value)
  );
}

/**
 * The type that holds the same fact read from the other endpoint: the type
 * itself when symmetric, the inverse for `reports_to`/`manages`, `null` for
 * other directed types (their reverse is a different fact).
 */
export function reversePersonRelationType(
  type: PersonRelationType
): PersonRelationType | null {
  if (SYMMETRIC_PERSON_RELATION_TYPES.has(type)) return type;
  return INVERSE_LOOKUP.get(type) ?? null;
}

/** i18n key for a type worded from one side, e.g. `relationTypes.reports_to.from`. */
export function personRelationLabelKey(
  type: PersonRelationType,
  side: PersonRelationSide
): `relationTypes.${PersonRelationType}.${PersonRelationSide}` {
  return `relationTypes.${type}.${side}`;
}

/**
 * Story 95.2 — `code` of a create refused because the person fact is already
 * stored. `details` then carries the stored relation (from/to ids and names,
 * type, whether it has ended) so the app words the refusal itself.
 */
export const DUPLICATE_RELATION_CODE = 'DUPLICATE_RELATION';
