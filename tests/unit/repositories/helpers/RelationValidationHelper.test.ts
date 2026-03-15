// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationValidationHelper Unit Tests
 *
 * Covers all validation branches in validateRelationData:
 * - Happy path: valid create and update data
 * - from_entity_id: missing, empty string, wrong type
 * - to_entity_id: missing, empty string, wrong type
 * - relation_type: missing, empty string, wrong type
 * - properties field: wrong type (non-object), valid object
 * - confidence field: below 0, above 1, non-number, boundary values
 * - isCreateData heuristic: triggered by any required field present
 * - Mixed error accumulation
 */

import { describe, it, expect } from 'vitest';
import { validateRelationData } from '../../../../src/repositories/helpers/RelationValidationHelper';
import type {
  RelationCreateData,
  RelationUpdateData,
} from '../../../../src/repositories/interfaces/IRelationRepository';

// Minimal valid create data used as a baseline
const validCreateData: RelationCreateData = {
  from_entity_id: 'entity-1',
  to_entity_id: 'entity-2',
  relation_type: 'works_at',
  properties: {},
};

describe('validateRelationData', () => {
  describe('valid data', () => {
    it('returns valid=true with no errors for minimal create data', () => {
      const result = validateRelationData(validCreateData);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true with all optional fields populated', () => {
      const data: RelationCreateData = {
        ...validCreateData,
        properties: { since: '2020-01-01' },
        confidence: 0.95,
        source: 'linkedin',
      };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for empty update data (no required fields → isCreateData=false)', () => {
      const data: RelationUpdateData = {};
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for update data that only changes confidence', () => {
      const data: RelationUpdateData = { confidence: 0.75 };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for update data that only changes properties', () => {
      const data: RelationUpdateData = { properties: { note: 'reviewed' } };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('accepts confidence of exactly 0', () => {
      const data: RelationCreateData = { ...validCreateData, confidence: 0 };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
    });

    it('accepts confidence of exactly 1', () => {
      const data: RelationCreateData = { ...validCreateData, confidence: 1 };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
    });
  });

  describe('from_entity_id validation', () => {
    it('returns error when from_entity_id is an empty string', () => {
      const data: RelationCreateData = {
        ...validCreateData,
        from_entity_id: '',
      };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'from_entity_id is required and must be a string'
      );
    });

    it('returns error when from_entity_id is not a string', () => {
      const data = {
        ...validCreateData,
        from_entity_id: 123,
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'from_entity_id is required and must be a string'
      );
    });

    it('requires from_entity_id when to_entity_id is present (isCreateData heuristic)', () => {
      // Providing to_entity_id triggers isCreateData=true,
      // which means all three required fields are expected.
      const data = {
        to_entity_id: 'entity-2',
        relation_type: 'works_at',
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'from_entity_id is required and must be a string'
      );
    });
  });

  describe('to_entity_id validation', () => {
    it('returns error when to_entity_id is an empty string', () => {
      const data: RelationCreateData = { ...validCreateData, to_entity_id: '' };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'to_entity_id is required and must be a string'
      );
    });

    it('returns error when to_entity_id is not a string', () => {
      const data = {
        ...validCreateData,
        to_entity_id: null,
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'to_entity_id is required and must be a string'
      );
    });

    it('requires to_entity_id when from_entity_id is present (isCreateData heuristic)', () => {
      const data = {
        from_entity_id: 'entity-1',
        relation_type: 'works_at',
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'to_entity_id is required and must be a string'
      );
    });
  });

  describe('relation_type validation', () => {
    it('returns error when relation_type is an empty string', () => {
      const data: RelationCreateData = {
        ...validCreateData,
        relation_type: '',
      };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Relation type is required and must be a string'
      );
    });

    it('returns error when relation_type is not a string', () => {
      const data = {
        ...validCreateData,
        relation_type: 42,
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Relation type is required and must be a string'
      );
    });

    it('requires relation_type when from_entity_id is present (isCreateData heuristic)', () => {
      const data = {
        from_entity_id: 'entity-1',
        to_entity_id: 'entity-2',
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Relation type is required and must be a string'
      );
    });
  });

  describe('isCreateData heuristic', () => {
    it('sets isCreateData=true when only relation_type is present and requires the other two', () => {
      const data = {
        relation_type: 'works_at',
      } as unknown as RelationUpdateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'from_entity_id is required and must be a string'
      );
      expect(result.errors).toContain(
        'to_entity_id is required and must be a string'
      );
    });

    it('does NOT set isCreateData when only confidence is provided', () => {
      // confidence is not one of the three required fields, so isCreateData=false
      const data: RelationUpdateData = { confidence: 0.9 };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
    });
  });

  describe('properties validation', () => {
    it('returns error when properties is not an object', () => {
      const data = {
        ...validCreateData,
        properties: 'invalid',
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Relation properties must be an object');
    });

    it('returns error when properties is a number', () => {
      const data = {
        ...validCreateData,
        properties: 123,
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Relation properties must be an object');
    });

    it('does not validate properties when the field is absent', () => {
      // Update with only confidence — properties key not present
      const data: RelationUpdateData = { confidence: 0.5 };
      const result = validateRelationData(data);
      expect(result.errors).not.toContain(
        'Relation properties must be an object'
      );
    });

    it('accepts properties = undefined (key absent via spread)', () => {
      // undefined means field absent — no validation fires
      const data: RelationUpdateData = { properties: undefined };
      const result = validateRelationData(data);
      // 'properties' in data is true but value is undefined — skip path
      expect(result.errors).not.toContain(
        'Relation properties must be an object'
      );
    });

    it('accepts deeply nested object as properties', () => {
      const data: RelationCreateData = {
        ...validCreateData,
        properties: { meta: { source: 'manual', tags: ['a', 'b'] } },
      };
      const result = validateRelationData(data);
      expect(result.valid).toBe(true);
    });
  });

  describe('confidence validation', () => {
    it('returns error when confidence is below 0', () => {
      const data: RelationCreateData = { ...validCreateData, confidence: -0.1 };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('returns error when confidence is above 1', () => {
      const data: RelationCreateData = { ...validCreateData, confidence: 1.01 };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('returns error when confidence is a string', () => {
      const data = {
        ...validCreateData,
        confidence: 'high',
      } as unknown as RelationCreateData;
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('skips validation when confidence is undefined', () => {
      const data: RelationUpdateData = { confidence: undefined };
      const result = validateRelationData(data);
      expect(result.errors).not.toContain(
        'Confidence must be a number between 0 and 1'
      );
    });
  });

  describe('error accumulation', () => {
    it('collects all three required-field errors at once', () => {
      const data: RelationCreateData = {
        from_entity_id: '',
        to_entity_id: '',
        relation_type: '',
        properties: {},
      };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'from_entity_id is required and must be a string'
      );
      expect(result.errors).toContain(
        'to_entity_id is required and must be a string'
      );
      expect(result.errors).toContain(
        'Relation type is required and must be a string'
      );
      expect(result.errors).toHaveLength(3);
    });

    it('combines relation_type and confidence errors', () => {
      const data: RelationCreateData = {
        ...validCreateData,
        relation_type: '',
        confidence: 5,
      };
      const result = validateRelationData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Relation type is required and must be a string'
      );
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
      expect(result.errors).toHaveLength(2);
    });
  });
});
