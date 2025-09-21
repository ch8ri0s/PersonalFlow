/**
 * Unit tests for ContactCoreService
 *
 * Tests the core CRUD operations of the decomposed ContactService
 */

import { describe, it, expect, beforeEach, vi, Mock } from 'vitest';
import { ContactCoreService } from '../../../../src/services/contact/ContactCoreService';
import { DatabaseService } from '../../../../src/types/services';

// Mock database service
const createMockDatabase = (): DatabaseService => {
  return {
    dbGet: vi.fn(),
    dbAll: vi.fn(),
    dbRun: vi.fn(),
    beginTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    rollbackTransaction: vi.fn(),
  } as unknown as DatabaseService;
};

describe('ContactCoreService', () => {
  let service: ContactCoreService;
  let mockDb: DatabaseService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = createMockDatabase();
    service = new ContactCoreService(mockDb);
  });

  describe('initialize', () => {
    it('should initialize successfully when database is connected', async () => {
      // Arrange
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);

      // Act
      await service.initialize();

      // Assert
      expect(mockDb.dbGet).toHaveBeenCalledWith('SELECT 1 as test');
    });

    it('should not re-initialize if already initialized', async () => {
      // Arrange
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);

      // Act
      await service.initialize();
      await service.initialize();

      // Assert - should only be called once
      expect(mockDb.dbGet).toHaveBeenCalledTimes(1);
    });
  });

  describe('create', () => {
    beforeEach(async () => {
      // Initialize service for each test
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);
      await service.initialize();
    });

    it('should create a contact successfully', async () => {
      // Arrange
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1234567890'
      };

      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.create(contactData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.first_name).toBe('John');
      expect(result.data?.last_name).toBe('Doe');
    });

    it('should fail when first name or last name is missing', async () => {
      // Arrange
      const contactData = {
        email: 'john.doe@example.com'
      };

      // Act
      const result = await service.create(contactData);

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
    });
  });

  describe('getById', () => {
    beforeEach(async () => {
      // Initialize service for each test
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);
      await service.initialize();
    });

    it('should return a contact when found', async () => {
      // Arrange
      const mockContact = {
        id: '123',
        first_name: 'John',
        last_name: 'Doe',
        display_name: 'John Doe',
        notes: 'Test notes',
        bio: 'Test bio',
        created_at: '2024-01-01',
        updated_at: '2024-01-01'
      };

      const mockMethods = [
        {
          method_type: 'email',
          value: 'john@example.com',
          is_primary: 1,
          subtype: 'work'
        }
      ];

      (mockDb.dbGet as Mock).mockResolvedValue(mockContact);
      (mockDb.dbAll as Mock).mockResolvedValue(mockMethods);

      // Act
      const result = await service.getById('123');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe('123');
      expect(result.data?.first_name).toBe('John');
      expect(result.data?.email).toBe('john@example.com');
    });

    it('should return null when contact not found', async () => {
      // Arrange
      (mockDb.dbGet as Mock).mockResolvedValue(null);

      // Act
      const result = await service.getById('999');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should return null when ID is empty', async () => {
      // Act
      const result = await service.getById('');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
      // dbGet is called during initialization, not for the empty ID check
      expect(mockDb.dbGet).toHaveBeenCalledTimes(1); // Only initialization call
    });
  });

  describe('update', () => {
    beforeEach(async () => {
      // Initialize service for each test
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);
      await service.initialize();
    });

    it('should update a contact successfully', async () => {
      // Arrange
      const existingContact = {
        id: '123',
        first_name: 'John',
        last_name: 'Doe'
      };

      const updateData = {
        first_name: 'Jane',
        notes: 'Updated notes'
      };

      // Mock getById to return existing contact
      (mockDb.dbGet as Mock)
        .mockResolvedValueOnce({ test: 1 }) // For initialization
        .mockResolvedValueOnce(existingContact) // For getById check
        .mockResolvedValueOnce({ ...existingContact, ...updateData }); // For updated contact

      (mockDb.dbAll as Mock).mockResolvedValue([]);
      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.update('123', updateData);

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(mockDb.dbRun).toHaveBeenCalled();
    });

    it('should fail when contact does not exist', async () => {
      // Arrange
      (mockDb.dbGet as Mock)
        .mockResolvedValueOnce({ test: 1 }) // For initialization
        .mockResolvedValueOnce(null); // Contact not found

      // Act
      const result = await service.update('999', { notes: 'New notes' });

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact not found');
    });
  });

  describe('delete', () => {
    beforeEach(async () => {
      // Initialize service for each test
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);
      await service.initialize();
    });

    it('should delete a contact successfully', async () => {
      // Arrange
      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 1 });

      // Act
      const result = await service.delete('123');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
      expect(mockDb.dbRun).toHaveBeenCalledWith(
        'DELETE FROM contacts WHERE id = ?',
        ['123']
      );
    });

    it('should return false when contact not found', async () => {
      // Arrange
      (mockDb.dbRun as Mock).mockResolvedValue({ changes: 0 });

      // Act
      const result = await service.delete('999');

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  describe('getAll', () => {
    beforeEach(async () => {
      // Initialize service for each test
      (mockDb.dbGet as Mock).mockResolvedValue({ test: 1 });
      (mockDb.beginTransaction as Mock).mockResolvedValue(undefined);
      (mockDb.commitTransaction as Mock).mockResolvedValue(undefined);
      await service.initialize();
    });

    it('should return all contacts with methods populated', async () => {
      // Arrange
      const mockContacts = [
        { id: '1', first_name: 'John', last_name: 'Doe' },
        { id: '2', first_name: 'Jane', last_name: 'Smith' }
      ];

      const mockMethods = [
        { contact_id: '1', method_type: 'email', value: 'john@example.com', is_primary: 1 },
        { contact_id: '2', method_type: 'phone', value: '+1234567890', is_primary: 1 }
      ];

      (mockDb.dbAll as Mock)
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce(mockMethods);

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].email).toBe('john@example.com');
      expect(result.data?.[1].phone).toBe('+1234567890');
    });

    it('should return empty array when no contacts found', async () => {
      // Arrange
      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      const result = await service.getAll();

      // Assert
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should apply filters correctly', async () => {
      // Arrange
      const filters = {
        limit: 10,
        offset: 5,
        sortBy: 'updated_at',
        order: 'DESC'
      };

      (mockDb.dbAll as Mock).mockResolvedValue([]);

      // Act
      await service.getAll(filters);

      // Assert
      expect(mockDb.dbAll).toHaveBeenCalled();
      const callArgs = (mockDb.dbAll as Mock).mock.calls[0];
      const query = callArgs[0] as string;

      // Check that query contains expected clauses
      expect(query).toContain('ORDER BY c.updated_at DESC');
      expect(query).toContain('LIMIT 10');
      expect(query).toContain('OFFSET 5');
    });
  });
});