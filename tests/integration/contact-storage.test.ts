import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import { DatabaseService } from '../../src/services/database';
import { ContactService } from '../../src/services/ContactService';
import type { StreamlinedContactData } from '../../src/services/contact/StreamlinedContactWorkflow';

describe('Contact Database Storage Integration', () => {
  let db: DatabaseService;
  let contactService: ContactService;
  let testDbPath: string;

  beforeEach(async () => {
    // Create a unique test database for each test
    testDbPath = path.join('/tmp', `test-contacts-${Date.now()}.db`);
    
    // Initialize database and services
    db = new DatabaseService();
    await db.initialize(testDbPath);
    
    contactService = new ContactService(db);
    await contactService.initialize();
  });

  afterEach(async () => {
    // Clean up
    if (db) {
      await db.shutdown();
    }
  });

  describe('Contact Creation and Storage', () => {
    it('creates and stores a minimal contact', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe'
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
      expect(result.data?.id).toBeDefined();
      expect(result.data?.first_name).toBe('John');
      expect(result.data?.last_name).toBe('Doe');

      // Verify it's actually stored in the database
      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.first_name).toBe('John');
      expect(retrieved.data?.last_name).toBe('Doe');
    });

    it('creates contact with emails and phones', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith',
        emails: [
          { value: 'jane.work@example.com', isPrimary: true },
          { value: 'jane.personal@gmail.com', isPrimary: false }
        ],
        phones: [
          { value: '+1-555-123-4567', isPrimary: true, type: 'work' },
          { value: '+1-555-987-6543', isPrimary: false, type: 'mobile' }
        ]
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
      expect(result.data?.id).toBeDefined();

      // Verify contact methods are stored
      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.methods).toBeDefined();
      expect(retrieved.data?.methods?.length).toBeGreaterThanOrEqual(4); // 2 emails + 2 phones

      // Check email methods
      const emails = retrieved.data?.methods?.filter(m => m.method_type === 'email') || [];
      expect(emails).toHaveLength(2);
      expect(emails.some(e => e.value === 'jane.work@example.com' && e.is_primary === 1)).toBe(true);
      expect(emails.some(e => e.value === 'jane.personal@gmail.com' && e.is_primary === 0)).toBe(true);

      // Check phone methods
      const phones = retrieved.data?.methods?.filter(m => m.method_type === 'phone') || [];
      expect(phones).toHaveLength(2);
      expect(phones.some(p => p.value.includes('555-123-4567') && p.is_primary === 1)).toBe(true);
      expect(phones.some(p => p.value.includes('555-987-6543') && p.is_primary === 0)).toBe(true);
    });

    it('handles special characters correctly', async () => {
      const contactData = {
        first_name: 'José',
        last_name: "O'Connor",
        emails: [{ value: 'josé.oconnor@éxample.com', isPrimary: true }],
        notes: 'Special chars: àáâãäåæçèéêëìíîï ñóôõö ùúûüý'
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);

      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.first_name).toBe('José');
      expect(retrieved.data?.last_name).toBe("O'Connor");
      expect(retrieved.data?.notes).toContain('àáâãäåæçèéêë');

      // Verify special character email is stored correctly
      const emails = retrieved.data?.methods?.filter(m => m.method_type === 'email') || [];
      expect(emails.some(e => e.value === 'josé.oconnor@éxample.com')).toBe(true);
    });

    it('handles long text fields', async () => {
      const longNotes = 'A'.repeat(5000); // Very long notes
      const contactData = {
        first_name: 'Long',
        last_name: 'Notes',
        notes: longNotes
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);

      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.notes).toBe(longNotes);
    });

    it('handles multiple contacts concurrently', async () => {
      const contactsToCreate = Array.from({ length: 10 }, (_, i) => ({
        first_name: `User${i}`,
        last_name: 'Concurrent',
        emails: [{ value: `user${i}@test.com`, isPrimary: true }]
      }));

      // Create all contacts concurrently
      const createPromises = contactsToCreate.map(data => contactService.create(data));
      const results = await Promise.all(createPromises);

      // All should succeed
      results.forEach((result, i) => {
        expect(result.success).toBe(true);
        expect(result.data?.first_name).toBe(`User${i}`);
      });

      // Verify all are stored
      const allContacts = await contactService.getAll();
      expect(allContacts.success).toBe(true);
      expect(allContacts.data?.length).toBe(10);
    });

    it('handles phone number normalization', async () => {
      const contactData = {
        first_name: 'Phone',
        last_name: 'Test',
        phones: [
          { value: '555-123-4567', isPrimary: true }, // US format
          { value: '(555) 987-6543', isPrimary: false }, // Alternative format
          { value: '+41 44 123 45 67', isPrimary: false }, // Swiss format
          { value: '555.111.2222', isPrimary: false } // Dot format
        ]
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);

      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      
      const phones = retrieved.data?.methods?.filter(m => m.method_type === 'phone') || [];
      expect(phones).toHaveLength(4);
      
      // All phone numbers should be stored (possibly normalized)
      expect(phones.every(p => p.value && p.value.length > 0)).toBe(true);
    });

    it('handles empty and null values correctly', async () => {
      const contactData = {
        first_name: 'Empty',
        last_name: 'Fields',
        notes: null as any,
        bio: undefined as any,
        emails: [] as any,
        phones: [] as any
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);

      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.first_name).toBe('Empty');
      expect(retrieved.data?.last_name).toBe('Fields');
      expect(retrieved.data?.notes).toBe(null);
    });

    it('validates required fields', async () => {
      const invalidData = {
        first_name: '', // Empty required field
        last_name: 'Test'
      };

      const result = await contactService.create(invalidData);
      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
    });

    it('handles database constraints', async () => {
      // Create first contact
      const contactData = {
        first_name: 'Unique',
        last_name: 'Test'
      };

      const result1 = await contactService.create(contactData);
      expect(result1.success).toBe(true);

      // Create another contact (should work - no unique constraints on names)
      const result2 = await contactService.create(contactData);
      expect(result2.success).toBe(true);
      expect(result2.data?.id).not.toBe(result1.data?.id);
    });
  });

  describe('Contact Updates and Database Consistency', () => {
    it('updates contact information correctly', async () => {
      // Create initial contact
      const initialData = {
        first_name: 'Initial',
        last_name: 'Data',
        notes: 'Original notes'
      };

      const createResult = await contactService.create(initialData);
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Update the contact
      const updateData = {
        first_name: 'Updated',
        notes: 'Updated notes'
      };

      const updateResult = await contactService.update(contactId, updateData);
      expect(updateResult.success).toBe(true);

      // Verify updates are persisted
      const retrieved = await contactService.getById(contactId);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.first_name).toBe('Updated');
      expect(retrieved.data?.last_name).toBe('Data'); // Unchanged
      expect(retrieved.data?.notes).toBe('Updated notes');
    });

    it('maintains database consistency during failures', async () => {
      const contactData = {
        first_name: 'Consistency',
        last_name: 'Test'
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);

      // Try an invalid update that should fail
      const invalidUpdate = {
        first_name: '' // Should fail validation
      };

      const updateResult = await contactService.update(result.data!.id, invalidUpdate);
      expect(updateResult.success).toBe(false);

      // Verify original data is unchanged
      const retrieved = await contactService.getById(result.data!.id);
      expect(retrieved.success).toBe(true);
      expect(retrieved.data?.first_name).toBe('Consistency');
    });
  });

  describe('Database Schema and Structure', () => {
    it('verifies database tables exist', async () => {
      // Check that required tables exist
      const tableCheckResult = await db.dbAll(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name IN ('contacts', 'contact_methods')
      `);

      const tableNames = tableCheckResult.map((row: any) => row.name);
      expect(tableNames).toContain('contacts');
      expect(tableNames).toContain('contact_methods');
    });

    it('verifies table schema', async () => {
      // Check contacts table schema
      const contactsSchema = await db.dbAll("PRAGMA table_info(contacts)");
      const contactColumns = contactsSchema.map((col: any) => col.name);
      
      expect(contactColumns).toContain('id');
      expect(contactColumns).toContain('first_name');
      expect(contactColumns).toContain('last_name');
      expect(contactColumns).toContain('created_at');
      expect(contactColumns).toContain('updated_at');

      // Check contact_methods table schema
      const methodsSchema = await db.dbAll("PRAGMA table_info(contact_methods)");
      const methodColumns = methodsSchema.map((col: any) => col.name);
      
      expect(methodColumns).toContain('id');
      expect(methodColumns).toContain('contact_id');
      expect(methodColumns).toContain('method_type');
      expect(methodColumns).toContain('value');
      expect(methodColumns).toContain('is_primary');
    });
  });
});