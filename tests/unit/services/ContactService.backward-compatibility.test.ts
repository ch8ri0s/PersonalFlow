/**
 * Unit tests for ContactService Backward Compatibility
 *
 * Tests that the decomposed ContactService maintains full backward compatibility
 * with the original ContactService interface and behavior
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { ContactService } from '../../../src/services/ContactService';
import { ContactOrchestratorService } from '../../../src/services/contact/ContactOrchestratorService';
import { DatabaseService } from '../../../src/types/services';
import { ContactServiceTestHelper } from '../../helpers/ContactServiceTestHelper';

// Mock the ContactOrchestratorService
vi.mock('../../../src/services/contact/ContactOrchestratorService');

describe('ContactService - Backward Compatibility', () => {
  let service: ContactService;
  let mockDb: DatabaseService;
  let mockOrchestrator: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = ContactServiceTestHelper.createMockDatabase();

    // Setup mock orchestrator
    mockOrchestrator = {
      initialize: vi.fn().mockResolvedValue(undefined),
      create: vi.fn(),
      getById: vi.fn(),
      getAll: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      search: vi.fn(),
      getByUser: vi.fn(),
      getByOrg: vi.fn(),
      getByOrganization: vi.fn(),
      searchContacts: vi.fn(),
      bulkUpdate: vi.fn(),
      updateLastContacted: vi.fn(),
      validateContact: vi.fn(),
      createContact: vi.fn(),
      deleteContact: vi.fn(),
      getContactById: vi.fn(),
      updateContact: vi.fn(),
      getContacts: vi.fn(),
      getContactsByUser: vi.fn(),
      getContactsByOrg: vi.fn(),
      addTag: vi.fn(),
      removeTag: vi.fn(),
      getTags: vi.fn(),
      updateTags: vi.fn(),
      getContactTags: vi.fn(),
      addContactMethod: vi.fn(),
      getContactMethods: vi.fn(),
      updateContactMethod: vi.fn(),
      removeContactMethod: vi.fn(),
      exportContacts: vi.fn(),
      exportContactDetails: vi.fn(),
      findDuplicates: vi.fn(),
      mergeDuplicateContacts: vi.fn(),
      enhanceContact: vi.fn(),
      getEnhancementHistory: vi.fn(),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };

    // Mock orchestrator constructor
    (ContactOrchestratorService as any).mockImplementation(
      () => mockOrchestrator
    );

    service = new EntityService(mockDb);
  });

  describe('inheritance and delegation', () => {
    it('should extend ContactOrchestratorService', () => {
      // Assert
      // Note: instanceof check doesn't work with mocked classes, but we verify constructor call
      expect(ContactOrchestratorService).toHaveBeenCalledWith(mockDb);
      // Verify the service has the expected structure
      expect(service).toBeDefined();
      expect(typeof service.create).toBe('function');
    });

    it('should pass database to parent constructor', () => {
      // Assert
      expect(ContactOrchestratorService).toHaveBeenCalledWith(mockDb);
    });
  });

  describe('core CRUD operations compatibility', () => {
    it('should delegate create operation', async () => {
      // Arrange
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };
      const expectedResult = {
        success: true,
        data: { id: '123', ...contactData },
      };
      mockOrchestrator.create.mockResolvedValue(expectedResult);

      // Act
      const result = await service.create(contactData);

      // Assert
      expect(mockOrchestrator.create).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getById operation', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = {
        success: true,
        data: { id: '123', first_name: 'John', last_name: 'Doe' },
      };
      mockOrchestrator.getById.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getById(contactId);

      // Assert
      expect(mockOrchestrator.getById).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getAll operation', async () => {
      // Arrange
      const filters = { limit: 50, search: 'John' };
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }],
      };
      mockOrchestrator.getAll.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getAll(filters);

      // Assert
      expect(mockOrchestrator.getAll).toHaveBeenCalledWith(filters);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate update operation', async () => {
      // Arrange
      const contactId = '123';
      const updateData = {
        notes: 'Updated notes',
        linkedin_url: 'https://linkedin.com/in/john',
      };
      const expectedResult = {
        success: true,
        data: {
          id: '123',
          first_name: 'John',
          last_name: 'Doe',
          ...updateData,
        },
      };
      mockOrchestrator.update.mockResolvedValue(expectedResult);

      // Act
      const result = await service.update(contactId, updateData);

      // Assert
      expect(mockOrchestrator.update).toHaveBeenCalledWith(
        contactId,
        updateData
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate delete operation', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: true };
      mockOrchestrator.delete.mockResolvedValue(expectedResult);

      // Act
      const result = await service.delete(contactId);

      // Assert
      expect(mockOrchestrator.delete).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('search and query operations compatibility', () => {
    it('should delegate search operation', async () => {
      // Arrange
      const query = 'John Doe';
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }],
      };
      mockOrchestrator.search.mockResolvedValue(expectedResult);

      // Act
      const result = await service.search(query);

      // Assert
      expect(mockOrchestrator.search).toHaveBeenCalledWith(query);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate searchContacts legacy method', async () => {
      // Arrange
      const query = 'search term';
      const expectedResult = {
        success: true,
        data: [{ id: '456', first_name: 'Jane', last_name: 'Smith' }],
      };
      mockOrchestrator.searchContacts.mockResolvedValue(expectedResult);

      // Act
      const result = await service.searchContacts(query);

      // Assert
      expect(mockOrchestrator.searchContacts).toHaveBeenCalledWith(query);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getByUser operation', async () => {
      // Arrange
      const userId = 'user123';
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }],
      };
      mockOrchestrator.getByUser.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getByUser(userId);

      // Assert
      expect(mockOrchestrator.getByUser).toHaveBeenCalledWith(userId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getByOrg operation', async () => {
      // Arrange
      const orgId = 'org123';
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }],
      };
      mockOrchestrator.getByOrg.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getByOrg(orgId);

      // Assert
      expect(mockOrchestrator.getByOrg).toHaveBeenCalledWith(orgId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getByOrganization operation', async () => {
      // Arrange
      const company = 'Acme Corp';
      const expectedResult = {
        success: true,
        data: [{ id: '123', first_name: 'John', last_name: 'Doe' }],
      };
      mockOrchestrator.getByOrganization.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getByOrganization(company);

      // Assert
      expect(mockOrchestrator.getByOrganization).toHaveBeenCalledWith(company);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('bulk operations compatibility', () => {
    it('should delegate bulkUpdate operation', async () => {
      // Arrange
      const updates = [
        { id: '1', notes: 'Updated notes 1' },
        { id: '2', notes: 'Updated notes 2' },
      ];
      const expectedResult = { success: true, data: true };
      mockOrchestrator.bulkUpdate.mockResolvedValue(expectedResult);

      // Act
      const result = await service.bulkUpdate(updates);

      // Assert
      expect(mockOrchestrator.bulkUpdate).toHaveBeenCalledWith(updates);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate updateLastContacted operation', async () => {
      // Arrange
      const contactId = '123';
      const date = '2024-01-01T10:00:00Z';
      const expectedResult = { success: true, data: true };
      mockOrchestrator.updateLastContacted.mockResolvedValue(expectedResult);

      // Act
      const result = await service.updateLastContacted(contactId, date);

      // Assert
      expect(mockOrchestrator.updateLastContacted).toHaveBeenCalledWith(
        contactId,
        date
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate validateContact operation', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedResult = { success: true, data: true };
      mockOrchestrator.validateContact.mockResolvedValue(expectedResult);

      // Act
      const result = await service.validateContact(contactData);

      // Assert
      expect(mockOrchestrator.validateContact).toHaveBeenCalledWith(
        contactData
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('legacy methods compatibility', () => {
    it('should delegate createContact legacy method', async () => {
      // Arrange
      const contactData = { first_name: 'John', last_name: 'Doe' };
      const expectedContact = { id: '123', ...contactData };
      mockOrchestrator.createContact.mockResolvedValue(expectedContact);

      // Act
      const result = await service.createContact(contactData);

      // Assert
      expect(mockOrchestrator.createContact).toHaveBeenCalledWith(contactData);
      expect(result).toEqual(expectedContact);
    });

    it('should delegate deleteContact legacy method', async () => {
      // Arrange
      const contactId = '123';
      mockOrchestrator.deleteContact.mockResolvedValue(true);

      // Act
      const result = await service.deleteContact(contactId);

      // Assert
      expect(mockOrchestrator.deleteContact).toHaveBeenCalledWith(contactId);
      expect(result).toBe(true);
    });

    it('should delegate getContactById legacy method', async () => {
      // Arrange
      const contactId = '123';
      const expectedContact = {
        id: '123',
        first_name: 'John',
        last_name: 'Doe',
      };
      mockOrchestrator.getContactById.mockResolvedValue(expectedContact);

      // Act
      const result = await service.getContactById(contactId);

      // Assert
      expect(mockOrchestrator.getContactById).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedContact);
    });

    it('should delegate updateContact legacy method', async () => {
      // Arrange
      const contactId = '123';
      const updateData = { notes: 'Updated' };
      const expectedContact = {
        id: '123',
        first_name: 'John',
        notes: 'Updated',
      };
      mockOrchestrator.updateContact.mockResolvedValue(expectedContact);

      // Act
      const result = await service.updateContact(contactId, updateData);

      // Assert
      expect(mockOrchestrator.updateContact).toHaveBeenCalledWith(
        contactId,
        updateData
      );
      expect(result).toEqual(expectedContact);
    });

    it('should delegate getContacts legacy method', async () => {
      // Arrange
      const filters = { limit: 10 };
      const expectedResult = {
        success: true,
        data: { success: true, contacts: [] },
      };
      mockOrchestrator.getContacts.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContacts(filters);

      // Assert
      expect(mockOrchestrator.getContacts).toHaveBeenCalledWith(filters);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getContactsByUser legacy method', async () => {
      // Arrange
      const userId = 'user123';
      const expectedResult = { success: true, data: [] };
      mockOrchestrator.getContactsByUser.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactsByUser(userId);

      // Assert
      expect(mockOrchestrator.getContactsByUser).toHaveBeenCalledWith(userId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getContactsByOrg legacy method', async () => {
      // Arrange
      const orgId = 'org123';
      const expectedResult = { success: true, data: [] };
      mockOrchestrator.getContactsByOrg.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactsByOrg(orgId);

      // Assert
      expect(mockOrchestrator.getContactsByOrg).toHaveBeenCalledWith(orgId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('tag operations compatibility', () => {
    it('should delegate addTag operation', async () => {
      // Arrange
      const contactId = '123';
      const tagName = 'important';
      const expectedResult = { success: true, data: true };
      mockOrchestrator.addTag.mockResolvedValue(expectedResult);

      // Act
      const result = await service.addTag(contactId, tagName);

      // Assert
      expect(mockOrchestrator.addTag).toHaveBeenCalledWith(contactId, tagName);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate removeTag operation', async () => {
      // Arrange
      const contactId = '123';
      const tagName = 'important';
      const expectedResult = { success: true, data: true };
      mockOrchestrator.removeTag.mockResolvedValue(expectedResult);

      // Act
      const result = await service.removeTag(contactId, tagName);

      // Assert
      expect(mockOrchestrator.removeTag).toHaveBeenCalledWith(
        contactId,
        tagName
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getTags operation', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: ['important', 'client'] };
      mockOrchestrator.getTags.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getTags(contactId);

      // Assert
      expect(mockOrchestrator.getTags).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate updateTags operation', async () => {
      // Arrange
      const contactId = '123';
      const tags = ['important', 'prospect'];
      const expectedResult = { success: true, data: true };
      mockOrchestrator.updateTags.mockResolvedValue(expectedResult);

      // Act
      const result = await service.updateTags(contactId, tags);

      // Assert
      expect(mockOrchestrator.updateTags).toHaveBeenCalledWith(contactId, tags);
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getContactTags operation', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: ['vip'] };
      mockOrchestrator.getContactTags.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactTags(contactId);

      // Assert
      expect(mockOrchestrator.getContactTags).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedResult);
    });
  });

  describe('contact methods operations compatibility', () => {
    it('should delegate addContactMethod operation', async () => {
      // Arrange
      const contactId = '123';
      const method = { method_type: 'email', value: 'new@example.com' };
      const expectedResult = { success: true, data: 'method-id' };
      mockOrchestrator.addContactMethod.mockResolvedValue(expectedResult);

      // Act
      const result = await service.addContactMethod(contactId, method);

      // Assert
      expect(mockOrchestrator.addContactMethod).toHaveBeenCalledWith(
        contactId,
        method
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getContactMethods operation', async () => {
      // Arrange
      const contactId = '123';
      const methodType = 'email';
      const expectedResult = { success: true, data: [] };
      mockOrchestrator.getContactMethods.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getContactMethods(contactId, methodType);

      // Assert
      expect(mockOrchestrator.getContactMethods).toHaveBeenCalledWith(
        contactId,
        methodType
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate updateContactMethod operation', async () => {
      // Arrange
      const methodId = 'method-123';
      const updates = { value: 'updated@example.com' };
      const expectedResult = { success: true, data: true };
      mockOrchestrator.updateContactMethod.mockResolvedValue(expectedResult);

      // Act
      const result = await service.updateContactMethod(methodId, updates);

      // Assert
      expect(mockOrchestrator.updateContactMethod).toHaveBeenCalledWith(
        methodId,
        updates
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate removeContactMethod operation', async () => {
      // Arrange
      const methodId = 'method-123';
      const expectedResult = { success: true, data: true };
      mockOrchestrator.removeContactMethod.mockResolvedValue(expectedResult);

      // Act
      const result = await service.removeContactMethod(methodId);

      // Assert
      expect(mockOrchestrator.removeContactMethod).toHaveBeenCalledWith(
        methodId
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('export operations compatibility', () => {
    it('should delegate exportContacts operation', async () => {
      // Arrange
      const filePath = '/path/to/export.csv';
      const format = 'csv';
      const expectedResult = { success: true, data: undefined };
      mockOrchestrator.exportContacts.mockResolvedValue(expectedResult);

      // Act
      const result = await service.exportContacts(filePath, format);

      // Assert
      expect(mockOrchestrator.exportContacts).toHaveBeenCalledWith(
        filePath,
        format
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate exportContactDetails operation', async () => {
      // Arrange
      const contactId = '123';
      const filePath = '/path/to/contact.pdf';
      const format = 'pdf';
      const expectedResult = { success: true, data: undefined };
      mockOrchestrator.exportContactDetails.mockResolvedValue(expectedResult);

      // Act
      const result = await service.exportContactDetails(
        contactId,
        filePath,
        format
      );

      // Assert
      expect(mockOrchestrator.exportContactDetails).toHaveBeenCalledWith(
        contactId,
        filePath,
        format
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('AI/Intelligence operations compatibility', () => {
    it('should delegate findDuplicates operation', async () => {
      // Arrange
      const contactId = '123';
      const expectedDuplicates = [{ id: '456', similarity: 0.9 }];
      mockOrchestrator.findDuplicates.mockResolvedValue(expectedDuplicates);

      // Act
      const result = await service.findDuplicates(contactId);

      // Assert
      expect(mockOrchestrator.findDuplicates).toHaveBeenCalledWith(contactId);
      expect(result).toEqual(expectedDuplicates);
    });

    it('should delegate mergeDuplicateContacts operation', async () => {
      // Arrange
      const duplicateId = '456';
      const expectedResult = {
        success: true,
        mergedContact: { id: '123', first_name: 'John', last_name: 'Doe' },
        deletedContactId: '456',
      };
      mockOrchestrator.mergeDuplicateContacts.mockResolvedValue(expectedResult);

      // Act
      const result = await service.mergeDuplicateContacts(duplicateId);

      // Assert
      expect(mockOrchestrator.mergeDuplicateContacts).toHaveBeenCalledWith(
        duplicateId
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate enhanceContact operation', async () => {
      // Arrange
      const contactId = '123';
      const options = { aiService: {} };
      const expectedResult = {
        success: true,
        data: {
          contact: { id: '123', first_name: 'John', last_name: 'Doe' },
          changes: ['bio updated'],
          relationships: [],
          rawOutput: {},
        },
      };
      mockOrchestrator.enhanceContact.mockResolvedValue(expectedResult);

      // Act
      const result = await service.enhanceContact(contactId, options);

      // Assert
      expect(mockOrchestrator.enhanceContact).toHaveBeenCalledWith(
        contactId,
        options
      );
      expect(result).toEqual(expectedResult);
    });

    it('should delegate getEnhancementHistory operation', async () => {
      // Arrange
      const contactId = '123';
      const expectedResult = { success: true, data: [] };
      mockOrchestrator.getEnhancementHistory.mockResolvedValue(expectedResult);

      // Act
      const result = await service.getEnhancementHistory(contactId);

      // Assert
      expect(mockOrchestrator.getEnhancementHistory).toHaveBeenCalledWith(
        contactId
      );
      expect(result).toEqual(expectedResult);
    });
  });

  describe('service lifecycle compatibility', () => {
    it('should delegate initialization to orchestrator', async () => {
      // Act
      await service.initialize();

      // Assert
      expect(mockOrchestrator.initialize).toHaveBeenCalled();
    });

    it('should delegate shutdown to orchestrator', async () => {
      // Act
      await service.shutdown();

      // Assert
      expect(mockOrchestrator.shutdown).toHaveBeenCalled();
    });
  });

  describe('error handling compatibility', () => {
    it('should propagate errors from orchestrator', async () => {
      // Arrange
      const error = new Error('Orchestrator operation failed');
      mockOrchestrator.create.mockRejectedValue(error);

      // Act & Assert
      await expect(
        service.create({ first_name: 'John', last_name: 'Doe' })
      ).rejects.toThrow(error);
    });

    it('should propagate service result errors', async () => {
      // Arrange
      const errorResult = {
        success: false,
        error: 'Validation failed',
        code: 400,
      };
      mockOrchestrator.create.mockResolvedValue(errorResult);

      // Act
      const result = await service.create({ first_name: 'John' });

      // Assert
      expect(result).toEqual(errorResult);
    });
  });

  describe('interface completeness', () => {
    it('should implement all required ContactServiceInterface methods', () => {
      // Assert all core interface methods exist
      expect(typeof service.create).toBe('function');
      expect(typeof service.getById).toBe('function');
      expect(typeof service.getAll).toBe('function');
      expect(typeof service.update).toBe('function');
      expect(typeof service.delete).toBe('function');
      expect(typeof service.search).toBe('function');
      expect(typeof service.getByUser).toBe('function');
      expect(typeof service.getByOrg).toBe('function');

      // Assert legacy methods exist
      expect(typeof service.createContact).toBe('function');
      expect(typeof service.deleteContact).toBe('function');
      expect(typeof service.getContactById).toBe('function');
      expect(typeof service.updateContact).toBe('function');
      expect(typeof service.getContacts).toBe('function');

      // Assert specialized methods exist
      expect(typeof service.addTag).toBe('function');
      expect(typeof service.removeTag).toBe('function');
      expect(typeof service.getTags).toBe('function');
      expect(typeof service.addContactMethod).toBe('function');
      expect(typeof service.getContactMethods).toBe('function');
      expect(typeof service.exportContacts).toBe('function');
      expect(typeof service.findDuplicates).toBe('function');
      expect(typeof service.enhanceContact).toBe('function');
    });

    it('should maintain method signatures for legacy compatibility', () => {
      // Test that methods can be called with expected parameters
      // (actual functionality tested in delegation tests above)

      // Legacy create method signature
      expect(() =>
        service.createContact({ first_name: 'John', last_name: 'Doe' })
      ).not.toThrow();

      // Legacy get method signature
      expect(() => service.getContactById('123')).not.toThrow();

      // Legacy update method signature
      expect(() =>
        service.updateContact('123', { notes: 'Updated' })
      ).not.toThrow();

      // Legacy delete method signature
      expect(() => service.deleteContact('123')).not.toThrow();

      // Modern ServiceResult methods
      expect(() =>
        service.create({ first_name: 'John', last_name: 'Doe' })
      ).not.toThrow();
      expect(() => service.getById('123')).not.toThrow();
      expect(() => service.update('123', { notes: 'Updated' })).not.toThrow();
      expect(() => service.delete('123')).not.toThrow();
    });
  });
});
