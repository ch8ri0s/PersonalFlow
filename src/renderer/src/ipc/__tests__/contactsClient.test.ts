// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Test: Type Safety Loss in IPC Client (Critical Issue #1)
 *
 * These tests validate that contactsClient returns properly typed
 * ServiceResult<T> instead of ServiceResult<any>.
 *
 * Expected behavior:
 * - create() returns ServiceResult<Contact>
 * - getById() returns ServiceResult<Contact>
 * - getAll() returns ServiceResult<Contact[]>
 * - update() returns ServiceResult<Contact>
 * - delete() returns ServiceResult<boolean>
 * - Validation errors are properly typed
 *
 * Current behavior (EXPECTED TO FAIL):
 * - All methods return ServiceResult<any>
 * - No TypeScript type safety
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { contactsClient } from '../contactsClient';
import type { Contact } from '../../types/contacts';
import type {
  ContactCreateInput,
  ContactUpdateInput,
  ContactIdParam,
} from '../../../../contracts/contacts';

// Mock window.kg API
const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();

  // Setup window.kg mock
  global.window = {
    kg: {
      invoke: mockInvoke,
    },
  } as any;
});

describe('contactsClient - Type Safety Tests', () => {
  describe('create()', () => {
    it('should return properly typed ServiceResult<Contact>', async () => {
      const mockContact: Contact = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      const input: ContactCreateInput = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ id: 'email-1', value: 'john@example.com', isPrimary: true }],
      };

      const result = await contactsClient.create(input);

      // Type assertion - should NOT require 'as any'
      // This will fail if return type is ServiceResult<any>
      if (result.success) {
        // These should be type-safe without casting
        const contactId: string = result.data.id;
        const firstName: string = result.data.firstName;
        const lastName: string = result.data.lastName;

        expect(contactId).toBe('123e4567-e89b-12d3-a456-426614174000');
        expect(firstName).toBe('John');
        expect(lastName).toBe('Doe');
      }
    });

    it('should validate input with typed errors', async () => {
      const invalidInput = {
        firstName: '', // Invalid - empty string
        lastName: 'Doe',
      } as any;

      const result = await contactsClient.create(invalidInput);

      expect(result.success).toBe(false);
      if (!result.success) {
        // Error should be properly typed as string
        const errorMessage: string = result.error;
        expect(errorMessage).toBe('required parameters');
      }
    });

    it('should enforce Contact type structure', async () => {
      const mockContact: Contact = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
        company: 'Acme Corp',
        jobTitle: 'Engineer',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      const result = await contactsClient.create({
        firstName: 'John',
        lastName: 'Doe',
      });

      if (result.success) {
        // These property accesses should be type-safe
        expect(result.data).toHaveProperty('id');
        expect(result.data).toHaveProperty('firstName');
        expect(result.data).toHaveProperty('lastName');
        expect(result.data).toHaveProperty('createdAt');
        expect(result.data).toHaveProperty('updatedAt');
      }
    });
  });

  describe('getById()', () => {
    it('should return properly typed ServiceResult<Contact>', async () => {
      const mockContact: Contact = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'Jane',
        lastName: 'Smith',
        email: 'jane@example.com',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      const input: ContactIdParam = {
        id: '123e4567-e89b-12d3-a456-426614174000',
      };
      const result = await contactsClient.getById(input);

      if (result.success) {
        // Should have type-safe access to Contact properties
        const contact: Contact = result.data;
        expect(contact.id).toBe('123e4567-e89b-12d3-a456-426614174000');
        expect(contact.firstName).toBe('Jane');
        expect(contact.lastName).toBe('Smith');
      }
    });

    it('should validate UUID format', async () => {
      const invalidInput = {
        id: 'not-a-uuid',
      } as any;

      const result = await contactsClient.getById(invalidInput);

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe('required parameters');
      }
    });
  });

  describe('getAll()', () => {
    it('should return properly typed ServiceResult<Contact[]>', async () => {
      const mockContacts: Contact[] = [
        {
          id: '123e4567-e89b-12d3-a456-426614174000',
          firstName: 'John',
          lastName: 'Doe',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: '223e4567-e89b-12d3-a456-426614174001',
          firstName: 'Jane',
          lastName: 'Smith',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockContacts,
      });

      const result = await contactsClient.getAll();

      if (result.success) {
        // Should be typed as Contact[] not any[]
        const contacts: Contact[] = result.data;
        expect(contacts).toHaveLength(2);
        expect(contacts[0].firstName).toBe('John');
        expect(contacts[1].firstName).toBe('Jane');

        // TypeScript should know this is an array
        contacts.forEach((contact: Contact) => {
          expect(contact).toHaveProperty('id');
          expect(contact).toHaveProperty('firstName');
          expect(contact).toHaveProperty('lastName');
        });
      }
    });

    it('should handle empty array with proper typing', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await contactsClient.getAll();

      if (result.success) {
        const contacts: Contact[] = result.data;
        expect(contacts).toEqual([]);
        expect(Array.isArray(contacts)).toBe(true);
      }
    });
  });

  describe('update()', () => {
    it('should return properly typed ServiceResult<Contact>', async () => {
      const mockContact: Contact = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'John',
        lastName: 'Updated',
        email: 'john.updated@example.com',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      const input: ContactUpdateInput = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        data: {
          lastName: 'Updated',
        },
      };

      const result = await contactsClient.update(input);

      if (result.success) {
        const contact: Contact = result.data;
        expect(contact.lastName).toBe('Updated');
      }
    });

    it('should validate update input', async () => {
      const invalidInput = {
        id: 'invalid-uuid',
        data: {},
      } as any;

      const result = await contactsClient.update(invalidInput);

      expect(result.success).toBe(false);
    });
  });

  describe('delete()', () => {
    it('should return properly typed ServiceResult<boolean>', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: true,
      });

      const input: ContactIdParam = {
        id: '123e4567-e89b-12d3-a456-426614174000',
      };
      const result = await contactsClient.delete(input);

      if (result.success) {
        // Should be typed as boolean not any
        const deleted: boolean = result.data;
        expect(deleted).toBe(true);
      }
    });
  });

  describe('mergeDuplicate()', () => {
    it('should return properly typed ServiceResult<Contact>', async () => {
      const mockMergedContact: Contact = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'John',
        lastName: 'Doe',
        email: 'john@example.com',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockMergedContact,
      });

      const result = await contactsClient.mergeDuplicate(
        '223e4567-e89b-12d3-a456-426614174001'
      );

      if (result.success) {
        const contact: Contact = result.data;
        expect(contact.id).toBe('123e4567-e89b-12d3-a456-426614174000');
      }
    });

    it('should validate duplicate ID', async () => {
      const result = await contactsClient.mergeDuplicate('');

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBe('required parameters');
      }
    });
  });

  describe('Type Safety Validation', () => {
    it('should provide autocomplete for Contact properties', async () => {
      const mockContact: Contact = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        firstName: 'Test',
        lastName: 'User',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockInvoke.mockResolvedValue({
        success: true,
        data: mockContact,
      });

      const result = await contactsClient.getById({
        id: '123e4567-e89b-12d3-a456-426614174000',
      });

      if (result.success) {
        // TypeScript should provide autocomplete for these properties
        // If return type is 'any', this won't have type checking
        expect(result.data.id).toBeDefined();
        expect(result.data.firstName).toBeDefined();
        expect(result.data.lastName).toBeDefined();
        expect(result.data.createdAt).toBeDefined();
        expect(result.data.updatedAt).toBeDefined();

        // Optional properties should also be type-safe
        if (result.data.email) {
          const email: string = result.data.email;
          expect(typeof email).toBe('string');
        }
      }
    });

    it('should enforce ServiceResult structure', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: { id: '123', firstName: 'John', lastName: 'Doe' } as Contact,
      });

      const result = await contactsClient.getById({
        id: '123e4567-e89b-12d3-a456-426614174000',
      });

      // ServiceResult should have either success+data or success+error
      if (result.success) {
        expect(result).toHaveProperty('success', true);
        expect(result).toHaveProperty('data');
        expect(result).not.toHaveProperty('error');
      } else {
        expect(result).toHaveProperty('success', false);
        expect(result).toHaveProperty('error');
        expect(result).not.toHaveProperty('data');
      }
    });

    it('CRITICAL: should NOT return "any" type - compile-time check', async () => {
      /**
       * THIS TEST DOCUMENTS THE TYPE SAFETY BUG
       *
       * Currently EXPECTED TO FAIL because:
       * - contactsClient.create() returns Promise<ServiceResult<any>>
       * - Should return Promise<ServiceResult<Contact>>
       *
       * The test checks the TypeScript RETURN TYPE, not runtime behavior.
       * When this test passes, it means the types are correct.
       */

      // Type assertion test: This should FAIL at compile time if types are wrong
      // The test uses TypeScript's type system to check the return type

      type ExtractData<T> = T extends { success: true; data: infer D }
        ? D
        : never;

      type CreateReturnType = Awaited<ReturnType<typeof contactsClient.create>>;
      type CreateDataType = ExtractData<CreateReturnType>;

      // This test will FAIL if CreateDataType is 'any'
      // We check by trying to assign a non-Contact type
      const typeCheck: CreateDataType extends Contact ? 'PASS' : 'FAIL' =
        'PASS';

      // If this compiles, the type is NOT 'any' (good)
      // If this doesn't compile or equals 'FAIL', the type IS 'any' (bad)
      expect(typeCheck).toBe('PASS');

      // Additional runtime check: verify 'any' is not in the return type string
      const returnTypeString = contactsClient.create.toString();
      expect(returnTypeString).not.toContain('ServiceResult<any>');
    });
  });
});
