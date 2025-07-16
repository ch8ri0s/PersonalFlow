/**
 * Integration tests for ContactIntelligenceService
 * Tests the service with real database operations and contact service integration
 */

import ContactIntelligenceService from '../../src/services/ContactIntelligenceService';
import { TestDatabaseService } from '../utils/TestDatabaseService';
import ContactService from '../../src/services/ContactService';
import { Contact } from '../../src/types/database';

// Mock the logger to avoid console output during tests
jest.mock('../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

const createTestContact = (overrides: Partial<Contact> = {}): Omit<Contact, 'id' | 'created_at' | 'updated_at'> => ({
  first_name: 'John',
  last_name: 'Doe',
  email: 'john.doe@example.com',
  phone: '+1-555-0123',
  company: 'Test Corp',
  job_title: 'Software Engineer',
  notes: 'Test contact',
  linkedin: '',
  ...overrides
});

describe('ContactIntelligenceService Integration Tests', () => {
  let testDb: TestDatabaseService;
  let contactService: ContactService;
  let intelligenceService: ContactIntelligenceService;
  let testContactIds: string[] = [];

  beforeAll(async () => {
    testDb = new TestDatabaseService();
    await testDb.initialize();
    await testDb.createAllSchemas();
    
    // Create contact_methods table that ContactIntelligenceService expects
    await testDb.dbExec(`
      CREATE TABLE IF NOT EXISTS contact_methods (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        method_type TEXT NOT NULL,
        subtype TEXT,
        value TEXT NOT NULL,
        is_primary BOOLEAN DEFAULT 0,
        metadata JSON,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
        CHECK (method_type IN ('email', 'phone', 'meeting', 'address', 'social'))
      )
    `);
  });

  afterAll(async () => {
    if (testDb) {
      await testDb.shutdown();
    }
  });

  beforeEach(async () => {
    // Clean up any existing test data
    await testDb.clearAllTables();
    testContactIds = [];

    // Initialize services
    contactService = new ContactService(testDb);
    await contactService.initialize();
    
    intelligenceService = new ContactIntelligenceService(testDb, contactService);
  });

  afterEach(async () => {
    // Clean up created contacts
    for (const contactId of testContactIds) {
      try {
        await contactService.delete(contactId);
      } catch (error) {
        // Ignore cleanup errors
      }
    }
    testContactIds = [];
  });

  const createAndTrackContact = async (contactData: Omit<Contact, 'id' | 'created_at' | 'updated_at'>): Promise<Contact> => {
    const result = await contactService.create(contactData);
    
    if (!result.success || !result.data) {
      throw new Error(`Failed to create test contact: ${result.error}`);
    }
    
    testContactIds.push(result.data.id);
    return result.data;
  };

  describe('Database Integration', () => {
    it('should integrate properly with real contact service', async () => {
      // Create test contacts
      const contact1 = await createAndTrackContact(createTestContact({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@company.com'
      }));

      const contact2 = await createAndTrackContact(createTestContact({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@company.com',
        phone: '+1-555-0124' // Different phone
      }));

      // Find duplicates
      const duplicates = await intelligenceService.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      expect(duplicates.length).toBeGreaterThan(0);
      
      // Verify duplicate data structure
      const duplicate = duplicates[0];
      expect(duplicate).toHaveProperty('id');
      expect(duplicate).toHaveProperty('confidence');
      expect(duplicate).toHaveProperty('conflictFields');
      expect(duplicate).toHaveProperty('mergePreview');
    });

    it('should handle real contact data variations', async () => {
      // Create contacts with various data patterns
      const contacts = await Promise.all([
        createAndTrackContact(createTestContact({
          first_name: 'Sarah',
          last_name: 'Johnson',
          email: 'sarah.johnson@techcorp.com',
          company: 'TechCorp'
        })),
        createAndTrackContact(createTestContact({
          first_name: 'Sarah',
          last_name: 'Johnson',
          email: 'sarah.j@techcorp.com', // Similar but different email
          company: 'TechCorp Solutions' // Similar but different company
        })),
        createAndTrackContact(createTestContact({
          first_name: 'Michael',
          last_name: 'Chen',
          email: 'michael@different.com',
          company: 'Different Corp'
        }))
      ]);

      const duplicates = await intelligenceService.findDuplicates();
      
      // Should find Sarah Johnson duplicates but not Michael Chen
      const sarahDuplicates = duplicates.filter(dup => 
        dup.name.includes('Sarah Johnson')
      );
      
      expect(sarahDuplicates.length).toBeGreaterThan(0);
    });

    it('should perform complete merge operation with database updates', async () => {
      // Create test contacts
      const contact1 = await createAndTrackContact(createTestContact({
        first_name: 'Alice',
        last_name: 'Smith',
        email: 'alice@company.com',
        phone: '+1-555-1111',
        notes: 'First contact notes'
      }));

      const contact2 = await createAndTrackContact(createTestContact({
        first_name: 'Alice',
        last_name: 'Smith',
        email: 'alice@company.com',
        phone: '+1-555-2222',
        notes: 'Second contact notes'
      }));

      // Find duplicates
      const duplicates = await intelligenceService.findDuplicates();
      expect(duplicates.length).toBeGreaterThan(0);

      const duplicate = duplicates.find(dup => 
        dup.mergePreview.primaryContact.id === contact1.id &&
        dup.mergePreview.duplicateContact.id === contact2.id
      );
      
      expect(duplicate).toBeDefined();

      // Perform merge
      const mergeResult = await intelligenceService.mergeDuplicateContacts(duplicate!.id);
      
      expect(mergeResult.success).toBe(true);
      expect(mergeResult.primaryContactId).toBe(contact1.id);
      expect(mergeResult.deletedContactId).toBe(contact2.id);

      // Verify primary contact still exists
      const primaryContactResult = await contactService.getById(contact1.id);
      expect(primaryContactResult.success).toBe(true);
      expect(primaryContactResult.data).toBeDefined();

      // Verify duplicate contact was deleted
      const duplicateContactResult = await contactService.getById(contact2.id);
      expect(duplicateContactResult.success).toBe(false);

      // Remove deleted contact from tracking to avoid cleanup error
      testContactIds = testContactIds.filter(id => id !== contact2.id);
    });

    it('should handle custom merge data correctly', async () => {
      // Create test contacts
      const contact1 = await createAndTrackContact(createTestContact({
        first_name: 'Bob',
        last_name: 'Wilson',
        email: 'bob@company.com',
        company: 'Old Company'
      }));

      const contact2 = await createAndTrackContact(createTestContact({
        first_name: 'Robert',
        last_name: 'Wilson',
        email: 'bob@company.com',
        company: 'New Company'
      }));

      // Find duplicates
      const duplicates = await intelligenceService.findDuplicates();
      const duplicate = duplicates[0];

      // Custom merge with specific preferences
      const customMerge = {
        first_name: 'Robert',
        last_name: 'Wilson',
        company: 'Merged Company',
        notes: 'Custom merge notes'
      };

      // Perform merge with custom data
      const mergeResult = await intelligenceService.mergeDuplicateContacts(
        duplicate.id, 
        customMerge
      );
      
      expect(mergeResult.success).toBe(true);
      expect(mergeResult.mergedData).toEqual(customMerge);

      // Verify merged contact has custom data
      const updatedContactResult = await contactService.getById(mergeResult.primaryContactId);
      expect(updatedContactResult.success).toBe(true);
      
      const updatedContact = updatedContactResult.data!;
      expect(updatedContact.first_name).toBe('Robert');
      expect(updatedContact.company).toBe('Merged Company');
      expect(updatedContact.notes).toBe('Custom merge notes');

      // Remove deleted contact from tracking
      testContactIds = testContactIds.filter(id => id !== mergeResult.deletedContactId);
    });
  });

  describe('Performance with Real Data', () => {
    it('should handle medium-sized contact lists efficiently', async () => {
      const contactCount = 50;
      const contacts: Contact[] = [];

      // Create a mix of unique and duplicate contacts
      for (let i = 0; i < contactCount; i++) {
        let contactData;
        
        if (i < 10) {
          // Create some duplicates
          contactData = createTestContact({
            first_name: 'Duplicate',
            last_name: 'Contact',
            email: `duplicate${Math.floor(i / 2)}@company.com`,
            phone: `+1-555-${String(i).padStart(4, '0')}`
          });
        } else {
          // Create unique contacts
          contactData = createTestContact({
            first_name: `Person${i}`,
            last_name: `LastName${i}`,
            email: `person${i}@company.com`,
            phone: `+1-555-${String(i + 1000).padStart(4, '0')}`
          });
        }
        
        const contact = await createAndTrackContact(contactData);
        contacts.push(contact);
      }

      const startTime = Date.now();
      const duplicates = await intelligenceService.findDuplicates();
      const endTime = Date.now();

      const executionTime = endTime - startTime;
      
      expect(duplicates).toBeInstanceOf(Array);
      expect(executionTime).toBeLessThan(3000); // Should complete within 3 seconds
      
      // Should find some duplicates from the first 10 contacts
      expect(duplicates.length).toBeGreaterThan(0);
    }, 10000); // 10 second timeout for this test

    it('should handle contacts with missing data fields', async () => {
      // Create contacts with various missing fields
      const contact1 = await createAndTrackContact({
        first_name: 'Jane',
        last_name: 'Doe',
        email: '', // Missing email
        phone: '+1-555-0123',
        company: 'Test Corp',
        job_title: '',
        notes: '',
        linkedin: ''
      });

      const contact2 = await createAndTrackContact({
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane@company.com',
        phone: '', // Missing phone
        company: 'Test Corp',
        job_title: 'Developer',
        notes: 'Test notes',
        linkedin: ''
      });

      const duplicates = await intelligenceService.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should still find duplicates based on name and company similarity
      expect(duplicates.length).toBeGreaterThan(0);
    });
  });

  describe('Error Handling with Real Database', () => {
    it('should handle database errors gracefully', async () => {
      // Create a service with invalid database connection
      const invalidDb = {} as any;
      const invalidContactService = new ContactService(invalidDb);
      const invalidIntelligenceService = new ContactIntelligenceService(invalidDb, invalidContactService);

      await expect(invalidIntelligenceService.findDuplicates()).rejects.toThrow();
    });

    it('should handle non-existent contact IDs in merge operations', async () => {
      const invalidDuplicateId = 'dup-nonexistent1-nonexistent2';
      
      await expect(
        intelligenceService.getMergePreview(invalidDuplicateId)
      ).rejects.toThrow();
    });

    it('should rollback failed merge operations', async () => {
      // Create test contacts
      const contact1 = await createAndTrackContact(createTestContact({
        first_name: 'Test',
        last_name: 'User',
        email: 'test@company.com'
      }));

      const contact2 = await createAndTrackContact(createTestContact({
        first_name: 'Test',
        last_name: 'User',
        email: 'test@company.com'
      }));

      // Mock contact service to fail on delete (simulating partial failure)
      const originalDelete = contactService.delete.bind(contactService);
      contactService.delete = jest.fn().mockResolvedValue({
        success: false,
        error: 'Delete operation failed'
      });

      const duplicates = await intelligenceService.findDuplicates();
      const duplicate = duplicates[0];

      // Attempt merge (should fail on delete)
      await expect(
        intelligenceService.mergeDuplicateContacts(duplicate.id)
      ).rejects.toThrow('Failed to delete duplicate contact');

      // Restore original delete method
      contactService.delete = originalDelete;

      // Both contacts should still exist
      const contact1Check = await contactService.getById(contact1.id);
      const contact2Check = await contactService.getById(contact2.id);
      
      expect(contact1Check.success).toBe(true);
      expect(contact2Check.success).toBe(true);
    });
  });

  describe('Specific Contact Duplicate Detection', () => {
    it('should find duplicates for a specific contact', async () => {
      // Create target contact and its duplicates
      const targetContact = await createAndTrackContact(createTestContact({
        first_name: 'Target',
        last_name: 'Contact',
        email: 'target@company.com'
      }));

      const duplicateContact = await createAndTrackContact(createTestContact({
        first_name: 'Target',
        last_name: 'Contact',
        email: 'target@company.com',
        phone: '+1-555-9999' // Different phone
      }));

      // Create unrelated contact
      await createAndTrackContact(createTestContact({
        first_name: 'Other',
        last_name: 'Person',
        email: 'other@company.com'
      }));

      // Find duplicates for specific contact
      const duplicates = await intelligenceService.findDuplicates(targetContact.id);
      
      expect(duplicates).toBeInstanceOf(Array);
      
      // Should only find duplicates related to the target contact
      if (duplicates.length > 0) {
        const duplicate = duplicates[0];
        const isRelatedToTarget = 
          duplicate.mergePreview.primaryContact.id === targetContact.id ||
          duplicate.mergePreview.duplicateContact.id === targetContact.id;
        
        expect(isRelatedToTarget).toBe(true);
      }
    });

    it('should return empty array when no duplicates exist for specific contact', async () => {
      // Create unique contact
      const uniqueContact = await createAndTrackContact(createTestContact({
        first_name: 'Unique',
        last_name: 'Person',
        email: 'unique@company.com'
      }));

      // Create completely different contact
      await createAndTrackContact(createTestContact({
        first_name: 'Different',
        last_name: 'Individual',
        email: 'different@othercompany.com',
        company: 'Other Company'
      }));

      const duplicates = await intelligenceService.findDuplicates(uniqueContact.id);
      expect(duplicates).toHaveLength(0);
    });
  });
});