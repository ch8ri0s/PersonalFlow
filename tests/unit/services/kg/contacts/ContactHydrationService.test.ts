/**
 * ContactHydrationService Unit Tests
 *
 * Tests the batch hydration of contact entities with their related
 * emails and phones from the Knowledge Graph.
 *
 * @vitest-environment node
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ContactHydrationService } from '../../../../../src/services/kg/contacts/ContactHydrationService';
import type { Entity } from '../../../../../src/types/kg';

// Mock the logger
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

/**
 * Create mock database service
 */
function createMockDb() {
  const mockStmt = {
    all: vi.fn().mockReturnValue([]),
    get: vi.fn().mockReturnValue(null),
    run: vi.fn().mockReturnValue({ changes: 1 }),
  };

  return {
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
    dbGet: vi.fn().mockResolvedValue({ result: 1 }),
    db: {
      prepare: vi.fn().mockReturnValue(mockStmt),
    },
    _mockStmt: mockStmt,
  };
}

/**
 * Create mock contact entity
 */
function createMockContact(
  id: string,
  firstName: string,
  lastName: string
): Entity {
  return {
    id,
    type: 'Contact',
    name: `${firstName} ${lastName}`,
    properties: {
      first_name: firstName,
      last_name: lastName,
    },
    is_current: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Create mock hydration row (as returned from database)
 */
function createHydrationRow(
  contactId: string,
  relationType: 'has_email' | 'has_phone' | 'works_at',
  entityProps: Record<string, unknown>,
  relationProps: Record<string, unknown> = {},
  entityName?: string
) {
  return {
    contact_id: contactId,
    relation_type: relationType,
    entity_id: `${relationType}-${contactId}`,
    entity_name: entityName || null,
    entity_properties: JSON.stringify(entityProps),
    relation_properties: JSON.stringify(relationProps),
  };
}

describe('ContactHydrationService', () => {
  let service: ContactHydrationService;
  let mockDb: ReturnType<typeof createMockDb>;

  beforeEach(async () => {
    mockDb = createMockDb();
    service = new ContactHydrationService(mockDb as any);
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('hydrateContacts', () => {
    it('should return empty array for empty input', async () => {
      const result = await service.hydrateContacts([]);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockDb.db.prepare).not.toHaveBeenCalled();
    });

    it('should hydrate contacts with emails', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      // Mock the database response
      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true, type: 'work' }
        ),
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john.doe@company.com' },
          { is_primary: false, type: 'work' }
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data![0].properties.emails).toEqual([
        { address: 'john@example.com', is_primary: true, type: 'work' },
        { address: 'john.doe@company.com', is_primary: false, type: 'work' },
      ]);
    });

    it('should hydrate contacts with phones', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_phone',
          { number: '+1234567890' },
          { is_primary: true, type: 'mobile' }
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data![0].properties.phones).toEqual([
        { number: '+1234567890', is_primary: true, type: 'mobile' },
      ]);
    });

    it('should hydrate multiple contacts in batch', async () => {
      const contacts = [
        createMockContact('contact-1', 'John', 'Doe'),
        createMockContact('contact-2', 'Jane', 'Smith'),
      ];

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true }
        ),
        createHydrationRow(
          'contact-2',
          'has_email',
          { address: 'jane@example.com' },
          { is_primary: true }
        ),
        createHydrationRow(
          'contact-2',
          'has_phone',
          { number: '+1987654321' },
          { is_primary: true, type: 'work' }
        ),
      ]);

      const result = await service.hydrateContacts(contacts);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);

      // Contact 1 should have email only
      expect(result.data![0].properties.emails).toHaveLength(1);
      expect(result.data![0].properties.phones).toBeUndefined();

      // Contact 2 should have both email and phone
      expect(result.data![1].properties.emails).toHaveLength(1);
      expect(result.data![1].properties.phones).toHaveLength(1);
    });

    it('should preserve existing contact properties', async () => {
      const contact: Entity = {
        ...createMockContact('contact-1', 'John', 'Doe'),
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          company: 'Acme Corp',
          job_title: 'Developer',
        },
      };

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true }
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data![0].properties.company).toBe('Acme Corp');
      expect(result.data![0].properties.job_title).toBe('Developer');
      expect(result.data![0].properties.emails).toHaveLength(1);
    });

    it('should return original contacts when no relations found', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data![0]).toEqual(contact);
    });

    it('should respect includeEmails option', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_phone',
          { number: '+1234567890' },
          { is_primary: true }
        ),
      ]);

      const result = await service.hydrateContacts([contact], {
        includeEmails: false,
      });

      expect(result.success).toBe(true);
      // SQL should only query for phones
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain("'has_phone'");
      expect(sqlCall).not.toContain("'has_email'");
    });

    it('should respect includePhones option', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true }
        ),
      ]);

      const result = await service.hydrateContacts([contact], {
        includePhones: false,
      });

      expect(result.success).toBe(true);
      // SQL should only query for emails
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).toContain("'has_email'");
      expect(sqlCall).not.toContain("'has_phone'");
    });

    it('should return original contacts when all options are false', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      const result = await service.hydrateContacts([contact], {
        includeEmails: false,
        includePhones: false,
        includeCompany: false,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([contact]);
      expect(mockDb.db.prepare).not.toHaveBeenCalled();
    });

    it('should hydrate contacts with company relation', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'works_at',
          { name: 'Acme Corp' },
          { is_current: true, position: 'Software Engineer' },
          'Acme Corp'
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data![0].properties.company_id).toBe('works_at-contact-1');
      expect(result.data![0].properties.company).toBe('Acme Corp');
      expect(result.data![0].properties.current_position).toBe(
        'Software Engineer'
      );
    });

    it('should only use current company (is_current=true)', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'works_at',
          {},
          { is_current: false, position: 'Old Role' },
          'Old Company'
        ),
        createHydrationRow(
          'contact-1',
          'works_at',
          {},
          { is_current: true, position: 'Current Role' },
          'Current Company'
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      // Should use the first current company found
      expect(result.data![0].properties.company).toBe('Current Company');
      expect(result.data![0].properties.current_position).toBe('Current Role');
    });

    it('should not set company when no current employment', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'works_at',
          {},
          { is_current: false },
          'Past Company'
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data![0].properties.company_id).toBeUndefined();
      expect(result.data![0].properties.company).toBeUndefined();
    });

    it('should respect includeCompany option', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true }
        ),
      ]);

      const result = await service.hydrateContacts([contact], {
        includeCompany: false,
      });

      expect(result.success).toBe(true);
      // SQL should not query for works_at
      const sqlCall = mockDb.db.prepare.mock.calls[0][0];
      expect(sqlCall).not.toContain("'works_at'");
    });

    it('should hydrate contacts with emails, phones, and company together', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@acme.com' },
          { is_primary: true, type: 'work' }
        ),
        createHydrationRow(
          'contact-1',
          'has_phone',
          { number: '+1234567890' },
          { is_primary: true, type: 'work' }
        ),
        createHydrationRow(
          'contact-1',
          'works_at',
          {},
          { is_current: true, position: 'CTO' },
          'Acme Corp'
        ),
      ]);

      const result = await service.hydrateContacts([contact]);

      expect(result.success).toBe(true);
      expect(result.data![0].properties.emails).toHaveLength(1);
      expect(result.data![0].properties.phones).toHaveLength(1);
      expect(result.data![0].properties.company).toBe('Acme Corp');
      expect(result.data![0].properties.company_id).toBeDefined();
      expect(result.data![0].properties.current_position).toBe('CTO');
    });

    it('should use graceful fallback on database error', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockImplementation(() => {
        throw new Error('Database connection failed');
      });

      const result = await service.hydrateContacts([contact], {
        gracefulFallback: true,
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([contact]);
    });

    it('should return error when gracefulFallback is false', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockImplementation(() => {
        throw new Error('Database connection failed');
      });

      const result = await service.hydrateContacts([contact], {
        gracefulFallback: false,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });
  });

  describe('hydrateContact', () => {
    it('should hydrate a single contact', async () => {
      const contact = createMockContact('contact-1', 'John', 'Doe');

      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true }
        ),
      ]);

      const result = await service.hydrateContact(contact);

      expect(result.success).toBe(true);
      expect(result.data?.properties.emails).toHaveLength(1);
    });
  });

  describe('getContactRelations', () => {
    it('should return empty map for empty input', async () => {
      const result = await service.getContactRelations([]);

      expect(result.success).toBe(true);
      expect(result.data?.size).toBe(0);
    });

    it('should return relations map without modifying entities', async () => {
      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          { is_primary: true }
        ),
        createHydrationRow(
          'contact-1',
          'has_phone',
          { number: '+1234567890' },
          { is_primary: false }
        ),
      ]);

      const result = await service.getContactRelations(['contact-1']);

      expect(result.success).toBe(true);
      expect(result.data?.get('contact-1')).toEqual({
        emails: [
          { address: 'john@example.com', is_primary: true, type: 'work' },
        ],
        phones: [{ number: '+1234567890', is_primary: false, type: 'mobile' }],
      });
    });

    it('should handle multiple contacts', async () => {
      mockDb._mockStmt.all.mockReturnValue([
        createHydrationRow(
          'contact-1',
          'has_email',
          { address: 'john@example.com' },
          {}
        ),
        createHydrationRow(
          'contact-2',
          'has_email',
          { address: 'jane@example.com' },
          {}
        ),
      ]);

      const result = await service.getContactRelations([
        'contact-1',
        'contact-2',
      ]);

      expect(result.success).toBe(true);
      expect(result.data?.has('contact-1')).toBe(true);
      expect(result.data?.has('contact-2')).toBe(true);
    });
  });
});
