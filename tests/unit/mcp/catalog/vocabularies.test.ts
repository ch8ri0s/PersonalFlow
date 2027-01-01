// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 drift guard: the `RelationType` union carries the shared
 * person-to-person list. Story 95.7: `link-contacts` takes exactly that list
 * (no `met_at` / `works_at` / `formerly_at`).
 */
import { describe, it, expect, expectTypeOf } from 'vitest';
import { FIND_PATH_MAX_DEPTH } from '../../../../src/mcp/catalog/vocabularies';
import { LINK_CONTACTS } from '../../../../src/mcp/catalog/entries';
import { MAX_INTRODUCTIONS } from '../../../../src/services/kg/search/IntroPathService';
import {
  PERSON_RELATION_TYPES,
  type PersonRelationType,
} from '../../../../src/shared/relations/personRelationTypes';
import type { RelationType } from '../../../../src/services/kg/RelationshipService.types';

describe('link-contacts type vocabulary (Story 95.7)', () => {
  it('is exactly the shared person list', () => {
    const typeSchema = LINK_CONTACTS.input.shape.type;
    expect(typeSchema.options).toEqual([...PERSON_RELATION_TYPES]);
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
