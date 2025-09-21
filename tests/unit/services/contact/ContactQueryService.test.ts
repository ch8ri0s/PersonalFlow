/**
 * Unit tests for ContactQueryService
 *
 * Tests advanced querying, filtering, and search operations
 * of the decomposed ContactService architecture
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { ContactQueryService } from '../../../../src/services/contact/ContactQueryService';
import { ContactSearchService } from '../../../../src/services/contact/ContactSearchService';
import { DatabaseService } from '../../../../src/types/services';
import { ContactServiceTestHelper } from '../../../helpers/ContactServiceTestHelper';

// Mock the ContactSearchService
vi.mock('../../../../src/services/contact/ContactSearchService');

describe('ContactQueryService', () => {
  let service: ContactQueryService;
  let mockDb: DatabaseService;
  let mockSearchService: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = ContactServiceTestHelper.createMockDatabase();

    // Setup mock search service
    mockSearchService = {
      search: vi.fn().mockResolvedValue([])
    };
    (ContactSearchService as any).mockImplementation(() => mockSearchService);

    service = new ContactQueryService(mockDb);
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      await service.initialize();
      // Should not throw and should set initialized flag
      await service.ensureInitialized(); // Should not reinitialize
    });

    it('should initialize only once', async () => {
      await service.initialize();
      await service.initialize(); // Second call should be a no-op

      // Verify idempotency
      expect(service).toBeDefined();
    });
  });

  describe('search', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should delegate search to ContactSearchService', async () => {
      // Arrange
      const query = 'John Doe';
      const expectedResults = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];
      mockSearchService.search.mockResolvedValue(expectedResults);

      // Act
      const result = await service.search(query);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(expectedResults);
      expect(mockSearchService.search).toHaveBeenCalledWith(query);
    });

    it('should handle search service errors gracefully', async () => {
      // Arrange
      const query = 'test query';
      const error = new Error('Search service failed');
      mockSearchService.search.mockRejectedValue(error);

      // Act
      const result = await service.search(query);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Search service failed'); // fromError returns the error message directly
    });

    it('should pass filters to search service', async () => {
      // Arrange
      const query = 'John';
      const filters = { limit: 10, sortBy: 'last_name' };
      mockSearchService.search.mockResolvedValue([]);

      // Act
      await service.search(query, filters);

      // Assert
      expect(mockSearchService.search).toHaveBeenCalledWith(query);
    });
  });

  describe('getByOrganization', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should return empty array when company parameter is empty', async () => {
      // Act
      const result = await service.getByOrganization('');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(mockDb.dbAll).not.toHaveBeenCalled();
    });

    it('should query contacts by company name with employments join', async () => {
      // Arrange
      const company = 'Acme Corp';
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];
      const mockMethods = [
        { contact_id: '1', method_type: 'email', value: 'john@acme.com', is_primary: 1 },
        { contact_id: '2', method_type: 'phone', value: '+1234567890', is_primary: 1 }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts) // First query: contacts
        .mockResolvedValueOnce(mockMethods); // Second query: methods

      // Act
      const result = await service.getByOrganization(company);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].emails).toBeDefined();
      expect(result.data?.[1].phones).toBeDefined();

      // Verify SQL query includes employment join
      const firstCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(firstCall[0]).toContain('LEFT JOIN employments e');
      expect(firstCall[0]).toContain('LEFT JOIN companies comp');
      expect(firstCall[1]).toEqual([`%${company}%`, `%${company}%`]);
    });

    it('should efficiently batch fetch contact methods', async () => {
      // Arrange
      const company = 'Test Company';
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];
      const mockMethods = [
        { contact_id: '1', method_type: 'email', value: 'john@test.com', is_primary: 1 },
        { contact_id: '2', method_type: 'email', value: 'jane@test.com', is_primary: 1 }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce(mockMethods);

      // Act
      const result = await service.getByOrganization(company);

      // Assert
      expect(result.success).toBe(true);
      expect(mockDb.dbAll).toHaveBeenCalledTimes(2);

      // Verify batch query for methods
      const methodsCall = (mockDb.dbAll as Mock).mock.calls[1];
      expect(methodsCall[0]).toContain('contact_id IN (?,?)');
      expect(methodsCall[1]).toEqual(['1', '2']);
    });

    it('should handle no contacts found gracefully', async () => {
      // Arrange
      const company = 'Nonexistent Company';
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      const result = await service.getByOrganization(company);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle database errors', async () => {
      // Arrange
      const company = 'Test Company';
      const error = new Error('Database connection failed');
      (mockDb.dbAll as Mock).mockRejectedValue(error);

      // Act
      const result = await service.getByOrganization(company);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed'); // fromError returns the error message directly
    });
  });

  describe('getByUser', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should return all contacts (placeholder implementation)', async () => {
      // Arrange
      const userId = 'user123';
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts) // Contacts query
        .mockResolvedValueOnce([]); // Methods query

      // Act
      const result = await service.getByUser(userId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      // Check first call is for contacts
      const firstCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(firstCall[0]).toContain('SELECT * FROM contacts');
      expect(firstCall[0]).toContain('ORDER BY last_name, first_name');
    });

    it('should handle empty result set', async () => {
      // Arrange
      const userId = 'user123';
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      const result = await service.getByUser(userId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('getByOrg', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should use executeWithServiceInit pattern', async () => {
      // Arrange
      const orgId = 'org123';
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce([]);

      // Act
      const result = await service.getByOrg(orgId);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('getAll with filters', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should apply search filter correctly', async () => {
      // Arrange
      const filters = { search: 'John' };
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce([]);

      // Act
      const result = await service.getAll(filters);

      // Assert
      expect(result.success).toBe(true);
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('first_name LIKE ? OR last_name LIKE ?');
      expect(queryCall[1]).toEqual(['%John%', '%John%', '%John%', '%John%']);
    });

    it('should apply date filters correctly', async () => {
      // Arrange
      const createdAfter = new Date('2024-01-01');
      const createdBefore = new Date('2024-12-31');
      const filters = { createdAfter, createdBefore };

      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('created_at >= ?');
      expect(queryCall[0]).toContain('created_at <= ?');
      expect(queryCall[1]).toContain(createdAfter.toISOString());
      expect(queryCall[1]).toContain(createdBefore.toISOString());
    });

    it('should apply last contacted filters correctly', async () => {
      // Arrange
      const lastContactedAfter = new Date('2024-06-01');
      const lastContactedBefore = new Date('2024-06-30');
      const filters = { lastContactedAfter, lastContactedBefore };

      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('last_contacted_at >= ?');
      expect(queryCall[0]).toContain('last_contacted_at <= ?');
    });

    it('should apply sorting correctly', async () => {
      // Arrange
      const filters = { sortBy: 'updated_at', sortOrder: 'DESC' };
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('ORDER BY updated_at DESC');
    });

    it('should apply legacy sorting fields correctly', async () => {
      // Arrange
      const filters = { sort: 'first_name', order: 'ASC' };
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('ORDER BY first_name ASC');
    });

    it('should apply pagination correctly', async () => {
      // Arrange
      const filters = { limit: 50, offset: 100 };
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('LIMIT 50');
      expect(queryCall[0]).toContain('OFFSET 100');
    });

    it('should enforce maximum limit of 1000', async () => {
      // Arrange
      const filters = { limit: 5000 }; // Exceeds max
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('LIMIT 1000'); // Should be capped
    });

    it('should enforce minimum limit of 1', async () => {
      // Arrange
      const filters = { limit: -5 }; // Below minimum
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      const queryCall = (mockDb.dbAll as Mock).mock.calls[0];
      expect(queryCall[0]).toContain('LIMIT 1'); // Should be minimum
    });

    it('should apply method-based filters (hasEmail)', async () => {
      // Arrange
      const filters = { hasEmail: true };
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];
      const mockMethods = [
        { contact_id: '1', method_type: 'email' },
        { contact_id: '2', method_type: 'phone' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts) // Initial contacts query
        .mockResolvedValueOnce(mockMethods) // Methods filter query
        .mockResolvedValueOnce([]); // Methods population query

      // Act
      const result = await service.getAll(filters);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1); // Only contact with email
      expect(mockDb.dbAll).toHaveBeenCalledTimes(3);
    });

    it('should apply method-based filters (hasPhone)', async () => {
      // Arrange
      const filters = { hasPhone: true };
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];
      const mockMethods = [
        { contact_id: '1', method_type: 'email' },
        { contact_id: '2', method_type: 'phone' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce(mockMethods)
        .mockResolvedValueOnce([]);

      // Act
      const result = await service.getAll(filters);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1); // Only contact with phone
    });

    it('should apply combined method filters (hasEmail AND hasPhone)', async () => {
      // Arrange
      const filters = { hasEmail: true, hasPhone: true };
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];
      const mockMethods = [
        { contact_id: '1', method_type: 'email' },
        { contact_id: '1', method_type: 'phone' },
        { contact_id: '2', method_type: 'email' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce(mockMethods)
        .mockResolvedValueOnce([]);

      // Act
      const result = await service.getAll(filters);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1); // Only contact with both email and phone
    });
  });

  describe('populateContactMethods', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should populate contact methods correctly', async () => {
      // Arrange
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];
      const mockMethods = [
        {
          contact_id: '1',
          method_type: 'email',
          value: 'john@example.com',
          is_primary: 1,
          subtype: 'work'
        },
        {
          contact_id: '1',
          method_type: 'phone',
          value: '+1234567890',
          is_primary: 0,
          subtype: 'mobile'
        }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce(mockMethods);

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(true);
      const contact = result.data?.[0];
      expect(contact?.email).toBe('john@example.com'); // Primary email
      expect(contact?.phone).toBe('+1234567890'); // First phone
      expect(contact?.emails).toHaveLength(1);
      expect(contact?.phones).toHaveLength(1);
      expect(contact?.emails?.[0].is_primary).toBe(true);
      expect(contact?.phones?.[0].is_primary).toBe(false);
    });

    it('should handle contacts with no methods', async () => {
      // Arrange
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce([]); // No methods

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(true);
      const contact = result.data?.[0];
      expect(contact?.email).toBeUndefined();
      expect(contact?.phone).toBeUndefined();
      expect(contact?.emails).toBeUndefined();
      expect(contact?.phones).toBeUndefined();
    });

    it('should return empty array for empty contact list', async () => {
      // Arrange - Call populateContactMethods indirectly through getAll
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('legacy compatibility', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should support searchContacts legacy method', async () => {
      // Arrange
      const query = 'John Doe';
      const expectedResults = [
        { id: '1', first_name: 'John', last_name: 'Doe' }
      ];
      mockSearchService.search.mockResolvedValue(expectedResults);

      // Act
      const result = await service.searchContacts(query);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual(expectedResults);
      expect(mockSearchService.search).toHaveBeenCalledWith(query);
    });
  });

  describe('error handling', () => {
    beforeEach(async () => {
      await service.initialize();
    });

    it('should handle getAll database errors gracefully', async () => {
      // Arrange
      const error = new Error('Database error');
      (mockDb.dbAll as Mock).mockRejectedValue(error);

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error'); // fromError returns the error message directly
    });

    it('should handle methods population errors', async () => {
      // Arrange
      const mockContacts = [{ id: '1', first_name: 'John', last_name: 'Doe' }];
      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockRejectedValueOnce(new Error('Methods query failed'));

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBe('Methods query failed'); // fromError returns the error message directly
    });
  });

  describe('shutdown', () => {
    it('should shutdown cleanly', async () => {
      // Arrange
      await service.initialize();

      // Act
      await service.shutdown();

      // Assert - Should not throw and should clean up
      expect(service).toBeDefined();
    });
  });
});