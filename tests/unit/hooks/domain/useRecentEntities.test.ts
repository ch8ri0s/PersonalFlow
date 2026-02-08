import { describe, it, expect } from 'vitest';
import {
  contactToRecentEntity,
  companyToRecentEntity,
  mergeAndSortEntities,
  RecentEntity,
} from '../../../../src/renderer/src/hooks/domain/useRecentEntities';
import type { Contact } from '../../../../src/renderer/src/types/domain/contact';
import type { Company } from '../../../../src/renderer/src/types/domain/company';

describe('useRecentEntities utilities', () => {
  describe('contactToRecentEntity', () => {
    it('transforms a contact with firstName and lastName', () => {
      const contact: Contact = {
        id: 'contact-1',
        firstName: 'John',
        lastName: 'Doe',
        displayName: 'John Doe',
        updatedAt: '2026-02-07T10:00:00.000Z',
        createdAt: '2026-02-01T10:00:00.000Z',
      };

      const result = contactToRecentEntity(contact);

      expect(result).toEqual({
        id: 'contact-1',
        name: 'John Doe',
        type: 'Contact',
        updatedAt: '2026-02-07T10:00:00.000Z',
      });
    });

    it('falls back to displayName when firstName/lastName are empty', () => {
      const contact: Contact = {
        id: 'contact-2',
        firstName: '',
        lastName: '',
        displayName: 'Jane Smith',
        updatedAt: '2026-02-07T10:00:00.000Z',
        createdAt: '2026-02-01T10:00:00.000Z',
      };

      const result = contactToRecentEntity(contact);

      expect(result.name).toBe('Jane Smith');
    });

    it('returns "Unknown" when no name is available', () => {
      const contact: Contact = {
        id: 'contact-3',
        firstName: '',
        lastName: '',
        displayName: '',
        updatedAt: '2026-02-07T10:00:00.000Z',
        createdAt: '2026-02-01T10:00:00.000Z',
      };

      const result = contactToRecentEntity(contact);

      expect(result.name).toBe('Unknown');
    });

    it('falls back to createdAt when updatedAt is missing', () => {
      const contact: Contact = {
        id: 'contact-4',
        firstName: 'Test',
        lastName: 'User',
        displayName: 'Test User',
        createdAt: '2026-02-01T10:00:00.000Z',
      };

      const result = contactToRecentEntity(contact);

      expect(result.updatedAt).toBe('2026-02-01T10:00:00.000Z');
    });
  });

  describe('companyToRecentEntity', () => {
    it('transforms a company with name', () => {
      const company: Company = {
        id: 'company-1',
        name: 'Acme Corp',
        updatedAt: '2026-02-07T11:00:00.000Z',
        createdAt: '2026-01-15T10:00:00.000Z',
      };

      const result = companyToRecentEntity(company);

      expect(result).toEqual({
        id: 'company-1',
        name: 'Acme Corp',
        type: 'Company',
        updatedAt: '2026-02-07T11:00:00.000Z',
      });
    });

    it('returns "Unknown Company" when name is missing', () => {
      const company: Company = {
        id: 'company-2',
        name: '',
        updatedAt: '2026-02-07T11:00:00.000Z',
        createdAt: '2026-01-15T10:00:00.000Z',
      };

      const result = companyToRecentEntity(company);

      expect(result.name).toBe('Unknown Company');
    });

    it('falls back to createdAt when updatedAt is missing', () => {
      const company: Company = {
        id: 'company-3',
        name: 'Test Company',
        createdAt: '2026-01-15T10:00:00.000Z',
      };

      const result = companyToRecentEntity(company);

      expect(result.updatedAt).toBe('2026-01-15T10:00:00.000Z');
    });
  });

  describe('mergeAndSortEntities', () => {
    it('returns empty array when both inputs are empty', () => {
      const result = mergeAndSortEntities([], [], 10);
      expect(result).toEqual([]);
    });

    it('sorts by updatedAt descending (most recent first)', () => {
      const contacts: RecentEntity[] = [
        {
          id: 'c1',
          name: 'Old Contact',
          type: 'Contact',
          updatedAt: '2026-02-01T10:00:00.000Z',
        },
        {
          id: 'c2',
          name: 'New Contact',
          type: 'Contact',
          updatedAt: '2026-02-07T10:00:00.000Z',
        },
      ];
      const companies: RecentEntity[] = [
        {
          id: 'co1',
          name: 'Middle Company',
          type: 'Company',
          updatedAt: '2026-02-05T10:00:00.000Z',
        },
      ];

      const result = mergeAndSortEntities(contacts, companies, 10);

      expect(result[0].name).toBe('New Contact');
      expect(result[1].name).toBe('Middle Company');
      expect(result[2].name).toBe('Old Contact');
    });

    it('limits results to the specified count', () => {
      const contacts: RecentEntity[] = [
        {
          id: 'c1',
          name: 'Contact 1',
          type: 'Contact',
          updatedAt: '2026-02-07T10:00:00.000Z',
        },
        {
          id: 'c2',
          name: 'Contact 2',
          type: 'Contact',
          updatedAt: '2026-02-06T10:00:00.000Z',
        },
        {
          id: 'c3',
          name: 'Contact 3',
          type: 'Contact',
          updatedAt: '2026-02-05T10:00:00.000Z',
        },
      ];
      const companies: RecentEntity[] = [
        {
          id: 'co1',
          name: 'Company 1',
          type: 'Company',
          updatedAt: '2026-02-04T10:00:00.000Z',
        },
        {
          id: 'co2',
          name: 'Company 2',
          type: 'Company',
          updatedAt: '2026-02-03T10:00:00.000Z',
        },
      ];

      const result = mergeAndSortEntities(contacts, companies, 3);

      expect(result).toHaveLength(3);
      expect(result.map((e) => e.name)).toEqual([
        'Contact 1',
        'Contact 2',
        'Contact 3',
      ]);
    });

    it('handles only contacts (no companies)', () => {
      const contacts: RecentEntity[] = [
        {
          id: 'c1',
          name: 'Contact 1',
          type: 'Contact',
          updatedAt: '2026-02-07T10:00:00.000Z',
        },
        {
          id: 'c2',
          name: 'Contact 2',
          type: 'Contact',
          updatedAt: '2026-02-06T10:00:00.000Z',
        },
      ];

      const result = mergeAndSortEntities(contacts, [], 10);

      expect(result).toHaveLength(2);
      expect(result.every((e) => e.type === 'Contact')).toBe(true);
    });

    it('handles only companies (no contacts)', () => {
      const companies: RecentEntity[] = [
        {
          id: 'co1',
          name: 'Company 1',
          type: 'Company',
          updatedAt: '2026-02-07T10:00:00.000Z',
        },
        {
          id: 'co2',
          name: 'Company 2',
          type: 'Company',
          updatedAt: '2026-02-06T10:00:00.000Z',
        },
      ];

      const result = mergeAndSortEntities([], companies, 10);

      expect(result).toHaveLength(2);
      expect(result.every((e) => e.type === 'Company')).toBe(true);
    });

    it('correctly interleaves contacts and companies by date', () => {
      const contacts: RecentEntity[] = [
        {
          id: 'c1',
          name: 'Contact 1',
          type: 'Contact',
          updatedAt: '2026-02-07T10:00:00.000Z',
        },
        {
          id: 'c2',
          name: 'Contact 2',
          type: 'Contact',
          updatedAt: '2026-02-03T10:00:00.000Z',
        },
      ];
      const companies: RecentEntity[] = [
        {
          id: 'co1',
          name: 'Company 1',
          type: 'Company',
          updatedAt: '2026-02-05T10:00:00.000Z',
        },
        {
          id: 'co2',
          name: 'Company 2',
          type: 'Company',
          updatedAt: '2026-02-01T10:00:00.000Z',
        },
      ];

      const result = mergeAndSortEntities(contacts, companies, 10);

      expect(result.map((e) => e.type)).toEqual([
        'Contact',
        'Company',
        'Contact',
        'Company',
      ]);
    });
  });
});
