import { jest } from '@jest/globals';

// CRITICAL: Integration tests must use REAL better-sqlite3, not the Jest mock
jest.unmock('better-sqlite3');

import TestDatabaseService from '../utils/TestDatabaseService';
import ContactService from '../../src/services/ContactService';
import { createMockContact, createBulkContacts } from '../utils/factories';

describe('ContactService Integration Tests', () => {
  let dbService: TestDatabaseService;
  let contactService: ContactService;

  beforeEach(async () => {
    // Use in-memory database for each test (no filesystem operations needed)
    dbService = new TestDatabaseService(':memory:');
    await dbService.initialize();
    
    // Create real ContactService with real database
    contactService = new ContactService(dbService as any);
    await contactService.initialize();
    
    // Ensure contacts table exists (this should be done by migrations in real app)
    await setupContactsTable();
  });

  afterEach(async () => {
    // Clean up
    if (dbService && dbService.isConnected()) {
      await dbService.shutdown();
    }
  });

  async function setupContactsTable() {
    // Use TestDatabaseService built-in schema creation
    await dbService.createContactsSchema();
    await dbService.createTagsSchema();
  }

  describe('Contact CRUD Operations', () => {
    test('should create a new contact with real database', async () => {
      const contactData = createMockContact({
        first_name: 'John',
        last_name: 'Integration',
        email: 'john.integration@test.com',
        phone: '555-1234',
        organization: 'Test Corp',
      });

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.id).toBeDefined();
      expect(result.data.first_name).toBe('John');
      expect(result.data.email).toBe('john.integration@test.com');

      // Verify the contact exists in database
      const savedContact = await dbService.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [result.data.id]
      );

      expect(savedContact).toBeDefined();
      expect(savedContact.first_name).toBe('John');
      expect(savedContact.email).toBe('john.integration@test.com');
    });

    test('should retrieve contact by ID', async () => {
      // First create a contact
      const contactData = createMockContact({
        first_name: 'Jane',
        last_name: 'Retrieval',
        email: 'jane@retrieve.com',
      });

      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);

      // Now retrieve it
      const retrievedContact = await contactService.getById(createResult.data.id);

      expect(retrievedContact).toBeDefined();
      expect(retrievedContact.id).toBe(createResult.data.id);
      expect(retrievedContact.first_name).toBe('Jane');
      expect(retrievedContact.last_name).toBe('Retrieval');
    });

    test('should return null for non-existent contact', async () => {
      const contact = await contactService.getById('non-existent-id');
      expect(contact).toBeNull();
    });

    test('should update existing contact', async () => {
      // Create initial contact
      const initialData = createMockContact({
        first_name: 'Original',
        last_name: 'Name',
        email: 'original@example.com',
      });

      const createResult = await contactService.create(initialData);
      expect(createResult.success).toBe(true);

      // Update the contact
      const updates = {
        first_name: 'Updated',
        email: 'updated@example.com',
        phone: '555-9999',
      };

      const updateResult = await contactService.update(createResult.data.id, updates);

      expect(updateResult.success).toBe(true);
      expect(updateResult.data.first_name).toBe('Updated');
      expect(updateResult.data.email).toBe('updated@example.com');
      expect(updateResult.data.phone).toBe('555-9999');
      
      // Verify in database
      const dbContact = await dbService.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [createResult.data.id]
      );

      expect(dbContact.first_name).toBe('Updated');
      expect(dbContact.email).toBe('updated@example.com');
    });

    test('should fail to update non-existent contact', async () => {
      const result = await contactService.update('non-existent-id', {
        first_name: 'Updated',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    test('should delete contact successfully', async () => {
      // Create contact to delete
      const contactData = createMockContact({
        first_name: 'To',
        last_name: 'Delete',
        email: 'delete@me.com',
      });

      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);

      // Delete the contact
      const deleteResult = await contactService.delete(createResult.data.id);

      expect(deleteResult.success).toBe(true);

      // Verify it's gone
      const deletedContact = await contactService.getById(createResult.data.id);
      expect(deletedContact).toBeNull();

      // Verify in database
      const dbContact = await dbService.dbGet(
        'SELECT * FROM contacts WHERE id = ?',
        [createResult.data.id]
      );
      expect(dbContact).toBeNull();
    });

    test('should fail to delete non-existent contact', async () => {
      const result = await contactService.delete('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });
  });

  describe('Search and Query Operations', () => {
    beforeEach(async () => {
      // Create test data for search operations
      const testContacts = [
        createMockContact({
          first_name: 'Alice',
          last_name: 'Developer',
          email: 'alice@tech.com',
          organization: 'Tech Corp',
        }),
        createMockContact({
          first_name: 'Bob',
          last_name: 'Designer',
          email: 'bob@design.com',
          organization: 'Design Studio',
        }),
        createMockContact({
          first_name: 'Charlie',
          last_name: 'Developer',
          email: 'charlie@tech.com',
          organization: 'Tech Corp',
        }),
        createMockContact({
          first_name: 'Diana',
          last_name: 'Manager',
          email: 'diana@business.com',
          organization: 'Business Inc',
        }),
      ];

      for (const contact of testContacts) {
        const result = await contactService.create(contact);
        expect(result.success).toBe(true);
      }
    });

    test('should search contacts by name', async () => {
      const results = await contactService.search('Developer');

      expect(results).toHaveLength(2);
      expect(results.every(contact => contact.last_name === 'Developer')).toBe(true);
    });

    test('should search contacts by email domain', async () => {
      const results = await contactService.search('tech.com');

      expect(results).toHaveLength(2);
      expect(results.every(contact => contact.email.includes('tech.com'))).toBe(true);
    });

    test('should search contacts by organization', async () => {
      const results = await contactService.search('Tech Corp');

      expect(results).toHaveLength(2);
      expect(results.every(contact => contact.organization === 'Tech Corp')).toBe(true);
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
      expect(allContacts.find(c => c.first_name === 'Alice')).toBeDefined();
      expect(allContacts.find(c => c.first_name === 'Bob')).toBeDefined();
      expect(allContacts.find(c => c.first_name === 'Charlie')).toBeDefined();
      expect(allContacts.find(c => c.first_name === 'Diana')).toBeDefined();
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
      const invalidData = createMockContact({
        email: 'not-an-email',
      });

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    test('should handle duplicate email constraint', async () => {
      const email = 'duplicate@test.com';
      
      // Create first contact
      const firstContact = createMockContact({ email });
      const result1 = await contactService.create(firstContact);
      expect(result1.success).toBe(true);

      // Try to create second contact with same email
      const secondContact = createMockContact({ 
        email,
        first_name: 'Different',
        last_name: 'Person',
      });
      
      const result2 = await contactService.create(secondContact);

      // Depending on your implementation, this might be handled gracefully
      // or throw a constraint error - adjust based on your actual behavior
      expect(result2.success).toBe(false);
    });
  });

  describe('Batch Operations', () => {
    test('should handle multiple contact creation', async () => {
      const contacts = createBulkContacts(5);

      const createPromises = contacts.map(contact => contactService.create(contact));
      const results = await Promise.all(createPromises);

      expect(results).toHaveLength(5);
      expect(results.every(result => result.success)).toBe(true);

      // Verify all contacts are in database
      const allContacts = await contactService.getAll();
      expect(allContacts).toHaveLength(5);
    });

    test('should handle partial batch failures gracefully', async () => {
      const contacts = [
        createMockContact({ first_name: 'Valid', last_name: 'Contact1', email: 'valid1@test.com' }),
        createMockContact({ email: 'invalid-email' }), // Invalid email
        createMockContact({ first_name: 'Valid', last_name: 'Contact2', email: 'valid2@test.com' }),
      ];

      const createPromises = contacts.map(contact => contactService.create(contact));
      const results = await Promise.all(createPromises);

      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[1].error).toContain('Invalid email format');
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
        createMockContact({ first_name: 'Tech1', organization: 'TechCorp' }),
        createMockContact({ first_name: 'Tech2', organization: 'TechCorp' }),
      ];
      const bizContacts = [
        createMockContact({ first_name: 'Biz1', organization: 'BizCorp' }),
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
      expect(techResults.every(c => c.organization === 'TechCorp')).toBe(true);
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
      const contactData = createMockContact();
      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);

      const contactId = createResult.data.id;
      const timestamp = new Date().toISOString();

      // Update last contacted
      const updateResult = await contactService.updateLastContacted(contactId, timestamp);

      expect(updateResult.success).toBe(true);

      // Verify the update
      const updatedContact = await contactService.getById(contactId);
      expect(updatedContact.last_contacted).toBe(timestamp);

      // Verify in database
      const dbContact = await dbService.dbGet(
        'SELECT last_contacted FROM contacts WHERE id = ?',
        [contactId]
      );
      expect(dbContact.last_contacted).toBe(timestamp);
    });

    test('should handle invalid contact ID for last contacted', async () => {
      const result = await contactService.updateLastContacted('invalid-id', new Date().toISOString());

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Transaction Safety', () => {
    test('should handle create operation in transaction', async () => {
      // Begin transaction
      await dbService.beginTransaction();

      try {
        const contactData = createMockContact({
          first_name: 'Transaction',
          last_name: 'Test',
          email: 'transaction@test.com',
        });

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);

        // Commit transaction
        await dbService.commitTransaction();

        // Verify contact exists after commit
        const contact = await contactService.getById(result.data.id);
        expect(contact).toBeDefined();
      } catch (error) {
        await dbService.rollbackTransaction();
        throw error;
      }
    });

    test('should handle rollback on transaction failure', async () => {
      await dbService.beginTransaction();

      try {
        // Create a valid contact
        const contactData = createMockContact({
          first_name: 'Valid',
          last_name: 'Contact',
          email: 'valid@test.com',
        });

        const result = await contactService.create(contactData);
        expect(result.success).toBe(true);

        // Force an error by violating constraints
        await dbService.dbRun(
          'INSERT INTO people (id, first_name, last_name, email) VALUES (?, ?, ?, ?)',
          [result.data.id, 'Duplicate', 'ID', 'different@email.com'] // Same ID should cause error
        );

        await dbService.commitTransaction();
      } catch (error) {
        await dbService.rollbackTransaction();

        // Verify the contact was not saved due to rollback
        const allContacts = await contactService.getAll();
        expect(allContacts).toHaveLength(0);
      }
    });
  });

  describe('Performance with Real Database', () => {
    test('should handle large number of contacts efficiently', async () => {
      const startTime = Date.now();
      
      // Create 100 contacts
      const createPromises = [];
      for (let i = 0; i < 100; i++) {
        const contact = createMockContact({
          first_name: `Contact${i}`,
          last_name: `TestUser${i}`,
          email: `contact${i}@test.com`,
        });
        createPromises.push(contactService.create(contact));
      }

      const results = await Promise.all(createPromises);
      const createTime = Date.now() - startTime;

      expect(results).toHaveLength(100);
      expect(results.every(r => r.success)).toBe(true);

      // Test search performance
      const searchStart = Date.now();
      const searchResults = await contactService.search('Contact');
      const searchTime = Date.now() - searchStart;

      expect(searchResults).toHaveLength(100);
      
      // Performance assertions (adjust based on your requirements)
      expect(createTime).toBeLessThan(10000); // 10 seconds for 100 creates
      expect(searchTime).toBeLessThan(1000); // 1 second for search
    });

    test('should handle concurrent operations safely', async () => {
      // Create multiple contacts concurrently
      const concurrentCreates = Array.from({ length: 10 }, (_, i) => 
        contactService.create(createMockContact({
          first_name: `Concurrent${i}`,
          email: `concurrent${i}@test.com`,
        }))
      );

      const results = await Promise.all(concurrentCreates);

      expect(results).toHaveLength(10);
      expect(results.every(r => r.success)).toBe(true);

      // Verify all contacts exist
      const allContacts = await contactService.getAll();
      expect(allContacts).toHaveLength(10);
    });
  });
});
