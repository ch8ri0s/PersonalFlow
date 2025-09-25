import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityService } from '../EntityService';
import { ValidationService } from '../ValidationService';
import type { DatabaseService } from '../../../types/services';

/**
 * EntityService Integration Tests
 * Tests core CRUD operations with proper validation and security
 */
describe('EntityService Integration Tests', () => {
  let entityService: EntityService;
  let mockDb: DatabaseService;

  beforeEach(async () => {
    // Create comprehensive mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
          get: vi.fn().mockReturnValue(null),
          all: vi.fn().mockReturnValue([]),
        }),
        transaction: vi.fn().mockImplementation((fn) => fn()),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn().mockResolvedValue(null),
    } as any;

    entityService = new EntityService(mockDb);
    await entityService.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Entity Creation', () => {
    it('should create a valid contact entity', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-123-4567',
        company: 'Tech Corp',
      };

      // Mock successful database insert
      (mockDb.db as any).prepare().get.mockReturnValueOnce({
        id: 'contact-123',
        type: 'Contact',
        name: 'John Doe',
        properties: JSON.stringify(contactData),
        confidence: 1.0,
        is_current: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      const result = await entityService.createEntity({
        type: 'Contact',
        data: contactData,
        userId: 'user-123',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.type).toBe('Contact');
      expect(result.data?.name).toBe('John Doe');
      expect(result.data?.properties).toEqual(contactData);

      // Verify database was called correctly
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities')
      );
    });

    it('should create a company entity with validation', async () => {
      const companyData = {
        name: 'Tech Corp Inc',
        website: 'https://techcorp.com',
        industry: 'Technology',
        size: 'medium',
        employee_count: 150,
      };

      // Mock successful database insert
      (mockDb.db as any).prepare().get.mockReturnValueOnce({
        id: 'company-456',
        type: 'Company',
        name: 'Tech Corp Inc',
        properties: JSON.stringify(companyData),
        confidence: 1.0,
        is_current: true,
        created_at: new Date().toISOString(),
      });

      const result = await entityService.createEntity({
        type: 'Company',
        data: companyData,
        userId: 'user-123',
      });

      expect(result.success).toBe(true);
      expect(result.data?.type).toBe('Company');
      expect(result.data?.name).toBe('Tech Corp Inc');
    });

    it('should validate and sanitize malicious input', async () => {
      const maliciousData = {
        first_name: 'John<script>alert("xss")</script>',
        last_name: 'Doe; DROP TABLE entities; --',
        email: 'john@example.com',
        bio: 'Bio with <img src=x onerror=alert(1)> injection',
      };

      const result = await entityService.createEntity({
        type: 'Contact',
        data: maliciousData,
        userId: 'user-123',
      });

      // Should succeed after sanitization
      expect(result.success).toBe(true);

      // Verify database insert was called (validation passed)
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities')
      );
    });

    it('should reject invalid entity data', async () => {
      const invalidData = {
        // Missing required company name
        website: 'https://example.com',
        industry: 'Technology',
      };

      const result = await entityService.createEntity({
        type: 'Company',
        data: invalidData,
        userId: 'user-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('validation');
    });
  });

  describe('Entity Retrieval', () => {
    it('should retrieve entity by ID', async () => {
      const entityId = 'contact-123';
      const mockEntity = {
        id: entityId,
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","last_name":"Doe"}',
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
      };

      (mockDb.db as any).prepare().get.mockReturnValueOnce(mockEntity);

      const result = await entityService.getEntity(entityId);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.id).toBe(entityId);
      expect(result.data?.type).toBe('Contact');
      expect(result.data?.properties.first_name).toBe('John');
    });

    it('should return null for non-existent entity', async () => {
      (mockDb.db as any).prepare().get.mockReturnValueOnce(null);

      const result = await entityService.getEntity('non-existent');

      expect(result.success).toBe(true);
      expect(result.data).toBe(null);
    });
  });

  describe('Entity Queries', () => {
    it('should query entities by type', async () => {
      const mockEntities = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"first_name":"John","last_name":"Doe"}',
          is_current: 1,
          created_at: new Date().toISOString(),
        },
        {
          id: 'contact-2',
          type: 'Contact',
          name: 'Jane Smith',
          properties: '{"first_name":"Jane","last_name":"Smith"}',
          is_current: 1,
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockEntities);

      const result = await entityService.queryEntities({
        type: 'Contact',
        limit: 10,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.length).toBe(2);
      expect(result.data?.[0].type).toBe('Contact');
      expect(result.data?.[1].type).toBe('Contact');
    });

    it('should handle pagination correctly', async () => {
      const mockEntities = Array.from({ length: 5 }, (_, i) => ({
        id: `contact-${i}`,
        type: 'Contact',
        name: `Contact ${i}`,
        properties: `{"name":"Contact ${i}"}`,
        is_current: 1,
        created_at: new Date().toISOString(),
      }));

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockEntities);

      const result = await entityService.queryEntities({
        type: 'Contact',
        limit: 10,
        offset: 0,
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(5);

      // Verify SQL contains LIMIT and OFFSET
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/LIMIT.*OFFSET/i)
      );
    });

    it('should filter by properties', async () => {
      const mockResult = [
        {
          id: 'contact-1',
          type: 'Contact',
          name: 'John Doe',
          properties: '{"first_name":"John","company":"TechCorp"}',
          is_current: 1,
          created_at: new Date().toISOString(),
        },
      ];

      (mockDb.db as any).prepare().all.mockReturnValueOnce(mockResult);

      const result = await entityService.queryEntities({
        type: 'Contact',
        properties: { company: 'TechCorp' },
      });

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1);

      // Verify JSON extraction was used in query
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/json_extract/i)
      );
    });
  });

  describe('Entity Updates', () => {
    it('should update existing entity', async () => {
      const entityId = 'contact-123';
      const existingEntity = {
        id: entityId,
        type: 'Contact',
        name: 'John Doe',
        properties: '{"first_name":"John","last_name":"Doe"}',
        confidence: 1.0,
        is_current: 1,
        created_at: new Date().toISOString(),
      };

      // Mock existing entity retrieval
      (mockDb.db as any)
        .prepare()
        .get.mockReturnValueOnce(existingEntity) // For getEntity call
        .mockReturnValueOnce({
          // For updated entity
          ...existingEntity,
          name: 'John Smith',
          properties: '{"first_name":"John","last_name":"Smith"}',
        });

      const result = await entityService.updateEntity({
        id: entityId,
        data: { first_name: 'John', last_name: 'Smith' },
        userId: 'user-123',
      });

      expect(result.success).toBe(true);
      expect(result.data?.properties.last_name).toBe('Smith');

      // Verify update SQL was called
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE entities')
      );
    });

    it('should fail to update non-existent entity', async () => {
      (mockDb.db as any).prepare().get.mockReturnValueOnce(null);

      const result = await entityService.updateEntity({
        id: 'non-existent',
        data: { name: 'Updated' },
        userId: 'user-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Entity Deletion', () => {
    it('should soft delete entity', async () => {
      const entityId = 'contact-123';

      (mockDb.db as any).prepare().run.mockReturnValueOnce({ changes: 1 });

      const result = await entityService.deleteEntity(entityId, 'user-123');

      expect(result.success).toBe(true);

      // Verify soft delete (update is_current to 0)
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringMatching(/UPDATE.*is_current.*0/i)
      );
    });

    it('should fail to delete non-existent entity', async () => {
      (mockDb.db as any).prepare().run.mockReturnValueOnce({ changes: 0 });

      const result = await entityService.deleteEntity('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Batch Operations', () => {
    it('should handle batch entity creation', async () => {
      const entities = [
        {
          type: 'Contact' as const,
          data: { first_name: 'John', email: 'john@example.com' },
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Jane', email: 'jane@example.com' },
        },
      ];

      // Mock successful batch creation
      entityService.createEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'contact-1',
            type: 'Contact',
            properties: entities[0].data,
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'contact-2',
            type: 'Contact',
            properties: entities[1].data,
          },
        });

      const result = await entityService.batchCreate(entities);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(entityService.createEntity).toHaveBeenCalledTimes(2);
    });

    it('should handle partial batch failures gracefully', async () => {
      const entities = [
        {
          type: 'Contact' as const,
          data: { first_name: 'John', email: 'john@example.com' },
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Invalid' }, // Missing required data
        },
      ];

      // Mock partial success
      entityService.createEntity = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'contact-1', type: 'Contact' },
        })
        .mockResolvedValueOnce({
          success: false,
          error: 'Validation failed',
        });

      const result = await entityService.batchCreate(entities);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(1); // Only successful ones
    });
  });

  describe('Security and Validation', () => {
    it('should prevent SQL injection in entity properties', async () => {
      const maliciousData = {
        first_name: "John'; DROP TABLE entities; --",
        last_name: 'Doe',
        email: 'john@example.com',
      };

      const result = await entityService.createEntity({
        type: 'Contact',
        data: maliciousData,
        userId: 'user-123',
      });

      // Should succeed after sanitization
      expect(result.success).toBe(true);

      // Verify malicious SQL was sanitized
      const calledWith = (mockDb.db.prepare as any).mock.calls[0][0];
      expect(calledWith).not.toContain('DROP TABLE');
    });

    it('should validate entity type boundaries', async () => {
      try {
        await entityService.createEntity({
          type: 'InvalidType' as any,
          data: { name: 'Test' },
          userId: 'user-123',
        });
        expect.fail('Should have thrown for invalid entity type');
      } catch (error) {
        expect((error as Error).message).toContain('validation');
      }
    });

    it('should handle large property objects safely', async () => {
      const largeData = {
        first_name: 'John',
        description: 'A'.repeat(10000), // Large text field
      };

      const result = await entityService.createEntity({
        type: 'Contact',
        data: largeData,
        userId: 'user-123',
      });

      // Should handle large data appropriately
      expect(result.success).toBe(true);
    });
  });
});
