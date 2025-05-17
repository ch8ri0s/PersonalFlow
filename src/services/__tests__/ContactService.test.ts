import { jest } from '@jest/globals';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import DatabaseService from '../DatabaseService';
import ContactService from '../ContactService';
import type { Contact } from '../../types/database';

// Mock the Electron app object
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn().mockReturnValue('/tmp/test'),
  },
}));

describe('ContactService', () => {
  let dbService: DatabaseService;
  let contactService: ContactService;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const encryptionKeyPath = path.join(tmpDir, 'encryption.key');
  const TEST_USER_ID = crypto.randomUUID();

  beforeAll(async () => {
    // Initialize services with test paths
    dbService = new DatabaseService({ dbPath, keyPath: encryptionKeyPath });
    await dbService.initialize();

    // Create required tables
    await dbService.dbRun(`
      CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        company TEXT,
        job_title TEXT,
        notes TEXT,
        linkedin TEXT,
        twitter TEXT,
        website TEXT,
        description TEXT,
        user_id TEXT NOT NULL,
        org_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    await dbService.dbRun(`
      CREATE TABLE IF NOT EXISTS tags (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        color TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await dbService.dbRun(`
      CREATE TABLE IF NOT EXISTS entity_tags (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        tag_id TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tag_id) REFERENCES tags (id) ON DELETE CASCADE
      )
    `);

    contactService = new ContactService(dbService);
    await contactService.initialize();
  });

  afterAll(async () => {
    // Clean up
    if (dbService) {
      await dbService.shutdown();
    }

    // Remove test files
    try {
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(encryptionKeyPath)) fs.unlinkSync(encryptionKeyPath);
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (err) {
      console.error('Error cleaning up test files:', err);
    }
  });

  describe('Contact CRUD Operations', () => {
    let testContactId: string;

    test('should create a new contact successfully', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Test',
        email: 'john@test.com',
        phone: '123-456-7890',
        company: 'Test Co',
        job_title: 'Tester',
        linkedin: 'https://linkedin.com/in/johntest',
        notes: ['Test notes'],
        user_id: TEST_USER_ID
      };

      const result = await contactService.create(contactData);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      const savedContact = result.data as Contact;
      testContactId = savedContact.id;

      expect(savedContact.first_name).toBe(contactData.first_name);
      expect(savedContact.email).toBe(contactData.email);
      expect(savedContact.phone).toBe(contactData.phone);
      expect(savedContact.user_id).toBe(TEST_USER_ID);
    });

    test('should retrieve a specific contact by ID', async () => {
      const contact = await contactService.getById(testContactId);

      expect(contact).toBeDefined();
      expect(contact?.id).toBe(testContactId);
      expect(contact?.first_name).toBe('John');
      expect(contact?.user_id).toBe(TEST_USER_ID);
    });

    test('should update an existing contact successfully', async () => {
      const updates = {
        first_name: 'John Updated',
        email: 'john.updated@test.com',
        phone: '987-654-3210',
      };

      const result = await contactService.update(testContactId, updates);
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      const updatedContact = result.data as Contact;
      expect(updatedContact.id).toBe(testContactId);
      expect(updatedContact.first_name).toBe(updates.first_name);
      expect(updatedContact.email).toBe(updates.email);
      expect(updatedContact.user_id).toBe(TEST_USER_ID);
    });

    test('should delete a contact successfully', async () => {
      const result = await contactService.delete(testContactId);
      expect(result.success).toBe(true);

      const deletedContact = await contactService.getById(testContactId);
      expect(deletedContact).toBeNull();
    });
  });

  describe('Tag Operations', () => {
    let testContactId: string;

    beforeEach(async () => {
      const result = await contactService.create({
        first_name: 'Tag Test',
        email: 'tag@test.com',
        user_id: TEST_USER_ID
      });
      testContactId = (result.data as Contact).id;
    });

    test('should add a tag to a contact', async () => {
      const result = await contactService.addTag(testContactId, 'important');
      expect(result.success).toBe(true);

      const tags = await contactService.getContactTags(testContactId);
      expect(tags).toContain('important');
    });

    test('should remove a tag from a contact', async () => {
      // First add the tag
      await contactService.addTag(testContactId, 'temporary');
      
      // Then remove it
      const result = await contactService.removeTag(testContactId, 'temporary');
      expect(result.success).toBe(true);

      const tags = await contactService.getContactTags(testContactId);
      expect(tags).not.toContain('temporary');
    });

    test('should handle non-existent tag removal gracefully', async () => {
      const result = await contactService.removeTag(testContactId, 'nonexistent');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Search Operations', () => {
    beforeEach(async () => {
      // Create test contacts for search
      await contactService.create({
        first_name: 'John',
        last_name: 'Developer',
        email: 'john@dev.com',
        company: 'Tech Corp',
        user_id: TEST_USER_ID
      });
      await contactService.create({
        first_name: 'Jane',
        last_name: 'Designer',
        email: 'jane@design.com',
        company: 'Design Studio',
        user_id: TEST_USER_ID
      });
    });

    test('should search contacts by name', async () => {
      const results = await contactService.search('Developer');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].last_name).toBe('Developer');
      expect(results[0].user_id).toBe(TEST_USER_ID);
    });

    test('should search contacts by email', async () => {
      const results = await contactService.search('design.com');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].email).toContain('design.com');
      expect(results[0].user_id).toBe(TEST_USER_ID);
    });

    test('should search contacts by company', async () => {
      const results = await contactService.search('Tech Corp');
      expect(results.length).toBeGreaterThan(0);
      expect(results[0].company).toBe('Tech Corp');
      expect(results[0].user_id).toBe(TEST_USER_ID);
    });

    test('should return empty array for no matches', async () => {
      const results = await contactService.search('nonexistent');
      expect(results).toEqual([]);
    });
  });

  describe('Last Contacted Updates', () => {
    let testContactId: string;

    beforeEach(async () => {
      const result = await contactService.create({
        first_name: 'Contact Time Test',
        email: 'time@test.com',
        user_id: TEST_USER_ID
      });
      testContactId = (result.data as Contact).id;
    });

    test('should update last contacted timestamp', async () => {
      const now = new Date().toISOString();
      const result = await contactService.updateLastContacted(testContactId, now);
      expect(result.success).toBe(true);

      const contact = await contactService.getById(testContactId);
      expect(contact?.last_contacted).toBe(now);
    });

    test('should handle invalid contact ID gracefully', async () => {
      const result = await contactService.updateLastContacted('invalid-id');
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('Organization-Related Operations', () => {
    let orgId: string;
    
    beforeEach(async () => {
      // Create a test organization
      orgId = crypto.randomUUID();
      await dbService.dbRun(
        'INSERT INTO organizations (id, name) VALUES (?, ?)',
        [orgId, 'Test Org']
      );

      // Create some contacts in the organization
      await contactService.create({
        first_name: 'Org Member 1',
        email: 'member1@org.com',
        organization_id: orgId,
        user_id: TEST_USER_ID
      });
      await contactService.create({
        first_name: 'Org Member 2',
        email: 'member2@org.com',
        organization_id: orgId,
        user_id: TEST_USER_ID
      });
    });

    test('should get all contacts in an organization', async () => {
      const contacts = await contactService.getByOrg(orgId);
      expect(contacts.length).toBe(2);
      expect(contacts[0].organization_id).toBe(orgId);
      expect(contacts[1].organization_id).toBe(orgId);
      expect(contacts[0].user_id).toBe(TEST_USER_ID);
      expect(contacts[1].user_id).toBe(TEST_USER_ID);
    });

    test('should handle non-existent organization', async () => {
      const contacts = await contactService.getByOrg('nonexistent-org');
      expect(contacts).toEqual([]);
    });
  });

  describe('Error Handling', () => {
    test('should handle database connection errors', async () => {
      // Simulate database connection error
      jest.spyOn(dbService, 'dbGet').mockRejectedValueOnce(new Error('Database connection failed'));
      
      await expect(contactService.getById('any-id')).rejects.toThrow('Database connection failed');
    });

    test('should handle invalid contact data', async () => {
      const invalidData = {
        email: 'not-an-email',
        phone: 'not-a-phone'
      };

      const result = await contactService.create(invalidData);
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    test('should handle concurrent updates gracefully', async () => {
      const contactId = 'concurrent-test';
      
      // Create initial contact
      await contactService.create({
        id: contactId,
        first_name: 'Concurrent Test',
        user_id: TEST_USER_ID
      });

      // Simulate concurrent updates
      const update1 = contactService.update(contactId, { email: 'test1@example.com' });
      const update2 = contactService.update(contactId, { email: 'test2@example.com' });

      await Promise.all([update1, update2]);

      // Verify the contact was updated without errors
      const contact = await contactService.getById(contactId);
      expect(contact).toBeDefined();
      expect(contact?.email).toBeDefined();
      expect(contact?.user_id).toBe(TEST_USER_ID);
    });
  });
}); 