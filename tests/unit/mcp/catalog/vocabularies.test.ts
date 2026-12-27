// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 drift guard: `link-contacts` (LINK_RELATION_TYPES) and the
 * `RelationType` union carry exactly the shared person-to-person list, plus
 * the three non-person links the tool also writes.
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import { LINK_RELATION_TYPES } from '../../../../src/mcp/catalog/vocabularies';
import {
  PERSON_RELATION_TYPES,
  isPersonRelationType,
  type PersonRelationType,
} from '../../../../src/shared/relations/personRelationTypes';
import type { RelationType } from '../../../../src/services/kg/RelationshipService.types';

describe('LINK_RELATION_TYPES (Story 95.1)', () => {
  it.each(PERSON_RELATION_TYPES)('includes the person type %s', (type) => {
    expect(LINK_RELATION_TYPES).toContain(type);
  });

  it('adds only met_at, works_at and formerly_at beside the person types', () => {
    expect(
      LINK_RELATION_TYPES.filter((type) => !isPersonRelationType(type))
    ).toEqual(['met_at', 'works_at', 'formerly_at']);
  });

  it('does not list the legacy `colleagues` type', () => {
    expect(LINK_RELATION_TYPES as readonly string[]).not.toContain(
      'colleagues'
    );
  });
});

describe('RelationType union (Story 95.1)', () => {
  it('contains every person type', () => {
    expectTypeOf<PersonRelationType>().toExtend<RelationType>();
  });
});
