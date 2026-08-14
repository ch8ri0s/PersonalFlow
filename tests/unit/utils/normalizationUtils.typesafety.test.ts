/**
 * Normalization Utils - Type Safety Tests (TDD)
 *
 * Tests to verify type safety in generateBlockingKeys.
 * PROBLEM: Function signature uses `any` type for properties, defeating TypeScript.
 *
 * EXPECTED: Proper TypeScript types with compile-time type checking.
 */

import { describe, it, expect } from 'vitest';
import { generateBlockingKeys } from '../../../src/utils/helpers/blockingKeys';
import type { Entity } from '../../../src/types/kg';

describe('generateBlockingKeys - Type Safety (TDD)', () => {
  describe('Contact blocking keys with proper types', () => {
    it('should accept Contact entity with typed properties', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          email: 'john@example.com',
          phone: '555-123-4567',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = generateBlockingKeys(contact, 'Contact');

      expect(keys).toContain('email_domain:example.com');
      expect(keys).toContain('phone_area:555');
      expect(keys).toContain('lastname_initial:d');
    });

    it('should accept partial Contact entity', () => {
      const partialContact: Partial<Entity> = {
        type: 'Contact',
        properties: {
          email: 'test@example.com',
        },
      };

      const keys = generateBlockingKeys(partialContact, 'Contact');

      expect(keys).toContain('email_domain:example.com');
    });

    it('should handle Contact with minimal properties object', () => {
      const contact = {
        properties: {
          email: 'john@example.com',
        },
      };

      const keys = generateBlockingKeys(contact, 'Contact');

      expect(keys).toContain('email_domain:example.com');
    });
  });

  describe('Company blocking keys with proper types', () => {
    it('should accept Company entity with typed properties', () => {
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

      const keys = generateBlockingKeys(company, 'Company');

      expect(keys).toContain('domain:acme.com');
      expect(keys).toContain('domain_tld:com');
      expect(keys).toContain('name_initial:a');
    });

    it('should accept partial Company entity', () => {
      const partialCompany: Partial<Entity> = {
        type: 'Company',
        properties: {
          domain: 'example.com',
        },
      };

      const keys = generateBlockingKeys(partialCompany, 'Company');

      expect(keys).toContain('domain:example.com');
      expect(keys).toContain('domain_tld:com');
    });

    it('should handle Company with minimal properties object', () => {
      const company = {
        properties: {
          name: 'Test Inc.',
        },
      };

      const keys = generateBlockingKeys(company, 'Company');

      expect(keys).toContain('name_initial:t');
    });
  });

  describe('Type safety for unknown entity types', () => {
    it('should return empty array for unknown entity type', () => {
      const entity = {
        properties: {
          some_field: 'value',
        },
      };

      // @ts-expect-error - Testing runtime behavior with invalid type
      const keys = generateBlockingKeys(entity, 'Unknown');

      expect(keys).toEqual([]);
    });

    it('should handle null properties safely', () => {
      const entity = {
        properties: null,
      };

      const keys = generateBlockingKeys(entity as any, 'Contact');

      expect(keys).toEqual([]);
    });

    it('should handle undefined properties safely', () => {
      const entity = {
        properties: undefined,
      };

      const keys = generateBlockingKeys(entity as any, 'Contact');

      expect(keys).toEqual([]);
    });
  });

  describe('Property field variations', () => {
    it('should handle email vs address field for Contact', () => {
      const withEmail = {
        properties: { email: 'john@example.com' },
      };
      const withAddress = {
        properties: { address: 'jane@example.com' },
      };

      const keysEmail = generateBlockingKeys(withEmail, 'Contact');
      const keysAddress = generateBlockingKeys(withAddress, 'Contact');

      expect(keysEmail).toContain('email_domain:example.com');
      expect(keysAddress).toContain('email_domain:example.com');
    });

    it('should handle phone vs number field for Contact', () => {
      const withPhone = {
        properties: { phone: '555-123-4567' },
      };
      const withNumber = {
        properties: { number: '555-987-6543' },
      };

      const keysPhone = generateBlockingKeys(withPhone, 'Contact');
      const keysNumber = generateBlockingKeys(withNumber, 'Contact');

      expect(keysPhone).toContain('phone_area:555');
      expect(keysNumber).toContain('phone_area:555');
    });

    it('should handle last_name vs lastName field for Contact', () => {
      const withSnakeCase = {
        properties: { last_name: 'Smith' },
      };
      const withCamelCase = {
        properties: { lastName: 'Jones' },
      };

      const keysSnake = generateBlockingKeys(withSnakeCase, 'Contact');
      const keysCamel = generateBlockingKeys(withCamelCase, 'Contact');

      expect(keysSnake).toContain('lastname_initial:s');
      expect(keysCamel).toContain('lastname_initial:j');
    });

    it('should handle name vs company_name field for Company', () => {
      const withName = {
        properties: { name: 'Acme Inc.' },
      };
      const withCompanyName = {
        properties: { company_name: 'Beta Corp.' },
      };

      const keysName = generateBlockingKeys(withName, 'Company');
      const keysCompanyName = generateBlockingKeys(withCompanyName, 'Company');

      expect(keysName).toContain('name_initial:a');
      expect(keysCompanyName).toContain('name_initial:b');
    });
  });

  describe('Runtime type checking', () => {
    it('should check email is string at runtime', () => {
      const badContact = {
        properties: {
          email: 123, // number instead of string
        },
      };

      const keys = generateBlockingKeys(badContact, 'Contact');

      // Should not create key for non-string email
      expect(keys).not.toContain('email_domain:');
      expect(keys).toEqual([]);
    });

    it('should check phone is string at runtime', () => {
      const badContact = {
        properties: {
          phone: { value: '555-123-4567' }, // object instead of string
        },
      };

      const keys = generateBlockingKeys(badContact, 'Contact');

      // Should not create key for non-string phone
      expect(keys).not.toContain('phone_area:');
      expect(keys).toEqual([]);
    });

    it('should check domain is string at runtime', () => {
      const badCompany = {
        properties: {
          domain: ['example.com'], // array instead of string
        },
      };

      const keys = generateBlockingKeys(badCompany, 'Company');

      // Should not create key for non-string domain
      expect(keys).not.toContain('domain:');
      expect(keys).toEqual([]);
    });
  });
});
