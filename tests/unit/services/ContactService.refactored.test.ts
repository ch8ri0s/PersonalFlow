import { jest } from '@jest/globals';

// Mock better-sqlite3 before importing anything else
jest.mock('better-sqlite3', () => {
  const mockPreparedStatement = {
    run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
    get: jest.fn().mockReturnValue(null),
    all: jest.fn().mockReturnValue([]),
    finalize: jest.fn(),
  };

  const mockDatabase = {
    prepare: jest.fn(() => mockPreparedStatement),
    exec: jest.fn(),
    close: jest.fn(),
    pragma: jest.fn().mockReturnValue([]),
    transaction: jest.fn().mockImplementation((fn: Function) => fn),
  };

  return jest.fn(() => mockDatabase);
});

// Mock the DatabaseService
jest.mock('../../../src/services/database/index', () => {
  return {
    default: jest.fn().mockImplementation(() => ({
      isConnected: jest.fn().mockReturnValue(true),
      initialize: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      shutdown: jest.fn().mockResolvedValue(undefined),
      dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn().mockResolvedValue(null),
      dbAll: jest.fn().mockResolvedValue([]),
      beginTransaction: jest.fn().mockResolvedValue(undefined),
      commitTransaction: jest.fn().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn().mockResolvedValue(undefined),
      encrypt: jest.fn().mockImplementation((data: any) => `encrypted:${data}`),
      decrypt: jest
        .fn()
        .mockImplementation((data: any) =>
          typeof data === 'string' ? data.replace('encrypted:', '') : ''
        ),
      sqlEscape: jest
        .fn()
        .mockImplementation((str: any) => str?.replace(/'/g, "''")),
    })),
  };
});

describe('ContactService - Refactored Tests', () => {
  let ContactService: any;
  let contactService: any;
  let mockDbService: any;

  beforeAll(async () => {
    // Import ContactService after mocks are set up
    const ContactServiceModule = await import(
      '../../../src/services/ContactService'
    );
    ContactService = ContactServiceModule.default;
  });

  beforeEach(async () => {
    // Create fresh mock database service for each test
    const DatabaseServiceModule = await import(
      '../../../src/services/DatabaseService'
    );
    const DatabaseServiceClass = DatabaseServiceModule.default;
    mockDbService = new DatabaseServiceClass();

    // Initialize ContactService with mock database
    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Service Initialization', () => {
    test('should initialize successfully with valid database', async () => {
      const service = new ContactService(mockDbService);
      await expect(service.initialize()).resolves.not.toThrow();
      expect(mockDbService.isConnected).toHaveBeenCalled();
    });

    test('should require database service', () => {
      expect(() => new ContactService(null)).toThrow(
        'Database service is required'
      );
    });

    test('should handle database connection failure', async () => {
      mockDbService.isConnected.mockReturnValue(false);

      const result = await contactService.create({
        first_name: 'Test',
        last_name: 'User',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not properly initialized');
    });
  });

  describe('Contact Creation', () => {
    test('should create contact with valid data', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
      };

      // Mock successful creation flow
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' },
        { name: 'first_name' },
        { name: 'last_name' },
        { name: 'email' },
        { name: 'phone' },
        { name: 'company' },
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({
        changes: 1,
        lastID: 'test-id',
      });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        ...contactData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
      expect(result.data.email).toBe('john.doe@example.com');
    });

    test('should reject contact with missing required fields', async () => {
      const invalidData = {
        first_name: '', // Invalid - empty
        last_name: 'Test',
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockDbService.beginTransaction).not.toHaveBeenCalled();
    });

    test('should reject contact with duplicate email', async () => {
      const contactData = {
        first_name: 'Duplicate',
        last_name: 'Email',
        email: 'existing@example.com',
      };

      // Mock existing email found
      mockDbService.dbGet.mockResolvedValueOnce({
        contact_id: 'existing-contact',
      });

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email already exists');
      expect(result.code).toBe(409);
    });

    test('should handle database errors during creation', async () => {
      const contactData = {
        first_name: 'Error',
        last_name: 'Test',
        email: 'error@test.com',
      };

      // Mock database error
      mockDbService.dbAll.mockRejectedValueOnce(new Error('Database error'));

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });
  });

  describe('Contact Reading', () => {
    test('should retrieve contact by ID', async () => {
      const mockContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        tags: [],
      };

      mockDbService.dbGet.mockResolvedValueOnce(mockContact);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const contact = await contactService.getById('test-id');

      expect(contact).toEqual(mockContact);
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('SELECT'),
        ['test-id']
      );
    });

    test('should return null for non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const contact = await contactService.getById('nonexistent');

      expect(contact).toBeNull();
    });

    test('should retrieve all contacts', async () => {
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' },
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);

      const contacts = await contactService.getAll();

      expect(contacts).toEqual(mockContacts);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT'),
        []
      );
    });
  });

  describe('Contact Updates', () => {
    test('should update contact successfully', async () => {
      const existingContact = {
        id: 'update-id',
        first_name: 'Original',
        last_name: 'User',
        email: 'original@test.com',
      };

      const updates = {
        first_name: 'Updated',
        email: 'updated@test.com',
      };

      // Mock update flow
      mockDbService.dbGet.mockResolvedValueOnce(existingContact); // Existing contact
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 }); // Successful update
      mockDbService.dbGet.mockResolvedValueOnce({
        ...existingContact,
        ...updates,
      }); // Updated contact
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags

      const result = await contactService.update('update-id', updates);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('Updated');
      expect(result.data.email).toBe('updated@test.com');
    });

    test('should handle contact not found during update', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.update('nonexistent', {
        first_name: 'Test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });

    test('should prevent duplicate email during update', async () => {
      const existingContact = {
        id: 'update-id',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@example.com',
      };

      // Mock existing contact and duplicate email
      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      mockDbService.dbGet.mockResolvedValueOnce({
        contact_id: 'other-contact',
      });

      const result = await contactService.update('update-id', {
        email: 'duplicate@example.com',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email already exists');
      expect(result.code).toBe(409);
    });
  });

  describe('Contact Deletion', () => {
    test('should delete contact successfully', async () => {
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'delete-id' }); // Contact exists
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 }); // Successful deletion

      const result = await contactService.delete('delete-id');

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('DELETE'),
        ['delete-id']
      );
    });

    test('should handle contact not found during deletion', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.delete('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });
  });

  describe('Error Handling', () => {
    test('should handle database connection errors', async () => {
      mockDbService.isConnected.mockReturnValue(false);

      const result = await contactService.create({
        first_name: 'Test',
        last_name: 'User',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not properly initialized');
    });

    test('should handle transaction rollback on errors', async () => {
      const contactData = {
        first_name: 'Transaction',
        last_name: 'Test',
        email: 'transaction@test.com',
      };

      // Mock successful validation but failed insert
      mockDbService.dbAll.mockResolvedValueOnce([{ name: 'id' }]);
      mockDbService.dbGet.mockResolvedValueOnce(null);
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Insert failed'));

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(mockDbService.rollbackTransaction).toHaveBeenCalled();
    });
  });
});
