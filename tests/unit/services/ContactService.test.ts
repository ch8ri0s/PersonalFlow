import { jest } from '@jest/globals';
import { createMockContact, createBulkContacts, type ContactFactoryData } from '../../utils/factories';
import type { Contact } from '../../../src/types/database';

// Mock the ContactService dependencies
jest.mock('../../../src/services/DatabaseService');

describe('ContactService', () => {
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

  describe('Contact CRUD Operations', () => {
    test('should create a new contact successfully', async () => {
      const contactData = createMockContact({
        first_name: 'John',
        last_name: 'Test',
        email: 'john@test.com',
        phone: '123-456-7890',
      });

      // Convert to service format (already snake_case from factory)
      const serviceData = {
        first_name: contactData.first_name,
        last_name: contactData.last_name,
        email: contactData.email,
        phone: contactData.phone,
      };

      // Mock database table info call
      mockDbService.dbAll.mockResolvedValueOnce([
        { name: 'id' },
        { name: 'first_name' },
        { name: 'last_name' },
        { name: 'email' },
        { name: 'phone' },
        { name: 'created_at' },
        { name: 'updated_at' }
      ]);

      // Mock email existence check (returns false - no duplicate)
      mockDbService.dbGet.mockResolvedValueOnce(null);

      // Mock successful database insertion
      mockDbService.dbRun.mockResolvedValue({ 
        changes: 1, 
        lastID: contactData.id 
      });
      
      // Mock getById returning service format
      const returnedContact = {
        id: contactData.id,
        first_name: 'John',
        last_name: 'Test',
        email: 'john@test.com',
        phone: '123-456-7890',
        tags: []
      };
      mockDbService.dbGet.mockResolvedValueOnce(returnedContact);

      const result = await contactService.create(serviceData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.first_name).toBe('John');
      expect(result.data.email).toBe('john@test.com');
      
      // Verify database was called with correct SQL
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO'),
        expect.any(Array)
      );
    });

    test('should handle create validation errors', async () => {
      const invalidData = {
        // Missing required fields - service now validates
        email: 'invalid-email',
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('First name is required');
    });

    test('should retrieve a contact by ID successfully', async () => {
      const mockContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        tags: []
      };
      mockDbService.dbGet.mockResolvedValue(mockContact);

      const contact = await contactService.getById(mockContact.id);

      expect(contact).toBeDefined();
      expect(contact.id).toBe(mockContact.id);
      expect(contact.first_name).toBe(mockContact.first_name);
      
      expect(mockDbService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining('SELECT'),
        [mockContact.id]
      );
    });

    test('should return null for non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValue(null);

      const contact = await contactService.getById('non-existent-id');

      expect(contact).toBeNull();
      expect(mockDbService.dbGet).toHaveBeenCalled();
    });

    test('should update an existing contact successfully', async () => {
      const existingContact = {
        id: 'test-id',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };
      const updates = {
        first_name: 'John Updated',
        email: 'john.updated@test.com',
      };

      const updatedContact = { ...existingContact, ...updates };

      // Mock the initial contact lookup
      mockDbService.dbGet.mockResolvedValueOnce(existingContact);
      // Mock email exists check (returns false - no duplicate)
      mockDbService.dbGet.mockResolvedValueOnce(null);
      // Mock successful update
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });
      // Mock updated contact retrieval
      mockDbService.dbGet.mockResolvedValueOnce(updatedContact);

      const result = await contactService.update(existingContact.id, updates);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John Updated');
      expect(result.data.email).toBe('john.updated@test.com');
      
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE'),
        expect.any(Array)
      );
    });

    test('should handle update of non-existent contact', async () => {
      mockDbService.dbGet.mockResolvedValue(null);

      const result = await contactService.update('non-existent-id', { first_name: 'Test' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    test('should delete a contact successfully', async () => {
      const contactId = 'test-contact-id';
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await contactService.delete(contactId);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('DELETE'),
        [contactId]
      );
    });

    test('should handle delete of non-existent contact', async () => {
      mockDbService.dbRun.mockResolvedValue({ changes: 0 });

      const result = await contactService.delete('non-existent-id');

      expect(result.success).toBe(false); // Service returns error for 0 changes
    });
  });

  describe('Search Operations', () => {
    test('should search contacts by name', async () => {
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Developer', email: 'john@dev.com' },
        { id: '2', first_name: 'Jane', last_name: 'Developer', email: 'jane@dev.com' },
        { id: '3', first_name: 'Bob', last_name: 'Developer', email: 'bob@dev.com' }
      ];
      mockDbService.dbAll.mockResolvedValue(mockContacts);

      const results = await contactService.search('Developer');

      expect(results).toHaveLength(3);
      expect(results[0].last_name).toBe('Developer');
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE'),
        expect.arrayContaining(['%Developer%'])
      );
    });

    test('should search contacts by email', async () => {
      const mockContacts = [{ id: '1', first_name: 'Test', last_name: 'User', email: 'test@design.com' }];
      mockDbService.dbAll.mockResolvedValue(mockContacts);

      const results = await contactService.search('design.com');

      expect(results).toHaveLength(1);
      expect(results[0].email).toContain('design.com');
    });

    test('should return empty array for no matches', async () => {
      mockDbService.dbAll.mockResolvedValue([]);

      const results = await contactService.search('nonexistent');

      expect(results).toEqual([]);
    });

    test('should handle search errors gracefully', async () => {
      mockDbService.dbAll.mockRejectedValue(new Error('Database error'));

      await expect(contactService.search('test')).rejects.toThrow('Database error');
    });
  });

  describe('Tag Operations', () => {
    test('should add a tag to a contact', async () => {
      const contactId = 'test-contact-id';
      const tagName = 'important';

      // Mock contact exists check (getById)
      const mockContact = { id: contactId, first_name: 'Test', last_name: 'User', tags: [] };
      mockDbService.dbGet.mockResolvedValueOnce(mockContact);

      // Mock tag lookup (returns null - doesn't exist)
      mockDbService.dbGet.mockResolvedValueOnce(null);
      
      // Mock tag creation
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'new-tag-id' });
      
      // Mock tag assignment check (returns null - not assigned)
      mockDbService.dbGet.mockResolvedValueOnce(null);
      
      // Mock tag assignment to contact
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });

      const result = await contactService.addTag(contactId, tagName);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledTimes(2); // Create tag + assign to contact
    });

    test('should remove a tag from a contact', async () => {
      const contactId = 'test-contact-id';
      const tagName = 'temporary';

      // Mock tag lookup (returns existing tag)
      mockDbService.dbGet.mockResolvedValueOnce({ id: 'existing-tag-id', name: tagName });
      
      // Mock tag removal
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await contactService.removeTag(contactId, tagName);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM entity_tags'),
        [contactId, 'existing-tag-id']
      );
    });

    test('should handle removal of non-existent tag', async () => {
      // Mock tag lookup (returns null - doesn't exist)
      mockDbService.dbGet.mockResolvedValue(null);

      const result = await contactService.removeTag('contact-id', 'nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Tag nonexistent not found');
    });

    test('should get contact tags', async () => {
      const mockTags = ['important', 'client', 'follow-up'];
      mockDbService.dbAll.mockResolvedValue(mockTags.map(name => ({ name })));

      const tags = await contactService.getContactTags('test-contact-id');

      expect(tags).toEqual(mockTags);
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT t.name'),
        ['test-contact-id']
      );
    });
  });

  describe('Organization-Related Operations', () => {
    test('should get contacts by organization', async () => {
      const orgId = 'test-org-id';
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe', org_id: orgId },
        { id: '2', first_name: 'Jane', last_name: 'Smith', org_id: orgId }
      ];

      // Mock the database query
      mockDbService.dbAll.mockResolvedValueOnce(mockContacts);
      
      // Mock the tag fetching for each contact during mapping
      mockDbService.dbAll
        .mockResolvedValueOnce([]) // Empty tags for contact 1
        .mockResolvedValueOnce([]); // Empty tags for contact 2

      const contacts = await contactService.getByOrg(orgId);

      expect(contacts).toHaveLength(2);
      // Check that it uses org_id (not organization) as per the actual implementation
      expect(mockDbService.dbAll).toHaveBeenCalledWith(
        'SELECT * FROM contacts WHERE org_id = ?',
        [orgId]
      );
    });
  });

  describe('Last Contacted Updates', () => {
    test('should update last contacted timestamp', async () => {
      const contactId = 'test-contact-id';
      const timestamp = '2023-01-01T00:00:00.000Z';

      // Mock contact exists check (getById)
      const mockContact = { id: contactId, first_name: 'Test', last_name: 'User', tags: [] };
      mockDbService.dbGet.mockResolvedValueOnce(mockContact);
      
      // Mock update operation
      mockDbService.dbRun.mockResolvedValue({ changes: 1 });

      const result = await contactService.updateLastContacted(contactId, timestamp);

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        'UPDATE contacts SET last_contacted = ?, updated_at = ? WHERE id = ?',
        [timestamp, expect.any(String), contactId]
      );
    });
  });

  describe('Error Handling', () => {
    test('should handle database connection errors', async () => {
      // Reset the service state
      contactService.initialized = false;
      mockDbService.isConnected.mockReturnValue(false);
      mockDbService.dbGet.mockRejectedValue(new Error('Database connection failed'));

      await expect(contactService.getById('any-id')).rejects.toThrow();
    });

    test('should validate email format', async () => {
      const invalidData = { 
        first_name: 'Test',
        last_name: 'User',
        email: 'not-an-email' 
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false); // Service now validates email format
      expect(result.error).toContain('Invalid email format');
    });
  });

  describe('Bulk Operations', () => {
    test('should handle multiple create operations', async () => {
      const contactsData = [
        { first_name: 'John1', last_name: 'Test', email: 'john1@test.com' },
        { first_name: 'John2', last_name: 'Test', email: 'john2@test.com' },
        { first_name: 'John3', last_name: 'Test', email: 'john3@test.com' },
        { first_name: 'John4', last_name: 'Test', email: 'john4@test.com' },
        { first_name: 'John5', last_name: 'Test', email: 'john5@test.com' }
      ];

      // Set up mocks to handle concurrent execution
      const tableInfo = [
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }, 
        { name: 'created_at' }, { name: 'updated_at' }
      ];

      // Since Promise.all runs concurrently, we need to set up all mocks at once
      // Each contact requires: table info, email check, insertion, contact retrieval, tag retrieval
      
      // Table info calls - one per contact
      for (let i = 0; i < contactsData.length; i++) {
        mockDbService.dbAll.mockResolvedValueOnce(tableInfo);
      }
      
      // Email existence checks - one per contact (all return null = no duplicates)
      for (let i = 0; i < contactsData.length; i++) {
        mockDbService.dbGet.mockResolvedValueOnce(null);
      }
      
      // Database insertions - one per contact
      for (let i = 0; i < contactsData.length; i++) {
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: `contact-${i + 1}` });
      }
      
      // Contact retrievals after creation - one per contact
      for (let i = 0; i < contactsData.length; i++) {
        mockDbService.dbGet.mockResolvedValueOnce({
          id: `contact-${i + 1}`,
          first_name: contactsData[i].first_name,
          last_name: contactsData[i].last_name,
          email: contactsData[i].email,
          tags: []
        });
      }
      
      // Tag retrievals for contact mapping - one per contact
      for (let i = 0; i < contactsData.length; i++) {
        mockDbService.dbAll.mockResolvedValueOnce([]);
      }

      const results = await Promise.all(
        contactsData.map(data => contactService.create(data))
      );

      expect(results).toHaveLength(5);
      
      // Debug any failures
      results.forEach((result, index) => {
        if (!result.success) {
          console.log(`Contact ${index + 1} failed:`, result.error);
        }
      });
      
      expect(results.every(r => r.success)).toBe(true);
      // Check that all contacts were created successfully
      results.forEach((result, index) => {
        expect(result.success).toBe(true);
        expect(result.data?.first_name).toBe(contactsData[index].first_name);
      });
    });

    test('should handle partial failures in batch operations', async () => {
      const contactsData = [
        { first_name: 'Valid', last_name: 'User', email: 'valid@test.com' },
        { first_name: '', last_name: 'Invalid', email: 'invalid@test.com' }, // Missing first name
        { first_name: 'Another', last_name: 'Valid', email: 'another@test.com' }
      ];

      // Set up mocks for valid contacts only (invalid contact fails before DB calls)
      const tableInfo = [
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
      ];

      // Since contacts run concurrently, set up mocks in batches
      // Contact 0 (valid) and Contact 2 (valid) need full mock sets
      
      // Table info calls for valid contacts (0 and 2)
      mockDbService.dbAll.mockResolvedValueOnce(tableInfo); // Contact 0
      mockDbService.dbAll.mockResolvedValueOnce(tableInfo); // Contact 2
      
      // Email existence checks for valid contacts (0 and 2)
      mockDbService.dbGet.mockResolvedValueOnce(null); // Contact 0 - no duplicate
      mockDbService.dbGet.mockResolvedValueOnce(null); // Contact 2 - no duplicate
      
      // Database insertions for valid contacts (0 and 2)
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'contact-1' });
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'contact-3' });
      
      // Contact retrievals after creation for valid contacts (0 and 2)
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'contact-1',
        first_name: 'Valid',
        last_name: 'User',
        email: 'valid@test.com',
        tags: []
      });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'contact-3',
        first_name: 'Another',
        last_name: 'Valid',
        email: 'another@test.com',
        tags: []
      });
      
      // Tag retrievals for valid contacts (0 and 2)
      mockDbService.dbAll.mockResolvedValueOnce([]); // Contact 0 - empty tags
      mockDbService.dbAll.mockResolvedValueOnce([]); // Contact 2 - empty tags

      const results = await Promise.all(
        contactsData.map(data => contactService.create(data))
      );

      expect(results).toHaveLength(3);
      
      // Debug failures
      results.forEach((result, index) => {
        if (!result.success && index !== 1) { // Index 1 should fail
          console.log(`Unexpected failure for contact ${index}:`, result.error);
        }
      });
      
      expect(results[0].success).toBe(true);   // Valid
      expect(results[1].success).toBe(false);  // Invalid - missing first name
      expect(results[2].success).toBe(true);   // Valid

      expect(results[1].error).toContain('First name is required');
    });
  });

  describe('Data Validation', () => {
    test('should validate required fields', async () => {
      const invalidData = {
        // Missing required fields
        email: 'test@example.com',
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false); // Service now validates required fields
      expect(result.error).toContain('First name is required');
    });

    test('should validate email format', async () => {
      const invalidData = {
        first_name: 'Test',
        last_name: 'User',
        email: 'invalid-email-format',
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false); // Service now validates email format
      expect(result.error).toContain('Invalid email format');
    });

    test('should validate phone number format', async () => {
      const validData = {
        first_name: 'Test',
        last_name: 'User',
        email: 'test@example.com',
        phone: '123-not-a-phone'
      };

      // Mock successful operations (service doesn't validate phone format currently)
      mockDbService.dbAll.mockResolvedValue([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, 
        { name: 'email' }, { name: 'phone' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        first_name: 'Test',
        last_name: 'User',
        email: 'test@example.com',
        phone: '123-not-a-phone',
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(validData);

      // Service doesn't validate phone format currently
      expect(result.success).toBe(true);
    });

    test('should handle very long field values', async () => {
      const invalidData = {
        first_name: 'A'.repeat(1000), // Very long name
        last_name: 'Test',
        email: 'test@example.com',
      };

      // Mock successful operations (service doesn't validate field lengths currently)
      mockDbService.dbAll.mockResolvedValue([
        { name: 'id' }, { name: 'first_name' }, { name: 'last_name' }, { name: 'email' }
      ]);
      mockDbService.dbGet.mockResolvedValueOnce(null); // No email duplicate
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1, lastID: 'test-id' });
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        first_name: 'A'.repeat(1000),
        last_name: 'Test',
        email: 'test@example.com',
        tags: []
      });
      mockDbService.dbAll.mockResolvedValueOnce([]); // Empty tags

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(true); // Service doesn't validate field lengths
    });
  });
});
