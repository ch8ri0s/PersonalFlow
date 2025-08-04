/**
 * Comprehensive ContactService Unit Tests
 * Tests contact creation, deletion, updates, and all CRUD operations
 */

import { ContactService } from '../ContactService';
import { ContactMethodService } from '../contact/ContactMethodService';
import { ContactValidationService } from '../contact/ContactValidationService';
import { ContactTagService } from '../contact/ContactTagService';
import { DatabaseService } from '../../types/services';
import { logger } from '../../utils/logger';

// Mock dependencies
jest.mock('../../utils/logger');
jest.mock('../contact/ContactMethodService');
jest.mock('../contact/ContactValidationService');
jest.mock('../contact/ContactTagService');

// Mock database service
const mockDb: jest.Mocked<DatabaseService> = {
  dbRun: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  beginTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
  dbPath: '/test/db/path',
  isInitialized: true,
  initialize: jest.fn(),
  close: jest.fn(),
  prepare: jest.fn(),
  exec: jest.fn(),
  backup: jest.fn(),
  restore: jest.fn(),
  vacuum: jest.fn(),
  analyze: jest.fn(),
  getInfo: jest.fn(),
  checkIntegrity: jest.fn(),
  enableWAL: jest.fn(),
  disableWAL: jest.fn(),
  checkpoint: jest.fn(),
  getDatabaseSize: jest.fn(),
  getTableInfo: jest.fn(),
  getIndexInfo: jest.fn(),
  optimizeDatabase: jest.fn(),
  resetDatabase: jest.fn(),
  exportDatabase: jest.fn(),
  importDatabase: jest.fn(),
  encryptDatabase: jest.fn(),
  decryptDatabase: jest.fn(),
  validateSchema: jest.fn(),
  runMigrations: jest.fn(),
  createBackup: jest.fn(),
  restoreBackup: jest.fn(),
  getBackupHistory: jest.fn(),
  cleanupOldBackups: jest.fn()
};

// Mock contact method service
const mockMethodService = {
  addContactMethod: jest.fn(),
  getContactMethods: jest.fn(),
  updateContactMethod: jest.fn(),
  removeContactMethod: jest.fn(),
  getEmails: jest.fn(),
  getPhones: jest.fn()
};

// Mock validation service
const mockValidationService = {
  validateContactForCreation: jest.fn(),
  validateContactForUpdate: jest.fn(),
  validateContactMethod: jest.fn()
};

// Mock tag service
const mockTagService = {
  updateTags: jest.fn()
};

