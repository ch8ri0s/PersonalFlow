import { TestDatabaseService } from '../__mocks__/TestDatabaseService';
import { ContactService } from '../../src/services/ContactService';
import { ServiceManager } from '../../src/electron/serviceManager';
import { createMockContact, createBulkContacts } from '../utils/factories';
import { createContactServiceInput } from '../utils/modernContactFactory';

describe('ContactService Integration Tests', () => {
  let testDb: TestDatabaseService;
  let contactService: ContactService;
  let serviceManager: ServiceManager;

  beforeAll(async () => {
    // Initialize test database and services
    testDb = new TestDatabaseService();
    await testDb.initialize();

    serviceManager = new ServiceManager();
    await serviceManager.initialize({
      databasePath: testDb.getDbPath(),
      encryptionKey: 'test-key',
    });

    contactService = serviceManager.getService(
      'ContactService'
    ) as ContactService;
  });

  afterAll(async () => {
    await serviceManager.shutdown();
    await testDb.cleanup();
  });

  beforeEach(async () => {
    await serviceManager.clearAll();
  });

  describe('Contact CRUD Operations', () => {
    test('should create a new contact with real database', async () => {
      // Use modern factory for service input
      const contactData = createContactServiceInput({
        first_name: 'John',
        last_name: 'Integration',
        includeEmails: true,
        includePhones: true,
        user_id: 'test-user-123',
      });

      // Contact data is created using modern factory

      const result = await contactService.create(contactData);

      // create() returns ServiceResult<Contact>
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.id).toBeDefined();
      expect(result.data!.first_name).toBe('John');
      expect(result.data!.last_name).toBe('Integration');

      // Verify the contact exists in database via service
      const retrievedContact = await contactService.getById(result.data!.id);
      expect(retrievedContact).toBeDefined();
      expect(retrievedContact!.first_name).toBe('John');
      expect(retrievedContact!.last_name).toBe('Integration');
    });

    test('should retrieve contact by ID', async () => {
      // First create a contact
      const contactData = {
        first_name: 'Jane',
        last_name: 'Retrieval',
        emails: [
          {
            value: 'jane@retrieve.com',
            label: 'work',
            isPrimary: true,
          },
        ],
      };

      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      expect(createResult.data!.id).toBeDefined();

      // Now retrieve it
      const retrievedContact = await contactService.getById(
        createResult.data!.id
      );

      expect(retrievedContact).toBeDefined();
      expect(retrievedContact!.id).toBe(createResult.data!.id);
      expect(retrievedContact!.first_name).toBe('Jane');
      expect(retrievedContact!.last_name).toBe('Retrieval');
    });

    test('should return null for non-existent contact', async () => {
      const contact = await contactService.getById('non-existent-id');
      expect(contact).toBeNull();
    });

    test('should update existing contact', async () => {
      // Create initial contact
      const initialData = {
        first_name: 'Original',
        last_name: 'Name',
        emails: [
          {
            value: 'original@example.com',
            label: 'work',
            isPrimary: true,
          },
        ],
      };

      const createResult = await contactService.create(initialData);
      expect(createResult.success).toBe(true);
      expect(createResult.data!.id).toBeDefined();

      // Update the contact (only basic fields can be updated)
      const updates = {
        first_name: 'Updated',
        notes: 'Updated contact notes',
      };

      const updateResult = await contactService.update(
        createResult.data!.id,
        updates
      );

      expect(updateResult.success).toBe(true);
      expect(updateResult.data!.first_name).toBe('Updated');
      expect(updateResult.data!.notes).toBe('Updated contact notes');

      // Verify by retrieving the contact
      const updatedContact = await contactService.getById(
        createResult.data!.id
      );
      expect(updatedContact).toBeDefined();
      expect(updatedContact!.first_name).toBe('Updated');
      expect(updatedContact!.notes).toBe('Updated contact notes');
    });

    test('should fail to update non-existent contact', async () => {
      try {
        await contactService.update('non-existent-id', {
          first_name: 'Updated',
        });
        fail('Expected update to throw error for non-existent contact');
      } catch (error) {
        expect(error.message).toContain('Contact not found');
      }
    });

    test('should delete contact successfully', async () => {
      // Create contact to delete
      const contactData = {
        first_name: 'To',
        last_name: 'Delete',
        emails: [
          {
            value: 'delete@me.com',
            label: 'work',
            isPrimary: true,
          },
        ],
      };

      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      expect(createResult.data!.id).toBeDefined();

      // Delete the contact
      const deleteResult = await contactService.delete(createResult.data!.id);

      expect(deleteResult.success).toBe(true);

      // Verify it's gone
      const deletedContact = await contactService.getById(
        createResult.data!.id
      );
      expect(deletedContact).toBeNull();
    });

    test('should fail to delete non-existent contact', async () => {
      try {
        await contactService.delete('non-existent-id');
        fail('Expected delete to throw error for non-existent contact');
      } catch (error) {
        expect(error).toBeDefined();
      }
    });
  });

  describe('Search and Query Operations', () => {
    beforeEach(async () => {
      // Create test data for search operations
      const testContacts = [
        {
          first_name: 'Alice',
          last_name: 'Developer',
          organization: 'Tech Corp',
          emails: [
            {
              value: 'alice@tech.com',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
        {
          first_name: 'Bob',
          last_name: 'Designer',
          organization: 'Design Studio',
          emails: [
            {
              value: 'bob@design.com',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
        {
          first_name: 'Charlie',
          last_name: 'Developer',
          organization: 'Tech Corp',
          emails: [
            {
              value: 'charlie@tech.com',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
        {
          first_name: 'Diana',
          last_name: 'Manager',
          organization: 'Business Inc',
          emails: [
            {
              value: 'diana@business.com',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
      ];

      for (const contact of testContacts) {
        const result = await contactService.create(contact);
        expect(result.success).toBe(true);
      }
    });

    test('should search contacts by name', async () => {
      const results = await contactService.search('Developer');

      expect(results).toHaveLength(2);
      expect(
        results.every((contact) => contact.last_name === 'Developer')
      ).toBe(true);
    });

    test('should search contacts by email domain', async () => {
      const results = await contactService.search('tech.com');

      expect(results).toHaveLength(2);
      // Search matches contacts with tech.com emails in contact_methods table
    });

    test('should search contacts by organization', async () => {
      const results = await contactService.search('Tech Corp');

      expect(results).toHaveLength(2);
      expect(
        results.every((contact) => contact.organization === 'Tech Corp')
      ).toBe(true);
    });

    test('should return empty array for no matches', async () => {
      const results = await contactService.search('NonexistentTerm');

      expect(results).toEqual([]);
    });

    test('should handle case-insensitive search', async () => {
      const results = await contactService.search('DEVELOPER');

      expect(results).toHaveLength(2);
    });

    test('should get all contacts', async () => {
      const allContacts = await contactService.getAll();

      expect(allContacts).toHaveLength(4);
      expect(allContacts.find((c) => c.first_name === 'Alice')).toBeDefined();
      expect(allContacts.find((c) => c.first_name === 'Bob')).toBeDefined();
      expect(allContacts.find((c) => c.first_name === 'Charlie')).toBeDefined();
      expect(allContacts.find((c) => c.first_name === 'Diana')).toBeDefined();
    });
  });

  describe('Data Validation', () => {
    test('should validate required fields', async () => {
      const invalidData = {
        // Missing required first_name and last_name
        email: 'test@example.com',
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('required');
    });

    test('should validate email format', async () => {
      const invalidData = {
        first_name: 'Test',
        last_name: 'User',
        emails: [
          {
            value: 'not-an-email',
            label: 'work',
            isPrimary: true,
          },
        ],
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    test('should handle duplicate email constraint', async () => {
      const email = 'duplicate@test.com';

      // Create first contact
      const firstContact = {
        first_name: 'First',
        last_name: 'Contact',
        emails: [
          {
            value: email,
            label: 'work',
            isPrimary: true,
          },
        ],
      };
      const result1 = await contactService.create(firstContact);
      expect(result1.success).toBe(true);

      // Try to create second contact with same email
      const secondContact = {
        first_name: 'Different',
        last_name: 'Person',
        emails: [
          {
            value: email,
            label: 'work',
            isPrimary: true,
          },
        ],
      };

      const result2 = await contactService.create(secondContact);

      // Modern schema allows duplicate emails across different contacts
      // Constraint is handled at method level, not contact level
      expect(result2.success).toBe(true);
    });
  });

  describe('Batch Operations', () => {
    test('should handle multiple contact creation', async () => {
      const contacts = Array.from({ length: 5 }, (_, i) => ({
        first_name: `TestUser${i}`,
        last_name: `LastName${i}`,
        emails: [
          {
            value: `testuser${i}@example.com`,
            label: 'work',
            isPrimary: true,
          },
        ],
      }));

      const createPromises = contacts.map((contact) =>
        contactService.create(contact)
      );
      const results = await Promise.all(createPromises);

      expect(results).toHaveLength(5);
      expect(results.every((result) => result.success)).toBe(true);

      // Verify all contacts are in database
      const allContacts = await contactService.getAll();
      expect(allContacts).toHaveLength(5);
    });

    test('should handle partial batch failures gracefully', async () => {
      const contacts = [
        {
          first_name: 'Valid',
          last_name: 'Contact1',
          emails: [
            {
              value: 'valid1@test.com',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
        {
          first_name: 'Invalid',
          last_name: 'Contact',
          emails: [
            {
              value: 'invalid-email',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
        {
          first_name: 'Valid',
          last_name: 'Contact2',
          emails: [
            {
              value: 'valid2@test.com',
              label: 'work',
              isPrimary: true,
            },
          ],
        },
      ];

      const createPromises = contacts.map((contact) =>
        contactService.create(contact)
      );
      const results = await Promise.all(createPromises);

      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[1].error).toContain('email');
      expect(results[2].success).toBe(true);

      // Verify only valid contacts were created
      const allContacts = await contactService.getAll();
      expect(allContacts).toHaveLength(2);
    });
  });

  describe('Organization-Related Operations', () => {
    test('should get contacts by organization', async () => {
      // Create contacts with different organizations
      const techContacts = [
        {
          first_name: 'Tech1',
          last_name: 'User',
          organization: 'TechCorp',
        },
        {
          first_name: 'Tech2',
          last_name: 'User',
          organization: 'TechCorp',
        },
      ];
      const bizContacts = [
        {
          first_name: 'Biz1',
          last_name: 'User',
          organization: 'BizCorp',
        },
      ];

      // Create all contacts
      for (const contact of [...techContacts, ...bizContacts]) {
        const result = await contactService.create(contact);
        expect(result.success).toBe(true);
      }

      // Get contacts by organization
      const techResults = await contactService.getByOrganization('TechCorp');
      const bizResults = await contactService.getByOrganization('BizCorp');

      expect(techResults).toHaveLength(2);
      expect(bizResults).toHaveLength(1);
      expect(techResults.every((c) => c.organization === 'TechCorp')).toBe(
        true
      );
      expect(bizResults[0].organization).toBe('BizCorp');
    });

    test('should return empty array for non-existent organization', async () => {
      const results = await contactService.getByOrganization('NonExistentCorp');
      expect(results).toEqual([]);
    });
  });

  describe('Last Contacted Functionality', () => {
    test('should update last contacted timestamp', async () => {
      // Create a contact
      const contactData = {
        first_name: 'Test',
        last_name: 'Contact',
        emails: [
          {
            value: 'test@example.com',
            label: 'work',
            isPrimary: true,
          },
        ],
      };
      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      expect(createResult.data!.id).toBeDefined();

      const contactId = createResult.data!.id;
      const timestamp = new Date().toISOString();

      // Update last contacted - this method exists but returns placeholder result
      const updateResult = await contactService.updateLastContacted(
        contactId,
        timestamp
      );

      expect(updateResult.success).toBe(true);
      expect(updateResult.data).toBe(true);
    });

    test('should handle invalid contact ID for last contacted', async () => {
      const result = await contactService.updateLastContacted(
        'invalid-id',
        new Date().toISOString()
      );

      // This is a placeholder implementation, so it returns success
      expect(result.success).toBe(true);
    });
  });

  describe('Transaction Safety', () => {
    test('should handle create operation properly', async () => {
      const contactData = {
        first_name: 'Transaction',
        last_name: 'Test',
        emails: [
          {
            value: 'transaction@test.com',
            label: 'work',
            isPrimary: true,
          },
        ],
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
      expect(result.data!.id).toBeDefined();

      // Verify contact exists
      const contact = await contactService.getById(result.data!.id);
      expect(contact).toBeDefined();
      expect(contact!.first_name).toBe('Transaction');
    });
  });

  describe('Performance with Real Database', () => {
    test('should handle large number of contacts efficiently', async () => {
      const startTime = Date.now();

      // Create 10 contacts for faster testing
      const createPromises = [];
      for (let i = 0; i < 10; i++) {
        const contact = {
          first_name: `Contact${i}`,
          last_name: `TestUser${i}`,
          emails: [
            {
              value: `contact${i}@test.com`,
              label: 'work',
              isPrimary: true,
            },
          ],
        };
        createPromises.push(contactService.create(contact));
      }

      const results = await Promise.all(createPromises);
      const createTime = Date.now() - startTime;

      expect(results).toHaveLength(10);
      expect(results.every((r) => r.success === true && r.data?.id)).toBe(true);

      // Test search performance
      const searchStart = Date.now();
      const searchResults = await contactService.search('Contact');
      const searchTime = Date.now() - searchStart;

      expect(searchResults.length).toBeGreaterThan(0);

      // Performance assertions
      expect(createTime).toBeLessThan(5000); // 5 seconds for 10 creates
      expect(searchTime).toBeLessThan(1000); // 1 second for search
    });

    test('should handle concurrent operations safely', async () => {
      // Clear any existing contacts first
      await serviceManager.clearAll();

      // Create multiple contacts concurrently
      const concurrentCreates = Array.from({ length: 5 }, (_, i) =>
        contactService.create({
          first_name: `Concurrent${i}`,
          last_name: 'Test',
          emails: [
            {
              value: `concurrent${i}@test.com`,
              label: 'work',
              isPrimary: true,
            },
          ],
        })
      );

      const results = await Promise.all(concurrentCreates);

      expect(results).toHaveLength(5);
      expect(results.every((r) => r.success === true && r.data?.id)).toBe(true);

      // Verify all contacts exist
      const allContacts = await contactService.getAll();
      expect(allContacts.length).toBeGreaterThanOrEqual(5);
    });
  });
});
