/**
 * Entity to Contact Transformer Tests
 * Validates snake_case (backend) → camelCase (frontend) transformation
 *
 * Architecture:
 * - Backend (Database/Services): snake_case (first_name, last_name, created_at)
 * - Frontend (React/TypeScript): camelCase (firstName, lastName, createdAt)
 * - Transformer: Converts between the two formats
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { transformEntityToContact } from '../../../../src/services/transformers/entityToContact';
import type { Entity } from '../../../../src/types/kg/entity.types';

// Mock DatabaseService
const createMockDb = (
  mockRelatedData: { emails?: Entity[]; phones?: Entity[] } = {}
) => ({
  all: vi.fn().mockImplementation(async (query: string, params?: any[]) => {
    // Check the second parameter (entity type) — params are [entityId, type, entityId, type]
    if (params && params[1] === 'Email') {
      return mockRelatedData.emails || [];
    }
    if (params && params[1] === 'Phone') {
      return mockRelatedData.phones || [];
    }
    return [];
  }),
});

describe('transformEntityToContact', () => {
  describe('Basic Property Transformation', () => {
    it('should convert snake_case entity to camelCase Contact', async () => {
      const entity: Entity = {
        id: 'contact-123',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John', // snake_case input
          last_name: 'Doe',
          job_title: 'Engineer',
          company: 'Acme Corp',
          email: 'john@example.com',
          phone: '+1-555-0100',
          display_name: 'Johnny',
          avatar_url: 'https://example.com/avatar.jpg',
          linkedin: 'https://linkedin.com/in/johndoe',
          twitter: '@johndoe',
          github: 'johndoe',
          website: 'https://johndoe.com',
          notes: 'Test notes',
          location: 'San Francisco',
          bio: 'Software engineer',
          source: 'manual',
          user_id: 'user-456',
          last_contacted: '2024-01-15T10:00:00Z',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-15T10:30:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      // Verify camelCase output
      expect(contact.firstName).toBe('John'); // camelCase
      expect(contact.lastName).toBe('Doe');
      expect(contact.jobTitle).toBe('Engineer');
      expect(contact.displayName).toBe('Johnny');
      expect(contact.avatarUrl).toBe('https://example.com/avatar.jpg');
      expect(contact.userId).toBe('user-456');
      expect(contact.lastContacted).toBe('2024-01-15T10:00:00Z');
      expect(contact.createdAt).toBe('2024-01-01T00:00:00Z');
      expect(contact.updatedAt).toBe('2024-01-15T10:30:00Z');

      // Verify snake_case properties are NOT present
      expect(contact).not.toHaveProperty('first_name');
      expect(contact).not.toHaveProperty('last_name');
      expect(contact).not.toHaveProperty('job_title');
      expect(contact).not.toHaveProperty('display_name');
      expect(contact).not.toHaveProperty('avatar_url');
      expect(contact).not.toHaveProperty('user_id');
      expect(contact).not.toHaveProperty('created_at');
      expect(contact).not.toHaveProperty('updated_at');
      expect(contact).not.toHaveProperty('last_contacted');
    });

    it('maps last_verified_at (audit column) to lastVerifiedAt (Story 55.1 AC7)', async () => {
      const entity: Entity = {
        id: 'contact-lv',
        type: 'Contact',
        name: 'Verified Vera',
        properties: { first_name: 'Vera', last_name: 'Verified' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-06-01T00:00:00Z',
        last_verified_at: '2024-05-15T09:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const contact = await transformEntityToContact(entity, createMockDb());

      expect(contact.lastVerifiedAt).toBe('2024-05-15T09:00:00Z');
      expect(contact).not.toHaveProperty('last_verified_at');
    });

    it('surfaces lastVerifiedAt as null when never verified (Story 55.1)', async () => {
      const entity: Entity = {
        id: 'contact-nv',
        type: 'Contact',
        name: 'Never Verified',
        properties: { first_name: 'Nora' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-06-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const contact = await transformEntityToContact(entity, createMockDb());

      expect(contact.lastVerifiedAt).toBeNull();
    });

    it('maps last_interaction_at/_type (audit columns) to camelCase (Story 55.5)', async () => {
      const entity = {
        id: 'contact-li',
        type: 'Contact',
        name: 'Interacted Ivy',
        properties: { first_name: 'Ivy', last_name: 'Interacted' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-06-01T00:00:00Z',
        last_interaction_at: '2026-08-15T09:00:00.000Z',
        last_interaction_type: 'meeting',
        is_current: 1,
        confidence: 1.0,
      } as unknown as Entity;

      const contact = await transformEntityToContact(entity, createMockDb());

      expect(contact.lastInteractionAt).toBe('2026-08-15T09:00:00.000Z');
      expect(contact.lastInteractionType).toBe('meeting');
      expect(contact).not.toHaveProperty('last_interaction_at');
      expect(contact).not.toHaveProperty('last_interaction_type');
    });

    it('surfaces lastInteractionAt/_type as null when never interacted (Story 55.5)', async () => {
      const entity: Entity = {
        id: 'contact-ni',
        type: 'Contact',
        name: 'Never Interacted',
        properties: { first_name: 'Nate' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-06-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const contact = await transformEntityToContact(entity, createMockDb());

      expect(contact.lastInteractionAt).toBeNull();
      expect(contact.lastInteractionType).toBeNull();
    });

    it('should handle missing properties gracefully', async () => {
      const entity: Entity = {
        id: 'contact-456',
        type: 'Contact',
        name: 'Jane',
        properties: {
          first_name: 'Jane',
          // Missing: last_name, job_title, company, etc.
        },
        created_at: '2024-02-01T00:00:00Z',
        updated_at: '2024-02-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.firstName).toBe('Jane');
      expect(contact.lastName).toBe(''); // Default empty string
      expect(contact.jobTitle).toBeNull(); // Optional fields are null
      expect(contact.company).toBeNull();
      expect(contact.email).toBeNull();
      expect(contact.phone).toBeNull();
    });

    it('should handle empty properties object', async () => {
      const entity: Entity = {
        id: 'contact-789',
        type: 'Contact',
        name: 'Empty User',
        properties: {},
        created_at: '2024-03-01T00:00:00Z',
        updated_at: '2024-03-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.id).toBe('contact-789');
      expect(contact.firstName).toBe('');
      expect(contact.lastName).toBe('');
      expect(contact.createdAt).toBe('2024-03-01T00:00:00Z');
      expect(contact.updatedAt).toBe('2024-03-01T00:00:00Z');
    });

    it('should handle null properties', async () => {
      const entity: Entity = {
        id: 'contact-null',
        type: 'Contact',
        name: 'Null User',
        properties: null as any,
        created_at: '2024-04-01T00:00:00Z',
        updated_at: '2024-04-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.id).toBe('contact-null');
      expect(contact.firstName).toBe('');
      expect(contact.lastName).toBe('');
    });
  });

  describe('Nested Email Transformation', () => {
    it('should convert email entities from snake_case to camelCase', async () => {
      const entity: Entity = {
        id: 'contact-email',
        type: 'Contact',
        name: 'Email User',
        properties: {
          first_name: 'Email',
          last_name: 'User',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockEmails: Entity[] = [
        {
          id: 'email-1',
          type: 'Email',
          name: 'work@example.com',
          properties: {
            email: 'work@example.com',
            address: 'work@example.com',
            type: 'work',
            is_primary: 1, // snake_case
          },
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
          is_current: 1,
          confidence: 1.0,
        },
        {
          id: 'email-2',
          type: 'Email',
          name: 'personal@example.com',
          properties: {
            email: 'personal@example.com',
            address: 'personal@example.com',
            type: 'personal',
            is_primary: false, // snake_case
          },
          created_at: '2024-01-02T00:00:00Z',
          updated_at: '2024-01-02T00:00:00Z',
          is_current: 1,
          confidence: 1.0,
        },
      ];

      const mockDb = createMockDb({ emails: mockEmails });
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.emails).toHaveLength(2);

      // Verify first email (camelCase)
      expect(contact.emails![0].id).toBe('email-1');
      expect(contact.emails![0].contactId).toBe('contact-email'); // camelCase
      expect(contact.emails![0].email).toBe('work@example.com');
      expect(contact.emails![0].type).toBe('work');
      expect(contact.emails![0].isPrimary).toBe(true); // camelCase
      expect(contact.emails![0].createdAt).toBe('2024-01-01T00:00:00Z');

      // Verify snake_case properties are NOT present
      expect(contact.emails![0]).not.toHaveProperty('contact_id');
      expect(contact.emails![0]).not.toHaveProperty('is_primary');
      expect(contact.emails![0]).not.toHaveProperty('created_at');

      // Verify second email
      expect(contact.emails![1].isPrimary).toBe(false);
    });

    it('should handle emails with missing properties', async () => {
      const entity: Entity = {
        id: 'contact-partial-email',
        type: 'Contact',
        name: 'User',
        properties: { first_name: 'User', last_name: 'Test' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockEmails: Entity[] = [
        {
          id: 'email-partial',
          type: 'Email',
          name: 'test@example.com',
          properties: {
            // Missing type, is_primary
            address: 'test@example.com',
          },
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
          is_current: 1,
          confidence: 1.0,
        },
      ];

      const mockDb = createMockDb({ emails: mockEmails });
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.emails).toHaveLength(1);
      expect(contact.emails![0].email).toBe('test@example.com');
      expect(contact.emails![0].type).toBe('work'); // Default
      expect(contact.emails![0].isPrimary).toBe(true); // First email is primary
    });
  });

  describe('Nested Phone Transformation', () => {
    it('should convert phone entities from snake_case to camelCase', async () => {
      const entity: Entity = {
        id: 'contact-phone',
        type: 'Contact',
        name: 'Phone User',
        properties: {
          first_name: 'Phone',
          last_name: 'User',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockPhones: Entity[] = [
        {
          id: 'phone-1',
          type: 'Phone',
          name: '+1-555-0100',
          properties: {
            phone: '+1-555-0100',
            number: '+1-555-0100',
            type: 'mobile',
            is_primary: 1, // snake_case
            is_whatsapp: 1, // snake_case
          },
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
          is_current: 1,
          confidence: 1.0,
        },
        {
          id: 'phone-2',
          type: 'Phone',
          name: '+1-555-0200',
          properties: {
            phone: '+1-555-0200',
            type: 'work',
            is_primary: false, // snake_case
            is_whatsapp: false, // snake_case
          },
          created_at: '2024-01-02T00:00:00Z',
          updated_at: '2024-01-02T00:00:00Z',
          is_current: 1,
          confidence: 1.0,
        },
      ];

      const mockDb = createMockDb({ phones: mockPhones });
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.phones).toHaveLength(2);

      // Verify first phone (camelCase)
      expect(contact.phones![0].id).toBe('phone-1');
      expect(contact.phones![0].contactId).toBe('contact-phone'); // camelCase
      expect(contact.phones![0].phone).toBe('+1-555-0100');
      expect(contact.phones![0].type).toBe('mobile');
      expect(contact.phones![0].isPrimary).toBe(true); // camelCase
      expect(contact.phones![0].isWhatsapp).toBe(true); // camelCase
      expect(contact.phones![0].createdAt).toBe('2024-01-01T00:00:00Z');

      // Verify snake_case properties are NOT present
      expect(contact.phones![0]).not.toHaveProperty('contact_id');
      expect(contact.phones![0]).not.toHaveProperty('is_primary');
      expect(contact.phones![0]).not.toHaveProperty('is_whatsapp');
      expect(contact.phones![0]).not.toHaveProperty('created_at');

      // Verify second phone
      expect(contact.phones![1].isPrimary).toBe(false);
      expect(contact.phones![1].isWhatsapp).toBe(false);
    });
  });

  describe('Edge Cases', () => {
    it('should handle very long property values', async () => {
      const entity: Entity = {
        id: 'contact-long',
        type: 'Contact',
        name: 'Long User',
        properties: {
          first_name: 'A'.repeat(500),
          last_name: 'B'.repeat(500),
          job_title: 'C'.repeat(1000),
          notes: 'D'.repeat(10000),
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.firstName).toHaveLength(500);
      expect(contact.lastName).toHaveLength(500);
      expect(contact.jobTitle).toHaveLength(1000);
      expect(contact.notes).toHaveLength(10000);
    });

    it('should handle special characters in properties', async () => {
      const entity: Entity = {
        id: 'contact-special',
        type: 'Contact',
        name: "O'Brien-Müller",
        properties: {
          first_name: "O'Brien",
          last_name: 'Müller',
          email: 'obrien.müller@café.com',
          company: 'Société Générale & Co.',
          notes: 'Special chars: áéíóú ñ ç ™ © ® – …',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.firstName).toBe("O'Brien");
      expect(contact.lastName).toBe('Müller');
      expect(contact.email).toBe('obrien.müller@café.com');
      expect(contact.company).toBe('Société Générale & Co.');
      expect(contact.notes).toContain('áéíóú ñ ç');
    });

    it('should handle linkedin_url alternative property name', async () => {
      const entity: Entity = {
        id: 'contact-linkedin',
        type: 'Contact',
        name: 'LinkedIn User',
        properties: {
          first_name: 'LinkedIn',
          last_name: 'User',
          linkedin_url: 'https://linkedin.com/in/testuser', // Alternative name
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.linkedin).toBe('https://linkedin.com/in/testuser');
    });

    it('should prioritize linkedin over linkedin_url', async () => {
      const entity: Entity = {
        id: 'contact-both-linkedin',
        type: 'Contact',
        name: 'User',
        properties: {
          first_name: 'User',
          last_name: 'Test',
          linkedin: 'https://linkedin.com/in/correct',
          linkedin_url: 'https://linkedin.com/in/fallback',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.linkedin).toBe('https://linkedin.com/in/correct');
    });
  });

  describe('Array Fields', () => {
    it('should handle empty email and phone arrays', async () => {
      const entity: Entity = {
        id: 'contact-empty-arrays',
        type: 'Contact',
        name: 'User',
        properties: {
          first_name: 'User',
          last_name: 'Test',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb({ emails: [], phones: [] });
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.emails).toEqual([]);
      expect(contact.phones).toEqual([]);
    });

    it('should convert tags array to camelCase', async () => {
      const entity: Entity = {
        id: 'contact-tags',
        type: 'Contact',
        name: 'User',
        properties: {
          first_name: 'User',
          last_name: 'Test',
          tags: ['developer', 'javascript', 'react'],
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.tags).toEqual(['developer', 'javascript', 'react']);
    });
  });

  describe('Database Queries', () => {
    it('should query for related Email entities', async () => {
      const entity: Entity = {
        id: 'contact-query',
        type: 'Contact',
        name: 'User',
        properties: { first_name: 'User', last_name: 'Test' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      await transformEntityToContact(entity, mockDb);

      // Verify database was queried for emails (params: [entityId, type, entityId, type])
      expect(mockDb.all).toHaveBeenCalledWith(expect.any(String), [
        'contact-query',
        'Email',
        'contact-query',
        'Email',
      ]);
    });

    it('should query for related Phone entities', async () => {
      const entity: Entity = {
        id: 'contact-query-phone',
        type: 'Contact',
        name: 'User',
        properties: { first_name: 'User', last_name: 'Test' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      await transformEntityToContact(entity, mockDb);

      // Verify database was queried for phones (params: [entityId, type, entityId, type])
      expect(mockDb.all).toHaveBeenCalledWith(expect.any(String), [
        'contact-query-phone',
        'Phone',
        'contact-query-phone',
        'Phone',
      ]);
    });

    it('should handle database query errors gracefully', async () => {
      const entity: Entity = {
        id: 'contact-error',
        type: 'Contact',
        name: 'User',
        properties: { first_name: 'User', last_name: 'Test' },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = {
        all: vi.fn().mockRejectedValue(new Error('Database error')),
      };

      // Should not throw, should return empty arrays
      const contact = await transformEntityToContact(entity, mockDb);

      expect(contact.emails).toEqual([]);
      expect(contact.phones).toEqual([]);
    });
  });

  describe('Type Safety', () => {
    it('should ensure output has no snake_case properties', async () => {
      const entity: Entity = {
        id: 'contact-type-check',
        type: 'Contact',
        name: 'User',
        properties: {
          first_name: 'Type',
          last_name: 'Check',
          job_title: 'Engineer',
          created_at: '2024-01-01T00:00:00Z',
        },
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        is_current: 1,
        confidence: 1.0,
      };

      const mockDb = createMockDb();
      const contact = await transformEntityToContact(entity, mockDb);

      // Verify all snake_case properties are removed
      const keys = Object.keys(contact);
      const snakeCasePattern = /_[a-z]/;

      keys.forEach((key) => {
        expect(key).not.toMatch(snakeCasePattern);
      });
    });
  });
});
