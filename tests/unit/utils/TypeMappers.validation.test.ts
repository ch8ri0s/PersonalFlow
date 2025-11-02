/**
 * TypeMappers Validation Tests
 * Validates snake_case → camelCase transformation for data display
 */

import { describe, it, expect } from 'vitest';
import { toUIContact, toDBContact } from '../../../src/renderer/src/utils/TypeMappers';
import {
  mockContactBackend,
  mockContactUI,
  mockContactWithMethodsBackend,
  mockContactWithMethodsUI,
  mockContactMinimalBackend,
  mockContactMinimalUI,
  mockContactWithSpecialCharsBackend,
} from '../../fixtures/screenTestData';
import { Contact as DbContact } from '../../../src/types/database';

describe('TypeMappers - toUIContact (snake_case → camelCase)', () => {
  describe('Basic Field Transformation', () => {
    it('should transform all snake_case fields to camelCase', () => {
      const dbContact: DbContact = {
        id: 'test-1',
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Engineer',
        company: 'Acme Corp',
        avatar_url: 'https://example.com/avatar.jpg',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-15T00:00:00Z',
        last_contacted: '2024-01-10T00:00:00Z',
        user_id: 'user-1',
        org_id: 'org-1',
      };

      const uiContact = toUIContact(dbContact);

      // Verify camelCase transformation
      expect(uiContact.firstName).toBe('John');
      expect(uiContact.lastName).toBe('Doe');
      expect(uiContact.jobTitle).toBe('Engineer');
      expect(uiContact.company).toBe('Acme Corp');
      expect(uiContact.avatarUrl).toBe('https://example.com/avatar.jpg');
      expect(uiContact.createdAt).toBe('2024-01-01T00:00:00Z');
      expect(uiContact.updatedAt).toBe('2024-01-15T00:00:00Z');
      expect(uiContact.lastContacted).toBe('2024-01-10T00:00:00Z');
      expect(uiContact.userId).toBe('user-1');
      expect(uiContact.orgId).toBe('org-1');

      // Critical: Verify NO snake_case properties exist
      expect(uiContact).not.toHaveProperty('first_name');
      expect(uiContact).not.toHaveProperty('last_name');
      expect(uiContact).not.toHaveProperty('job_title');
      expect(uiContact).not.toHaveProperty('avatar_url');
      expect(uiContact).not.toHaveProperty('created_at');
      expect(uiContact).not.toHaveProperty('updated_at');
      expect(uiContact).not.toHaveProperty('last_contacted');
      expect(uiContact).not.toHaveProperty('user_id');
      expect(uiContact).not.toHaveProperty('org_id');
    });

    it('should handle optional fields correctly', () => {
      const dbContact: DbContact = {
        id: 'test-2',
        first_name: 'Jane',
        last_name: 'Smith',
        email: null,
        phone: null,
        company: null,
        job_title: null,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const uiContact = toUIContact(dbContact);

      // Optional fields should be undefined (not null)
      expect(uiContact.email).toBeUndefined();
      expect(uiContact.phone).toBeUndefined();
      expect(uiContact.company).toBeUndefined();
      expect(uiContact.jobTitle).toBeUndefined();

      // Required fields should exist
      expect(uiContact.firstName).toBe('Jane');
      expect(uiContact.lastName).toBe('Smith');
    });

    it('should preserve all social media URLs', () => {
      const dbContact: DbContact = {
        id: 'test-3',
        first_name: 'Social',
        last_name: 'User',
        linkedin: 'https://linkedin.com/in/socialuser',
        twitter: 'https://twitter.com/socialuser',
        website: 'https://socialuser.com',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.linkedin).toBe('https://linkedin.com/in/socialuser');
      expect(uiContact.twitter).toBe('https://twitter.com/socialuser');
      expect(uiContact.website).toBe('https://socialuser.com');
    });
  });

  describe('Nested Array Transformation', () => {
    it('should transform emails array from snake_case to camelCase', () => {
      const dbContact: DbContact = {
        id: 'test-4',
        first_name: 'Email',
        last_name: 'Test',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        emails: [
          {
            id: 'email-1',
            contact_id: 'test-4',
            email: 'primary@example.com',
            type: 'work',
            is_primary: true,
            created_at: '2024-01-01T00:00:00Z',
          },
          {
            id: 'email-2',
            contact_id: 'test-4',
            email: 'secondary@example.com',
            type: 'personal',
            is_primary: false,
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.emails).toHaveLength(2);

      // Check camelCase transformation
      expect(uiContact.emails[0].contactId).toBe('test-4');
      expect(uiContact.emails[0].isPrimary).toBe(true);
      expect(uiContact.emails[0].createdAt).toBe('2024-01-01T00:00:00Z');

      // Verify no snake_case
      expect(uiContact.emails[0]).not.toHaveProperty('contact_id');
      expect(uiContact.emails[0]).not.toHaveProperty('is_primary');
      expect(uiContact.emails[0]).not.toHaveProperty('created_at');
    });

    it('should transform phones array from snake_case to camelCase', () => {
      const dbContact: DbContact = {
        id: 'test-5',
        first_name: 'Phone',
        last_name: 'Test',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        phones: [
          {
            id: 'phone-1',
            contact_id: 'test-5',
            phone: '+1-555-0100',
            type: 'mobile',
            is_whatsapp: true,
            is_primary: true,
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.phones).toHaveLength(1);
      expect(uiContact.phones[0].contactId).toBe('test-5');
      expect(uiContact.phones[0].isWhatsapp).toBe(true);
      expect(uiContact.phones[0].isPrimary).toBe(true);

      // Verify no snake_case
      expect(uiContact.phones[0]).not.toHaveProperty('contact_id');
      expect(uiContact.phones[0]).not.toHaveProperty('is_whatsapp');
      expect(uiContact.phones[0]).not.toHaveProperty('is_primary');
    });

    it('should transform addresses array from snake_case to camelCase', () => {
      const dbContact: DbContact = {
        id: 'test-6',
        first_name: 'Address',
        last_name: 'Test',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        addresses: [
          {
            id: 'addr-1',
            contact_id: 'test-6',
            street: '123 Main St',
            city: 'San Francisco',
            state: 'CA',
            postal_code: '94102',
            country: 'USA',
            type: 'work',
            is_primary: true,
            created_at: '2024-01-01T00:00:00Z',
          },
        ],
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.addresses).toHaveLength(1);
      expect(uiContact.addresses[0].contactId).toBe('test-6');
      expect(uiContact.addresses[0].postalCode).toBe('94102');
      expect(uiContact.addresses[0].isPrimary).toBe(true);

      // Verify no snake_case
      expect(uiContact.addresses[0]).not.toHaveProperty('contact_id');
      expect(uiContact.addresses[0]).not.toHaveProperty('postal_code');
      expect(uiContact.addresses[0]).not.toHaveProperty('is_primary');
    });

    it('should handle empty arrays', () => {
      const dbContact: DbContact = {
        id: 'test-7',
        first_name: 'Empty',
        last_name: 'Arrays',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
        emails: [],
        phones: [],
        addresses: [],
        meeting_ids: [],
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.emails).toEqual([]);
      expect(uiContact.phones).toEqual([]);
      expect(uiContact.addresses).toEqual([]);
      expect(uiContact.meetingIds).toEqual([]);
    });
  });

  describe('Test Fixture Compatibility', () => {
    it('should correctly transform mockContactBackend fixture', () => {
      // Note: fixture uses nested properties, need to extract for DbContact
      const dbContact: DbContact = {
        id: mockContactBackend.id,
        first_name: mockContactBackend.properties.first_name,
        last_name: mockContactBackend.properties.last_name,
        email: mockContactBackend.properties.email,
        phone: mockContactBackend.properties.phone,
        job_title: mockContactBackend.properties.job_title,
        company: mockContactBackend.properties.company,
        linkedin: mockContactBackend.properties.linkedin,
        twitter: mockContactBackend.properties.twitter,
        website: mockContactBackend.properties.website,
        notes: mockContactBackend.properties.notes,
        avatar_url: mockContactBackend.properties.avatar_url,
        created_at: mockContactBackend.created_at,
        updated_at: mockContactBackend.updated_at,
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.firstName).toBe(mockContactUI.firstName);
      expect(uiContact.lastName).toBe(mockContactUI.lastName);
      expect(uiContact.email).toBe(mockContactUI.email);
      expect(uiContact.jobTitle).toBe(mockContactUI.jobTitle);
    });

    it('should handle special characters correctly', () => {
      const dbContact: DbContact = {
        id: mockContactWithSpecialCharsBackend.id,
        first_name: mockContactWithSpecialCharsBackend.properties.first_name,
        last_name: mockContactWithSpecialCharsBackend.properties.last_name,
        email: mockContactWithSpecialCharsBackend.properties.email,
        company: mockContactWithSpecialCharsBackend.properties.company,
        notes: mockContactWithSpecialCharsBackend.properties.notes,
        created_at: mockContactWithSpecialCharsBackend.created_at,
        updated_at: mockContactWithSpecialCharsBackend.updated_at,
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.firstName).toBe("O'Brien");
      expect(uiContact.lastName).toBe('Müller');
      expect(uiContact.company).toBe('Société Générale & Co.');
      expect(uiContact.notes).toContain('áéíóú ñ ç');
    });
  });

  describe('Edge Cases', () => {
    it('should handle null vs undefined correctly', () => {
      const dbContact: DbContact = {
        id: 'test-8',
        first_name: 'Null',
        last_name: 'Test',
        email: null,
        phone: null,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const uiContact = toUIContact(dbContact);

      // null from DB should become undefined in UI
      expect(uiContact.email).toBeUndefined();
      expect(uiContact.phone).toBeUndefined();
    });

    it('should preserve empty strings', () => {
      const dbContact: DbContact = {
        id: 'test-9',
        first_name: 'Empty',
        last_name: 'String',
        email: '',
        notes: '',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const uiContact = toUIContact(dbContact);

      // Empty strings should be preserved (not converted to undefined)
      expect(uiContact.email).toBe('');
      expect(uiContact.notes).toBe('');
    });

    it('should handle very long strings', () => {
      const longString = 'A'.repeat(10000);
      const dbContact: DbContact = {
        id: 'test-10',
        first_name: longString,
        last_name: longString,
        notes: longString,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const uiContact = toUIContact(dbContact);

      expect(uiContact.firstName).toBe(longString);
      expect(uiContact.lastName).toBe(longString);
      expect(uiContact.notes).toBe(longString);
    });
  });
});

describe('TypeMappers - toDBContact (camelCase → snake_case)', () => {
  it('should transform all camelCase fields to snake_case', () => {
    const uiContact = {
      id: 'test-1',
      firstName: 'John',
      lastName: 'Doe',
      jobTitle: 'Engineer',
      companyId: 'comp-123',
      avatarUrl: 'https://example.com/avatar.jpg',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-15T00:00:00Z',
      lastContacted: '2024-01-10T00:00:00Z',
      userId: 'user-1',
      orgId: 'org-1',
    };

    const dbContact = toDBContact(uiContact);

    // Verify snake_case transformation
    expect(dbContact.first_name).toBe('John');
    expect(dbContact.last_name).toBe('Doe');
    expect(dbContact.job_title).toBe('Engineer');
    expect(dbContact.avatar_url).toBe('https://example.com/avatar.jpg');
    expect(dbContact.created_at).toBe('2024-01-01T00:00:00Z');
    expect(dbContact.updated_at).toBe('2024-01-15T00:00:00Z');
    expect(dbContact.last_contacted).toBe('2024-01-10T00:00:00Z');
    expect(dbContact.user_id).toBe('user-1');
    expect(dbContact.org_id).toBe('org-1');
  });

  it('should convert undefined to null for optional fields', () => {
    const uiContact = {
      id: 'test-2',
      firstName: 'Jane',
      lastName: 'Smith',
      email: undefined,
      phone: undefined,
      company: undefined,
    };

    const dbContact = toDBContact(uiContact);

    expect(dbContact.email).toBeNull();
    expect(dbContact.phone).toBeNull();
    expect(dbContact.company).toBeNull();
  });

  it('should transform nested arrays from camelCase to snake_case', () => {
    const uiContact = {
      id: 'test-3',
      firstName: 'Test',
      lastName: 'User',
      emails: [
        {
          id: 'email-1',
          contactId: 'test-3',
          email: 'test@example.com',
          type: 'work',
          isPrimary: true,
          createdAt: '2024-01-01T00:00:00Z',
        },
      ],
      phones: [
        {
          id: 'phone-1',
          contactId: 'test-3',
          phone: '+1-555-0100',
          type: 'mobile',
          isWhatsapp: true,
          isPrimary: true,
          createdAt: '2024-01-01T00:00:00Z',
        },
      ],
    };

    const dbContact = toDBContact(uiContact);

    expect(dbContact.emails![0].contact_id).toBe('test-3');
    expect(dbContact.emails![0].is_primary).toBe(true);
    expect(dbContact.emails![0].created_at).toBe('2024-01-01T00:00:00Z');

    expect(dbContact.phones![0].contact_id).toBe('test-3');
    expect(dbContact.phones![0].is_whatsapp).toBe(true);
    expect(dbContact.phones![0].is_primary).toBe(true);
  });
});

describe('TypeMappers - Round-trip Transformation', () => {
  it('should preserve data through round-trip transformation', () => {
    const originalDbContact: DbContact = {
      id: 'round-trip-1',
      first_name: 'Round',
      last_name: 'Trip',
      email: 'roundtrip@example.com',
      phone: '+1-555-0100',
      job_title: 'Tester',
      company: 'Test Corp',
      linkedin: 'https://linkedin.com/in/roundtrip',
      notes: 'Test notes',
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-15T00:00:00Z',
      emails: [
        {
          id: 'email-1',
          contact_id: 'round-trip-1',
          email: 'primary@example.com',
          type: 'work',
          is_primary: true,
          created_at: '2024-01-01T00:00:00Z',
        },
      ],
    };

    // DB → UI
    const uiContact = toUIContact(originalDbContact);

    // UI → DB
    const roundTripDbContact = toDBContact(uiContact);

    // Compare critical fields
    expect(roundTripDbContact.first_name).toBe(originalDbContact.first_name);
    expect(roundTripDbContact.last_name).toBe(originalDbContact.last_name);
    expect(roundTripDbContact.email).toBe(originalDbContact.email);
    expect(roundTripDbContact.job_title).toBe(originalDbContact.job_title);
    expect(roundTripDbContact.emails![0].contact_id).toBe(
      originalDbContact.emails![0].contact_id
    );
    expect(roundTripDbContact.emails![0].is_primary).toBe(
      originalDbContact.emails![0].is_primary
    );
  });
});
