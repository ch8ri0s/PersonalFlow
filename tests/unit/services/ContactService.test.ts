import { jest } from '@jest/globals';
import { createMockContact, createBulkContacts, type ContactFactoryData } from '../../utils/factories';
import type { Contact } from '../../../src/types/database';

// Mock the ContactService dependencies
jest.mock('../../../src/services/DatabaseService');

describe('ContactService - Graph-First Schema', () => {
  let ContactService: any;
  let contactService: any;
  let mockDbService: any;

  beforeAll(async () => {
    // Import ContactService after mocks are set up
    const { default: ContactServiceClass } = await import('../../../src/services/ContactService');
    ContactService = ContactServiceClass;
  });

  beforeEach(async () => {
    // Create fresh mock database service for each test
    mockDbService = {
      isConnected: jest.fn<() => boolean>().mockReturnValue(true),
      initialize: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      beginTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      commitTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      dbRun: jest.fn<(sql: string, params?: any[]) => Promise<{ changes: number; lastID?: string | number }>>()
        .mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn<(sql: string, params?: any[]) => Promise<any>>().mockResolvedValue(null),
      dbAll: jest.fn<(sql: string, params?: any[]) => Promise<any[]>>().mockResolvedValue([]),
      encrypt: jest.fn<(data: any) => string>().mockImplementation((data: any) => `encrypted:${data}`),
      decrypt: jest.fn<(data: any) => string>().mockImplementation((data: any) => 
        typeof data === 'string' ? data.replace('encrypted:', '') : ''),
      sqlEscape: jest.fn<(str: any) => string>().mockImplementation((str: any) => str?.replace(/'/g, "''")),
    };

    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Graph-First Contact Creation', () => {
    test('should create contact with core fields only', async () => {
      const contactData = createMockContact({
        first_name: 'John',
        last_name: 'Test'
      });

      // Mock successful contact creation
      mockDbService.dbGet.mockResolvedValueOnce({ 
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Test',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(mockDbService.beginTransaction).toHaveBeenCalled();
      expect(mockDbService.commitTransaction).toHaveBeenCalled();
    });

    test('should create contact with email and add to contact_methods', async () => {
      const contactData = createMockContact({
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com'
      });

      // Mock the contact_details view result
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'contact-456',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      // Mock contact methods result
      mockDbService.dbAll.mockResolvedValueOnce([{
        id: 'method-1',
        contact_id: 'contact-456',
        method_type: 'email',
        subtype: 'work',
        value: 'jane@example.com',
        is_primary: 1,
        created_at: new Date().toISOString()
      }]);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.any(Array)
      );
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_methods'),
        expect.any(Array)
      );
    });

    test('should create contact with company and establish relationship', async () => {
      const contactData = createMockContact({
        first_name: 'Bob',
        last_name: 'Johnson',
        company: 'Tech Corp'
      });

      // Mock entity creation for company
      mockDbService.dbGet
        .mockResolvedValueOnce(null) // Company doesn't exist
        .mockResolvedValueOnce({ // Contact details view
          id: 'contact-789',
          first_name: 'Bob',
          last_name: 'Johnson',
          company_name: 'Tech Corp',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });

      // Mock company relations
      mockDbService.dbAll.mockResolvedValueOnce([{
        id: 'relation-1',
        from_entity_id: 'contact-789',
        to_entity_id: 'company-1',
        type: 'employment',
        properties: JSON.stringify({ is_primary: true }),
        company_name: 'Tech Corp',
        created_at: new Date().toISOString()
      }]);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities'),
        expect.any(Array)
      );
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO relations'),
        expect.any(Array)
      );
    });

    test('should handle validation errors', async () => {
      const invalidData = {
        first_name: '', // Invalid - empty
        last_name: 'Test'
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(mockDbService.beginTransaction).not.toHaveBeenCalled();
    });

    test('should rollback transaction on error', async () => {
      const contactData = createMockContact({
        first_name: 'Error',
        last_name: 'Test'
      });

      // Mock database error
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Database error'));

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(mockDbService.beginTransaction).toHaveBeenCalled();
      expect(mockDbService.rollbackTransaction).toHaveBeenCalled();
    });
  });

  describe('Contact Methods Management', () => {
    test('should add contact method successfully', async () => {
      const methodData = {
        method_type: 'email',
        subtype: 'personal',
        value: 'personal@example.com',
        is_primary: false
      };

      // Mock contact exists
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Test'
      });

      const result = await contactService.addContactMethod('contact-123', methodData);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_methods'),
        expect.any(Array)
      );
    });

    test('should get contact methods by type', async () => {
      const mockMethods = [
        {
          id: 'method-1',
          contact_id: 'contact-123',
          method_type: 'email',
          subtype: 'work',
          value: 'work@example.com',
          is_primary: 1,
          metadata: null,
          created_at: new Date().toISOString()
        },
        {
          id: 'method-2', 
          contact_id: 'contact-123',
          method_type: 'email',
          subtype: 'personal',
          value: 'personal@example.com',
          is_primary: 0,
          metadata: null,
          created_at: new Date().toISOString()
        }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockMethods);

      const result = await contactService.getContactMethods('contact-123', 'email');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].is_primary).toBe(true);
      expect(result.data[1].is_primary).toBe(false);
    });

    test('should unset other primary methods when setting new primary', async () => {
      const methodData = {
        method_type: 'phone',
        value: '+1234567890',
        is_primary: true
      };

      // Mock contact exists
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Test'
      });

      await contactService.addContactMethod('contact-123', methodData);

      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'UPDATE contact_methods SET is_primary = 0 WHERE contact_id = ? AND method_type = ?',
        ['contact-123', 'phone']
      );
    });
  });

  describe('Graph Traversal and Mapping', () => {
    test('should map contact with all relationships', async () => {
      const contactId = 'contact-123';
      
      // Mock contact details view
      mockDbService.dbGet.mockResolvedValueOnce({
        id: contactId,
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        phone: '+1234567890',
        company_name: 'Tech Corp',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      // Mock contact methods
      mockDbService.dbAll
        .mockResolvedValueOnce([{ // getContactMethods
          id: 'method-1',
          method_type: 'email',
          subtype: 'work',
          value: 'john@example.com',
          is_primary: 1,
          contact_id: contactId,
          created_at: new Date().toISOString()
        }])
        .mockResolvedValueOnce([{ // employment relations
          id: 'relation-1',
          from_entity_id: contactId,
          to_entity_id: 'company-1',
          type: 'employment',
          properties: JSON.stringify({ role: 'Developer', is_primary: true }),
          company_name: 'Tech Corp',
          created_at: new Date().toISOString()
        }])
        .mockResolvedValueOnce([]); // contact tags

      const contact = await contactService.getById(contactId);

      expect(contact).toBeDefined();
      expect(contact.id).toBe(contactId);
      expect(contact.emails).toHaveLength(1);
      expect(contact.companies).toHaveLength(1);
      expect(contact.job_title).toBe('Developer');
    });
  });

  describe('Backward Compatibility', () => {
    test('should support legacy contact data structure', async () => {
      const legacyData = {
        first_name: 'Legacy',
        last_name: 'User',
        email: 'legacy@example.com',
        phone: '555-0123',
        company: 'Old Corp',
        job_title: 'Manager'
      };

      // Mock successful creation
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'contact-legacy',
        ...legacyData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await contactService.create(legacyData);

      expect(result.success).toBe(true);
      // Should create core contact + contact methods + company relationship
      expect(mockDbService.dbRun).toHaveBeenCalledTimes(4); // contact + email + phone + relation
    });

    test('should maintain existing API for getAll', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company_name: 'Tech Corp',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      
      // Mock subsequent calls for mapping
      mockDbService.dbAll
        .mockResolvedValueOnce([]) // contact methods
        .mockResolvedValueOnce([]) // relations
        .mockResolvedValueOnce([]); // tags

      const contacts = await contactService.getAll();

      expect(contacts).toHaveLength(1);
      expect(contacts[0].first_name).toBe('John');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    test('should handle contact not found', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const contact = await contactService.getById('nonexistent');

      expect(contact).toBeNull();
    });

    test('should handle database connection issues', async () => {
      mockDbService.isConnected.mockReturnValueOnce(false);
      
      const result = await contactService.create({
        first_name: 'Test',
        last_name: 'User'
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not properly initialized');
    });

    test('should validate email uniqueness', async () => {
      const contactData = {
        first_name: 'Duplicate',
        last_name: 'Email',
        email: 'existing@example.com'
      };

      // Mock existing email found
      mockDbService.dbGet.mockResolvedValueOnce({ contact_id: 'existing-contact' });

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email already exists');
      expect(result.code).toBe(409);
    });
  });

  describe('Performance and Optimization', () => {
    test('should use contact_details view for efficient queries', async () => {
      await contactService.getById('contact-123');

      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        'SELECT * FROM contact_details WHERE id = ?',
        ['contact-123']
      );
    });

    test('should batch process bulk operations', async () => {
      const bulkContacts = createBulkContacts(5);

      // Mock all operations as successful
      for (let i = 0; i < bulkContacts.length; i++) {
        mockDbService.dbGet.mockResolvedValueOnce({
          id: `contact-${i}`,
          ...bulkContacts[i],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      }

      const results = await Promise.all(
        bulkContacts.map(contact => contactService.create(contact))
      );

      expect(results).toHaveLength(5);
      expect(results.every(r => r.success)).toBe(true);
    });
  });
});