describe('ContactService', () => {
  let contactService: ContactService;
  let now: number;

  beforeEach(() => {
    jest.clearAllMocks();
    now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now);
    
    // Setup mocks
    (ContactMethodService as jest.MockedClass<typeof ContactMethodService>).mockImplementation(() => mockMethodService as any);
    (ContactValidationService as jest.MockedClass<typeof ContactValidationService>).mockImplementation(() => mockValidationService as any);
    (ContactTagService as jest.MockedClass<typeof ContactTagService>).mockImplementation(() => mockTagService as any);

    // Create service instance
    contactService = new ContactService(mockDb);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Contact Creation', () => {
    const validContactData = {
      first_name: 'John',
      last_name: 'Doe',
      display_name: 'John Doe',
      email: 'john.doe@example.com',
      phone: '+1234567890',
      notes: 'Test contact',
      company: 'Test Company',
      job_title: 'Test Role',
      linkedin_url: 'https://linkedin.com/in/johndoe',
      website: 'https://johndoe.com'
    };

    beforeEach(() => {
      // Mock successful validation
      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: validContactData
      });

      // Mock successful database operations
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });
      mockMethodService.addContactMethod.mockResolvedValue({ success: true, data: 'method-id' });
      mockTagService.updateTags.mockResolvedValue({ success: true });
    });

    it('should create a contact with basic information', async () => {
      const basicData = {
        first_name: 'Jane',
        last_name: 'Smith'
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: basicData
      });

      const result = await contactService.create(basicData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.arrayContaining([
          expect.any(String), // UUID
          'Jane',
          'Smith',
          'Jane Smith', // display_name
          null, // notes
          now,
          now
        ])
      );
    });

    it('should create a contact with all fields and contact methods', async () => {
      const result = await contactService.create(validContactData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Verify core contact creation
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contacts'),
        expect.any(Array)
      );

      // Verify contact methods were added
      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'email',
          value: 'john.doe@example.com',
          subtype: 'work',
          is_primary: true
        },
        true // skipTransaction
      );

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'phone',
          value: '+1234567890',
          subtype: 'work',
          is_primary: true
        },
        true
      );

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'social',
          value: 'https://linkedin.com/in/johndoe',
          subtype: 'linkedin',
          is_primary: false
        },
        true
      );

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'website',
          value: 'https://johndoe.com',
          subtype: 'company',
          is_primary: false
        },
        true
      );
    });

    it('should handle frontend email/phone array format', async () => {
      const frontendData = {
        first_name: 'Alice',
        last_name: 'Johnson',
        emails: [
          { value: 'alice@example.com', isPrimary: true, label: 'work' },
          { value: 'alice.personal@gmail.com', isPrimary: false, label: 'personal' }
        ],
        phones: [
          { value: '+1987654321', isPrimary: true, label: 'mobile' }
        ]
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: frontendData
      });

      const result = await contactService.create(frontendData);

      expect(result.success).toBe(true);

      // Verify emails were processed
      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'email',
          value: 'alice@example.com',
          subtype: 'work',
          is_primary: true
        },
        true
      );

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'email',
          value: 'alice.personal@gmail.com',
          subtype: 'personal',
          is_primary: false
        },
        true
      );

      // Verify phone was processed
      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        expect.any(String),
        {
          method_type: 'phone',
          value: '+1987654321',
          subtype: 'mobile',
          is_primary: true
        },
        true
      );
    });

    it('should avoid duplicate contact methods', async () => {
      const dataWithDuplicates = {
        first_name: 'Bob',
        last_name: 'Wilson',
        email: 'bob@example.com',
        emails: [
          { value: 'bob@example.com', isPrimary: true }
        ]
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: dataWithDuplicates
      });

      const result = await contactService.create(dataWithDuplicates);

      expect(result.success).toBe(true);

      // Should only add email once (from emails array, not duplicate from email field)
      const emailCalls = (mockMethodService.addContactMethod as jest.Mock).mock.calls
        .filter(call => call[1].method_type === 'email');
      
      expect(emailCalls).toHaveLength(1);
      expect(emailCalls[0][1].value).toBe('bob@example.com');
    });

    it('should handle validation errors', async () => {
      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: false,
        errors: ['First name is required', 'Last name is required']
      });

      const result = await contactService.create({});

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name is required');
      expect(mockDb.dbRun).not.toHaveBeenCalled();
    });

    it('should handle database errors during creation', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      const result = await contactService.create(validContactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });

    it('should handle contact method failures gracefully', async () => {
      mockMethodService.addContactMethod.mockResolvedValue({ 
        success: false, 
        error: 'Method service error' 
      });

      const result = await contactService.create(validContactData);

      // Contact creation should still succeed even if contact methods fail
      expect(result.success).toBe(true);
      expect(logger.warn).toHaveBeenCalledWith(
        'Failed to add primary email method',
        expect.any(Object)
      );
    });
  });

  describe('Contact Deletion', () => {
    const contactId = 'contact-123';

    it('should delete a contact successfully', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });

      const result = await contactService.delete(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        [contactId]
      );
    });

    it('should return false when contact does not exist', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 0, lastInsertRowid: 0 });

      const result = await contactService.delete(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should handle database errors during deletion', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database constraint violation'));

      const result = await contactService.delete(contactId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database constraint violation');
    });

    it('should handle invalid contact ID', async () => {
      const result = await contactService.delete('');

      expect(result.success).toBe(false);
      expect(mockDb.dbRun).not.toHaveBeenCalled();
    });
  });

  describe('Contact Updates', () => {
    const contactId = 'contact-123';
    const updateData = {
      first_name: 'Updated',
      last_name: 'Name',
      email: 'updated@example.com'
    };

    beforeEach(() => {
      mockValidationService.validateContactForUpdate.mockReturnValue({
        isValid: true,
        sanitizedValue: updateData
      });
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });
      mockMethodService.getEmails.mockResolvedValue([]);
      mockMethodService.addContactMethod.mockResolvedValue({ success: true, data: 'method-id' });
    });

    it('should update contact basic fields', async () => {
      const result = await contactService.update(contactId, updateData);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contacts SET'),
        expect.arrayContaining(['Updated', 'Name', now, contactId])
      );
    });

    it('should handle email updates', async () => {
      const existingEmails = [{ id: 'email-1', value: 'old@example.com' }];
      mockMethodService.getEmails.mockResolvedValue(existingEmails);
      mockMethodService.updateContactMethod.mockResolvedValue({ success: true });

      await contactService.update(contactId, updateData);

      expect(mockMethodService.updateContactMethod).toHaveBeenCalledWith(
        'email-1',
        { value: 'updated@example.com' }
      );
    });

    it('should add new email if none exists', async () => {
      mockMethodService.getEmails.mockResolvedValue([]);

      await contactService.update(contactId, updateData);

      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(
        contactId,
        {
          method_type: 'email',
          value: 'updated@example.com',
          is_primary: true
        },
        true
      );
    });

    it('should handle validation errors during update', async () => {
      mockValidationService.validateContactForUpdate.mockReturnValue({
        isValid: false,
        errors: ['Invalid email format']
      });

      const result = await contactService.update(contactId, { email: 'invalid-email' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
    });
  });

  describe('Transaction Handling', () => {
    it('should use transactions for contact creation', async () => {
      const contactData = {
        first_name: 'Trans',
        last_name: 'Action'
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: contactData
      });

      await contactService.create(contactData);

      // Verify transaction methods are called
      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.commitTransaction).toHaveBeenCalled();
    });

    it('should rollback transaction on error', async () => {
      const contactData = {
        first_name: 'Error',
        last_name: 'Test'
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: contactData
      });

      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      await contactService.create(contactData);

      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.rollbackTransaction).toHaveBeenCalled();
      expect(mockDb.commitTransaction).not.toHaveBeenCalled();
    });
  });

  describe('Error Handling', () => {
    it('should handle service initialization errors', async () => {
      const uninitializedService = new ContactService(mockDb);
      uninitializedService['initialized'] = false;

      const result = await uninitializedService.create({ first_name: 'Test', last_name: 'User' });

      expect(result.success).toBe(false);
    });

    it('should sanitize error messages for logging', async () => {
      const sensitiveData = {
        first_name: 'Sensitive',
        last_name: 'Data',
        email: 'sensitive@example.com'
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: sensitiveData
      });

      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      await contactService.create(sensitiveData);

      // Verify that sensitive data is not logged directly
      expect(logger.error).toHaveBeenCalled();
      const logCall = (logger.error as jest.Mock).mock.calls[0];
      expect(logCall[1]).not.toContain('sensitive@example.com');
    });
  });

  describe('Legacy API Compatibility', () => {
    it('should support legacy createContact method', async () => {
      const contactData = {
        first_name: 'Legacy',
        last_name: 'Contact'
      };

      mockValidationService.validateContactForCreation.mockReturnValue({
        isValid: true,
        sanitizedValue: contactData
      });

      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });

      const result = await contactService.createContact(contactData);

      expect(result).toBeDefined();
      expect(result?.first_name).toBe('Legacy');
    });

    it('should support legacy deleteContact method', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });

      const result = await contactService.deleteContact('contact-123');

      expect(result).toBe(true);
    });
  });
});