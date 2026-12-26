// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 — `RelationshipValidator` rules for person-to-person relations,
 * split out to keep the validator under the max-lines limit.
 *
 * - Endpoints: a person type links two `Contact` entities ("knows links two
 *   people").
 * - One row per fact: a create is refused when an undeleted relation holds
 *   the same fact in the same direction (ended or not: the unique index
 *   ignores `is_current`), or a current one holds it in the reverse direction
 *   for a symmetric type / the inverse (`reports_to`↔`manages`) — the message
 *   names the stored relation. The rule lives in the validator, so IPC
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
  TypeCompatibilityRule,
  ValidationContext,
  ValidationResult,
  ValidationRule,
} from './RelationshipValidator.types';

/** Entity type of a person: person relations link two of these. */
export const PERSON_ENTITY_TYPE = 'Contact';

interface StoredPersonFact {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: PersonRelationType;
}

/**
 * The endpoint check for a person type — one plain message when either end
 * is not a person — or null for any other relation type.
 */
export function personEndpointResult(
  context: ValidationContext
): ValidationResult | null {
  if (!isPersonRelationType(context.relation_type)) return null;
  return endpointsArePeople(context)
    ? { valid: true, errors: [] }
    : { valid: false, errors: [`${context.relation_type} links two people`] };
}

function endpointsArePeople(context: ValidationContext): boolean {
  return (
    context.from_entity?.type === PERSON_ENTITY_TYPE &&
    context.to_entity?.type === PERSON_ENTITY_TYPE
  );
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
      if (!endpointsArePeople(context)) {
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
      };
    },
  };
}

/** The current relation holding the same fact, or null. */
async function findDuplicatePersonFact(
  db: IDatabaseAccess,
  fromEntityId: string,
  toEntityId: string,
  type: PersonRelationType
): Promise<StoredPersonFact | null> {
  // Same direction: any undeleted row, ended or not — that is what
  // `idx_relations_unique_active` (WHERE deleted_at IS NULL) refuses, so the
  // user gets the naming message instead of a raw UNIQUE error. Reverse /
  // inverse: current rows only (an ended reverse is a past fact).
  // `relation_type = NULL` never matches, so a directed type without an
  // inverse only checks the same direction.
  const reverseType = reversePersonRelationType(type);
  const rows = await db.all(
    `
    SELECT from_entity_id, to_entity_id, relation_type FROM relations
    WHERE deleted_at IS NULL AND (
      (from_entity_id = ? AND to_entity_id = ? AND relation_type = ?)
      OR (is_current = 1
        AND from_entity_id = ? AND to_entity_id = ? AND relation_type = ?)
    )
    LIMIT 1
  `,
    [fromEntityId, toEntityId, type, toEntityId, fromEntityId, reverseType]
  );
  const row = rows[0] as StoredPersonFact | undefined;
  return row && isPersonRelationType(row.relation_type) ? row : null;
}

/** "Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz knows Ana Ruiz" */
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

/** A person's name for messages: stored name, else first + last, else id. */
function personDisplayName(entity: {
  id?: string;
  name?: string | null;
  properties?: Record<string, unknown>;
}): string {
  if (entity?.name) return entity.name;
  const p = entity?.properties ?? {};
  const first = typeof p.first_name === 'string' ? p.first_name : '';
  const last = typeof p.last_name === 'string' ? p.last_name : '';
  return `${first} ${last}`.trim() || entity?.id || 'Unknown contact';
}
