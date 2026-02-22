/**
 * PreprocessingService Tests (TDD - Phase 2.1)
 *
 * Tests written BEFORE implementation to follow strict TDD methodology.
 * PreprocessingService handles entity normalization using appropriate strategies.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PreprocessingService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/PreprocessingService';
import { ContactDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import type { Entity } from '../../../../../../../src/types/kg';

describe('PreprocessingService - TDD', () => {
  let preprocessingService: PreprocessingService;
  let contactStrategy: ContactDeduplicationStrategy;
  let companyStrategy: CompanyDeduplicationStrategy;

  beforeEach(() => {
    contactStrategy = new ContactDeduplicationStrategy();
    companyStrategy = new CompanyDeduplicationStrategy();
    preprocessingService = new PreprocessingService(
      contactStrategy,
      companyStrategy
    );
  });

  describe('Single entity normalization', () => {
    it('should normalize a Contact entity', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          // Contact schema uses emails/phones arrays
          emails: [{ value: 'JOHN@EXAMPLE.COM', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.id).toBe('contact-1');
      expect(result.data!.type).toBe('Contact');
      expect(result.data!.normalizedFields.email).toBe('john@example.com');
      expect(result.data!.normalizedFields.firstName).toBe('john');
      expect(result.data!.normalizedFields.lastName).toBe('doe');
      expect(result.data!.blockingKeys.length).toBeGreaterThan(0);
    });

    it('should normalize a Company entity', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Corporation',
          domain: 'ACME.COM',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(company, 'Company');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.id).toBe('company-1');
      expect(result.data!.type).toBe('Company');
      expect(result.data!.normalizedFields.domain).toBe('acme.com');
      expect(result.data!.normalizedFields.name).toBe('acme');
      expect(result.data!.blockingKeys.length).toBeGreaterThan(0);
    });

    it('should preserve original entity reference', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.originalEntity).toBe(contact);
    });

    it('should handle entity with minimal properties', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: {},
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.id).toBe('contact-1');
    });

    it('should handle entity with null properties', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: null as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });
  });

  describe('Error handling', () => {
    it('should return error for unsupported entity type', () => {
      const entity: Entity = {
        id: 'entity-1',
        type: 'Unknown' as any,
        name: 'Test',
        properties: {},
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(
        entity,
        'Unknown' as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('Unsupported entity type');
    });

    it('should handle strategy throwing error gracefully', () => {
      // Create entity that might cause strategy to throw
      const badContact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: {
          email: null as any,
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(
        badContact,
        'Contact'
      );

      // Should either succeed (strategy handles null) or return error (not throw)
      expect(result).toBeDefined();
      expect(typeof result.success).toBe('boolean');
    });
  });

  describe('Batch normalization', () => {
    it('should normalize multiple Contact entities', () => {
      const contacts: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            emails: [{ value: 'john@example.com', isPrimary: true }],
            first_name: 'John',
            last_name: 'Doe',
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'Jane Smith',
          properties: {
            emails: [{ value: 'jane@example.com', isPrimary: true }],
            first_name: 'Jane',
            last_name: 'Smith',
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      const result = preprocessingService.batchNormalize(contacts, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
      expect(result.data![0].id).toBe('contact-1');
      expect(result.data![1].id).toBe('contact-2');
    });

    it('should normalize multiple Company entities', () => {
      const companies: Entity[] = [
        {
          id: 'company-1',
          type: 'Company',
          name: 'Acme Inc.',
          properties: {
            name: 'Acme Inc.',
            domain: 'acme.com',
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'company-2',
          type: 'Company',
          name: 'Beta Corp.',
          properties: {
            name: 'Beta Corp.',
            domain: 'beta.com',
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      const result = preprocessingService.batchNormalize(companies, 'Company');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
    });

    it('should handle empty array', () => {
      const result = preprocessingService.batchNormalize([], 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(0);
    });

    it('should handle large batch efficiently', () => {
      // Create 100 contacts
      const contacts: Entity[] = Array.from({ length: 100 }, (_, i) => ({
        id: `contact-${i}`,
        type: 'Contact' as const,
        name: `Contact ${i}`,
        properties: {
          emails: [{ value: `contact${i}@example.com`, isPrimary: true }],
          first_name: `First${i}`,
          last_name: `Last${i}`,
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }));

      const start = Date.now();
      const result = preprocessingService.batchNormalize(contacts, 'Contact');
      const duration = Date.now() - start;

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(100);
      // Should process 100 entities in < 100ms
      expect(duration).toBeLessThan(100);
    });

    it('should continue processing on individual errors', () => {
      const mixed: Entity[] = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: {
            emails: [{ value: 'john@example.com', isPrimary: true }],
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'Bad Contact',
          properties: null as any, // Potentially problematic
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'contact-3',
          type: 'Contact',
          name: 'Jane Smith',
          properties: {
            emails: [{ value: 'jane@example.com', isPrimary: true }],
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ];

      const result = preprocessingService.batchNormalize(mixed, 'Contact');

      // Should succeed overall and process what it can
      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Strategy delegation', () => {
    it('should use ContactDeduplicationStrategy for Contact entities', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      // Should have Contact-specific blocking keys (phone_area, email_domain)
      const hasContactKeys = result.data!.blockingKeys.some(
        (key) =>
          key.startsWith('email_domain:') || key.startsWith('phone_area:')
      );
      expect(hasContactKeys).toBe(true);
    });

    it('should use CompanyDeduplicationStrategy for Company entities', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          domain: 'acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(company, 'Company');

      expect(result.success).toBe(true);
      // Should have Company-specific blocking keys (domain:, domain_tld:)
      const hasCompanyKeys = result.data!.blockingKeys.some(
        (key) => key.startsWith('domain:') || key.startsWith('domain_tld:')
      );
      expect(hasCompanyKeys).toBe(true);
    });
  });

  describe('Edge cases', () => {
    it('should handle Contact with only email', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: {
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.normalizedFields.email).toBe('john@example.com');
    });

    it('should handle Company with only name', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(company, 'Company');

      expect(result.success).toBe(true);
      expect(result.data!.normalizedFields.name).toBe('acme');
    });

    it('should handle entity with very long properties', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John',
        properties: {
          emails: [
            { value: 'a'.repeat(1000) + '@example.com', isPrimary: true },
          ],
          first_name: 'B'.repeat(500),
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
    });

    it('should handle entity with special characters', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'José García',
        properties: {
          emails: [{ value: 'josé@example.com', isPrimary: true }],
          first_name: 'José',
          last_name: 'García',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      // NameNormalizer strips accents via NFD decomposition for dedup matching
      expect(result.data!.normalizedFields.firstName).toBe('jose');
      expect(result.data!.normalizedFields.lastName).toBe('garcia');
    });
  });

  describe('Field type validation', () => {
    it('should produce normalized email as string or undefined', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          emails: [{ value: 'JOHN@EXAMPLE.COM', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      const email = result.data!.normalizedFields.email;
      expect(email === undefined || typeof email === 'string').toBe(true);
      if (email !== undefined) {
        // Normalized email should be lowercase
        expect(email).toBe(email.toLowerCase());
        // Should look like an email (contains @)
        expect(email).toContain('@');
      }
    });

    it('should produce normalized firstName as string or undefined', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      const firstName = result.data!.normalizedFields.firstName;
      expect(firstName === undefined || typeof firstName === 'string').toBe(
        true
      );
      if (firstName !== undefined) {
        // Normalized first name should be lowercase
        expect(firstName).toBe(firstName.toLowerCase());
        // Should not contain numbers
        expect(/^\D+$/.test(firstName)).toBe(true);
      }
    });

    it('should produce normalized lastName as string or undefined', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      const lastName = result.data!.normalizedFields.lastName;
      expect(lastName === undefined || typeof lastName === 'string').toBe(true);
      if (lastName !== undefined) {
        // Normalized last name should be lowercase
        expect(lastName).toBe(lastName.toLowerCase());
        // Should not contain numbers
        expect(/^\D+$/.test(lastName)).toBe(true);
      }
    });

    it('should produce normalized phone as string or undefined', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          phones: [{ value: '+1-555-123-4567', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      const phone = result.data!.normalizedFields.phone;
      expect(phone === undefined || typeof phone === 'string').toBe(true);
      if (phone !== undefined) {
        // Normalized phone should only contain digits
        expect(/^\d+$/.test(phone)).toBe(true);
      }
    });

    it('should produce blocking keys as array of strings', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data!.blockingKeys)).toBe(true);
      result.data!.blockingKeys.forEach((key) => {
        expect(typeof key).toBe('string');
        // Blocking keys should have format "type:value"
        expect(key).toMatch(/^[a-z_]+:.+$/);
      });
    });

    it('should produce normalized Company domain as string or undefined', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          domain: 'WWW.ACME.COM',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(company, 'Company');

      expect(result.success).toBe(true);
      const domain = result.data!.normalizedFields.domain;
      expect(domain === undefined || typeof domain === 'string').toBe(true);
      if (domain !== undefined) {
        // Normalized domain should be lowercase
        expect(domain).toBe(domain.toLowerCase());
        // Should not start with www.
        expect(domain.startsWith('www.')).toBe(false);
      }
    });

    it('should produce normalized Company name as string or undefined', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(company, 'Company');

      expect(result.success).toBe(true);
      const name = result.data!.normalizedFields.name;
      expect(name === undefined || typeof name === 'string').toBe(true);
      if (name !== undefined) {
        // Normalized company name should be lowercase and stripped of suffixes
        expect(name).toBe(name.toLowerCase());
        // Should not contain common company suffixes
        expect(name).not.toMatch(/\b(inc|corp|llc|ltd)\b/i);
      }
    });

    it('should validate Contact normalizedFields has expected structure', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(contact, 'Contact');

      expect(result.success).toBe(true);
      const fields = result.data!.normalizedFields;

      // Validate expected field types
      const allowedFieldTypes = ['string', 'undefined'];
      Object.values(fields).forEach((value) => {
        expect(allowedFieldTypes).toContain(typeof value);
      });

      // Validate that there are no array values in normalizedFields
      Object.values(fields).forEach((value) => {
        expect(Array.isArray(value)).toBe(false);
      });
    });

    it('should validate Company normalizedFields has expected structure', () => {
      const company: Entity = {
        id: 'company-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          domain: 'acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = preprocessingService.normalizeEntity(company, 'Company');

      expect(result.success).toBe(true);
      const fields = result.data!.normalizedFields;

      // Validate expected field types
      const allowedFieldTypes = ['string', 'undefined'];
      Object.values(fields).forEach((value) => {
        expect(allowedFieldTypes).toContain(typeof value);
      });

      // Validate that there are no array values in normalizedFields
      Object.values(fields).forEach((value) => {
        expect(Array.isArray(value)).toBe(false);
      });
    });
  });
});
