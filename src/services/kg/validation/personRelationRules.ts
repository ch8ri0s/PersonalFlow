// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 — `RelationshipValidator` rules for person-to-person relations,
 * split out to keep the validator under the max-lines limit.
 *
 * - Endpoints: a person type links two `Contact` entities ("knows links two
 *   people"). One exception (Story 95.3): `knows` from the single `User`
 *   entity to a `Contact` is the "I know them" marker. `Contact → User`,
 *   `User → non-Contact` and every other person type from `User` stay
 *   refused.
 * - One row per fact: a create is refused when an undeleted relation holds
 *   the same fact in the same direction (ended or not: the unique index
 *   ignores `is_current`), or in the reverse direction for a symmetric type /
 *   the inverse (`reports_to`↔`manages`), ended or not (Story 95.2) — the
 *   message names the stored relation, and `duplicate` carries it for the
 *   app to word. The rule lives in the validator, so IPC
 *   `kg:relation:create` and MCP `link-contacts` both hit it.
 */
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import {
  PERSON_RELATION_PHRASES,
  PERSON_RELATION_TYPES,
  isPersonRelationType,
  reversePersonRelationType,
  type PersonRelationType,
} from '../../../shared/relations/personRelationTypes';
import type {
  PersonDuplicateRefusal,
  TypeCompatibilityRule,
  ValidationContext,
  ValidationResult,
  ValidationRule,
} from './RelationshipValidator.types';

/** Entity type of a person: person relations link two of these. */
export const PERSON_ENTITY_TYPE = 'Contact';

/** Entity type of the app's single user (the "I know them" origin). */
export const USER_ENTITY_TYPE = 'User';

/** The relation type of the "I know them" marker (Story 95.3). */
export const KNOWN_PERSONALLY_RELATION_TYPE = 'knows';

interface StoredPersonFact {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: PersonRelationType;
  is_current: number;
}

/**
 * The endpoint check for a person type — one plain message when either end
 * is not a person — or null for any other relation type.
 */
export function personEndpointResult(
  context: ValidationContext
): ValidationResult | null {
  if (!isPersonRelationType(context.relation_type)) return null;
  return endpointsAllowed(context)
    ? { valid: true, errors: [] }
    : { valid: false, errors: [`${context.relation_type} links two people`] };
}

function endpointsArePeople(context: ValidationContext): boolean {
  return (
    context.from_entity?.type === PERSON_ENTITY_TYPE &&
    context.to_entity?.type === PERSON_ENTITY_TYPE
  );
}

/** `knows` from the `User` entity to a `Contact`: the "I know them" marker. */
function isKnownPersonallyMarker(context: ValidationContext): boolean {
  return (
    context.relation_type === KNOWN_PERSONALLY_RELATION_TYPE &&
    context.from_entity?.type === USER_ENTITY_TYPE &&
    context.to_entity?.type === PERSON_ENTITY_TYPE
  );
}

/** Two people, or the User → Contact `knows` marker. */
function endpointsAllowed(context: ValidationContext): boolean {
  return endpointsArePeople(context) || isKnownPersonallyMarker(context);
}

/**
 * Register the person-type rules on the validator's maps: Contact↔Contact
 * endpoints and `no_duplicate_person_fact`. Uses `set`, so re-running the
 * defaults never stacks a second copy of the error.
 */
export function registerPersonRelationRules(
  db: IDatabaseAccess,
  maps: {
    typeCompatibilityRules: Map<string, TypeCompatibilityRule>;
    customValidators: Map<string, ValidationRule[]>;
  }
): void {
  for (const type of PERSON_RELATION_TYPES) {
    maps.typeCompatibilityRules.set(type, {
      from_types: [PERSON_ENTITY_TYPE],
      to_types: [PERSON_ENTITY_TYPE],
    });
    maps.customValidators.set(type, [createPersonDuplicateRule(db, type)]);
  }
}

/** The `no_duplicate_person_fact` rule for one person type. */
export function createPersonDuplicateRule(
  db: IDatabaseAccess,
  type: PersonRelationType
): ValidationRule {
  return {
    name: 'no_duplicate_person_fact',
    severity: 'error',
    validate: async (context: ValidationContext) => {
      // The marker is checked too: a second User → Contact `knows` row is
      // refused here (switching on again reopens the row instead).
      if (!endpointsAllowed(context)) {
        return { valid: true, errors: [] }; // the endpoint check reports it
      }
      const stored = await findDuplicatePersonFact(
        db,
        context.from_entity_id,
        context.to_entity_id,
        type
      );
      if (!stored) return { valid: true, errors: [] };
      return {
        valid: false,
        errors: [describeDuplicatePersonFact(context, stored)],
        duplicate: duplicateRefusal(context, stored),
      };
    },
  };
}

/** The undeleted relation holding the same fact (current first), or null. */
async function findDuplicatePersonFact(
  db: IDatabaseAccess,
  fromEntityId: string,
  toEntityId: string,
  type: PersonRelationType
): Promise<StoredPersonFact | null> {
  // Any undeleted row holding the fact, ended or not, in either direction.
  // Same direction: that is what `idx_relations_unique_active` (WHERE
  // deleted_at IS NULL) refuses, so the user gets the naming message instead
  // of a raw UNIQUE error. Reverse / inverse: an ended reverse is the same
  // fact recorded under Past, and re-adding it is refused too (Story 95.2) —
  // the ended row is never reopened. A current blocking row wins the LIMIT.
  // `relation_type = NULL` never matches, so a directed type without an
  // inverse only checks the same direction.
  const reverseType = reversePersonRelationType(type);
  const rows = await db.all(
    `
    SELECT from_entity_id, to_entity_id, relation_type, is_current FROM relations
    WHERE deleted_at IS NULL AND (
      (from_entity_id = ? AND to_entity_id = ? AND relation_type = ?)
      OR (from_entity_id = ? AND to_entity_id = ? AND relation_type = ?)
    )
    ORDER BY is_current DESC
    LIMIT 1
  `,
    [fromEntityId, toEntityId, type, toEntityId, fromEntityId, reverseType]
  );
  const row = rows[0] as StoredPersonFact | undefined;
  return row && isPersonRelationType(row.relation_type) ? row : null;
}

/**
 * "Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz".
 * English for MCP assistants and logs-free callers; the app words the
 * refusal itself from {@link duplicateRefusal} (Story 95.2).
 */
function describeDuplicatePersonFact(
  context: ValidationContext,
  stored: StoredPersonFact
): string {
  const fromName = personDisplayName(context.from_entity);
  const toName = personDisplayName(context.to_entity);
  const nameOf = (id: string): string =>
    id === context.from_entity_id ? fromName : toName;
  const phrase = PERSON_RELATION_PHRASES[stored.relation_type].from;
  return (
    `${fromName} and ${toName} are already recorded: ` +
    `${nameOf(stored.from_entity_id)} ${phrase} ${nameOf(stored.to_entity_id)}`
  );
}

/** The stored relation as a structured refusal the app can word (95.2). */
function duplicateRefusal(
  context: ValidationContext,
  stored: StoredPersonFact
): PersonDuplicateRefusal {
  const nameOf = (id: string): string | null =>
    personStoredName(
      id === context.from_entity_id ? context.from_entity : context.to_entity
    );
  return {
    from_entity_id: stored.from_entity_id,
    from_name: nameOf(stored.from_entity_id),
    to_entity_id: stored.to_entity_id,
    to_name: nameOf(stored.to_entity_id),
    relation_type: stored.relation_type,
    is_ended: Number(stored.is_current) !== 1,
  };
}

interface PersonEntity {
  id?: string;
  name?: string | null;
  properties?: Record<string, unknown>;
}

/** A person's real name: stored name, else first + last, else null. */
function personStoredName(entity: PersonEntity): string | null {
  if (entity?.name) return entity.name;
  const p = entity?.properties ?? {};
  const first = typeof p.first_name === 'string' ? p.first_name : '';
  const last = typeof p.last_name === 'string' ? p.last_name : '';
  return `${first} ${last}`.trim() || null;
}

/** A person's name for messages: the real name, else the id. */
function personDisplayName(entity: PersonEntity): string {
  return personStoredName(entity) ?? entity?.id ?? 'Unknown contact';
}
