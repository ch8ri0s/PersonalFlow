// SPDX-License-Identifier: EUPL-1.2
/**
 * Test suite for StructuredOutputValidator
 * Tests Zod schema validation for entities, relationships, and structured outputs
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { StructuredOutputValidator } from '../StructuredOutputValidator';

describe('StructuredOutputValidator', () => {
  let validator: StructuredOutputValidator;

  beforeEach(async () => {
    validator = new StructuredOutputValidator();
    await validator.initialize();
  });

  describe('validateEntity', () => {
    it('should validate a valid Contact entity', async () => {
      const validContact = {
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme Corp',
          title: 'Software Engineer',
        },
        confidence: 0.9,
      };

      const result = await validator.validateEntity(validContact, 'Contact');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
      expect(result.data?.data).toEqual(validContact);
    });

    it('should validate a valid Company entity', async () => {
      const validCompany = {
        type: 'Company',
        name: 'Acme Corporation',
        properties: {
          company_name: 'Acme Corporation',
          industry: 'Technology',
          website: 'https://acme.com',
          location: 'San Francisco, CA',
          founded: '2010',
          size: '100-500',
        },
        confidence: 0.85,
      };

      const result = await validator.validateEntity(validCompany, 'Company');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should validate a valid Email entity', async () => {
      const validEmail = {
        type: 'Email',
        name: 'john@example.com',
        properties: {
          address: 'john@example.com',
          domain: 'example.com',
          is_work: true,
          is_primary: true,
        },
        confidence: 0.95,
      };

      const result = await validator.validateEntity(validEmail, 'Email');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should validate a valid Phone entity', async () => {
      const validPhone = {
        type: 'Phone',
        name: '+1-555-123-4567',
        properties: {
          number: '+1-555-123-4567',
          formatted: '(555) 123-4567',
          country_code: '+1',
          type: 'work',
          is_primary: true,
        },
        confidence: 0.8,
      };

      const result = await validator.validateEntity(validPhone, 'Phone');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should reject invalid email format', async () => {
      const invalidEmail = {
        type: 'Email',
        name: 'invalid-email',
        properties: {
          address: 'invalid-email', // Invalid email format
        },
      };

      const result = await validator.validateEntity(invalidEmail, 'Email');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
      expect(result.data?.errors).toBeDefined();
    });

    it('should reject entity with missing required fields', async () => {
      const incompleteContact = {
        type: 'Contact',
        // Missing 'name' field
        properties: {
          first_name: 'John',
        },
      };

      const result = await validator.validateEntity(
        incompleteContact,
        'Contact'
      );
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
      expect(result.data?.errors?.some((e) => e.path.includes('name'))).toBe(
        true
      );
    });

    it('should reject entity with wrong type', async () => {
      const wrongType = {
        type: 'InvalidType',
        name: 'Test',
        properties: {},
      };

      const result = await validator.validateEntity(wrongType, 'Contact');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
    });

    it('should reject entity below confidence threshold', async () => {
      const lowConfidenceEntity = {
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
        },
        confidence: 0.3,
      };

      const result = await validator.validateEntity(
        lowConfidenceEntity,
        'Contact',
        {
          confidence_threshold: 0.5,
        }
      );
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
      expect(result.data?.formatted_errors?.[0]).toContain(
        'Confidence too low'
      );
    });
  });

  describe('validateEntities', () => {
    it('should validate multiple entities', async () => {
      const entities = [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
          confidence: 0.9,
        },
        {
          type: 'Company',
          name: 'Acme Corp',
          properties: {
            company_name: 'Acme Corp',
            industry: 'Technology',
          },
          confidence: 0.8,
        },
      ];

      const result = await validator.validateEntities(entities);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].success).toBe(true);
      expect(result.data?.[1].success).toBe(true);
    });

    it('should handle mix of valid and invalid entities', async () => {
      const entities = [
        {
          type: 'Contact',
          name: 'John Doe',
          properties: {
            first_name: 'John',
          },
        },
        {
          type: 'Email',
          name: 'invalid-email',
          properties: {
            address: 'invalid-email',
          },
        },
      ];

      const result = await validator.validateEntities(entities);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].success).toBe(true); // Valid contact
      expect(result.data?.[1].success).toBe(false); // Invalid email
    });
  });

  describe('validateRelationship', () => {
    it('should validate a valid relationship', async () => {
      const validRelationship = {
        from_entity_id: '123e4567-e89b-12d3-a456-426614174000',
        to_entity_id: '123e4567-e89b-12d3-a456-426614174001',
        relation_type: 'works_at',
        properties: {
          role: 'Software Engineer',
          start_date: '2020-01-01',
        },
        confidence: 0.85,
      };

      const result = await validator.validateRelationship(validRelationship);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should reject relationship with invalid UUIDs', async () => {
      const invalidRelationship = {
        from_entity_id: 'invalid-uuid',
        to_entity_id: '123e4567-e89b-12d3-a456-426614174001',
        relation_type: 'works_at',
      };

      const result = await validator.validateRelationship(invalidRelationship);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
    });

    it('should reject relationship with invalid relation type', async () => {
      const invalidRelationship = {
        from_entity_id: '123e4567-e89b-12d3-a456-426614174000',
        to_entity_id: '123e4567-e89b-12d3-a456-426614174001',
        relation_type: 'invalid_relation',
      };

      const result = await validator.validateRelationship(invalidRelationship);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
    });
  });

  describe('validateLinkedInProfile', () => {
    it('should validate LinkedIn profile data', async () => {
      const linkedInProfile = {
        name: 'John Doe',
        headline: 'Senior Software Engineer',
        location: 'San Francisco, CA',
        about: 'Experienced engineer...',
        profile_url: 'https://linkedin.com/in/johndoe',
        experience: [
          {
            title: 'Software Engineer',
            company: 'Acme Corp',
            duration: '2020-Present',
          },
        ],
        education: [
          {
            school: 'University of Technology',
            degree: 'BS Computer Science',
          },
        ],
        skills: ['JavaScript', 'React', 'Node.js'],
      };

      const result = await validator.validateLinkedInProfile(linkedInProfile);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should handle minimal LinkedIn profile', async () => {
      const minimalProfile = {
        name: 'Jane Smith',
      };

      const result = await validator.validateLinkedInProfile(minimalProfile);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should reject LinkedIn profile with invalid URL', async () => {
      const invalidProfile = {
        name: 'John Doe',
        profile_url: 'not-a-url',
      };

      const result = await validator.validateLinkedInProfile(invalidProfile);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
    });
  });

  describe('sanitizeEntity', () => {
    it('should sanitize Contact entity', async () => {
      const dirtyContact = {
        type: 'Contact',
        name: '  John Doe  ',
        properties: {
          first_name: '  John  ',
          last_name: '  Doe  ',
          email: '  JOHN@EXAMPLE.COM  ',
          company: null,
          title: '',
        },
      };

      const result = await validator.sanitizeEntity(dirtyContact, 'Contact');
      expect(result.success).toBe(true);

      if (result.data) {
        expect(result.data.properties.first_name).toBe('John');
        expect(result.data.properties.last_name).toBe('Doe');
        expect(result.data.properties.email).toBe('john@example.com');
        expect(result.data.properties.full_name).toBe('John Doe');
        expect(result.data.properties.company).toBeUndefined();
        expect(result.data.properties.title).toBeUndefined();
      }
    });

    it('should sanitize Email entity', async () => {
      const dirtyEmail = {
        type: 'Email',
        name: 'TEST@EXAMPLE.COM',
        properties: {
          address: 'TEST@EXAMPLE.COM',
        },
      };

      const result = await validator.sanitizeEntity(dirtyEmail, 'Email');
      expect(result.success).toBe(true);

      if (result.data) {
        expect(result.data.properties.address).toBe('test@example.com');
        expect(result.data.name).toBe('test@example.com');
        expect(result.data.properties.domain).toBe('example.com');
      }
    });

    it('should sanitize Company entity', async () => {
      const dirtyCompany = {
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          description: '  Leading technology company  ',
          website: null,
        },
      };

      const result = await validator.sanitizeEntity(dirtyCompany, 'Company');
      expect(result.success).toBe(true);

      if (result.data) {
        expect(result.data.properties.company_name).toBe('Acme Corp');
        expect(result.data.properties.description).toBe(
          'Leading technology company'
        );
        expect(result.data.properties.website).toBeUndefined();
      }
    });
  });

  describe('parseAndValidateJSON', () => {
    it('should parse and validate JSON entity', async () => {
      const jsonString = JSON.stringify({
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      const result = await validator.parseAndValidateJSON(
        jsonString,
        'Contact'
      );
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should extract JSON from text with extra content', async () => {
      const mixedContent = `
        Here is the extracted entity:
        {"type": "Contact", "name": "Jane Doe", "properties": {"first_name": "Jane"}}

        This was extracted from the document.
      `;

      const result = await validator.parseAndValidateJSON(
        mixedContent,
        'Contact'
      );
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
    });

    it('should handle malformed JSON', async () => {
      const malformedJson = '{"type": "Contact", "name": "John", invalid}';

      const result = await validator.parseAndValidateJSON(
        malformedJson,
        'Contact'
      );
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
      expect(result.data?.formatted_errors?.[0]).toContain(
        'JSON parsing failed'
      );
    });

    it('should validate array of entities', async () => {
      const entitiesJson = JSON.stringify([
        {
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John' },
        },
        {
          type: 'Email',
          name: 'john@example.com',
          properties: { address: 'john@example.com' },
        },
      ]);

      const result = await validator.parseAndValidateJSON(
        entitiesJson,
        'entities'
      );
      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
    });
  });

  describe('schema management', () => {
    it('should list available schemas', () => {
      const schemas = validator.getAvailableSchemas();
      expect(schemas).toContain('Contact');
      expect(schemas).toContain('Company');
      expect(schemas).toContain('Email');
      expect(schemas).toContain('Phone');
      expect(schemas).toContain('Relationship');
    });

    it('should get specific schema', () => {
      const contactSchema = validator.getSchema('Contact');
      expect(contactSchema).toBeDefined();

      const invalidSchema = validator.getSchema('NonExistent');
      expect(invalidSchema).toBeUndefined();
    });
  });

  describe('error handling', () => {
    it('should handle unknown entity type', async () => {
      const entity = {
        type: 'UnknownType',
        name: 'Test',
        properties: {},
      };

      const result = await validator.validateEntity(entity, 'UnknownType');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown entity type');
    });

    it('should provide formatted error messages', async () => {
      const invalidEntity = {
        type: 'Contact',
        // Missing name
        properties: {
          email: 'invalid-email-format',
        },
      };

      const result = await validator.validateEntity(invalidEntity, 'Contact');
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(false);
      expect(result.data?.formatted_errors).toBeDefined();
      expect(result.data?.formatted_errors?.length).toBeGreaterThan(0);
    });
  });
});
