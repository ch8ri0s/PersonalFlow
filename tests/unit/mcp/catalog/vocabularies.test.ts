// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 drift guard: `link-contacts` (LINK_RELATION_TYPES) and the
 * `RelationType` union carry exactly the shared person-to-person list, plus
 * the three non-person links the tool also writes.
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import {
  FIND_PATH_MAX_DEPTH,
  LINK_RELATION_TYPES,
} from '../../../../src/mcp/catalog/vocabularies';
import { MAX_INTRODUCTIONS } from '../../../../src/services/kg/search/IntroPathService';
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

describe('FIND_PATH_MAX_DEPTH (Story 95.6)', () => {
  it('equals the intro-path finder depth limit', () => {
    expect(FIND_PATH_MAX_DEPTH).toBe(MAX_INTRODUCTIONS);
  });
});
