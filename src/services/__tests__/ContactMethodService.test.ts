/**
 * ContactMethodService Unit Tests
 * Tests contact method creation, updates, and deletion with transaction handling
 */

import { ContactMethodService } from '../contact/ContactMethodService';
import { ContactValidationService } from '../contact/ContactValidationService';
import { DatabaseService } from '../../types/services';
import { logger } from '../../utils/logger';

// Mock dependencies
jest.mock('../../utils/logger');
jest.mock('../contact/ContactValidationService');

// Mock database service
const mockDb: jest.Mocked<DatabaseService> = {
  dbRun: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  beginTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
} as any;

// Mock validation service
const mockValidationService = {
  validateContactMethod: jest.fn()
};

describe('ContactMethodService', () => {
  let contactMethodService: ContactMethodService;

  beforeEach(() => {
    jest.clearAllMocks();
    
    (ContactValidationService as jest.MockedClass<typeof ContactValidationService>)
      .mockImplementation(() => mockValidationService as any);

    contactMethodService = new ContactMethodService(mockDb);
  });

  describe('addContactMethod', () => {
    const contactId = 'contact-123';
    const validEmailMethod = {
      method_type: 'email',
      value: 'test@example.com',
      subtype: 'work',
      is_primary: true
    };

    beforeEach(() => {
      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: true,
        sanitizedData: validEmailMethod
      });
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });
    });

    it('should add contact method with transaction', async () => {
      const result = await contactMethodService.addContactMethod(contactId, validEmailMethod);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      
      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.commitTransaction).toHaveBeenCalled();
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_methods'),
        expect.arrayContaining([
          expect.any(String), // id
          contactId,
          'email',
          'work',
          'test@example.com',
          1, // is_primary
          expect.any(String), // metadata JSON
          expect.any(String), // created_at
          expect.any(String)  // updated_at
        ])
      );
    });

    it('should skip transaction when skipTransaction=true', async () => {
      const result = await contactMethodService.addContactMethod(
        contactId, 
        validEmailMethod, 
        true // skipTransaction
      );

      expect(result.success).toBe(true);
      expect(mockDb.beginTransaction).not.toHaveBeenCalled();
      expect(mockDb.commitTransaction).not.toHaveBeenCalled();
    });

    it('should unset other primary methods of same type', async () => {
      await contactMethodService.addContactMethod(contactId, validEmailMethod);

      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'UPDATE contact_methods SET is_primary = 0 WHERE contact_id = ? AND method_type = ?',
        [contactId, 'email']
      );
    });

    it('should handle validation errors', async () => {
      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: false,
        error: 'Invalid method type'
      });

      const result = await contactMethodService.addContactMethod(contactId, {
        method_type: 'invalid',
        value: 'test'
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid method type');
      expect(result.code).toBe(400);
      expect(mockDb.dbRun).not.toHaveBeenCalled();
    });

    it('should handle database errors and rollback transaction', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      const result = await contactMethodService.addContactMethod(contactId, validEmailMethod);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.rollbackTransaction).toHaveBeenCalled();
      expect(mockDb.commitTransaction).not.toHaveBeenCalled();
    });

    it('should not rollback when skipTransaction=true and error occurs', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Database error'));

      const result = await contactMethodService.addContactMethod(
        contactId, 
        validEmailMethod, 
        true
      );

      expect(result.success).toBe(false);
      expect(mockDb.beginTransaction).not.toHaveBeenCalled();
      expect(mockDb.rollbackTransaction).not.toHaveBeenCalled();
    });

    it('should handle different method types', async () => {
      const phoneMethod = {
        method_type: 'phone',
        value: '+1234567890',
        subtype: 'mobile',
        is_primary: false
      };

      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: true,
        sanitizedData: phoneMethod
      });

      const result = await contactMethodService.addContactMethod(contactId, phoneMethod);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_methods'),
        expect.arrayContaining([
          expect.any(String),
          contactId,
          'phone',
          'mobile',
          '+1234567890',
          0, // is_primary = false
          expect.any(String),
          expect.any(String),
          expect.any(String)
        ])
      );
    });

    it('should handle social media methods', async () => {
      const linkedInMethod = {
        method_type: 'social',
        value: 'https://linkedin.com/in/testuser',
        subtype: 'linkedin',
        is_primary: false
      };

      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: true,
        sanitizedData: linkedInMethod
      });

      const result = await contactMethodService.addContactMethod(contactId, linkedInMethod);

      expect(result.success).toBe(true);
    });

    it('should handle metadata in contact methods', async () => {
      const methodWithMetadata = {
        method_type: 'email',
        value: 'business@example.com',
        subtype: 'business',
        is_primary: false,
        metadata: { verified: true, source: 'manual' }
      };

      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: true,
        sanitizedData: methodWithMetadata
      });

      const result = await contactMethodService.addContactMethod(contactId, methodWithMetadata);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO contact_methods'),
        expect.arrayContaining([
          expect.any(String),
          contactId,
          'email',
          'business',
          'business@example.com',
          0,
          JSON.stringify({ verified: true, source: 'manual' }),
          expect.any(String),
          expect.any(String)
        ])
      );
    });
  });

  describe('getContactMethods', () => {
    const contactId = 'contact-123';

    it('should retrieve all contact methods for a contact', async () => {
      const mockMethods = [
        {
          id: 'method-1',
          contact_id: contactId,
          method_type: 'email',
          value: 'test@example.com',
          is_primary: 1
        },
        {
          id: 'method-2',
          contact_id: contactId,
          method_type: 'phone',
          value: '+1234567890',
          is_primary: 0
        }
      ];

      mockDb.dbAll.mockResolvedValue(mockMethods);

      const result = await contactMethodService.getContactMethods(contactId);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockMethods);
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('SELECT * FROM contact_methods WHERE contact_id = ?'),
        [contactId]
      );
    });

    it('should filter by method type', async () => {
      const mockEmails = [
        {
          id: 'method-1',
          contact_id: contactId,
          method_type: 'email',
          value: 'test@example.com',
          is_primary: 1
        }
      ];

      mockDb.dbAll.mockResolvedValue(mockEmails);

      const result = await contactMethodService.getContactMethods(contactId, 'email');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockEmails);
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining('WHERE contact_id = ? AND method_type = ?'),
        [contactId, 'email']
      );
    });

    it('should handle database errors', async () => {
      mockDb.dbAll.mockRejectedValue(new Error('Database error'));

      const result = await contactMethodService.getContactMethods(contactId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });
  });

  describe('updateContactMethod', () => {
    const methodId = 'method-123';
    const updates = {
      value: 'updated@example.com',
      is_primary: true
    };

    beforeEach(() => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });
    });

    it('should update contact method successfully', async () => {
      const result = await contactMethodService.updateContactMethod(methodId, updates);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contact_methods SET'),
        expect.arrayContaining([
          'updated@example.com',
          1,
          expect.any(String), // updated_at
          methodId
        ])
      );
    });

    it('should handle no changes (method not found)', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 0, lastInsertRowid: 0 });

      const result = await contactMethodService.updateContactMethod(methodId, updates);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact method not found');
    });

    it('should handle database errors', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Update failed'));

      const result = await contactMethodService.updateContactMethod(methodId, updates);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Update failed');
    });
  });

  describe('removeContactMethod', () => {
    const methodId = 'method-123';

    it('should remove contact method successfully', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 0 });

      const result = await contactMethodService.removeContactMethod(methodId);

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contact_methods WHERE id = ?',
        [methodId]
      );
    });

    it('should handle method not found', async () => {
      mockDb.dbRun.mockResolvedValue({ changes: 0, lastInsertRowid: 0 });

      const result = await contactMethodService.removeContactMethod(methodId);

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should handle database errors', async () => {
      mockDb.dbRun.mockRejectedValue(new Error('Delete failed'));

      const result = await contactMethodService.removeContactMethod(methodId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Delete failed');
    });
  });

  describe('Helper Methods', () => {
    const contactId = 'contact-123';

    it('should get emails for contact', async () => {
      const mockEmails = [
        { id: 'email-1', value: 'test1@example.com', is_primary: 1 },
        { id: 'email-2', value: 'test2@example.com', is_primary: 0 }
      ];

      mockDb.dbAll.mockResolvedValue(mockEmails);

      const emails = await contactMethodService.getEmails(contactId);

      expect(emails).toEqual(mockEmails);
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining("method_type = 'email'"),
        [contactId]
      );
    });

    it('should get phones for contact', async () => {
      const mockPhones = [
        { id: 'phone-1', value: '+1234567890', is_primary: 1 }
      ];

      mockDb.dbAll.mockResolvedValue(mockPhones);

      const phones = await contactMethodService.getPhones(contactId);

      expect(phones).toEqual(mockPhones);
      expect(mockDb.dbAll).toHaveBeenCalledWith(
        expect.stringContaining("method_type = 'phone'"),
        [contactId]
      );
    });
  });

  describe('Validation Integration', () => {
    const contactId = 'contact-123';

    it('should validate method types', async () => {
      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: false,
        error: 'Invalid method type'
      });

      const result = await contactMethodService.addContactMethod(contactId, {
        method_type: 'invalid_type',
        value: 'test'
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe(400);
    });

    it('should validate required fields', async () => {
      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: false,
        error: 'Method value is required'
      });

      const result = await contactMethodService.addContactMethod(contactId, {
        method_type: 'email',
        value: ''
      });

      expect(result.success).toBe(false);
    });

    it('should sanitize method data', async () => {
      const inputMethod = {
        method_type: 'email',
        value: '  test@example.com  ',
        is_primary: 'true'
      };

      const sanitizedMethod = {
        method_type: 'email',
        value: 'test@example.com',
        is_primary: true,
        subtype: 'work',
        metadata: {}
      };

      mockValidationService.validateContactMethod.mockReturnValue({
        isValid: true,
        sanitizedData: sanitizedMethod
      });

      mockDb.dbRun.mockResolvedValue({ changes: 1, lastInsertRowid: 1 });

      const result = await contactMethodService.addContactMethod(contactId, inputMethod);

      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.any(String),
        expect.arrayContaining([
          expect.any(String),
          contactId,
          'email',
          'work',
          'test@example.com', // trimmed
          1, // converted to number
          expect.any(String),
          expect.any(String),
          expect.any(String)
        ])
      );
    });
  });
});