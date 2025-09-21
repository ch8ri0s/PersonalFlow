/**
 * Unit tests for ContactOperationsService
 *
 * Tests bulk operations, specialized updates, and legacy compatibility methods
 * of the decomposed ContactService architecture
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { ContactOperationsService } from '../../../../src/services/contact/ContactOperationsService';
import { ContactValidationService } from '../../../../src/services/contact/ContactValidationService';
import { DatabaseService } from '../../../../src/types/services';
import { ContactServiceTestHelper } from '../../../helpers/ContactServiceTestHelper';

// Mock the ContactValidationService
vi.mock('../../../../src/services/contact/ContactValidationService');

describe('ContactOperationsService', () => {
  let service: ContactOperationsService;
  let mockDb: DatabaseService;
  let mockValidationService: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = ContactServiceTestHelper.createMockDatabase();

    // Setup mock validation service
    mockValidationService = {
      validateCoreContactData: vi.fn()
    };
    (ContactValidationService as any).mockImplementation(() => mockValidationService);

    service = new ContactOperationsService(mockDb);
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      // Act
      await service.initialize();

      // Assert - Should not throw and should be idempotent
      await service.ensureInitialized();
    });

    it('should initialize only once', async () => {
      // Act
      await service.initialize();
      await service.initialize(); // Second call should be no-op

      // Assert - Service should still be functional
      expect(service).toBeDefined();
    });
  });

  describe('bulkUpdate', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should handle empty updates array', async () => {
      // Act
      const result = await service.bulkUpdate([]);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('No updates provided');
      expect(mockDb.beginTransaction).not.toHaveBeenCalled();
    });

    it('should handle null updates parameter', async () => {
      // Act
      const result = await service.bulkUpdate(null as any);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('No updates provided');
    });

    it('should perform bulk updates within transaction', async () => {
      // Arrange
      const updates = [
        { id: '1', first_name: 'John', notes: 'Updated notes 1' },
        { id: '2', last_name: 'Smith', notes: 'Updated notes 2' }
      ];

      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.commitTransaction).toHaveBeenCalled();
      expect(mockDb.dbRun).toHaveBeenCalledTimes(2);
    });

    it('should build dynamic UPDATE queries based on provided fields', async () => {
      // Arrange
      const updates = [
        { id: '1', first_name: 'John', notes: 'New notes' }
      ];

      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      await service.bulkUpdate(updates);

      // Assert
      const dbRunCall = (mockDb.dbRun as Mock).mock.calls[0];
      const query = dbRunCall[0];
      const params = dbRunCall[1];

      expect(query).toContain('UPDATE contacts SET');
      expect(query).toContain('first_name = ?');
      expect(query).toContain('notes = ?');
      expect(query).toContain('updated_at = datetime(\'now\')');
      expect(query).toContain('WHERE id = ?');
      expect(params).toEqual(['John', 'New notes', '1']);
    });

    it('should skip updates with missing contact ID', async () => {
      // Arrange
      const updates = [
        { first_name: 'John' }, // Missing ID
        { id: '2', last_name: 'Smith' }
      ];

      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(result.success).toBe(false); // Should fail because of missing ID
      expect(result.error).toContain('1 updates failed');
      expect(result.error).toContain('Missing contact ID');
    });

    it('should skip updates with no valid fields', async () => {
      // Arrange
      const updates = [
        { id: '1', invalid_field: 'value' }, // No valid updatable fields
        { id: '2', first_name: 'Valid' }
      ];

      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(result.success).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledTimes(1); // Only update with valid fields
    });

    it('should handle partial failures and rollback transaction', async () => {
      // Arrange
      const updates = [
        { id: '1', first_name: 'John' },
        { id: '2', first_name: 'Jane' }
      ];

      (mockDb.dbRun as Mock)
        .mockResolvedValueOnce({ changes: 1 }) // First update succeeds
        .mockRejectedValueOnce(new Error('Database constraint violation')); // Second fails

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('1 updates failed');
      expect(mockDb.beginTransaction).toHaveBeenCalled();
      expect(mockDb.rollbackTransaction).toHaveBeenCalled();
      expect(mockDb.commitTransaction).not.toHaveBeenCalled();
    });

    it('should handle database transaction errors', async () => {
      // Arrange
      const updates = [{ id: '1', first_name: 'John' }];
      const error = new Error('Transaction begin failed');
      (mockDb.beginTransaction as Mock).mockRejectedValue(error);

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Transaction begin failed'); // fromError returns error message directly
    });

    it('should limit error messages in response', async () => {
      // Arrange
      // Create updates with valid fields to avoid being skipped
      const updates = Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, first_name: `Name${i}` }));
      (mockDb.dbRun as Mock).mockRejectedValue(new Error('Update failed'));

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('10 updates failed');
      // Should only show first 3 failures in detail
      const errorParts = result.error?.split('Failed to update contact');
      expect(errorParts?.length).toBeLessThanOrEqual(4); // "X updates failed" + max 3 detailed errors
    });
  });

  describe('updateLastContacted', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should update last contacted date for existing contact', async () => {
      // Arrange
      const contactId = '123';
      const date = '2024-01-01T10:00:00Z';

      (mockDb.dbGet as Mock).mockResolvedValue({ id: contactId }); // Contact exists
      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.updateLastContacted(contactId, date);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDb.dbGet).toHaveBeenCalledWith(
        'SELECT id FROM contacts WHERE id = ?',
        [contactId]
      );
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE contacts SET last_contacted_at = ?'),
        expect.arrayContaining([date])
      );
    });

    it('should use current date when no date provided', async () => {
      // Arrange
      const contactId = '123';
      const currentDate = new Date().toISOString();

      (mockDb.dbGet as Mock).mockResolvedValue({ id: contactId });
      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Mock Date.now for consistent testing
      vi.spyOn(global, 'Date').mockImplementation(() => ({
        toISOString: () => currentDate
      } as any));

      // Act
      const result = await service.updateLastContacted(contactId);

      // Assert
      expect(result.success).toBe(true);
      const dbRunCall = (mockDb.dbRun as Mock).mock.calls[0];
      expect(dbRunCall[1][0]).toBe(currentDate); // Should use current date
    });

    it('should handle contact not found', async () => {
      // Arrange
      const contactId = '999';
      (mockDb.dbGet as Mock).mockResolvedValue(null); // Contact not found

      // Act
      const result = await service.updateLastContacted(contactId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact not found');
      expect(mockDb.dbRun).not.toHaveBeenCalled();
    });

    it('should handle database errors', async () => {
      // Arrange
      const contactId = '123';
      const error = new Error('Database update failed');

      (mockDb.dbGet as Mock).mockResolvedValue({ id: contactId });
      (mockDb.dbRun as Mock).mockRejectedValue(error);

      // Act
      const result = await service.updateLastContacted(contactId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Database update failed'); // fromError returns error message directly
    });
  });

  describe('extractContactMethods', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should extract email from legacy single field', () => {
      // Arrange
      const data = { email: 'john@example.com' };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      expect(methods).toHaveLength(1);
      expect(methods[0]).toEqual({
        method_type: 'email',
        subtype: 'work',
        value: 'john@example.com',
        is_primary: true
      });
    });

    it('should extract emails from modern array format', () => {
      // Arrange
      const data = {
        emails: [
          { value: 'primary@example.com', isPrimary: true, label: 'work' },
          { value: 'secondary@example.com', isPrimary: false, label: 'personal' }
        ]
      };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      expect(methods).toHaveLength(2);
      expect(methods[0]).toEqual({
        method_type: 'email',
        subtype: 'work',
        value: 'primary@example.com',
        is_primary: true
      });
      expect(methods[1]).toEqual({
        method_type: 'email',
        subtype: 'personal',
        value: 'secondary@example.com',
        is_primary: false
      });
    });

    it('should extract phone from legacy single field with normalization', () => {
      // Arrange
      const data = { phone: '+41 44 123 45 67' };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      expect(methods).toHaveLength(1);
      expect(methods[0].method_type).toBe('phone');
      expect(methods[0].subtype).toBe('work');
      expect(methods[0].is_primary).toBe(true);
      // Note: Phone normalization depends on formatPhoneToE164 utility
    });

    it('should extract phones from modern array format', () => {
      // Arrange
      const data = {
        phones: [
          { value: '+1234567890', isPrimary: true, label: 'mobile' },
          { value: '+0987654321', isPrimary: false, label: 'work' }
        ]
      };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      expect(methods).toHaveLength(2);
      expect(methods[0].method_type).toBe('phone');
      expect(methods[0].subtype).toBe('mobile');
      expect(methods[1].subtype).toBe('work');
    });

    it('should extract social media URLs', () => {
      // Arrange
      const data = {
        linkedin_url: 'https://linkedin.com/in/johndoe',
        twitter_url: 'https://twitter.com/johndoe',
        website: 'https://johndoe.com'
      };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      expect(methods).toHaveLength(3);

      const linkedin = methods.find(m => m.subtype === 'linkedin');
      expect(linkedin?.method_type).toBe('social');
      expect(linkedin?.value).toBe('https://linkedin.com/in/johndoe');
      expect(linkedin?.is_primary).toBe(false);

      const twitter = methods.find(m => m.subtype === 'twitter');
      expect(twitter?.method_type).toBe('social');
      expect(twitter?.value).toBe('https://twitter.com/johndoe');

      const website = methods.find(m => m.subtype === 'website');
      expect(website?.method_type).toBe('social');
      expect(website?.value).toBe('https://johndoe.com');
    });

    it('should infer default country from email TLD', () => {
      // Arrange
      const data = {
        email: 'john@company.ch',
        phone: '044 123 45 67' // Swiss format without country code
      };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      const phoneMethod = methods.find(m => m.method_type === 'phone');
      expect(phoneMethod).toBeDefined();
      // Should use CH as default country for phone normalization
    });

    it('should handle mixed legacy and modern format', () => {
      // Arrange
      const data = {
        email: 'primary@example.com', // Legacy single field
        phones: [ // Modern array
          { value: '+1234567890', isPrimary: true, label: 'mobile' }
        ],
        linkedin_url: 'https://linkedin.com/in/test'
      };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      expect(methods).toHaveLength(3);
      expect(methods.find(m => m.method_type === 'email')?.value).toBe('primary@example.com');
      expect(methods.find(m => m.method_type === 'phone')?.value).toBe('+1234567890');
      expect(methods.find(m => m.subtype === 'linkedin')?.value).toBe('https://linkedin.com/in/test');
    });

    it('should handle empty and invalid values gracefully', () => {
      // Arrange
      const data = {
        email: '', // Empty value
        emails: [
          { value: null }, // Null value
          { value: 'valid@example.com', isPrimary: true }
        ],
        phones: [
          { value: '' }, // Empty value
          { value: '+1234567890' }
        ]
      };

      // Act
      const methods = service.extractContactMethods(data);

      // Assert
      // Should only extract valid values
      expect(methods).toHaveLength(2); // One valid email, one valid phone
      expect(methods.find(m => m.method_type === 'email')?.value).toBe('valid@example.com');
      expect(methods.find(m => m.method_type === 'phone')?.value).toBe('+1234567890');
    });
  });

  describe('validateContact', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate to validation service for valid data', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      mockValidationService.validateCoreContactData.mockResolvedValue({
        isValid: true
      });

      // Act
      const result = await service.validateContact(contactData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockValidationService.validateCoreContactData).toHaveBeenCalledWith(contactData);
    });

    it('should handle validation failures', async () => {
      // Arrange
      const contactData = { first_name: 'John' }; // Missing last_name
      mockValidationService.validateCoreContactData.mockResolvedValue({
        isValid: false,
        error: 'Last name is required'
      });

      // Act
      const result = await service.validateContact(contactData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Last name is required');
    });

    it('should handle validation service errors', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const error = new Error('Validation service failed');
      mockValidationService.validateCoreContactData.mockRejectedValue(error);

      // Act
      const result = await service.validateContact(contactData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Validation service failed'); // fromError returns error message directly
    });
  });

  describe('legacy wrapper methods', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should wrap createContact method', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedContact = { id: '123', ...contactData };
      const mockCreateFn = vi.fn().mockResolvedValue({
        success: true,
        data: expectedContact
      });

      // Act
      const result = await service.createContact(contactData, mockCreateFn);

      // Assert
      expect(mockCreateFn).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(expectedContact);
    });

    it('should wrap createContact method with failure', async () => {
      // Arrange
      const contactData = { first_name: 'John' };
      const mockCreateFn = vi.fn().mockResolvedValue({
        success: false,
        error: 'Creation failed'
      });

      // Act
      const result = await service.createContact(contactData, mockCreateFn);

      // Assert
      expect(result).toBeNull();
    });

    it('should wrap deleteContact method', async () => {
      // Arrange
      const contactId = '123';
      const mockDeleteFn = vi.fn().mockResolvedValue({
        success: true,
        data: true
      });

      // Act
      const result = await service.deleteContact(contactId, mockDeleteFn);

      // Assert
      expect(mockDeleteFn).toHaveBeenCalledWith(contactId);
      expect(result).toBe(true);
    });

    it('should wrap deleteContact method with failure', async () => {
      // Arrange
      const contactId = '123';
      const mockDeleteFn = vi.fn().mockResolvedValue({
        success: false,
        error: 'Delete failed'
      });

      // Act
      const result = await service.deleteContact(contactId, mockDeleteFn);

      // Assert
      expect(result).toBe(false);
    });

    it('should wrap getContactById method', async () => {
      // Arrange
      const contactId = '123';
      const expectedContact = { id: '123', first_name: 'John', last_name: 'Doe' };
      const mockGetByIdFn = vi.fn().mockResolvedValue({
        success: true,
        data: expectedContact
      });

      // Act
      const result = await service.getContactById(contactId, mockGetByIdFn);

      // Assert
      expect(mockGetByIdFn).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedContact);
    });

    it('should wrap getContactById method with null result', async () => {
      // Arrange
      const contactId = '999';
      const mockGetByIdFn = vi.fn().mockResolvedValue({
        success: true,
        data: null
      });

      // Act
      const result = await service.getContactById(contactId, mockGetByIdFn);

      // Assert
      expect(result).toBeNull();
    });

    it('should wrap updateContact method', async () => {
      // Arrange
      const contactId = '123';
      const updateData = { notes: 'Updated notes' };
      const expectedContact = { id: '123', first_name: 'John', notes: 'Updated notes' };
      const mockUpdateFn = vi.fn().mockResolvedValue({
        success: true,
        data: expectedContact
      });

      // Act
      const result = await service.updateContact(contactId, updateData, mockUpdateFn);

      // Assert
      expect(mockUpdateFn).toHaveBeenCalledWith(contactId, updateData);
      expect(result).toEqual(expectedContact);
    });

    it('should wrap getContacts method with success', async () => {
      // Arrange
      const filters = { limit: 10 };
      const contacts = [{ id: '1', first_name: 'John', last_name: 'Doe' }];
      const mockGetAllFn = vi.fn().mockResolvedValue({
        success: true,
        data: contacts
      });

      // Act
      const result = await service.getContacts(filters, mockGetAllFn);

      // Assert
      expect(mockGetAllFn).toHaveBeenCalledWith(filters);
      expect(result.success).toBe(true);
      expect(result.data?.success).toBe(true);
      expect(result.data?.contacts).toEqual(contacts);
    });

    it('should wrap getContacts method with failure', async () => {
      // Arrange
      const filters = { limit: 10 };
      const mockGetAllFn = vi.fn().mockResolvedValue({
        success: false,
        error: 'Query failed'
      });

      // Act
      const result = await service.getContacts(filters, mockGetAllFn);

      // Assert
      expect(result.success).toBe(true); // Wrapper always succeeds
      expect(result.data?.success).toBe(false);
      expect(result.data?.contacts).toEqual([]);
    });

    it('should handle getContacts unexpected errors', async () => {
      // Arrange
      const filters = { limit: 10 };
      const mockGetAllFn = vi.fn().mockRejectedValue(new Error('Unexpected error'));

      // Act
      const result = await service.getContacts(filters, mockGetAllFn);

      // Assert
      expect(result.success).toBe(true); // Wrapper handles errors gracefully
      expect(result.data?.success).toBe(false);
      expect(result.data?.contacts).toEqual([]);
    });
  });

  describe('shutdown', () => {
    it('should shutdown cleanly', async () => {
      // Arrange
      await service.initialize();

      // Act
      await service.shutdown();

      // Assert - Should not throw
      expect(service).toBeDefined();
    });

    it('should handle shutdown when not initialized', async () => {
      // Act & Assert - Should not throw
      await service.shutdown();
    });
  });
});