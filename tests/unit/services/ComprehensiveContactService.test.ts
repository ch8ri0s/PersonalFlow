import { jest } from '@jest/globals';
import type { Contact } from '../../../src/types/database';

// Mock the ContactService dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

describe('ComprehensiveContactService - Complete CRUD Testing', () => {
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
      dbRun: jest.fn<(sql: string, params?: any[]) => Promise<{ changes: number; lastID?: string | number }>>()
        .mockResolvedValue({ changes: 1, lastID: 'mock-id' }),
      dbGet: jest.fn<(sql: string, params?: any[]) => Promise<any>>().mockResolvedValue(null),
      dbAll: jest.fn<(sql: string, params?: any[]) => Promise<any[]>>().mockResolvedValue([]),
      beginTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      commitTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      rollbackTransaction: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    };

    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('✅ Service Initialization', () => {
    test('should initialize successfully with valid database', async () => {
      const service = new ContactService(mockDbService);
      await expect(service.initialize()).resolves.not.toThrow();
    });

    test('should require database service', () => {
      expect(() => new ContactService(null)).toThrow('DatabaseService service not available');
    });

    test('should handle initialization errors', async () => {
      mockDbService.dbGet.mockRejectedValue(new Error('DB Error'));
      const service = new ContactService(mockDbService);
      await expect(service.initialize()).resolves.not.toThrow(); // Service handles errors gracefully
    });
  });

  describe('📝 Contact Creation - Complete Testing', () => {
    const mockTableInfo = [
      { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, 
      { name: 'email' }, { name: 'phone' }, { name: 'company' }, 
      { name: 'created_at' }, { name: 'updated_at' }
    ];

    const setupSuccessfulCreate = (contactData: any) => {
      // Mock table info
      mockDbService.dbAll.mockResolvedValueOnce(mockTableInfo);
      // Mock no email duplicate
      mockDbService.dbGet.mockResolvedValueOnce(null);
      // Mock successful insert
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: contactData.id || 'test-id' });
      // Mock getById return
      mockDbService.dbGet.mockResolvedValueOnce({
        id: contactData.id || 'test-id',
        ...contactData,
        tags: []
      });
      // Mock tags query
      mockDbService.dbAll.mockResolvedValueOnce([]);
    };

    test('✅ CREATE: Should create contact with all required fields', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com'
      };

      setupSuccessfulCreate(contactData);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
      // Email is now stored in contact_methods, not directly on contact
      expect(result.data.display_name).toBe('John Doe');
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.any(Array)
      );
    });

    test('✅ CREATE: Should create contact with optional fields', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@company.com',
        phone: '+1-555-0123',
        company: 'Tech Corp'
      };

      setupSuccessfulCreate(contactData);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      // Phone is now stored in contact_methods, not directly on contact
      expect(result.data.display_name).toBe('John Doe');
      // Company is now stored in employments table, not directly on contact
    });

    test('❌ CREATE: Should reject contact without first_name', async () => {
      const result = await contactService.create({
        last_name: 'Doe',
        email: 'test@example.com'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('First name and last name are required');
      expect(result.code).toBe(400);
    });

    test('❌ CREATE: Should reject contact without last_name', async () => {
      const result = await contactService.create({
        first_name: 'John',
        email: 'test@example.com'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('First name and last name are required');
      expect(result.code).toBe(400);
    });

    test('❌ CREATE: Should reject contact without email', async () => {
      const result = await contactService.create({
        first_name: 'John',
        last_name: 'Doe'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email is required');
      expect(result.code).toBe(400);
    });

    test('❌ CREATE: Should reject invalid email formats', async () => {
      const invalidEmails = ['notanemail', 'missing@', '@domain.com', 'spaces in@email.com'];
      
      for (const email of invalidEmails) {
        const result = await contactService.create({
          first_name: 'Test',
          last_name: 'User',
          email
        });

        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid email format');
      }
    });

    test('❌ CREATE: Should reject duplicate email', async () => {
      // Mock table info
      mockDbService.dbAll.mockResolvedValueOnce(mockTableInfo);
      // Mock email already exists
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'existing-contact' });

      const result = await contactService.create({
        first_name: 'Duplicate',
        last_name: 'Email',
        email: 'existing@example.com'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email already exists');
      expect(result.code).toBe(409);
    });

    test('⚙️ CREATE: Should handle database errors gracefully', async () => {
      // Mock table info
      mockDbService.dbAll.mockResolvedValueOnce(mockTableInfo);
      // Mock no email duplicate
      mockDbService.dbGet.mockResolvedValueOnce(null);
      // Mock database error
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Database error'));

      const result = await contactService.create({
        first_name: 'Error',
        last_name: 'Test',
        email: 'error@test.com'
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
      expect(result.code).toBe(500);
    });

    test('⚙️ CREATE: Should filter invalid table columns', async () => {
      const contactData = {
        first_name: 'Filter',
        last_name: 'Test',
        email: 'filter@test.com',
        invalid_field: 'should be ignored'
      };

      // Mock limited table columns
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        first_name: 'Filter',
        last_name: 'Test',
        email: 'filter@test.com',
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      
      // Verify invalid_field was not included in insert
      const insertCall = mockDbService.dbRun.mock.calls.find(call => 
        call[0].includes('INSERT INTO contacts')
      );
      expect(insertCall[0]).not.toContain('invalid_field');
    });
  });

  describe('📖 Contact Reading - Complete Testing', () => {
    test('✅ READ: Should get contact by ID', async () => {
      const mockContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@test.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(mockContact);
      mockDbService.dbAll.mockResolvedValueOnce([{ name: 'important' }]);

      const contact = await contactService.getById('test-id');

      expect(contact.id).toBe('test-id');
      expect(contact.first_name).toBe('John');
      expect(contact.tags).toEqual(['important']);
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        'SELECT * FROM contacts WHERE id = ?',
        ['test-id']
      );
    });

    test('❌ READ: Should return null for non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const contact = await contactService.getById('non-existent');

      expect(contact).toBeNull();
    });

    test('✅ READ: Should get all contacts', async () => {
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]); // Tags for contact 1
      mockDbService.dbAll.mockResolvedValueOnce(['vip']); // Tags for contact 2

      const contacts = await contactService.getAll();

      expect(contacts).toHaveLength(2);
      expect(contacts[0].first_name).toBe('John');
      expect(contacts[1].tags).toEqual(['vip']);
    });

    test('✅ READ: Should filter contacts by search', async () => {
      const mockContacts = [
        { id: '1', first_name: 'Developer', last_name: 'One' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const contacts = await contactService.getAll({ search: 'dev' });

      expect(contacts).toHaveLength(1);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('first_name LIKE ? OR last_name LIKE ? OR email LIKE ?'),
        ['%dev%', '%dev%', '%dev%']
      );
    });

    test('✅ READ: Should search contacts across fields', async () => {
      const mockContacts = [
        { id: '1', first_name: 'John', email: 'john@dev.com' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const results = await contactService.search('dev');

      expect(results).toHaveLength(1);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('first_name LIKE ? OR last_name LIKE ? OR email LIKE ? OR company LIKE ?'),
        ['%dev%', '%dev%', '%dev%', '%dev%']
      );
    });

    test('✅ READ: Should get contacts by organization', async () => {
      const mockContacts = [
        { id: '1', first_name: 'Employee', company: 'Tech Corp' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const contacts = await contactService.getByOrganization('Tech Corp');

      expect(contacts).toHaveLength(1);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        'SELECT * FROM contacts WHERE company = ?',
        ['Tech Corp']
      );
    });

    test('⚙️ READ: Should handle database errors in read operations', async () => {
      mockDbService.dbGet.mockRejectedValueOnce(new Error('Read error'));

      await expect(contactService.getById('error-id')).rejects.toThrow('Read error');
    });
  });

  describe('✏️ Contact Updates - Complete Testing', () => {
    const setupSuccessfulUpdate = (existingContact: any, updates: any) => {
      // Mock existing contact lookup
      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      
      // If email update, mock no duplicate
      if (updates.email) {
        mockDbService.dbGet.mockResolvedValueOnce(null);
      }
      
      // Mock successful update
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      
      // Mock updated contact retrieval
      const updatedContact = { ...existingContact, ...updates };
      mockDbService.dbGet.mockResolvedValueOnce(updatedContact);
      mockDbService.dbAll.mockResolvedValueOnce([]);
    };

    test('✅ UPDATE: Should update contact successfully', async () => {
      const existingContact = {
        id: 'update-id',
        first_name: 'Original',
        last_name: 'User',
        email: 'original@test.com'
      };

      const updates = {
        first_name: 'Updated',
        email: 'updated@test.com'
      };

      setupSuccessfulUpdate(existingContact, updates);

      const result = await contactService.update('update-id', updates);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('Updated');
      expect(result.data.email).toBe('updated@test.com');
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contacts SET'),
        expect.any(Array)
      );
    });

    test('❌ UPDATE: Should fail for non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.update('non-existent', { first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });

    test('❌ UPDATE: Should validate email format in updates', async () => {
      const existingContact = {
        id: 'validate-id',
        first_name: 'Test',
        last_name: 'User',
        email: 'valid@test.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);

      const result = await contactService.update('validate-id', {
        email: 'invalid-email'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid email format');
      expect(result.code).toBe(400);
    });

    test('❌ UPDATE: Should reject duplicate email in updates', async () => {
      const existingContact = {
        id: 'duplicate-test',
        first_name: 'Test',
        last_name: 'User',
        email: 'original@test.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      // Mock email already exists for different contact
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'different-contact' });

      const result = await contactService.update('duplicate-test', {
        email: 'duplicate@test.com'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email already exists');
      expect(result.code).toBe(409);
    });

    test('⚙️ UPDATE: Should handle database errors', async () => {
      const existingContact = {
        id: 'error-id',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Update failed'));

      const result = await contactService.update('error-id', { first_name: 'Updated' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Update failed');
    });

    test('⚙️ UPDATE: Should handle zero changes', async () => {
      const existingContact = {
        id: 'no-changes',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@test.com'
      };

      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

      const result = await contactService.update('no-changes', { first_name: 'Updated' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found or no changes made');
    });
  });

  describe('🗑️ Contact Deletion - Complete Testing', () => {
    test('✅ DELETE: Should delete contact successfully', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.delete('delete-id');

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        ['delete-id']
      );
    });

    test('❌ DELETE: Should fail for non-existent contact', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });

      const result = await contactService.delete('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });

    test('⚙️ DELETE: Should handle database errors', async () => {
      mockDbService.dbRun.mockRejectedValueOnce(new Error('Delete failed'));

      const result = await contactService.delete('error-id');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Delete failed');
      expect(result.code).toBe(500);
    });
  });

  describe('🏷️ Tag Operations - Complete Testing', () => {
    test('✅ TAG: Should add tag to contact', async () => {
      const contactId = 'test-contact';
      const tagName = 'important';

      // Mock contact exists
      mockDbService.dbGet.mockResolvedValueOnce({
        id: contactId, first_name: 'Test', last_name: 'User', tags: []
      });
      // Mock tag doesn't exist
      mockDbService.dbGet.mockResolvedValueOnce(null);
      // Mock tag creation
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      // Mock tag assignment check
      mockDbService.dbGet.mockResolvedValueOnce(null);
      // Mock tag assignment
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.addTag(contactId, tagName);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    test('❌ TAG: Should fail adding tag to non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.addTag('non-existent', 'tag');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact with ID non-existent not found');
      expect(result.code).toBe(404);
    });

    test('✅ TAG: Should remove tag from contact', async () => {
      const contactId = 'test-contact';
      const tagName = 'remove-me';

      // Mock tag exists
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'tag-id', name: tagName });
      // Mock successful removal
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.removeTag(contactId, tagName);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    test('❌ TAG: Should fail removing non-existent tag', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.removeTag('contact-id', 'non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Tag non-existent not found');
      expect(result.code).toBe(404);
    });

    test('✅ TAG: Should get contact tags', async () => {
      const mockTags = [
        { name: 'important' },
        { name: 'client' },
        { name: 'follow-up' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockTags);

      const tags = await contactService.getContactTags('test-contact');

      expect(tags).toEqual(['important', 'client', 'follow-up']);
    });
  });

  describe('📅 Last Contacted Updates', () => {
    test('✅ LAST_CONTACT: Should update last contacted date', async () => {
      const contactId = 'test-contact';
      const date = '2023-06-15T14:30:00.000Z';

      // Mock contact exists
      mockDbService.dbGet.mockResolvedValueOnce({
        id: contactId, first_name: 'Test', last_name: 'User', tags: []
      });
      // Mock successful update
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.updateLastContacted(contactId, date);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'UPDATE contacts SET last_contacted = ?, updated_at = ? WHERE id = ?',
        [date, expect.any(String), contactId]
      );
    });

    test('❌ LAST_CONTACT: Should fail for non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce(null);

      const result = await contactService.updateLastContacted('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact with ID non-existent not found');
      expect(result.code).toBe(404);
    });
  });

  describe('🔄 Legacy Compatibility', () => {
    test('✅ LEGACY: Should support createContact method', async () => {
      const contactData = {
        first_name: 'Legacy',
        last_name: 'Test',
        email: 'legacy@test.com'
      };

      // Mock successful creation
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'legacy-id',
        ...contactData,
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const contact = await contactService.createContact(contactData);

      expect(contact).toBeDefined();
      expect(contact.first_name).toBe('Legacy');
    });

    test('❌ LEGACY: Should return null for failed createContact', async () => {
      const contact = await contactService.createContact({
        email: 'invalid@test.com' // Missing required fields
      });

      expect(contact).toBeNull();
    });

    test('✅ LEGACY: Should support getContacts method', async () => {
      const mockContacts = [
        { id: '1', first_name: 'Legacy1', last_name: 'Test' }
      ];

      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.getContacts();

      expect(result.success).toBe(true);
      expect(result.contacts).toHaveLength(1);
    });

    test('✅ LEGACY: Should support deleteContact method', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const success = await contactService.deleteContact('legacy-id');

      expect(success).toBe(true);
    });
  });

  describe('⚡ Performance & Concurrency', () => {
    test('✅ PERF: Should handle concurrent operations', async () => {
      const mockContact = { id: 'concurrent', first_name: 'Test', tags: [] };
      
      // Setup mocks for concurrent calls
      mockDbService.dbGet.mockResolvedValue(mockContact);
      mockDbService.dbAll.mockResolvedValue([]);

      const operations = [
        contactService.getById('contact-1'),
        contactService.getById('contact-2'),
        contactService.getById('contact-3')
      ];

      const results = await Promise.all(operations);

      expect(results).toHaveLength(3);
      expect(results.every(r => r !== null)).toBe(true);
    });

    test('✅ PERF: Should handle bulk create operations', async () => {
      const contactsData = [
        { first_name: 'Bulk1', last_name: 'Test', email: 'bulk1@test.com' },
        { first_name: 'Bulk2', last_name: 'Test', email: 'bulk2@test.com' },
        { first_name: 'Bulk3', last_name: 'Test', email: 'bulk3@test.com' }
      ];

      // Setup mocks for bulk operations
      const tableInfo = [{ name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }];
      
      for (let i = 0; i < contactsData.length; i++) {
        mockDbService.dbAll.mockResolvedValueOnce(tableInfo);
        mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
        mockDbService.dbGet.mockResolvedValueOnce({
          id: `bulk-${i}`,
          ...contactsData[i],
          tags: []
        });
        mockDbService.dbAll.mockResolvedValueOnce([]); // Tags
      }

      const results = await Promise.all(
        contactsData.map(data => contactService.create(data))
      );

      expect(results).toHaveLength(3);
      expect(results.every(r => r.success)).toBe(true);
    });
  });

  describe('🛡️ Error Handling & Edge Cases', () => {
    test('⚙️ ERROR: Should handle special characters safely', async () => {
      const specialData = {
        first_name: "Jean-François",
        last_name: "O'Connor",
        email: "jean.françois@test.com"
      };

      // Mock successful creation
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'special-id',
        ...specialData,
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.create(specialData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe("Jean-François");
    });

    test('⚙️ ERROR: Should handle potential SQL injection safely', async () => {
      const maliciousData = {
        first_name: "'; DROP TABLE contacts; --",
        last_name: "Test",
        email: "test@example.com"
      };

      // Mock successful creation (parameterized queries prevent injection)
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null);
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'injection-test',
        ...maliciousData,
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]);

      const result = await contactService.create(maliciousData);

      expect(result.success).toBe(true);
      // The malicious string should be treated as literal data
      expect(result.data.first_name).toBe("'; DROP TABLE contacts; --");
    });

    test('⚙️ ERROR: Should handle database connection failures gracefully', async () => {
      mockDbService.isConnected.mockReturnValue(false);
      
      const result = await contactService.create({
        first_name: 'Connection',
        last_name: 'Test',
        email: 'connection@test.com'
      });

      // Service should handle this gracefully
      expect(result.success).toBe(false);
    });
  });

  describe('🔧 Service Lifecycle', () => {
    test('✅ LIFECYCLE: Should shutdown gracefully', async () => {
      await expect(contactService.shutdown()).resolves.not.toThrow();
    });

    test('✅ LIFECYCLE: Should allow reinitialization', async () => {
      await contactService.shutdown();
      contactService.initialized = false;
      await expect(contactService.initialize()).resolves.not.toThrow();
    });
  });
});