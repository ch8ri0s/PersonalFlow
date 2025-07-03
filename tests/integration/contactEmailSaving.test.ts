import { jest, describe, beforeAll, beforeEach, afterEach, it, expect } from '@jest/globals';
import { TestDatabaseService } from '../utils/TestDatabaseService';
import ContactService from '../../src/services/ContactService';
import { Contact } from '../../src/types/database';

describe('Contact Email Saving Integration Tests', () => {
  let db: TestDatabaseService;
  let contactService: ContactService;

  beforeAll(async () => {
    db = new TestDatabaseService();
    await db.initialize();
    contactService = new ContactService(db);
    await contactService.initialize();
  });

  beforeEach(async () => {
    await db.clearAllTables();
  });

  afterEach(async () => {
    jest.clearAllMocks();
  });

  describe('Email Saving in Contact Creation', () => {
    it('should save email when creating a contact with single email', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com'
      };

      // Create contact
      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      expect(createResult.data).toBeTruthy();

      const contactId = createResult.data!.id;

      // Verify email was saved in contact_methods table
      const methodsResult = await contactService.getContactMethods(contactId, 'email');
      expect(methodsResult.success).toBe(true);
      expect(methodsResult.data).toHaveLength(1);
      expect(methodsResult.data![0].value).toBe('john.doe@example.com');
      expect(methodsResult.data![0].is_primary).toBe(true);
      expect(methodsResult.data![0].method_type).toBe('email');

      // Verify contact retrieval shows email
      const retrievedContact = await contactService.getById(contactId);
      expect(retrievedContact).toBeTruthy();
      expect(retrievedContact!.email).toBe('john.doe@example.com');
      expect(retrievedContact!.emails).toHaveLength(1);
      expect(retrievedContact!.emails[0].email).toBe('john.doe@example.com');
    });

    it('should save multiple emails using addContactMethod', async () => {
      const contactData = {
        first_name: 'Jane',
        last_name: 'Smith'
      };

      // Create contact without email
      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Add multiple emails
      const emails = [
        'jane.work@company.com',
        'jane.personal@gmail.com',
        'jane.backup@yahoo.com'
      ];

      for (let i = 0; i < emails.length; i++) {
        const addResult = await contactService.addContactMethod(contactId, {
          method_type: 'email',
          subtype: i === 0 ? 'work' : i === 1 ? 'personal' : 'backup',
          value: emails[i],
          is_primary: i === 0
        });
        expect(addResult.success).toBe(true);
      }

      // Verify all emails were saved
      const methodsResult = await contactService.getContactMethods(contactId, 'email');
      expect(methodsResult.success).toBe(true);
      expect(methodsResult.data).toHaveLength(3);

      const savedEmails = methodsResult.data!.map(method => method.value).sort();
      expect(savedEmails).toEqual(emails.sort());

      // Verify primary email
      const primaryEmail = methodsResult.data!.find(method => method.is_primary);
      expect(primaryEmail).toBeTruthy();
      expect(primaryEmail!.value).toBe('jane.work@company.com');

      // Verify contact retrieval shows emails
      const retrievedContact = await contactService.getById(contactId);
      expect(retrievedContact).toBeTruthy();
      expect(retrievedContact!.email).toBe('jane.work@company.com'); // Primary email
      expect(retrievedContact!.emails).toHaveLength(3);
    });
  });

  describe('Email Updating', () => {
    it('should update email when updating contact with new email', async () => {
      // Create contact with initial email
      const createResult = await contactService.create({
        first_name: 'Bob',
        last_name: 'Johnson',
        email: 'bob.old@example.com'
      });
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Update contact with new email
      const updateResult = await contactService.update(contactId, {
        email: 'bob.new@example.com'
      });
      expect(updateResult.success).toBe(true);

      // Verify old email was replaced
      const methodsResult = await contactService.getContactMethods(contactId, 'email');
      expect(methodsResult.success).toBe(true);
      expect(methodsResult.data).toHaveLength(1);
      expect(methodsResult.data![0].value).toBe('bob.new@example.com');
      expect(methodsResult.data![0].is_primary).toBe(true);

      // Verify contact retrieval shows new email
      const retrievedContact = await contactService.getById(contactId);
      expect(retrievedContact).toBeTruthy();
      expect(retrievedContact!.email).toBe('bob.new@example.com');
    });

    it('should remove email when updating contact with empty email', async () => {
      // Create contact with email
      const createResult = await contactService.create({
        first_name: 'Alice',
        last_name: 'Brown',
        email: 'alice@example.com'
      });
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Update contact with empty email
      const updateResult = await contactService.update(contactId, {
        email: ''
      });
      expect(updateResult.success).toBe(true);

      // Verify email was removed
      const methodsResult = await contactService.getContactMethods(contactId, 'email');
      expect(methodsResult.success).toBe(true);
      expect(methodsResult.data).toHaveLength(0);

      // Verify contact retrieval shows no email
      const retrievedContact = await contactService.getById(contactId);
      expect(retrievedContact).toBeTruthy();
      expect(retrievedContact!.email).toBeUndefined();
    });
  });

  describe('Email Validation', () => {
    it('should reject invalid email addresses', async () => {
      const contactData = {
        first_name: 'Test',
        last_name: 'User'
      };

      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Try to add invalid email
      const addResult = await contactService.addContactMethod(contactId, {
        method_type: 'email',
        value: 'invalid-email-format',
        is_primary: true
      });

      expect(addResult.success).toBe(false);
      expect(addResult.error).toContain('email');
    });

    it('should prevent duplicate emails', async () => {
      // Create first contact with email
      const firstContactResult = await contactService.create({
        first_name: 'First',
        last_name: 'User',
        email: 'shared@example.com'
      });
      expect(firstContactResult.success).toBe(true);

      // Try to create second contact with same email
      const secondContactResult = await contactService.create({
        first_name: 'Second',
        last_name: 'User',
        email: 'shared@example.com'
      });

      expect(secondContactResult.success).toBe(false);
      expect(secondContactResult.error).toContain('Email already exists');
    });
  });

  describe('Email Display in Contact Details', () => {
    it('should display primary email in contact summary', async () => {
      const contactData = {
        first_name: 'Display',
        last_name: 'Test',
        email: 'display@example.com'
      };

      const createResult = await contactService.create(contactData);
      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.id;

      // Add secondary email
      await contactService.addContactMethod(contactId, {
        method_type: 'email',
        subtype: 'personal',
        value: 'display.personal@gmail.com',
        is_primary: false
      });

      // Retrieve contact and check email display
      const retrievedContact = await contactService.getById(contactId);
      expect(retrievedContact).toBeTruthy();
      
      // Primary email should be in the main email field
      expect(retrievedContact!.email).toBe('display@example.com');
      
      // Both emails should be in the emails array
      expect(retrievedContact!.emails).toHaveLength(2);
      const emailValues = retrievedContact!.emails.map(e => e.email).sort();
      expect(emailValues).toEqual(['display.personal@gmail.com', 'display@example.com']);
      
      // Primary email should be marked correctly
      const primaryEmail = retrievedContact!.emails.find(e => e.is_primary);
      expect(primaryEmail).toBeTruthy();
      expect(primaryEmail!.email).toBe('display@example.com');
    });
  });
});