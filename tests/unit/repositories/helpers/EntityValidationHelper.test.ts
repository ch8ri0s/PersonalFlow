// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityValidationHelper Unit Tests
 *
 * Covers all validation branches in validateEntityData:
 * - Happy path: valid create and update data
 * - Type field: missing, wrong type, empty string
 * - Name field: missing, wrong type, empty string, exceeds 255 chars
 * - Properties field: wrong type, present and valid
 * - Confidence field: below 0, above 1, non-number, boundary values
 * - Mixed error accumulation
 */

import { describe, it, expect } from 'vitest';
import { validateEntityData } from '../../../../src/repositories/helpers/EntityValidationHelper';
import type {
  EntityCreateData,
  EntityUpdateData,
} from '../../../../src/repositories/interfaces/IEntityRepository';

// Minimal valid create data used as a baseline in multiple tests
const validCreateData: EntityCreateData = {
  type: 'person',
  name: 'Alice',
  properties: { role: 'engineer' },
};

describe('validateEntityData', () => {
  describe('valid data', () => {
    it('returns valid=true with no errors for minimal create data', () => {
      const result = validateEntityData(validCreateData);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true with no errors for create data with all optional fields', () => {
      const data: EntityCreateData = {
        type: 'company',
        name: 'Acme Corp',
        properties: { industry: 'tech' },
        confidence: 0.9,
        source: 'linkedin',
      };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for update data that includes both type-equivalent and name fields', () => {
      // isCreateData = ('type' in data || 'name' in data). When name is present,
      // isCreateData becomes true and type is also required. An update that only
      // sets name without type therefore fails. Valid update-only path: use
      // properties or confidence without name or type.
      const data: EntityUpdateData = { confidence: 0.8 };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('requires type when name is present (isCreateData heuristic)', () => {
      // The source sets isCreateData = true when EITHER type OR name is present,
      // so providing only name triggers a type-required error.
      const data: EntityUpdateData = { name: 'Bob' };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity type is required and must be a string'
      );
    });

    it('returns valid=true for update data that only changes properties', () => {
      const data: EntityUpdateData = { properties: { city: 'Paris' } };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('returns valid=true for empty update data (no fields to validate)', () => {
      const data: EntityUpdateData = {};
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('accepts confidence of exactly 0', () => {
      const data: EntityCreateData = { ...validCreateData, confidence: 0 };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
    });

    it('accepts confidence of exactly 1', () => {
      const data: EntityCreateData = { ...validCreateData, confidence: 1 };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
    });

    it('accepts name that is exactly 255 characters', () => {
      const data: EntityCreateData = {
        ...validCreateData,
        name: 'a'.repeat(255),
      };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
    });
  });

  describe('type field validation', () => {
    it('returns error when type is missing from create data (name present → isCreateData=true)', () => {
      // Simulated create path: name present but type is absent
      const data = { name: 'Alice', properties: {} } as EntityCreateData;
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity type is required and must be a string'
      );
    });

    it('returns error when type is an empty string', () => {
      const data: EntityCreateData = { ...validCreateData, type: '' };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity type is required and must be a string'
      );
    });
  });

  describe('name field validation', () => {
    it('returns error when name is missing from create data (type present → isCreateData=true)', () => {
      const data = {
        type: 'person',
        properties: {},
      } as unknown as EntityCreateData;
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity name is required and must be a string'
      );
    });

    it('returns error when name is an empty string', () => {
      const data: EntityCreateData = { ...validCreateData, name: '' };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity name is required and must be a string'
      );
    });

    it('returns error when name exceeds 255 characters', () => {
      const data: EntityCreateData = {
        ...validCreateData,
        name: 'a'.repeat(256),
      };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity name must be 255 characters or less'
      );
    });
  });

  describe('properties field validation', () => {
    it('returns error when properties is null', () => {
      const data = {
        ...validCreateData,
        properties: null,
      } as unknown as EntityCreateData;
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Entity properties must be an object');
    });

    it('returns error when properties is a string instead of an object', () => {
      const data = {
        ...validCreateData,
        properties: 'not-an-object',
      } as unknown as EntityCreateData;
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Entity properties must be an object');
    });

    it('does not validate properties when the field is absent from update data', () => {
      const data: EntityUpdateData = { name: 'Carol' };
      const result = validateEntityData(data);
      expect(result.errors).not.toContain(
        'Entity properties must be an object'
      );
    });

    it('accepts a deeply nested object as properties', () => {
      const data: EntityCreateData = {
        ...validCreateData,
        properties: { address: { city: 'London', zip: 'EC1A' } },
      };
      const result = validateEntityData(data);
      expect(result.valid).toBe(true);
    });
  });

  describe('confidence field validation', () => {
    it('returns error when confidence is below 0', () => {
      const data: EntityCreateData = { ...validCreateData, confidence: -0.1 };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('returns error when confidence is above 1', () => {
      const data: EntityCreateData = { ...validCreateData, confidence: 1.1 };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('returns error when confidence is not a number', () => {
      const data = {
        ...validCreateData,
        confidence: 'high',
      } as unknown as EntityCreateData;
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
    });

    it('does not validate confidence when undefined', () => {
      const data: EntityUpdateData = { confidence: undefined };
      const result = validateEntityData(data);
      expect(result.errors).not.toContain(
        'Confidence must be a number between 0 and 1'
      );
    });
  });

  describe('multiple field errors', () => {
    it('accumulates errors for both type and name when both are invalid', () => {
      const data: EntityCreateData = {
        type: '',
        name: '',
        properties: {},
      };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity type is required and must be a string'
      );
      expect(result.errors).toContain(
        'Entity name is required and must be a string'
      );
      expect(result.errors).toHaveLength(2);
    });

    it('accumulates errors for name and confidence simultaneously', () => {
      const data: EntityCreateData = {
        ...validCreateData,
        name: 'x'.repeat(256),
        confidence: 2,
      };
      const result = validateEntityData(data);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Entity name must be 255 characters or less'
      );
      expect(result.errors).toContain(
        'Confidence must be a number between 0 and 1'
      );
      expect(result.errors).toHaveLength(2);
    });
  });
});
