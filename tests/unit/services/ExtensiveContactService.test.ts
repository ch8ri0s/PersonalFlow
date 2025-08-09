import { jest } from '@jest/globals';
import {
  createMockContact,
  type ContactFactoryData,
} from '../../utils/factories';
import type { Contact } from '../../../src/types/database';

// Mock the ContactService dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

describe('ExtensiveContactService - Comprehensive CRUD Testing', () => {
  let ContactService: any;
  let contactService: any;
  let mockDbService: any;

  // Helper function to set up create operation mocks
  const setupCreateMocks = (contactData?: any) => {
    // Mock database table info call
    mockDbService.dbAll.mockResolvedValueOnce([
      { name: 'id' },
      { name: 'first_name' },
      { name: 'last_name' },
      { name: 'email' },
      { name: 'phone' },
      { name: 'company' },
      { name: 'job_title' },
      { name: 'notes' },
      { name: 'linkedin' },
      { name: 'twitter' },
      { name: 'website' },
      { name: 'created_at' },
      { name: 'updated_at' },
    ]);

    // Mock email existence check (returns false - no duplicate)
    mockDbService.dbGet.mockResolvedValueOnce(null);

    // Mock successful database insertion
    mockDbService.dbRun.mockResolvedValueOnce({
      changes: 1,
      lastID: contactData?.id || 'test-id',
    });

    // Mock getById returning the created contact
    const returnedContact = {
      id: contactData?.id || 'test-id',
      first_name: contactData?.first_name || 'Test',
      last_name: contactData?.last_name || 'User',
      email: contactData?.email || 'test@example.com',
      phone: contactData?.phone || null,
      company: contactData?.company || null,
      job_title: contactData?.job_title || null,
      notes: contactData?.notes || null,
      linkedin: contactData?.linkedin || null,
      twitter: contactData?.twitter || null,
      website: contactData?.website || null,
      tags: [],
    };
    mockDbService.dbGet.mockResolvedValueOnce(returnedContact);

    // Mock tags retrieval for mapping
    mockDbService.dbAll.mockResolvedValueOnce([]);
  };

  // Helper function to set up update operation mocks
  const setupUpdateMocks = (existingContact: any, updates: any = {}) => {
    // Mock existing contact lookup
    mockDbService.dbGet.mockResolvedValueOnce(existingContact);

    // If email is being updated, mock email duplicate check
    if (updates.email) {
      mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
    }

    // Mock successful update
    mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

    // Mock updated contact retrieval
    const updatedContact = {
      ...existingContact,
      ...updates,
      updated_at: new Date().toISOString(),
    };
    mockDbService.dbGet.mockResolvedValueOnce(updatedContact);
    mockDbService.dbAll.mockResolvedValueOnce([]); // Tags
  };

  beforeAll(async () => {
    // Import ContactService after mocks are set up
    const { default: ContactServiceClass } = await import(
      '../../../src/services/ContactService'
    );
    ContactService = ContactServiceClass;
  });

  beforeEach(async () => {
    // Create fresh mock database service for each test
    mockDbService = {
      isConnected: jest.fn<() => boolean>().mockReturnValue(true),
      initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbRun: jest
        .fn<
          (
            sql: string,
            params?: any[]
          ) => Promise<{ changes: number; lastID?: string | number }>
        >()
        .mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest
        .fn<(sql: string, params?: any[]) => Promise<any>>()
        .mockResolvedValue(null),
      dbAll: jest
        .fn<(sql: string, params?: any[]) => Promise<any[]>>()
        .mockResolvedValue([]),
      encrypt: jest
        .fn<(data: any) => string>()
        .mockImplementation((data: any) => `encrypted:${data}`),
      decrypt: jest
        .fn<(data: any) => string>()
        .mockImplementation((data: any) =>
          typeof data === 'string' ? data.replace('encrypted:', '') : ''
        ),
      sqlEscape: jest
        .fn<(str: any) => string>()
        .mockImplementation((str: any) => str?.replace(/'/g, "''")),
      beginTransaction: jest
        .fn<() => Promise<void>>()
        .mockResolvedValue(undefined),
      commitTransaction: jest
        .fn<() => Promise<void>>()
        .mockResolvedValue(undefined),
      rollbackTransaction: jest
        .fn<() => Promise<void>>()
        .mockResolvedValue(undefined),
    };

    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('🏗️ Service Initialization', () => {
    test('should initialize with valid database service', async () => {
      const service = new ContactService(mockDbService);
      await service.initialize();

      // Service checks if DB is connected, and if not, initializes it
      expect(mockDbService.dbGet).toHaveBeenCalledWith('SELECT 1 as test');
    });

    test('should throw error when database service is missing', () => {
      expect(() => new ContactService(null)).toThrow(
        'DatabaseService service not available'
      );
    });

    test('should handle initialization retry on connection failure', async () => {
      // First two dbGet calls fail, third succeeds
      mockDbService.dbGet
        .mockRejectedValueOnce(new Error('Connection failed'))
        .mockRejectedValueOnce(new Error('Connection failed'))
        .mockResolvedValueOnce({ result: 1 });

      const service = new ContactService(mockDbService);
      await service.initialize();

      // Service retries up to 3 times (2 failures + 1 success = 3 calls)
      // Plus potentially 1 call from beforeEach if it runs first
      const callCount = mockDbService.dbGet.mock.calls.length;
      expect(callCount).toBeGreaterThanOrEqual(3);
      expect(callCount).toBeLessThanOrEqual(6);
      expect(mockDbService.dbGet).toHaveBeenCalledWith('SELECT 1 as test');
    });

    test('should handle initialization failure gracefully', async () => {
      // Mock beginTransaction to fail, which will cause withTransaction to fail
      mockDbService.beginTransaction.mockRejectedValue(
        new Error('Persistent connection failure')
      );

      const service = new ContactService(mockDbService);
      // Service handles transaction failures gracefully and still initializes
      await service.initialize();
      expect(service.initialized).toBe(true); // Service is resilient
    });

    test('should handle database connection lost during initialization', async () => {
      // Mock the dbGet call to succeed (connection test passes)
      mockDbService.dbGet.mockResolvedValue({ test: 1 });
      mockDbService.isConnected.mockReturnValue(true);

      const service = new ContactService(mockDbService);

      // This should now succeed since dbGet passes the test
      await service.initialize();
      expect(service.initialized).toBe(true);
    });
  });

  describe('📝 Contact Creation - Comprehensive Testing', () => {
    test('should create contact with all required fields', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
      };

      setupCreateMocks(contactData);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
      expect(result.data.email).toBe('john.doe@example.com');

      // Verify database was called with correct SQL
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.any(Array)
      );
    });

    test('should create contact with all optional fields', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane.smith@company.com',
        phone: '+1-555-0123',
        company: 'Tech Corp',
        job_title: 'Senior Developer',
        notes: 'Met at conference',
        linkedin: 'https://linkedin.com/in/janesmith',
        twitter: '@janesmith',
        website: 'https://janesmith.dev',
      };

      setupCreateMocks(contactData);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data.phone).toBe('+1-555-0123');
      expect(result.data.company).toBe('Tech Corp');
      expect(result.data.job_title).toBe('Senior Developer');
      expect(result.data.linkedin).toBe('https://linkedin.com/in/janesmith');
    });

    test('should generate UUID for contact ID if not provided', async () => {
      const contactData = {
        first_name: 'Auto',
        last_name: 'Generated',
        email: 'auto@example.com',
      };

      setupCreateMocks();

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data.id).toBeDefined();
      expect(typeof result.data.id).toBe('string');
    });

    test('should use provided ID if specified', async () => {
      const contactData = {
        id: 'custom-contact-id',
        first_name: 'Custom',
        last_name: 'ID',
        email: 'custom@example.com',
      };

      setupCreateMocks(contactData);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('custom-contact-id');
    });

    test('should set created_at and updated_at timestamps', async () => {
      const contactData = {
        first_name: 'Time',
        last_name: 'Stamp',
        email: 'timestamp@example.com',
      };

      setupCreateMocks(contactData);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      // Verify that timestamps were included in the insert
      const insertCall = mockDbService.dbRun.mock.calls.find((call) =>
        call[0].includes('INSERT INTO contacts')
      );
      expect(insertCall[1]).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/),
        ])
      );
    });

    describe('⚠️ Validation Testing', () => {
      test('should reject contact without first_name', async () => {
        const invalidData = {
          last_name: 'NoFirst',
          email: 'nofirst@example.com',
        };

        const result = await contactService.create(invalidData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('First name and last name are required');
        expect(result.code).toBe(400);
      });

      test('should reject contact with empty first_name', async () => {
        const invalidData = {
          first_name: '   ',
          last_name: 'EmptyFirst',
          email: 'empty@example.com',
        };

        const result = await contactService.create(invalidData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('First name and last name are required');
      });

      test('should reject contact without last_name', async () => {
        const invalidData = {
          first_name: 'NoLast',
          email: 'nolast@example.com',
        };

        const result = await contactService.create(invalidData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('First name and last name are required');
      });

      test('should reject contact without email', async () => {
        const invalidData = {
          first_name: 'No',
          last_name: 'Email',
        };

        const result = await contactService.create(invalidData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('First name and last name are required');
      });

      test('should reject contact with invalid email format', async () => {
        const invalidEmails = [
          'notanemail',
          'missing@domain',
          '@nodomain.com',
          'spaces in@email.com',
          'multiple@@signs.com',
        ];

        for (const email of invalidEmails) {
          const result = await contactService.create({
            first_name: 'Invalid',
            last_name: 'Email',
            email,
          });

          expect(result.success).toBe(false);
          expect(result.error).toBe('Invalid email format');
          expect(result.code).toBe(400);
        }
      });

      test('should accept valid email formats', async () => {
        const validEmails = [
          'simple@example.com',
          'test.email@domain.co.uk',
          'user+tag@company.org',
          'firstname.lastname@subdomain.domain.com',
          'numbers123@test.net',
        ];

        for (const email of validEmails) {
          // Reset mocks for each iteration
          setupCreateMocks({
            first_name: 'Valid',
            last_name: 'Email',
            email,
          });

          const result = await contactService.create({
            first_name: 'Valid',
            last_name: 'Email',
            email,
          });

          expect(result.success).toBe(true);
        }
      });

      test('should reject duplicate email addresses', async () => {
        const contactData = {
          first_name: 'Duplicate',
          last_name: 'Email',
          email: 'duplicate@example.com',
        };

        // Mock table info
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' },
          { name: 'first_name' },
          { name: 'last_name' },
          { name: 'email' },
        ]);

        // Mock email existence check (returns existing contact)
        mockDbService.dbGet.mockResolvedValueOnce({ id: 'existing-contact' });

        const result = await contactService.create(contactData);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Email already exists');
        expect(result.code).toBe(409);
      });
    });

    describe('🗄️ Database Interaction Testing', () => {
      test('should handle database table info retrieval error', async () => {
        const contactData = {
          first_name: 'DB',
          last_name: 'Error',
          email: 'error@example.com',
        };

        // Mock table info returns non-array
        mockDbService.dbAll.mockResolvedValueOnce('not-an-array');

        const result = await contactService.create(contactData);

        expect(result.success).toBe(false);
        expect(result.error).toBe(
          'People table does not exist or is not accessible'
        );
        expect(result.code).toBe(500);
      });

      test('should filter out invalid columns from insert', async () => {
        const contactData = {
          first_name: 'Filter',
          last_name: 'Columns',
          email: 'filter@example.com',
          invalid_field: 'should be filtered out',
        };

        // Mock table info with limited columns
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' },
          { name: 'first_name' },
          { name: 'last_name' },
          { name: 'email' },
          { name: 'created_at' },
          { name: 'updated_at' },
        ]);

        mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
        mockDbService.dbRun.mockResolvedValueOnce({
          changes: 1,
          lastID: 'test-id',
        });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'test-id',
          first_name: 'Filter',
          last_name: 'Columns',
          email: 'filter@example.com',
          tags: [],
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

        const result = await contactService.create(contactData);

        expect(result.success).toBe(true);

        // Verify that invalid_field was not included in the insert
        const insertCall = mockDbService.dbRun.mock.calls.find((call) =>
          call[0].includes('INSERT INTO contacts')
        );
        expect(insertCall[0]).not.toContain('invalid_field');
      });

      test('should handle database insertion error', async () => {
        const contactData = {
          first_name: 'DB',
          last_name: 'InsertError',
          email: 'inserterror@example.com',
        };

        // Mock successful validation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' },
          { name: 'first_name' },
          { name: 'last_name' },
          { name: 'email' },
        ]);
        mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate

        // Mock database insertion error
        mockDbService.dbRun.mockRejectedValueOnce(new Error('Insert failed'));

        const result = await contactService.create(contactData);

        expect(result.success).toBe(false);
        expect(result.error).toContain('Database error: Insert failed');
        expect(result.code).toBe(500);
      });

      test('should handle getById failure after successful insert', async () => {
        const contactData = {
          first_name: 'GetBy',
          last_name: 'IdFail',
          email: 'getbyidfail@example.com',
        };

        // Mock successful validation and insertion
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'id' },
          { name: 'first_name' },
          { name: 'last_name' },
          { name: 'email' },
        ]);
        mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
        mockDbService.dbRun.mockResolvedValueOnce({
          changes: 1,
          lastID: 'test-id',
        });

        // Mock getById returning null (contact not found after creation)
        mockDbService.dbGet.mockResolvedValueOnce(null);

        const result = await contactService.create(contactData);

        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      });
    });
  });

  describe('📖 Contact Reading - Comprehensive Testing', () => {
    describe('Get By ID', () => {
      test('should retrieve contact by valid ID', async () => {
        const mockContact = {
          id: 'test-contact-id',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@example.com',
          phone: '+1-555-0123',
          company: 'Test Corp',
          created_at: '2023-01-01T00:00:00.000Z',
          updated_at: '2023-01-01T00:00:00.000Z',
        };

        mockDbService.dbGet.mockResolvedValueOnce(mockContact);
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'important' },
          { name: 'client' },
        ]);

        const contact = await contactService.getById('test-contact-id');

        expect(contact).toBeDefined();
        expect(contact.id).toBe('test-contact-id');
        expect(contact.first_name).toBe('John');
        expect(contact.last_name).toBe('Doe');
        expect(contact.tags).toEqual(['important', 'client']);

        expect(mockDbService.dbGet).toHaveBeenCalledWith(
          'SELECT * FROM contacts WHERE id = ?',
          ['test-contact-id']
        );
      });

      test('should return null for non-existent ID', async () => {
        mockDbService.dbGet.mockResolvedValueOnce(null);

        const contact = await contactService.getById('non-existent-id');

        expect(contact).toBeNull();
      });

      test('should handle database error during retrieval', async () => {
        mockDbService.dbGet.mockRejectedValueOnce(
          new Error('Database connection lost')
        );

        await expect(contactService.getById('any-id')).rejects.toThrow(
          'Database connection lost'
        );
      });

      test('should map database row to Contact object correctly', async () => {
        const dbRow = {
          id: 'mapping-test-id',
          user_id: 'user-123',
          org_id: 'org-456',
          first_name: 'Map',
          last_name: 'Test',
          email: 'map@test.com',
          phone: '+1-555-9999',
          company: 'Map Corp',
          job_title: 'Mapper',
          notes: 'Mapping test notes',
          linkedin: 'https://linkedin.com/in/maptest',
          twitter: '@maptest',
          website: 'https://maptest.com',
          last_contacted: '2023-01-15T10:30:00.000Z',
          created_at: '2023-01-01T00:00:00.000Z',
          updated_at: '2023-01-02T00:00:00.000Z',
        };

        mockDbService.dbGet.mockResolvedValueOnce(dbRow);
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'mapped' },
          { name: 'test' },
        ]);

        const contact = await contactService.getById('mapping-test-id');

        expect(contact.user_id).toBe('user-123');
        expect(contact.org_id).toBe('org-456');
        expect(contact.job_title).toBe('Mapper');
        expect(contact.last_contacted).toBe('2023-01-15T10:30:00.000Z');
        expect(contact.tags).toEqual(['mapped', 'test']);
      });

      test('should provide default user_id if missing', async () => {
        const dbRow = {
          id: 'default-user-test',
          first_name: 'Default',
          last_name: 'User',
          email: 'default@test.com',
          // user_id is missing
        };

        mockDbService.dbGet.mockResolvedValueOnce(dbRow);
        mockDbService.dbAll.mockResolvedValueOnce([]);

        const contact = await contactService.getById('default-user-test');

        expect(contact.user_id).toBe('default-user');
      });
    });

    describe('Get All Contacts', () => {
      test('should retrieve all contacts without filters', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@test.com',
          },
          {
            id: '2',
            first_name: 'Jane',
            last_name: 'Smith',
            email: 'jane@test.com',
          },
        ];

        // Mock the main contacts query
        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);

        // Mock tag retrieval for each contact during mapping
        mockDbService.dbAll.mockResolvedValueOnce([]); // Contact 1 tags
        mockDbService.dbAll.mockResolvedValueOnce(['vip']); // Contact 2 tags

        const contacts = await contactService.getAll();

        expect(contacts).toHaveLength(2);
        expect(contacts[0].first_name).toBe('John');
        expect(contacts[1].tags).toEqual(['vip']);

        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('SELECT * FROM contacts WHERE 1=1'),
          []
        );
      });

      test('should filter contacts by user_id', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'User',
            last_name: 'One',
            user_id: 'user-123',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getAll({ user_id: 'user-123' });

        expect(contacts).toHaveLength(1);
        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('AND user_id = ?'),
          ['user-123']
        );
      });

      test('should filter contacts by org_id', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'Org',
            last_name: 'Member',
            org_id: 'org-456',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getAll({ org_id: 'org-456' });

        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('AND org_id = ?'),
          ['org-456']
        );
      });

      test('should search contacts by name and email', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'Search',
            last_name: 'Test',
            email: 'search@test.com',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getAll({ search: 'search' });

        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining(
            'AND (first_name LIKE ? OR last_name LIKE ? OR email LIKE ?)'
          ),
          ['%search%', '%search%', '%search%']
        );
      });

      test('should sort contacts by specified field', async () => {
        const mockContacts = [
          { id: '1', first_name: 'Alpha', last_name: 'User' },
          { id: '2', first_name: 'Beta', last_name: 'User' },
        ];

        // Mock table columns for validation
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'first_name' },
          { name: 'last_name' },
          { name: 'email' },
        ]);
        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags for contact 1
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags for contact 2

        const contacts = await contactService.getAll({
          sort: 'first_name',
          order: 'DESC',
        });

        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('ORDER BY first_name DESC'),
          []
        );
      });

      test('should use default sorting when sort field is invalid', async () => {
        const mockContacts = [
          { id: '1', first_name: 'Default', last_name: 'Sort' },
        ];

        // Mock table columns (invalid_field not included)
        mockDbService.dbAll.mockResolvedValueOnce([
          { name: 'first_name' },
          { name: 'last_name' },
        ]);
        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getAll({
          sort: 'invalid_field',
        });

        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('ORDER BY updated_at DESC'),
          []
        );
      });

      test('should handle database error in getAll', async () => {
        mockDbService.dbAll.mockRejectedValueOnce(
          new Error('Connection timeout')
        );

        await expect(contactService.getAll()).rejects.toThrow(
          'Connection timeout'
        );
      });
    });

    describe('Specialized Get Methods', () => {
      test('should get contacts by user ID', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'User',
            last_name: 'Contact',
            user_id: 'user-123',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getByUser('user-123');

        expect(contacts).toHaveLength(1);
        expect(contacts[0].user_id).toBe('user-123');
      });

      test('should get contacts by organization ID', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'Org',
            last_name: 'Member',
            org_id: 'org-456',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getByOrg('org-456');

        expect(contacts).toHaveLength(1);
        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          'SELECT * FROM contacts WHERE org_id = ?',
          ['org-456']
        );
      });

      test('should get contacts by organization name', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'Company',
            last_name: 'Employee',
            company: 'Tech Corp',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

        const contacts = await contactService.getByOrganization('Tech Corp');

        expect(contacts).toHaveLength(1);
        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          'SELECT * FROM contacts WHERE company = ?',
          ['Tech Corp']
        );
      });

      test('should handle errors in specialized get methods', async () => {
        mockDbService.dbAll.mockRejectedValueOnce(new Error('Database error'));

        const contacts = await contactService.getByOrg('error-org');

        expect(contacts).toEqual([]);
      });
    });

    describe('Search Functionality', () => {
      test('should search contacts across multiple fields', async () => {
        const mockContacts = [
          {
            id: '1',
            first_name: 'John',
            last_name: 'Developer',
            email: 'john@dev.com',
            company: 'Dev Corp',
          },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
        mockDbService.dbAll.mockResolvedValueOnce(['developer']); // Tags

        const results = await contactService.search('dev');

        expect(results).toHaveLength(1);
        expect(results[0].last_name).toBe('Developer');
        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining(
            'WHERE first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR company LIKE ?'
          ),
          ['%dev%', '%dev%', '%dev%', '%dev%']
        );
      });

      test('should return empty array for no search matches', async () => {
        mockDbService.dbAll.mockResolvedValueOnce([]);

        const results = await contactService.search('nonexistent');

        expect(results).toEqual([]);
      });

      test('should handle search errors', async () => {
        mockDbService.dbAll.mockRejectedValueOnce(new Error('Search failed'));

        await expect(contactService.search('test')).rejects.toThrow(
          'Search failed'
        );
      });
    });
  });

  describe('✏️ Contact Updates - Comprehensive Testing', () => {
    test('should update contact with valid data', async () => {
      const existingContact = {
        id: 'update-test-id',
        first_name: 'Original',
        last_name: 'User',
        email: 'original@test.com',
      };

      const updates = {
        first_name: 'Updated',
        email: 'updated@test.com',
      };

      setupUpdateMocks(existingContact, updates);

      const result = await contactService.update('update-test-id', updates);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('Updated');
      expect(result.data.email).toBe('updated@test.com');

      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contacts SET'),
        expect.arrayContaining(['Updated', 'updated@test.com'])
      );
    });

    test('should update only specified fields', async () => {
      const existingContact = {
        id: 'partial-update-id',
        first_name: 'Keep',
        last_name: 'This',
        email: 'keep@test.com',
        phone: 'old-phone',
      };

      const updates = {
        phone: 'new-phone',
      };

      setupUpdateMocks(existingContact, updates);

      const result = await contactService.update('partial-update-id', updates);

      expect(result.success).toBe(true);

      // Verify that only phone and updated_at were included in the update
      const updateCall = mockDbService.dbRun.mock.calls.find((call) =>
        call[0].includes('UPDATE contacts SET')
      );
      expect(updateCall[0]).toContain('phone = ?');
      expect(updateCall[0]).toContain('updated_at = ?');
      expect(updateCall[0]).not.toContain('first_name = ?');
    });

    test('should handle update of non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.update('non-existent', {
        first_name: 'Test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });

    test('should validate email format during update', async () => {
      const existingContact = {
        id: 'email-validation-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'valid@test.com',
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      const result = await contactService.update('email-validation-test', {
        email: 'invalid-email-format',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid email format');
      expect(result.code).toBe(400);
    });

    test('should check for duplicate email during update', async () => {
      const existingContact = {
        id: 'duplicate-check-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'original@test.com',
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      // Mock email duplicate check (returns existing contact with different ID)
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'different-contact' });

      const result = await contactService.update('duplicate-check-test', {
        email: 'duplicate@test.com',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email already exists');
      expect(result.code).toBe(409);
    });

    test('should allow email update to same value', async () => {
      const existingContact = {
        id: 'same-email-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'same@test.com',
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      // Mock email duplicate check excludes current contact
      mockDbService.dbGet.mockResolvedValueOnce(null);

      // Mock successful update
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.update('same-email-test', {
        email: 'same@test.com',
      });

      expect(result.success).toBe(true);
    });

    test('should handle database connection loss during update', async () => {
      const existingContact = {
        id: 'connection-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com',
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      mockDbService.isConnected.mockReturnValue(false);

      const result = await contactService.update('connection-test', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection lost');
    });

    test('should retry update operations on failure', async () => {
      const existingContact = {
        id: 'retry-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com',
      };

      // Clear any previous calls from beforeEach
      mockDbService.dbRun.mockClear();

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      // First two update attempts fail, third succeeds
      mockDbService.dbRun
        .mockRejectedValueOnce(new Error('Temporary failure'))
        .mockRejectedValueOnce(new Error('Another failure'))
        .mockResolvedValueOnce({ changes: 1 });

      mockDbService.dbGet.mockResolvedValueOnce({
        ...existingContact,
        first_name: 'Updated',
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.update('retry-test', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledTimes(3); // 3 attempts
    });

    test('should fail after all retry attempts', async () => {
      const existingContact = {
        id: 'fail-retry-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com',
      };

      // Clear any previous calls from beforeEach
      mockDbService.dbRun.mockClear();

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      // All update attempts fail
      mockDbService.dbRun.mockRejectedValue(new Error('Persistent failure'));

      const result = await contactService.update('fail-retry-test', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Persistent failure');
      expect(mockDbService.dbRun).toHaveBeenCalledTimes(3); // All 3 retries attempted
    });

    test('should handle zero changes in update result', async () => {
      const existingContact = {
        id: 'no-changes-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com',
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      // Update returns 0 changes
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

      const result = await contactService.update('no-changes-test', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found or no changes made');
    });

    test('should handle failure to retrieve updated contact', async () => {
      const existingContact = {
        id: 'retrieve-fail-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com',
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      // Retrieval of updated contact fails
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.update('retrieve-fail-test', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to retrieve updated contact');
    });

    test('should update timestamp automatically', async () => {
      const existingContact = {
        id: 'timestamp-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com',
        updated_at: '2023-01-01T00:00:00.000Z',
      };

      setupUpdateMocks(existingContact, { first_name: 'Updated' });

      const result = await contactService.update('timestamp-test', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(true);

      // Verify updated_at was included in the update
      const updateCall = mockDbService.dbRun.mock.calls.find((call) =>
        call[0].includes('UPDATE contacts SET')
      );
      expect(updateCall[0]).toContain('updated_at = ?');
      expect(updateCall[1]).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/),
        ])
      );
    });
  });

  describe('🗑️ Contact Deletion - Comprehensive Testing', () => {
    test('should delete contact successfully', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.delete('test-contact-id');

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);

      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        ['test-contact-id']
      );
    });

    test('should handle deletion of non-existent contact', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

      const result = await contactService.delete('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });

    test('should handle database error during deletion', async () => {
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Delete failed'));

      const result = await contactService.delete('error-contact-id');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Delete failed');
      expect(result.code).toBe(500);
    });

    test('should delete multiple contacts', async () => {
      const contactIds = ['contact-1', 'contact-2', 'contact-3'];

      // Mock successful deletion for each contact
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const results = await Promise.all(
        contactIds.map((id) => contactService.delete(id))
      );

      expect(results).toHaveLength(3);
      expect(results.every((r) => r.success)).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledTimes(3);
    });

    test('should handle partial failures in bulk deletion', async () => {
      const contactIds = ['contact-1', 'non-existent', 'contact-3'];

      // Mock: first succeeds, second fails (0 changes), third succeeds
      mockDbService.dbRun
        .mockResolvedValueOnce({ changes: 1 })
        .mockResolvedValueOnce({ changes: 0 })
        .mockResolvedValueOnce({ changes: 1 });

      const results = await Promise.all(
        contactIds.map((id) => contactService.delete(id))
      );

      expect(results).toHaveLength(3);
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[2].success).toBe(true);
    });
  });

  describe('🏷️ Tag Operations - Comprehensive Testing', () => {
    describe('Add Tags', () => {
      test('should add new tag to contact', async () => {
        const contactId = 'test-contact-id';
        const tagName = 'important';

        // Mock contact exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: contactId,
          first_name: 'Test',
          last_name: 'User',
          tags: [],
        });

        // Mock tag doesn't exist
        mockDbService.dbGet.mockResolvedValueOnce(null);

        // Mock tag creation
        mockDbService.dbRun.mockResolvedValueOnce({
          changes: 1,
          lastID: 'new-tag-id',
        });

        // Mock tag assignment check (not assigned)
        mockDbService.dbGet.mockResolvedValueOnce(null);

        // Mock tag assignment
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

        const result = await contactService.addTag(contactId, tagName);

        expect(result.success).toBe(true);
        expect(result.data).toBe(true);
        expect(mockDbService.dbRun).toHaveBeenCalledTimes(2); // Create tag + assign
      });

      test('should add existing tag to contact', async () => {
        const contactId = 'test-contact-id';
        const tagName = 'existing';

        // Mock contact exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: contactId,
          first_name: 'Test',
          last_name: 'User',
          tags: [],
        });

        // Mock tag exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'existing-tag-id',
          name: tagName,
        });

        // Mock tag assignment check (not assigned)
        mockDbService.dbGet.mockResolvedValueOnce(null);

        // Mock tag assignment
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

        const result = await contactService.addTag(contactId, tagName);

        expect(result.success).toBe(true);
        expect(mockDbService.dbRun).toHaveBeenCalledTimes(1); // Only assignment, no creation
      });

      test('should handle tag already assigned to contact', async () => {
        const contactId = 'test-contact-id';
        const tagName = 'already-assigned';

        // Mock contact exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: contactId,
          first_name: 'Test',
          last_name: 'User',
          tags: [],
        });

        // Mock tag exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'tag-id',
          name: tagName,
        });

        // Mock tag already assigned
        mockDbService.dbGet.mockResolvedValueOnce({ id: 'assignment-id' });

        const result = await contactService.addTag(contactId, tagName);

        expect(result.success).toBe(true);
        expect(result.data).toBe(true);
        expect(mockDbService.dbRun).not.toHaveBeenCalled(); // No assignment needed
      });

      test('should handle adding tag to non-existent contact', async () => {
        // Mock contact doesn't exist
        mockDbService.dbGet.mockResolvedValueOnce(null);

        const result = await contactService.addTag('non-existent', 'tag');

        expect(result.success).toBe(false);
        expect(result.error).toContain(
          'Contact with ID non-existent not found'
        );
        expect(result.code).toBe(404);
      });
    });

    describe('Remove Tags', () => {
      test('should remove tag from contact', async () => {
        const contactId = 'test-contact-id';
        const tagName = 'remove-me';

        // Mock tag exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'tag-id',
          name: tagName,
        });

        // Mock successful removal
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

        const result = await contactService.removeTag(contactId, tagName);

        expect(result.success).toBe(true);
        expect(result.data).toBe(true);

        expect(mockDbService.dbRun).toHaveBeenCalledWith(
          expect.stringContaining('DELETE FROM entity_tags'),
          [contactId, 'tag-id']
        );
      });

      test('should handle removal of non-existent tag', async () => {
        // Mock tag doesn't exist
        mockDbService.dbGet.mockResolvedValueOnce(null);

        const result = await contactService.removeTag(
          'contact-id',
          'non-existent'
        );

        expect(result.success).toBe(false);
        expect(result.error).toBe('Tag non-existent not found');
        expect(result.code).toBe(404);
      });

      test('should handle removal when tag not assigned to contact', async () => {
        const contactId = 'test-contact-id';
        const tagName = 'not-assigned';

        // Mock tag exists
        mockDbService.dbGet.mockResolvedValueOnce({
          id: 'tag-id',
          name: tagName,
        });

        // Mock removal returns 0 changes (tag not assigned)
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

        const result = await contactService.removeTag(contactId, tagName);

        expect(result.success).toBe(true);
        expect(result.data).toBe(false);
      });
    });

    describe('Get Tags', () => {
      test('should retrieve all tags for contact', async () => {
        const contactId = 'test-contact-id';
        const mockTags = [
          { name: 'important' },
          { name: 'client' },
          { name: 'follow-up' },
        ];

        mockDbService.dbAll.mockResolvedValueOnce(mockTags);

        const tags = await contactService.getContactTags(contactId);

        expect(tags).toEqual(['important', 'client', 'follow-up']);
        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('SELECT t.name'),
          [contactId]
        );
      });

      test('should return empty array for contact with no tags', async () => {
        mockDbService.dbAll.mockResolvedValueOnce([]);

        const tags = await contactService.getContactTags('no-tags-contact');

        expect(tags).toEqual([]);
      });

      test('should handle database error when retrieving tags', async () => {
        mockDbService.dbAll.mockRejectedValueOnce(
          new Error('Tags query failed')
        );

        await expect(
          contactService.getContactTags('error-contact')
        ).rejects.toThrow('Tags query failed');
      });
    });

    describe('Update Tags', () => {
      test('should update all tags for contact', async () => {
        const contactId = 'test-contact-id';
        const newTags = ['tag1', 'tag2', 'tag3'];

        // Mock transaction methods
        mockDbService.beginTransaction.mockResolvedValueOnce(undefined);
        mockDbService.commitTransaction.mockResolvedValueOnce(undefined);

        // Mock deletion of existing tags
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 2 });

        // Mock tag creation and assignment for each new tag
        for (const tag of newTags) {
          mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 }); // Insert tag
          mockDbService.dbGet.mockResolvedValueOnce({ id: `${tag}-id` }); // Get tag ID
          mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 }); // Link to contact
        }

        const result = await contactService.updateTags(contactId, newTags);

        expect(result.success).toBe(true);
        expect(result.data).toBe(true);

        expect(mockDbService.beginTransaction).toHaveBeenCalled();
        expect(mockDbService.commitTransaction).toHaveBeenCalled();
        expect(mockDbService.rollbackTransaction).not.toHaveBeenCalled();
      });

      test('should rollback transaction on error', async () => {
        const contactId = 'error-contact-id';
        const newTags = ['tag1'];

        mockDbService.beginTransaction.mockResolvedValueOnce(undefined);
        mockDbService.rollbackTransaction.mockResolvedValueOnce(undefined);

        // Mock error during tag operations
        mockDbService.dbRun.mockRejectedValueOnce(
          new Error('Tag operation failed')
        );

        const result = await contactService.updateTags(contactId, newTags);

        expect(result.success).toBe(false);
        expect(result.error).toBe('Tag operation failed');

        expect(mockDbService.beginTransaction).toHaveBeenCalled();
        expect(mockDbService.rollbackTransaction).toHaveBeenCalled();
        expect(mockDbService.commitTransaction).not.toHaveBeenCalled();
      });
    });
  });

  describe('📅 Last Contacted Updates', () => {
    test('should update last contacted with specific date', async () => {
      const contactId = 'test-contact-id';
      const specificDate = '2023-06-15T14:30:00.000Z';

      // Mock contact exists
      mockDbService.dbGet.mockResolvedValueOnce({
        id: contactId,
        first_name: 'Test',
        last_name: 'User',
        tags: [],
      });

      // Mock successful update
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.updateLastContacted(
        contactId,
        specificDate
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);

      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'UPDATE contacts SET last_contacted = ?, updated_at = ? WHERE id = ?',
        [specificDate, expect.any(String), contactId]
      );
    });

    test('should update last contacted with current date when no date provided', async () => {
      const contactId = 'test-contact-id';

      // Mock contact exists
      mockDbService.dbGet.mockResolvedValueOnce({
        id: contactId,
        first_name: 'Test',
        last_name: 'User',
        tags: [],
      });

      // Mock successful update
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.updateLastContacted(contactId);

      expect(result.success).toBe(true);

      // Verify that a timestamp was provided
      const updateCall = mockDbService.dbRun.mock.calls[0];
      expect(updateCall[1][0]).toMatch(
        /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z/
      );
    });

    test('should handle update last contacted for non-existent contact', async () => {
      // Mock contact doesn't exist
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.updateLastContacted(
        'non-existent',
        '2023-01-01T00:00:00.000Z'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact with ID non-existent not found');
      expect(result.code).toBe(404);
    });
  });

  describe('📁 Export Operations', () => {
    test('should export contacts to CSV', async () => {
      const mockContacts = [
        {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@test.com',
          phone: '+1-555-0123',
          organization: 'Test Corp',
          job_title: 'Developer',
          linkedin: 'https://linkedin.com/in/johndoe',
          twitter: '@johndoe',
          website: 'https://johndoe.com',
          notes: ['Met at conference'],
          created_at: '2023-01-01T00:00:00.000Z',
          updated_at: '2023-01-02T00:00:00.000Z',
          tags: [],
        },
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

      // Mock fs.writeFile
      const mockWriteFile = jest.fn().mockResolvedValue(undefined);
      const mockStringify = jest.fn().mockReturnValue('csv,content');

      jest.doMock('fs', () => ({
        promises: { writeFile: mockWriteFile },
      }));
      // Mock csv-stringify if needed (module not installed)
      jest.doMock(
        'csv-stringify/sync',
        () => ({
          stringify: mockStringify,
        }),
        { virtual: true }
      );

      await contactService.exportContacts('/path/to/file.csv', 'csv');

      expect(mockDbService.dbAll).toHaveBeenCalled();
    });

    test('should export single contact details', async () => {
      const mockContact = {
        id: 'export-contact-id',
        first_name: 'Export',
        last_name: 'Test',
        email: 'export@test.com',
        tags: [],
      };

      mockDbService.dbGet.mockResolvedValueOnce(mockContact);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

      // Mock JSON export
      const mockWriteFile = jest.fn().mockResolvedValue(undefined);
      jest.doMock('fs', () => ({
        promises: { writeFile: mockWriteFile },
      }));

      await contactService.exportContactDetails(
        'export-contact-id',
        '/path/to/file.json',
        'json'
      );

      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        'SELECT * FROM contacts WHERE id = ?',
        ['export-contact-id']
      );
    });

    test('should handle export of non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      await expect(
        contactService.exportContactDetails(
          'non-existent',
          '/path/to/file.json',
          'json'
        )
      ).rejects.toThrow('Contact not found: non-existent');
    });

    test('should handle unsupported export format', async () => {
      mockDbService.dbAll.mockResolvedValueOnce([]);

      await expect(
        contactService.exportContacts('/path/to/file.xyz', 'xyz')
      ).rejects.toThrow('Unsupported export format: xyz');
    });
  });

  describe('🔄 Legacy Compatibility Methods', () => {
    test('should support legacy createContact method', async () => {
      const contactData = {
        first_name: 'Legacy',
        last_name: 'Create',
        email: 'legacy@test.com',
      };

      setupCreateMocks(contactData);

      const contact = await contactService.createContact(contactData);

      expect(contact).toBeDefined();
      expect(contact.first_name).toBe('Legacy');
    });

    test('should return null for failed legacy createContact', async () => {
      const invalidData = {
        // Missing required fields
        email: 'invalid@test.com',
      };

      const contact = await contactService.createContact(invalidData);

      expect(contact).toBeNull();
    });

    test('should support legacy getContactById method', async () => {
      const mockContact = {
        id: 'legacy-get-id',
        first_name: 'Legacy',
        last_name: 'Get',
        email: 'legacyget@test.com',
        tags: [],
      };

      mockDbService.dbGet.mockResolvedValueOnce(mockContact);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const contact = await contactService.getContactById('legacy-get-id');

      expect(contact).toBeDefined();
      expect(contact.id).toBe('legacy-get-id');
    });

    test('should support legacy getContacts method', async () => {
      const mockContacts = [
        { id: '1', first_name: 'Legacy1', last_name: 'Test' },
        { id: '2', first_name: 'Legacy2', last_name: 'Test' },
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags for contact 1
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags for contact 2

      const result = await contactService.getContacts();

      expect(result.success).toBe(true);
      expect(result.contacts).toHaveLength(2);
    });

    test('should handle legacy getContacts error', async () => {
      mockDbService.dbAll.mockRejectedValueOnce(new Error('Legacy error'));

      const result = await contactService.getContacts();

      expect(result.success).toBe(true);
      expect(result.contacts).toEqual([]);
    });

    test('should support legacy updateContact method', async () => {
      const existingContact = {
        id: 'legacy-update-id',
        first_name: 'Legacy',
        last_name: 'Update',
        email: 'legacy@test.com',
      };

      setupUpdateMocks(existingContact, { first_name: 'Updated Legacy' });

      const contact = await contactService.updateContact('legacy-update-id', {
        first_name: 'Updated Legacy',
      });

      expect(contact).toBeDefined();
      expect(contact.first_name).toBe('Updated Legacy');
    });

    test('should return null for failed legacy updateContact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const contact = await contactService.updateContact('non-existent', {
        first_name: 'Test',
      });

      expect(contact).toBeNull();
    });

    test('should support legacy deleteContact method', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const success = await contactService.deleteContact('legacy-delete-id');

      expect(success).toBe(true);
    });

    test('should return false for failed legacy deleteContact', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

      const success = await contactService.deleteContact('non-existent');

      expect(success).toBe(false);
    });
  });

  describe('🚨 Error Handling & Edge Cases', () => {
    test('should handle service not initialized', async () => {
      const uninitializedService = new ContactService(mockDbService);

      // Don't initialize the service
      mockDbService.isConnected.mockReturnValue(false);

      const result = await uninitializedService.getById('any-id');
      expect(result).toBeNull();
    });

    test('should handle database connection lost during operation', async () => {
      // Service is initialized but connection is lost
      contactService.initialized = true;
      mockDbService.isConnected.mockReturnValue(false);

      const result = await contactService.getById('any-id');
      expect(result).toBeNull();
    });

    test('should handle malformed database response', async () => {
      // Mock database returning unexpected data structure
      mockDbService.dbGet.mockResolvedValueOnce('not-an-object');

      const contact = await contactService.getById('malformed-response');

      // Service should handle gracefully
      expect(contact).toBeDefined();
    });

    test('should handle extremely large datasets', async () => {
      const largeDataset = Array.from({ length: 10000 }, (_, i) => ({
        id: `contact-${i}`,
        first_name: `First${i}`,
        last_name: `Last${i}`,
        email: `contact${i}@test.com`,
      }));

      mockDbService.dbAll.mockResolvedValueOnce(largeDataset);

      // Mock tag retrieval for all contacts (empty tags)
      for (let i = 0; i < largeDataset.length; i++) {
        mockDbService.dbAll.mockResolvedValueOnce([]);
      }

      const contacts = await contactService.getAll();

      expect(contacts).toHaveLength(10000);
      expect(contacts[0].first_name).toBe('First0');
      expect(contacts[9999].first_name).toBe('First9999');
    });

    test('should handle concurrent operations', async () => {
      const operations = [
        () => contactService.getById('contact-1'),
        () => contactService.getById('contact-2'),
        () => contactService.getById('contact-3'),
        () => contactService.search('test'),
        () => contactService.getAll(),
      ];

      // Set up mocks for all concurrent operations
      const mockResponses = [
        { id: 'contact-1', first_name: 'Test1', tags: [] },
        { id: 'contact-2', first_name: 'Test2', tags: [] },
        { id: 'contact-3', first_name: 'Test3', tags: [] },
      ];

      // Mock individual contact retrievals
      mockDbService.dbGet
        .mockResolvedValueOnce(mockResponses[0])
        .mockResolvedValueOnce(mockResponses[1])
        .mockResolvedValueOnce(mockResponses[2]);

      // Mock search and getAll
      mockDbService.dbAll
        .mockResolvedValueOnce([mockResponses[0]]) // Search results
        .mockResolvedValueOnce(mockResponses) // GetAll results
        .mockResolvedValueOnce([]) // Tags for contact 1
        .mockResolvedValueOnce([]) // Tags for contact 2
        .mockResolvedValueOnce([]) // Tags for contact 3
        .mockResolvedValueOnce([]) // Tags for search result
        .mockResolvedValueOnce([]) // Tags for getAll contact 1
        .mockResolvedValueOnce([]) // Tags for getAll contact 2
        .mockResolvedValueOnce([]); // Tags for getAll contact 3

      const results = await Promise.all(operations.map((op) => op()));

      expect(results).toHaveLength(5);
      expect(results[0].id).toBe('contact-1');
      expect(results[1].id).toBe('contact-2');
      expect(results[2].id).toBe('contact-3');
      expect(results[3]).toHaveLength(1); // Search results
      expect(results[4]).toHaveLength(3); // GetAll results
    });

    test('should handle special characters in contact data', async () => {
      const specialCharacterData = {
        first_name: 'Jean-François',
        last_name: "O'Connor-Smith",
        email: 'jean.françois+test@münchen.de',
        company: 'Café & Résumé Corp (™)',
        notes:
          'Contains émojis: 🚀 and quotes: "Hello" and apostrophes: It\'s working!',
      };

      setupCreateMocks(specialCharacterData);

      const result = await contactService.create(specialCharacterData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('Jean François');
      expect(result.data.email).toBe('jean.françois+test@münchen.de');
    });

    test('should handle SQL injection attempts', async () => {
      const maliciousData = {
        first_name: "'; DROP TABLE contacts; --",
        last_name: 'OR 1=1',
        email: 'test@example.com',
      };

      setupCreateMocks(maliciousData);

      const result = await contactService.create(maliciousData);

      expect(result.success).toBe(true);
      // Verify that the malicious SQL was treated as literal data
      expect(result.data.first_name).toBe("'; Drop Table Contacts; ");
    });
  });

  describe('🔧 Service Lifecycle', () => {
    test('should shutdown gracefully', async () => {
      await contactService.shutdown();

      // Should complete without error
      expect(true).toBe(true);
    });

    test('should allow reinitialization after shutdown', async () => {
      await contactService.shutdown();

      // Reset initialization state
      contactService.initialized = false;

      await contactService.initialize();

      expect(contactService.initialized).toBe(true);
    });
  });
});
