/**
 * MergeFieldSelectionService Unit Tests
 *
 * Tests for field option generation, relation options, validation, and preview building.
 * TDD: Tests written before implementation.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MergeFieldSelectionService } from '../../../../../../src/services/kg/workflows/merge/MergeFieldSelectionService';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';
import type { MergeFieldSelections } from '../../../../../../src/types/merge';

// Helper to create test contact entities
function createTestContact(overrides: {
  id?: string;
  first_name?: string;
  last_name?: string;
  company_id?: string | null;
  company_name?: string | null;
}): Entity {
  // Use nullish coalescing to preserve empty strings
  const firstName = overrides.first_name ?? 'Test';
  const lastName = overrides.last_name ?? 'User';
  return {
    id: overrides.id || `contact-${Math.random().toString(36).substr(2, 9)}`,
    type: 'Contact',
    name: `${firstName} ${lastName}`.trim() || 'Unknown',
    properties: {
      first_name: firstName,
      last_name: lastName,
      company_id: overrides.company_id ?? null,
      company_name: overrides.company_name ?? null,
    },
    confidence: 0.9,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
  } as Entity;
}

// Helper to create test relation (email/phone)
function createTestRelation(overrides: {
  id?: string;
  value: string;
  type?: string;
  source_contact_id: string;
  is_primary?: boolean;
  relation_type: 'has_email' | 'has_phone';
}) {
  return {
    id: overrides.id || `rel-${Math.random().toString(36).substr(2, 9)}`,
    from_entity_id: overrides.source_contact_id,
    to_entity_id: `${overrides.relation_type === 'has_email' ? 'email' : 'phone'}-${Math.random().toString(36).substr(2, 9)}`,
    relation_type: overrides.relation_type,
    properties: {
      value: overrides.value,
      type: overrides.type,
      is_primary: overrides.is_primary ?? false,
    },
    is_current: true,
  };
}

describe('MergeFieldSelectionService', () => {
  let service: MergeFieldSelectionService;

  beforeEach(() => {
    service = new MergeFieldSelectionService();
  });

  describe('generateFieldOptions', () => {
    it('should de-duplicate identical values (2 "Alice" → 1 option)', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Alice', last_name: 'Jones' }),
        createTestContact({ id: 'c3', first_name: 'Bob', last_name: 'Smith' }),
      ];

      const options = service.generateFieldOptions(candidates, 'first_name');

      expect(options).toHaveLength(2);
      expect(options.map((o) => o.value)).toContain('Alice');
      expect(options.map((o) => o.value)).toContain('Bob');
    });

    it('should track source_entity_ids for each unique value', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Alice', last_name: 'Jones' }),
        createTestContact({ id: 'c3', first_name: 'Bob', last_name: 'Smith' }),
      ];

      const options = service.generateFieldOptions(candidates, 'first_name');

      const aliceOption = options.find((o) => o.value === 'Alice');
      expect(aliceOption?.source_entity_ids).toHaveLength(2);
      expect(aliceOption?.source_entity_ids).toContain('c1');
      expect(aliceOption?.source_entity_ids).toContain('c2');

      const bobOption = options.find((o) => o.value === 'Bob');
      expect(bobOption?.source_entity_ids).toHaveLength(1);
      expect(bobOption?.source_entity_ids).toContain('c3');
    });

    it('should set is_auto_selected when all candidates have same value', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Alice', last_name: 'Jones' }),
      ];

      const options = service.generateFieldOptions(candidates, 'first_name');

      expect(options).toHaveLength(1);
      expect(options[0].value).toBe('Alice');
      expect(options[0].is_auto_selected).toBe(true);
    });

    it('should NOT set is_auto_selected when values differ', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Bob', last_name: 'Jones' }),
      ];

      const options = service.generateFieldOptions(candidates, 'first_name');

      expect(options).toHaveLength(2);
      expect(options.every((o) => o.is_auto_selected === false)).toBe(true);
    });

    it('should handle empty/null field values', () => {
      // Create entities directly to ensure empty/undefined values in properties
      const candidates: Entity[] = [
        {
          id: 'c1',
          type: 'Contact',
          name: 'Alice Smith',
          properties: { first_name: 'Alice', last_name: 'Smith' },
          confidence: 0.9,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          is_current: true,
        },
        {
          id: 'c2',
          type: 'Contact',
          name: 'Jones',
          properties: { first_name: '', last_name: 'Jones' }, // Empty string
          confidence: 0.9,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          is_current: true,
        },
        {
          id: 'c3',
          type: 'Contact',
          name: 'Brown',
          properties: { last_name: 'Brown' }, // Missing first_name entirely
          confidence: 0.9,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          is_current: true,
        },
      ];

      const options = service.generateFieldOptions(candidates, 'first_name');

      // Should only include non-empty values
      expect(options).toHaveLength(1);
      expect(options[0].value).toBe('Alice');
    });

    it('should generate display_label with count for shared values', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Alice', last_name: 'Jones' }),
        createTestContact({ id: 'c3', first_name: 'Bob', last_name: 'Smith' }),
      ];

      const options = service.generateFieldOptions(candidates, 'first_name');

      const aliceOption = options.find((o) => o.value === 'Alice');
      expect(aliceOption?.display_label).toContain('Alice');
      expect(aliceOption?.display_label).toContain('2'); // Indicates shared by 2 contacts

      const bobOption = options.find((o) => o.value === 'Bob');
      expect(bobOption?.display_label).toBe('Bob'); // No count for single source
    });
  });

  describe('generateRelationOptions', () => {
    it('should de-duplicate emails by address (case-insensitive)', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Bob', last_name: 'Jones' }),
      ];

      const relations = [
        createTestRelation({
          id: 'e1',
          value: 'alice@example.com',
          source_contact_id: 'c1',
          relation_type: 'has_email',
        }),
        createTestRelation({
          id: 'e2',
          value: 'ALICE@EXAMPLE.COM',
          source_contact_id: 'c2',
          relation_type: 'has_email',
        }),
        createTestRelation({
          id: 'e3',
          value: 'bob@example.com',
          source_contact_id: 'c2',
          relation_type: 'has_email',
        }),
      ];

      const options = service.generateRelationOptions(candidates, relations, 'email');

      // alice@example.com should be de-duplicated (case-insensitive)
      expect(options).toHaveLength(2);
      const values = options.map((o) => o.value.toLowerCase());
      expect(values).toContain('alice@example.com');
      expect(values).toContain('bob@example.com');
    });

    it('should de-duplicate phones by exact value (no normalization)', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Bob', last_name: 'Jones' }),
      ];

      const relations = [
        createTestRelation({
          id: 'p1',
          value: '+1-555-1234',
          source_contact_id: 'c1',
          relation_type: 'has_phone',
        }),
        createTestRelation({
          id: 'p2',
          value: '5551234',
          source_contact_id: 'c2',
          relation_type: 'has_phone',
        }),
      ];

      const options = service.generateRelationOptions(candidates, relations, 'phone');

      // Phones are NOT normalized, so these are different
      expect(options).toHaveLength(2);
      expect(options.map((o) => o.value)).toContain('+1-555-1234');
      expect(options.map((o) => o.value)).toContain('5551234');
    });

    it('should preserve type and is_primary from source relation', () => {
      const candidates = [createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' })];

      const relations = [
        createTestRelation({
          id: 'e1',
          value: 'alice@work.com',
          type: 'work',
          source_contact_id: 'c1',
          is_primary: true,
          relation_type: 'has_email',
        }),
      ];

      const options = service.generateRelationOptions(candidates, relations, 'email');

      expect(options).toHaveLength(1);
      expect(options[0].type).toBe('work');
      expect(options[0].is_primary).toBe(true);
    });

    it('should track source_contact_id for each option', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Bob', last_name: 'Jones' }),
      ];

      const relations = [
        createTestRelation({
          id: 'e1',
          value: 'alice@example.com',
          source_contact_id: 'c1',
          relation_type: 'has_email',
        }),
        createTestRelation({
          id: 'e2',
          value: 'bob@example.com',
          source_contact_id: 'c2',
          relation_type: 'has_email',
        }),
      ];

      const options = service.generateRelationOptions(candidates, relations, 'email');

      const aliceEmail = options.find((o) => o.value === 'alice@example.com');
      expect(aliceEmail?.source_contact_id).toBe('c1');

      const bobEmail = options.find((o) => o.value === 'bob@example.com');
      expect(bobEmail?.source_contact_id).toBe('c2');
    });

    it('should handle contacts with no emails/phones', () => {
      const candidates = [
        createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' }),
        createTestContact({ id: 'c2', first_name: 'Bob', last_name: 'Jones' }),
      ];

      const relations: ReturnType<typeof createTestRelation>[] = []; // Empty

      const options = service.generateRelationOptions(candidates, relations, 'email');

      expect(options).toHaveLength(0);
    });

    it('should handle contacts with 10+ emails', () => {
      const candidates = [createTestContact({ id: 'c1', first_name: 'Alice', last_name: 'Smith' })];

      const relations = Array.from({ length: 15 }, (_, i) =>
        createTestRelation({
          id: `e${i}`,
          value: `email${i}@example.com`,
          source_contact_id: 'c1',
          relation_type: 'has_email',
        })
      );

      const options = service.generateRelationOptions(candidates, relations, 'email');

      expect(options).toHaveLength(15);
    });
  });

  describe('validateSelections', () => {
    it('should fail when first_name is null', () => {
      const selections: MergeFieldSelections = {
        first_name: null,
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          field: 'first_name',
          message: expect.stringContaining('required'),
        })
      );
    });

    it('should fail when first_name is empty string', () => {
      const selections: MergeFieldSelections = {
        first_name: '',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(false);
      expect(result.errors.some((e) => e.field === 'first_name')).toBe(true);
    });

    it('should fail when last_name is null', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: null,
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(false);
      expect(result.errors.some((e) => e.field === 'last_name')).toBe(true);
    });

    it('should fail when last_name is empty string', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: '',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(false);
      expect(result.errors.some((e) => e.field === 'last_name')).toBe(true);
    });

    it('should pass when first_name and last_name are set', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should pass with empty company_id (optional)', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(true);
    });

    it('should pass with empty selected_email_ids (0 emails valid)', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: ['phone-1'],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(true);
    });

    it('should pass with empty selected_phone_ids (0 phones valid)', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: ['email-1'],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(true);
    });

    it('should return multiple errors for multiple missing fields', () => {
      const selections: MergeFieldSelections = {
        first_name: null,
        last_name: null,
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const result = service.validateSelections(selections);

      expect(result.is_valid).toBe(false);
      expect(result.errors).toHaveLength(2);
      expect(result.errors.some((e) => e.field === 'first_name')).toBe(true);
      expect(result.errors.some((e) => e.field === 'last_name')).toBe(true);
    });
  });

  describe('buildPreview', () => {
    it('should generate full_name from first_name + last_name', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const options = {
        first_name_options: [{ value: 'Alice', source_entity_ids: ['c1'], display_label: 'Alice', is_auto_selected: true }],
        last_name_options: [{ value: 'Smith', source_entity_ids: ['c1'], display_label: 'Smith', is_auto_selected: true }],
        company_options: [],
        email_options: [],
        phone_options: [],
      };

      const preview = service.buildPreview(selections, options);

      expect(preview.first_name).toBe('Alice');
      expect(preview.last_name).toBe('Smith');
      expect(preview.full_name).toBe('Alice Smith');
    });

    it('should include company_name when company_id selected', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: 'company-1',
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const options = {
        first_name_options: [{ value: 'Alice', source_entity_ids: ['c1'], display_label: 'Alice', is_auto_selected: true }],
        last_name_options: [{ value: 'Smith', source_entity_ids: ['c1'], display_label: 'Smith', is_auto_selected: true }],
        company_options: [{ value: 'company-1', source_entity_ids: ['c1'], display_label: 'Acme Inc', is_auto_selected: true }],
        email_options: [],
        phone_options: [],
      };

      const preview = service.buildPreview(selections, options);

      expect(preview.company_name).toBe('Acme Inc');
    });

    it('should include null company_name when company_id is null', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const options = {
        first_name_options: [{ value: 'Alice', source_entity_ids: ['c1'], display_label: 'Alice', is_auto_selected: true }],
        last_name_options: [{ value: 'Smith', source_entity_ids: ['c1'], display_label: 'Smith', is_auto_selected: true }],
        company_options: [],
        email_options: [],
        phone_options: [],
      };

      const preview = service.buildPreview(selections, options);

      expect(preview.company_name).toBeNull();
    });

    it('should include only selected emails with their types', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: ['e1', 'e3'],
        selected_phone_ids: [],
      };

      const options = {
        first_name_options: [{ value: 'Alice', source_entity_ids: ['c1'], display_label: 'Alice', is_auto_selected: true }],
        last_name_options: [{ value: 'Smith', source_entity_ids: ['c1'], display_label: 'Smith', is_auto_selected: true }],
        company_options: [],
        email_options: [
          { entity_id: 'e1', value: 'alice@work.com', type: 'work', source_contact_id: 'c1', is_primary: true },
          { entity_id: 'e2', value: 'alice@personal.com', type: 'personal', source_contact_id: 'c1', is_primary: false },
          { entity_id: 'e3', value: 'alice@other.com', type: undefined, source_contact_id: 'c2', is_primary: false },
        ],
        phone_options: [],
      };

      const preview = service.buildPreview(selections, options);

      expect(preview.emails).toHaveLength(2);
      expect(preview.emails.map((e) => e.address)).toContain('alice@work.com');
      expect(preview.emails.map((e) => e.address)).toContain('alice@other.com');
      expect(preview.emails.map((e) => e.address)).not.toContain('alice@personal.com');
    });

    it('should include only selected phones with their types', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: ['p2'],
      };

      const options = {
        first_name_options: [{ value: 'Alice', source_entity_ids: ['c1'], display_label: 'Alice', is_auto_selected: true }],
        last_name_options: [{ value: 'Smith', source_entity_ids: ['c1'], display_label: 'Smith', is_auto_selected: true }],
        company_options: [],
        email_options: [],
        phone_options: [
          { entity_id: 'p1', value: '+1-555-1234', type: 'work', source_contact_id: 'c1', is_primary: true },
          { entity_id: 'p2', value: '+1-555-5678', type: 'mobile', source_contact_id: 'c1', is_primary: false },
        ],
      };

      const preview = service.buildPreview(selections, options);

      expect(preview.phones).toHaveLength(1);
      expect(preview.phones[0].number).toBe('+1-555-5678');
      expect(preview.phones[0].type).toBe('mobile');
    });

    it('should handle empty email/phone selections', () => {
      const selections: MergeFieldSelections = {
        first_name: 'Alice',
        last_name: 'Smith',
        company_id: null,
        selected_email_ids: [],
        selected_phone_ids: [],
      };

      const options = {
        first_name_options: [{ value: 'Alice', source_entity_ids: ['c1'], display_label: 'Alice', is_auto_selected: true }],
        last_name_options: [{ value: 'Smith', source_entity_ids: ['c1'], display_label: 'Smith', is_auto_selected: true }],
        company_options: [],
        email_options: [
          { entity_id: 'e1', value: 'alice@work.com', type: 'work', source_contact_id: 'c1', is_primary: true },
        ],
        phone_options: [
          { entity_id: 'p1', value: '+1-555-1234', type: 'work', source_contact_id: 'c1', is_primary: true },
        ],
      };

      const preview = service.buildPreview(selections, options);

      expect(preview.emails).toHaveLength(0);
      expect(preview.phones).toHaveLength(0);
    });
  });
});
