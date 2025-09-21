/**
 * Unit tests for ContactOrchestratorService
 *
 * Tests the central coordination service that orchestrates all contact sub-services
 * and implements the full ContactServiceInterface for backward compatibility
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { ContactOrchestratorService } from '../../../../src/services/contact/ContactOrchestratorService';
import { ContactCoreService } from '../../../../src/services/contact/ContactCoreService';
import { ContactQueryService } from '../../../../src/services/contact/ContactQueryService';
import { ContactOperationsService } from '../../../../src/services/contact/ContactOperationsService';
import { ContactTagService } from '../../../../src/services/contact/ContactTagService';
import { ContactMethodService } from '../../../../src/services/contact/ContactMethodService';
import { ContactExportService } from '../../../../src/services/contact/ContactExportService';
import { ContactIntelligenceService } from '../../../../src/services/contact/ContactIntelligenceService';
import { ContactEnhancementService } from '../../../../src/services/contact/ContactEnhancementService';
import { DatabaseService } from '../../../../src/types/services';
import { ContactServiceTestHelper } from '../../../helpers/ContactServiceTestHelper';

// Mock all sub-services
vi.mock('../../../../src/services/contact/ContactCoreService');
vi.mock('../../../../src/services/contact/ContactQueryService');
vi.mock('../../../../src/services/contact/ContactOperationsService');
vi.mock('../../../../src/services/contact/ContactTagService');
vi.mock('../../../../src/services/contact/ContactMethodService');
vi.mock('../../../../src/services/contact/ContactExportService');
vi.mock('../../../../src/services/contact/ContactIntelligenceService');
vi.mock('../../../../src/services/contact/ContactEnhancementService');

describe('ContactOrchestratorService', () => {
  let service: ContactOrchestratorService;
  let mockDb: DatabaseService;
  let mockCoreService: any;
  let mockQueryService: any;
  let mockOperationsService: any;
  let mockTagService: any;
  let mockMethodService: any;
  let mockExportService: any;
  let mockIntelligenceService: any;
  let mockEnhancementService: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = ContactServiceTestHelper.createMockDatabase();

    // Setup mock services
    mockCoreService = {
      initialize: vi.fn().mockResolvedValue(undefined),
      create: vi.fn(),
      getById: vi.fn(),
      getAll: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined)
    };

    mockQueryService = {
      initialize: vi.fn().mockResolvedValue(undefined),
      search: vi.fn(),
      getByUser: vi.fn(),
      getByOrg: vi.fn(),
      getByOrganization: vi.fn(),
      searchContacts: vi.fn(),
      getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
      shutdown: vi.fn().mockResolvedValue(undefined)
    };

    mockOperationsService = {
      initialize: vi.fn().mockResolvedValue(undefined),
      bulkUpdate: vi.fn(),
      updateLastContacted: vi.fn(),
      validateContact: vi.fn(),
      createContact: vi.fn(),
      deleteContact: vi.fn(),
      getContactById: vi.fn(),
      updateContact: vi.fn(),
      getContacts: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined)
    };

    mockTagService = {
      addTag: vi.fn(),
      removeTag: vi.fn(),
      getContactTags: vi.fn(),
      updateTags: vi.fn()
    };

    mockMethodService = {
      addContactMethod: vi.fn(),
      getContactMethods: vi.fn(),
      updateContactMethod: vi.fn(),
      removeContactMethod: vi.fn()
    };

    mockExportService = {
      exportContacts: vi.fn(),
      exportContactDetails: vi.fn()
    };

    mockIntelligenceService = {
      findDuplicates: vi.fn(),
      mergeDuplicate: vi.fn()
    };

    mockEnhancementService = {
      enhanceContact: vi.fn(),
      getEnhancementHistory: vi.fn()
    };

    // Mock service constructors
    (ContactCoreService as any).mockImplementation(() => mockCoreService);
    (ContactQueryService as any).mockImplementation(() => mockQueryService);
    (ContactOperationsService as any).mockImplementation(() => mockOperationsService);
    (ContactTagService as any).mockImplementation(() => mockTagService);
    (ContactMethodService as any).mockImplementation(() => mockMethodService);
    (ContactExportService as any).mockImplementation(() => mockExportService);
    (ContactIntelligenceService as any).mockImplementation(() => mockIntelligenceService);
    (ContactEnhancementService as any).mockImplementation(() => mockEnhancementService);

    service = new ContactOrchestratorService(mockDb);
  });

  describe('initialization', () => {
    it('should initialize all sub-services', async () => {
      // Act
      await service.initialize();

      // Assert
      expect(mockCoreService.initialize).toHaveBeenCalled();
      expect(mockQueryService.initialize).toHaveBeenCalled();
      expect(mockOperationsService.initialize).toHaveBeenCalled();
    });

    it('should not re-initialize if already initialized', async () => {
      // Act
      await service.initialize();
      await service.initialize(); // Second call

      // Assert
      expect(mockCoreService.initialize).toHaveBeenCalledTimes(1);
      expect(mockQueryService.initialize).toHaveBeenCalledTimes(1);
      expect(mockOperationsService.initialize).toHaveBeenCalledTimes(1);
    });

    it('should handle initialization errors', async () => {
      // Arrange
      const error = new Error('Core service initialization failed');
      mockCoreService.initialize.mockRejectedValue(error);

      // Act & Assert
      await expect(service.initialize()).rejects.toThrow(error);
    });

    it('should ensure initialization before operations', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedResult = { success: true, data: { id: '123', ...contactData } };
      mockCoreService.create.mockResolvedValue(expectedResult);

      // Act
      await service.create(contactData);

      // Assert
      expect(mockCoreService.initialize).toHaveBeenCalled();
      expect(mockCoreService.create).toHaveBeenCalledWith(contactData);
    });
  });

  describe('core CRUD operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate create to CoreService', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedResult = { success: true, data: { id: '123', ...contactData } };
      mockCoreService.create.mockResolvedValue(expectedResult);

      // Act
      const result = await service.create(contactData);

      // Assert
      expect(mockCoreService.create).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getById to CoreService', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = {
        success: true,
        data: { id: '123', first_name: 'John', last_name: 'Doe' }
      };
      mockCoreService.getById.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getById(contactId);

      // Assert
      expect(mockCoreService.getById).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate simple getAll to CoreService', async () => {
      // Arrange
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }]
      };
      mockCoreService.getAll.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getAll();

      // Assert
      expect(mockCoreService.getAll).toHaveBeenCalledWith(undefined);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate filtered getAll to QueryService', async () => {
      // Arrange
      const filters = { search: 'John', limit: 10 };
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }]
      };
      mockQueryService.getAll.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getAll(filters);

      // Assert
      expect(mockQueryService.getAll).toHaveBeenCalledWith(filters);
      expect(mockCoreService.getAll).not.toHaveBeenCalled();
      expect(result).toEqual(expectedResult);
    });

    it('should delegate update to CoreService', async () => {
      // Arrange
      const contactId = '123';
      const updateData = { notes: 'Updated notes' };
      const expectedResult = {
        success: true,
        data: { id: '123', first_name: 'John', last_name: 'Doe', notes: 'Updated notes' }
      };
      mockCoreService.update.mockResolvedValue(expectedResult);

      // Act
      const result = await service.update(contactId, updateData);

      // Assert
      expect(mockCoreService.update).toHaveBeenCalledWith(contactId, updateData);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate delete to CoreService', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: true };
      mockCoreService.delete.mockResolvedValue(expectedResult);

      // Act
      const result = await service.delete(contactId);

      // Assert
      expect(mockCoreService.delete).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('query operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate search to QueryService', async () => {
      // Arrange
      const query = 'John Doe';
      const expectedResult = { success: true, data: [] };
      mockQueryService.search.mockResolvedValue(expectedResult);

      // Act
      const result = await service.search(query);

      // Assert
      expect(mockQueryService.search).toHaveBeenCalledWith(query);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getByUser to QueryService', async () => {
      // Arrange
      const userId = 'user123';
      const expectedResult = { success: true, data: [] };
      mockQueryService.getByUser.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getByUser(userId);

      // Assert
      expect(mockQueryService.getByUser).toHaveBeenCalledWith(userId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getByOrg to QueryService', async () => {
      // Arrange
      const orgId = 'org123';
      const expectedResult = { success: true, data: [] };
      mockQueryService.getByOrg.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getByOrg(orgId);

      // Assert
      expect(mockQueryService.getByOrg).toHaveBeenCalledWith(orgId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getByOrganization to QueryService', async () => {
      // Arrange
      const company = 'Acme Corp';
      const expectedResult = { success: true, data: [] };
      mockQueryService.getByOrganization.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getByOrganization(company);

      // Assert
      expect(mockQueryService.getByOrganization).toHaveBeenCalledWith(company);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate searchContacts to QueryService', async () => {
      // Arrange
      const query = 'search term';
      const expectedResult = { success: true, data: [] };
      mockQueryService.searchContacts.mockResolvedValue(expectedResult);

      // Act
      const result = await service.searchContacts(query);

      // Assert
      expect(mockQueryService.searchContacts).toHaveBeenCalledWith(query);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate bulkUpdate to OperationsService', async () => {
      // Arrange
      const updates = [{ id: '1', notes: 'Updated' }];
      const expectedResult = { success: true, data: true };
      mockOperationsService.bulkUpdate.mockResolvedValue(expectedResult);

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(mockOperationsService.bulkUpdate).toHaveBeenCalledWith(updates);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate updateLastContacted to OperationsService', async () => {
      // Arrange
      const contactId = '123';
      const date = '2024-01-01';
      const expectedResult = { success: true, data: true };
      mockOperationsService.updateLastContacted.mockResolvedValue(expectedResult);

      // Act
      const result = await service.updateLastContacted(contactId, date);

      // Assert
      expect(mockOperationsService.updateLastContacted).toHaveBeenCalledWith(contactId, date);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate validateContact to OperationsService', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedResult = { success: true, data: true };
      mockOperationsService.validateContact.mockResolvedValue(expectedResult);

      // Act
      const result = await service.validateContact(contactData);

      // Assert
      expect(mockOperationsService.validateContact).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('legacy compatibility methods', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should support createContact legacy method', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedContact = { id: '123', ...contactData };
      mockOperationsService.createContact.mockResolvedValue(expectedContact);

      // Act
      const result = await service.createContact(contactData);

      // Assert
      expect(mockOperationsService.createContact).toHaveBeenCalledWith(
        contactData,
        expect.any(Function)
      );
      expect(result).toEqual(expectedContact);
    });

    it('should support deleteContact legacy method', async () => {
      // Arrange
      const contactId = '123';
      mockOperationsService.deleteContact.mockResolvedValue(true);

      // Act
      const result = await service.deleteContact(contactId);

      // Assert
      expect(mockOperationsService.deleteContact).toHaveBeenCalledWith(
        contactId,
        expect.any(Function)
      );
      expect(result).toBe(true);
    });

    it('should support getContactById legacy method', async () => {
      // Arrange
      const contactId = '123';
      const expectedContact = { id: '123', first_name: 'John', last_name: 'Doe' };
      mockOperationsService.getContactById.mockResolvedValue(expectedContact);

      // Act
      const result = await service.getContactById(contactId);

      // Assert
      expect(mockOperationsService.getContactById).toHaveBeenCalledWith(
        contactId,
        expect.any(Function)
      );
      expect(result).toEqual(expectedContact);
    });

    it('should support updateContact legacy method', async () => {
      // Arrange
      const contactId = '123';
      const updateData = { notes: 'Updated' };
      const expectedContact = { id: '123', first_name: 'John', last_name: 'Doe', notes: 'Updated' };
      mockOperationsService.updateContact.mockResolvedValue(expectedContact);

      // Act
      const result = await service.updateContact(contactId, updateData);

      // Assert
      expect(mockOperationsService.updateContact).toHaveBeenCalledWith(
        contactId,
        updateData,
        expect.any(Function)
      );
      expect(result).toEqual(expectedContact);
    });

    it('should support getContacts legacy method', async () => {
      // Arrange
      const filters = { limit: 10 };
      const expectedResult = { success: true, contacts: [] };
      mockOperationsService.getContacts.mockResolvedValue({ success: true, data: expectedResult });

      // Act
      const result = await service.getContacts(filters);

      // Assert
      expect(mockOperationsService.getContacts).toHaveBeenCalledWith(
        filters,
        expect.any(Function)
      );
      expect(result.success).toBe(true);
      expect(result.data).toEqual(expectedResult);
    });

    it('should support getContactsByUser legacy method', async () => {
      // Arrange
      const userId = 'user123';
      const expectedResult = { success: true, data: [] };
      mockQueryService.getByUser.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactsByUser(userId);

      // Assert
      expect(mockQueryService.getByUser).toHaveBeenCalledWith(userId);
      expect(result).toEqual(expectedResult);
    });

    it('should support getContactsByOrg legacy method', async () => {
      // Arrange
      const orgId = 'org123';
      const expectedResult = { success: true, data: [] };
      mockQueryService.getByOrg.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactsByOrg(orgId);

      // Assert
      expect(mockQueryService.getByOrg).toHaveBeenCalledWith(orgId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('tag operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate addTag to TagService', async () => {
      // Arrange
      const contactId = '123';
      const tagName = 'important';
      const expectedResult = { success: true, data: true };
      mockTagService.addTag.mockResolvedValue(expectedResult);

      // Act
      const result = await service.addTag(contactId, tagName);

      // Assert
      expect(mockTagService.addTag).toHaveBeenCalledWith(contactId, tagName);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate removeTag to TagService', async () => {
      // Arrange
      const contactId = '123';
      const tagName = 'important';
      const expectedResult = { success: true, data: true };
      mockTagService.removeTag.mockResolvedValue(expectedResult);

      // Act
      const result = await service.removeTag(contactId, tagName);

      // Assert
      expect(mockTagService.removeTag).toHaveBeenCalledWith(contactId, tagName);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getTags to TagService', async () => {
      // Arrange
      const contactId = '123';
      const expectedTags = ['important', 'client'];
      mockTagService.getContactTags.mockResolvedValue(expectedTags);

      // Act
      const result = await service.getTags(contactId);

      // Assert
      expect(mockTagService.getContactTags).toHaveBeenCalledWith(contactId);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(expectedTags);
    });

    it('should handle getTags errors gracefully', async () => {
      // Arrange
      const contactId = '123';
      const error = new Error('Tag service error');
      mockTagService.getContactTags.mockRejectedValue(error);

      // Act
      const result = await service.getTags(contactId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Tag service error'); // fromError returns error message directly
    });

    it('should delegate updateTags to TagService', async () => {
      // Arrange
      const contactId = '123';
      const tags = ['tag1', 'tag2'];
      const expectedResult = { success: true, data: true };
      mockTagService.updateTags.mockResolvedValue(expectedResult);

      // Act
      const result = await service.updateTags(contactId, tags);

      // Assert
      expect(mockTagService.updateTags).toHaveBeenCalledWith(contactId, tags);
      expect(result).toEqual(expectedResult);
    });

    it('should handle updateTags errors gracefully', async () => {
      // Arrange
      const contactId = '123';
      const tags = ['tag1', 'tag2'];
      const error = new Error('Update tags error');
      mockTagService.updateTags.mockRejectedValue(error);

      // Act
      const result = await service.updateTags(contactId, tags);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Update tags error'); // fromError returns error message directly
    });

    it('should delegate getContactTags to TagService', async () => {
      // Arrange
      const contactId = '123';
      const expectedTags = ['important'];
      mockTagService.getContactTags.mockResolvedValue(expectedTags);

      // Act
      const result = await service.getContactTags(contactId);

      // Assert
      expect(mockTagService.getContactTags).toHaveBeenCalledWith(contactId);
      expect(result.success).toBe(true);
      expect(result.data).toEqual(expectedTags);
    });
  });

  describe('contact method operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate addContactMethod to MethodService', async () => {
      // Arrange
      const contactId = '123';
      const method = { method_type: 'email', value: 'test@example.com' };
      const expectedResult = { success: true, data: 'method-id' };
      mockMethodService.addContactMethod.mockResolvedValue(expectedResult);

      // Act
      const result = await service.addContactMethod(contactId, method);

      // Assert
      expect(mockMethodService.addContactMethod).toHaveBeenCalledWith(contactId, method, true);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getContactMethods to MethodService', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: [] };
      mockMethodService.getContactMethods.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactMethods(contactId);

      // Assert
      expect(mockMethodService.getContactMethods).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate updateContactMethod to MethodService', async () => {
      // Arrange
      const methodId = 'method-123';
      const updates = { value: 'updated@example.com' };
      const expectedResult = { success: true, data: true };
      mockMethodService.updateContactMethod.mockResolvedValue(expectedResult);

      // Act
      const result = await service.updateContactMethod(methodId, updates);

      // Assert
      expect(mockMethodService.updateContactMethod).toHaveBeenCalledWith(methodId, updates);
      expect(result).toEqual(expectedResult);
    });

    it('should handle updateContactMethod errors gracefully', async () => {
      // Arrange
      const methodId = 'method-123';
      const updates = { value: 'updated@example.com' };
      const error = new Error('Update method error');
      mockMethodService.updateContactMethod.mockRejectedValue(error);

      // Act
      const result = await service.updateContactMethod(methodId, updates);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Update method error'); // fromError returns error message directly
    });

    it('should delegate removeContactMethod to MethodService', async () => {
      // Arrange
      const methodId = 'method-123';
      const expectedResult = { success: true, data: true };
      mockMethodService.removeContactMethod.mockResolvedValue(expectedResult);

      // Act
      const result = await service.removeContactMethod(methodId);

      // Assert
      expect(mockMethodService.removeContactMethod).toHaveBeenCalledWith(methodId);
      expect(result).toEqual(expectedResult);
    });

    it('should handle removeContactMethod errors gracefully', async () => {
      // Arrange
      const methodId = 'method-123';
      const error = new Error('Remove method error');
      mockMethodService.removeContactMethod.mockRejectedValue(error);

      // Act
      const result = await service.removeContactMethod(methodId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Remove method error'); // fromError returns error message directly
    });
  });

  describe('export operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate exportContacts to ExportService', async () => {
      // Arrange
      const filePath = '/path/to/export.csv';
      const format = 'csv';
      mockExportService.exportContacts.mockResolvedValue(undefined);

      // Act
      const result = await service.exportContacts(filePath, format);

      // Assert
      expect(mockExportService.exportContacts).toHaveBeenCalledWith(filePath, format);
      expect(result.success).toBe(true);
      expect(result.data).toBeUndefined();
    });

    it('should handle exportContacts errors gracefully', async () => {
      // Arrange
      const filePath = '/path/to/export.csv';
      const format = 'csv';
      const error = new Error('Export failed');
      mockExportService.exportContacts.mockRejectedValue(error);

      // Act
      const result = await service.exportContacts(filePath, format);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Export failed'); // fromError returns error message directly
    });

    it('should delegate exportContactDetails to ExportService', async () => {
      // Arrange
      const contactId = '123';
      const filePath = '/path/to/contact.pdf';
      const format = 'pdf';
      mockExportService.exportContactDetails.mockResolvedValue(undefined);

      // Act
      const result = await service.exportContactDetails(contactId, filePath, format);

      // Assert
      expect(mockExportService.exportContactDetails).toHaveBeenCalledWith(contactId, filePath, format);
      expect(result.success).toBe(true);
    });

    it('should handle exportContactDetails errors gracefully', async () => {
      // Arrange
      const contactId = '123';
      const filePath = '/path/to/contact.pdf';
      const format = 'pdf';
      const error = new Error('Export contact details failed');
      mockExportService.exportContactDetails.mockRejectedValue(error);

      // Act
      const result = await service.exportContactDetails(contactId, filePath, format);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Export contact details failed'); // fromError returns error message directly
    });
  });

  describe('AI/Intelligence operations delegation', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate findDuplicates to IntelligenceService', async () => {
      // Arrange
      const contactId = '123';
      const mockContacts = [{ id: '1', first_name: 'John' }];
      const expectedDuplicates = [{ id: '2', similarity: 0.9 }];

      // Mock the service.getAll() method (which is inherited from orchestrator)
      service.getAll = vi.fn().mockResolvedValue({ success: true, data: mockContacts });
      mockIntelligenceService.findDuplicates.mockResolvedValue(expectedDuplicates);

      // Act
      const result = await service.findDuplicates(contactId);

      // Assert
      expect(service.getAll).toHaveBeenCalled();
      expect(mockIntelligenceService.findDuplicates).toHaveBeenCalledWith(contactId, mockContacts);
      expect(result).toEqual(expectedDuplicates);
    });

    it('should handle findDuplicates with failed getAll', async () => {
      // Arrange
      const contactId = '123';
      service.getAll = vi.fn().mockResolvedValue({ success: false, data: null });
      mockIntelligenceService.findDuplicates.mockResolvedValue([]);

      // Act
      const result = await service.findDuplicates(contactId);

      // Assert
      expect(mockIntelligenceService.findDuplicates).toHaveBeenCalledWith(contactId, []);
      expect(result).toEqual([]);
    });

    it('should handle findDuplicates errors', async () => {
      // Arrange
      const contactId = '123';
      const error = new Error('Duplicate detection failed');
      service.getAll = vi.fn().mockRejectedValue(error);

      // Act & Assert
      await expect(service.findDuplicates(contactId)).rejects.toThrow(error);
    });

    it('should delegate mergeDuplicateContacts to IntelligenceService', async () => {
      // Arrange
      const duplicateId = '456';
      const mergeResult = {
        success: true,
        data: { primaryId: '123', duplicateContactId: '456' }
      };
      const mergedContact = { id: '123', first_name: 'John', last_name: 'Doe' };

      mockIntelligenceService.mergeDuplicate.mockResolvedValue(mergeResult);
      mockCoreService.getById.mockResolvedValue({ success: true, data: mergedContact });

      // Act
      const result = await service.mergeDuplicateContacts(duplicateId);

      // Assert
      expect(mockIntelligenceService.mergeDuplicate).toHaveBeenCalledWith(duplicateId);
      expect(result.success).toBe(true);
      expect(result.mergedContact).toEqual(mergedContact);
      expect(result.deletedContactId).toBe('456');
    });

    it('should handle mergeDuplicateContacts service errors', async () => {
      // Arrange
      const duplicateId = '456';
      const mergeResult = { success: false, error: 'Merge failed' };
      mockIntelligenceService.mergeDuplicate.mockResolvedValue(mergeResult);

      // Act & Assert
      await expect(service.mergeDuplicateContacts(duplicateId)).rejects.toThrow('Merge failed');
    });

    it('should handle mergeDuplicateContacts unexpected errors', async () => {
      // Arrange
      const duplicateId = '456';
      const error = new Error('Unexpected merge error');
      mockIntelligenceService.mergeDuplicate.mockRejectedValue(error);

      // Act & Assert
      await expect(service.mergeDuplicateContacts(duplicateId)).rejects.toThrow(error);
    });

    it('should delegate enhanceContact to EnhancementService', async () => {
      // Arrange
      const contactId = '123';
      const options = { aiService: mockDb };
      const contact = { id: '123', first_name: 'John', last_name: 'Doe' };
      const enhancementResult = {
        success: true,
        data: { changes: ['bio updated'], relationships: [], rawOutput: {} }
      };
      const enhancedContact = { ...contact, bio: 'Enhanced bio' };

      mockCoreService.getById
        .mockResolvedValueOnce({ success: true, data: contact })
        .mockResolvedValueOnce({ success: true, data: enhancedContact });
      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Act
      const result = await service.enhanceContact(contactId, options);

      // Assert
      expect(mockEnhancementService.enhanceContact).toHaveBeenCalledWith(
        contact,
        expect.objectContaining({
          ...options,
          updateContact: expect.any(Function)
        })
      );
      expect(result.success).toBe(true);
      expect(result.data?.contact).toEqual(enhancedContact);
      expect(result.data?.changes).toEqual(['bio updated']);
    });

    it('should handle enhanceContact when contact not found', async () => {
      // Arrange
      const contactId = '999';
      mockCoreService.getById.mockResolvedValue({ success: false, data: null });

      // Act
      const result = await service.enhanceContact(contactId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
      expect(result.code).toBe(404);
    });

    it('should handle enhanceContact service errors', async () => {
      // Arrange
      const contactId = '123';
      const contact = { id: '123', first_name: 'John', last_name: 'Doe' };
      const enhancementResult = { success: false, error: 'Enhancement failed' };

      mockCoreService.getById.mockResolvedValue({ success: true, data: contact });
      mockEnhancementService.enhanceContact.mockResolvedValue(enhancementResult);

      // Act
      const result = await service.enhanceContact(contactId);

      // Assert
      expect(result).toEqual(enhancementResult);
    });

    it('should handle enhanceContact unexpected errors', async () => {
      // Arrange
      const contactId = '123';
      const error = new Error('Unexpected enhancement error');
      mockCoreService.getById.mockRejectedValue(error);

      // Act
      const result = await service.enhanceContact(contactId);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Unexpected enhancement error');
    });

    it('should delegate getEnhancementHistory to EnhancementService', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: [] };
      mockEnhancementService.getEnhancementHistory.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getEnhancementHistory(contactId);

      // Assert
      expect(mockEnhancementService.getEnhancementHistory).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('shutdown', () => {
    it('should shutdown all sub-services', async () => {
      // Arrange
      await service.initialize();

      // Act
      await service.shutdown();

      // Assert
      expect(mockCoreService.shutdown).toHaveBeenCalled();
      expect(mockQueryService.shutdown).toHaveBeenCalled();
      expect(mockOperationsService.shutdown).toHaveBeenCalled();
    });

    it('should handle shutdown even when not initialized', async () => {
      // Act & Assert - Should not throw
      await service.shutdown();

      expect(mockCoreService.shutdown).toHaveBeenCalled();
      expect(mockQueryService.shutdown).toHaveBeenCalled();
      expect(mockOperationsService.shutdown).toHaveBeenCalled();
    });
  });
});