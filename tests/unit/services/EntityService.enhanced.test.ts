import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import type { DatabaseService } from '../../../src/types/services';
import type {
  Entity,
  CreateEntityOptions,
  UpdateEntityOptions,
} from '../../../src/services/kg/EntityServiceFacade';

/**
 * Comprehensive EntityService Test Suite
 *
 * Tests for PersonalFlow CRM's Knowledge Graph EntityService
 * Covers: CRUD operations, batch operations, validation, metrics, performance
 * Target Coverage: 95%+
 */
describe('EntityService - Enhanced Test Suite', () => {
  let entityService: EntityService;
  let mockDb: any;
  let performanceMetrics: any;

  // Test data factories
  const createMockContact = (overrides: any = {}): any => ({
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1-555-0123',
    company: 'Acme Corp',
    job_title: 'Software Engineer',
    ...overrides,
  });

  const createMockCompany = (overrides: any = {}): any => ({
    name: 'Acme Corporation',
    domain: 'acme.com',
    industry: 'Technology',
    size: 'medium', // Use valid enum value instead of '100-500'
    founded_year: 2010, // Use number instead of string
    ...overrides,
  });

  const createMockEntity = (
    type: string = 'Contact',
    overrides: any = {}
  ): any => ({
    id: `test-${type.toLowerCase()}-${Math.random().toString(36).substring(7)}`,
    type,
    name: type === 'Contact' ? 'John Doe' : `Test ${type}`,
    properties: type === 'Contact' ? createMockContact() : createMockCompany(),
    confidence: 1.0,
    source: 'test',
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  });

  beforeEach(() => {
    // Reset performance metrics
    performanceMetrics = {
      operations: [],
      totalTime: 0,
      operationCounts: {},
      errorCounts: {},
    };

    // Create a simple in-memory store for entities
    const entityStore: Map<string, any> = new Map();

    // Enhanced mock database with performance tracking and actual data storage
    mockDb = {
      db: {
        prepare: vi.fn().mockImplementation((sql: string) => {
          const startTime = performance.now();

          return {
            run: vi.fn().mockImplementation((...args) => {
              const endTime = performance.now();
              performanceMetrics.operations.push({
                type: 'run',
                sql: sql.substring(0, 50) + '...',
                duration: endTime - startTime,
                timestamp: Date.now(),
              });
              performanceMetrics.totalTime += endTime - startTime;
              performanceMetrics.operationCounts.run =
                (performanceMetrics.operationCounts.run || 0) + 1;

              // Handle INSERT INTO entities
              if (sql.includes('INSERT INTO entities')) {
                const id = args[0]; // First parameter is typically the ID
                const entity = {
                  id,
                  type: args[1],
                  name: args[2],
                  properties: JSON.parse(args[3] || '{}'),
                  confidence: args[4],
                  source: args[5],
                  is_current: args[6],
                  created_at: args[7],
                  updated_at: args[8],
                  created_by: args[9],
                  updated_by: args[10],
                };
                entityStore.set(id, entity);
              }

              return { changes: 1, lastInsertRowid: Date.now() };
            }),

            get: vi.fn().mockImplementation((...args) => {
              const endTime = performance.now();
              performanceMetrics.operations.push({
                type: 'get',
                sql: sql.substring(0, 50) + '...',
                duration: endTime - startTime,
                timestamp: Date.now(),
              });
              performanceMetrics.totalTime += endTime - startTime;
              performanceMetrics.operationCounts.get =
                (performanceMetrics.operationCounts.get || 0) + 1;

              // Handle SELECT by ID
              if (sql.includes('SELECT') && sql.includes('WHERE')) {
                const id = args[0]; // First parameter is typically the ID
                return entityStore.get(id) || null;
              }

              return null; // Default to null
            }),

            all: vi.fn().mockImplementation((...args) => {
              const endTime = performance.now();
              performanceMetrics.operations.push({
                type: 'all',
                sql: sql.substring(0, 50) + '...',
                duration: endTime - startTime,
                timestamp: Date.now(),
              });
              performanceMetrics.totalTime += endTime - startTime;
              performanceMetrics.operationCounts.all =
                (performanceMetrics.operationCounts.all || 0) + 1;

              return Array.from(entityStore.values());
            }),

            finalize: vi.fn(),
          };
        }),

        transaction: vi.fn().mockImplementation((fn: Function) => {
          const startTime = performance.now();
          return () => {
            try {
              const result = fn();
              const endTime = performance.now();
              performanceMetrics.operations.push({
                type: 'transaction',
                duration: endTime - startTime,
                timestamp: Date.now(),
              });
              return result;
            } catch (error) {
              performanceMetrics.errorCounts.transaction =
                (performanceMetrics.errorCounts.transaction || 0) + 1;
              throw error;
            }
          };
        }),

        pragma: vi.fn().mockReturnValue([]),
        exec: vi.fn(),
        close: vi.fn(),
      },

      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      shutdown: vi.fn().mockResolvedValue(undefined),
    };

    entityService = new EntityService(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();

    // Log performance metrics for analysis (only in verbose mode)
    if (process.env.VERBOSE_TESTS) {
      console.log('Test Performance Metrics:', {
        totalOperations: performanceMetrics.operations.length,
        totalTime: performanceMetrics.totalTime.toFixed(2) + 'ms',
        averageTime:
          performanceMetrics.operations.length > 0
            ? (
                performanceMetrics.totalTime /
                performanceMetrics.operations.length
              ).toFixed(2) + 'ms'
            : '0ms',
        operationCounts: performanceMetrics.operationCounts,
        errorCounts: performanceMetrics.errorCounts,
      });
    }
  });

  describe('Core CRUD Operations', () => {
    describe('Entity Creation', () => {
      it('should create a Contact entity with full validation', async () => {
        const contactData = createMockContact();

        const result = await entityService.createEntity({
          type: 'Contact',
          data: contactData,
          confidence: 0.95,
          source: 'manual_entry',
          userId: 'test-user',
        });

        expect(result.success).toBe(true);
        expect(result.data).toMatchObject({
          type: 'Contact',
          name: 'John Doe',
          properties: contactData,
          confidence: 0.95,
          source: 'manual_entry',
          is_current: true,
          created_by: 'test-user',
          updated_by: 'test-user',
        });

        // Verify database call
        expect(mockDb.db.prepare).toHaveBeenCalledWith(
          expect.stringContaining('INSERT INTO entities')
        );

        // Performance check
        expect(performanceMetrics.operationCounts.run).toBe(1);
      });

      it('should create a Company entity with domain validation', async () => {
        const companyData = createMockCompany();

        const result = await entityService.createEntity({
          type: 'Company',
          data: companyData,
        });

        expect(result.success).toBe(true);
        expect(result.data?.type).toBe('Company');
        expect(result.data?.name).toBe('Acme Corporation');
        expect(result.data?.properties.domain).toBe('acme.com');
      });

      it('should create Email entity with normalized address', async () => {
        const emailData = {
          address: '  JOHN.DOE@EXAMPLE.COM  ',
          type: 'work',
          is_verified: false,
        };

        const result = await entityService.createEntity({
          type: 'Email',
          data: emailData,
        });

        expect(result.success).toBe(true);
        // Email addresses are normalized to lowercase and trimmed by Zod schema
        expect(result.data?.name).toBe('john.doe@example.com');
        expect(result.data?.properties.address).toBe('john.doe@example.com');
      });

      it('should create Phone entity with international format', async () => {
        const phoneData = {
          number: '+1-555-123-4567',
          type: 'mobile',
          country_code: '+1', // Must start with + and be 1-4 digits
        };

        const result = await entityService.createEntity({
          type: 'Phone',
          data: phoneData,
        });

        expect(result.success).toBe(true);
        expect(result.data?.type).toBe('Phone');
        expect(result.data?.properties.number).toBeTruthy();
      });

      it('should create Meeting entity with video platform details', async () => {
        const meetingData = {
          title: 'Q4 Planning Session',
          start_time: '2024-12-01T14:00:00Z',
          end_time: '2024-12-01T15:00:00Z',
          video_platform: {
            type: 'zoom',
            meeting_id: '123-456-7890',
            password: 'secret123',
            join_url: 'https://zoom.us/j/1234567890',
          },
          attendees: ['john@example.com', 'jane@example.com'],
        };

        const result = await entityService.createEntity({
          type: 'Meeting',
          data: meetingData,
        });

        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('Q4 Planning Session');
        expect(result.data?.properties.video_platform.type).toBe('zoom');
      });

      it('should create Setting entity for LLM configuration', async () => {
        const settingData = {
          key: 'llm.default_model',
          value: JSON.stringify({
            provider: 'openai',
            model: 'gpt-4',
            temperature: 0.7,
            max_tokens: 1000,
          }),
          category: 'ai_configuration',
          description: 'Default LLM model settings',
          user_id: 'test-user',
          is_encrypted: false,
        };

        const result = await entityService.createEntity({
          type: 'Setting',
          data: settingData,
        });

        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('llm.default_model');
        expect(result.data?.properties.category).toBe('ai_configuration');
      });

      it('should handle entity creation with invalid data gracefully', async () => {
        const invalidData = {
          // Missing required fields
        };

        const result = await entityService.createEntity({
          type: 'Contact',
          data: invalidData,
        });

        // Should fail validation
        expect(result.success).toBe(false);
        expect(result.error).toContain('validation failed');
        expect(performanceMetrics.errorCounts.validation).toBeUndefined(); // Error handled before DB
      });

      it('should handle database errors during creation', async () => {
        mockDb.db.prepare().run.mockImplementation(() => {
          throw new Error('UNIQUE constraint failed');
        });

        const result = await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('UNIQUE constraint failed');
      });
    });

    describe('Entity Retrieval', () => {
      it('should retrieve entity by ID with full property parsing', async () => {
        const mockEntity = createMockEntity('Contact', {
          properties: JSON.stringify(createMockContact()),
          confidence: 0.92,
          source: 'api_import',
          source_metadata: JSON.stringify({ api_version: '1.0' }),
          embedding: Buffer.from([0.1, 0.2, 0.3]),
          is_encrypted: 0,
          valid_from: '2024-01-01T00:00:00Z',
          is_current: 1,
        });

        mockDb.db.prepare().get.mockReturnValue(mockEntity);

        const result = await entityService.getEntity('test-contact-123');

        expect(result.success).toBe(true);
        expect(result.data).toMatchObject({
          id: mockEntity.id,
          type: 'Contact',
          name: 'John Doe',
          properties: expect.objectContaining({
            first_name: 'John',
            last_name: 'Doe',
          }),
          confidence: 0.92,
          source: 'api_import',
          source_metadata: { api_version: '1.0' },
          is_encrypted: false,
          is_current: true,
        });

        expect(performanceMetrics.operationCounts.get).toBe(1);
      });

      it('should return null for non-existent entity', async () => {
        mockDb.db.prepare().get.mockReturnValue(null);

        const result = await entityService.getEntity('non-existent-id');

        expect(result.success).toBe(true);
        expect(result.data).toBeNull();
      });

      it('should handle malformed JSON in properties gracefully', async () => {
        const mockEntity = createMockEntity('Contact', {
          properties: 'invalid json{',
          source_metadata: null,
        });

        mockDb.db.prepare().get.mockReturnValue(mockEntity);

        const result = await entityService.getEntity('test-contact-123');

        expect(result.success).toBe(true);
        // Should handle gracefully without crashing
        expect(result.data?.id).toBe(mockEntity.id);
      });
    });

    describe('Entity Updates', () => {
      it('should update entity with temporal versioning', async () => {
        const existingEntity = createMockEntity('Contact');
        const updatedData = {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane.smith@example.com',
          phone: '+1-555-9876',
        };

        // First call gets existing entity, second call gets updated entity
        mockDb.db
          .prepare()
          .get.mockReturnValueOnce({
            ...existingEntity,
            properties: JSON.stringify(createMockContact()),
          })
          .mockReturnValueOnce({
            ...existingEntity,
            properties: JSON.stringify(updatedData),
            updated_at: new Date().toISOString(),
          });

        const result = await entityService.updateEntity({
          id: existingEntity.id,
          data: updatedData,
          confidence: 0.98,
          userId: 'update-user',
        });

        expect(result.success).toBe(true);
        expect(result.data?.properties.first_name).toBe('Jane');

        // Verify update SQL was called
        expect(mockDb.db.prepare).toHaveBeenCalledWith(
          expect.stringContaining('UPDATE entities')
        );

        expect(performanceMetrics.operationCounts.get).toBe(2); // Get existing + get updated
        expect(performanceMetrics.operationCounts.run).toBe(1); // Update
      });

      it('should fail to update non-existent entity', async () => {
        mockDb.db.prepare().get.mockReturnValue(null);

        const result = await entityService.updateEntity({
          id: 'non-existent-id',
          data: { name: 'Updated Name' },
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should handle partial updates correctly', async () => {
        const existingEntity = createMockEntity('Contact');
        mockDb.db
          .prepare()
          .get.mockReturnValueOnce({
            ...existingEntity,
            properties: JSON.stringify(createMockContact()),
          })
          .mockReturnValueOnce(existingEntity);

        const result = await entityService.updateEntity({
          id: existingEntity.id,
          name: 'Updated Name Only',
          // No data provided - should preserve existing properties
        });

        expect(result.success).toBe(true);
        expect(mockDb.db.prepare().run).toHaveBeenCalled();
      });
    });

    describe('Entity Deletion', () => {
      it('should perform soft delete with temporal tracking', async () => {
        mockDb.db.prepare().run.mockReturnValue({ changes: 1 });

        const result = await entityService.deleteEntity(
          'test-entity-123',
          'delete-user'
        );

        expect(result.success).toBe(true);

        // Verify soft delete SQL structure
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain('UPDATE entities');
        expect(sqlCall).toContain('is_current = 0');
        expect(sqlCall).toContain('valid_to = ?');
        expect(sqlCall).toContain('updated_by = ?');

        expect(performanceMetrics.operationCounts.run).toBe(1);
      });

      it('should fail to delete non-existent entity', async () => {
        mockDb.db.prepare().run.mockReturnValue({ changes: 0 });

        const result = await entityService.deleteEntity('non-existent-id');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should handle database errors during deletion', async () => {
        mockDb.db.prepare().run.mockImplementation(() => {
          throw new Error('Database lock error');
        });

        const result = await entityService.deleteEntity('test-entity-123');

        expect(result.success).toBe(false);
        expect(result.error).toContain('Database lock error');
      });
    });
  });

  describe('Advanced Query Operations', () => {
    describe('Entity Queries', () => {
      it('should query entities by type with pagination', async () => {
        const mockEntities = Array.from({ length: 5 }, (_, i) =>
          createMockEntity('Contact', { id: `contact-${i}` })
        );

        mockDb.db.prepare().all.mockReturnValue(mockEntities);

        const result = await entityService.queryEntities({
          type: 'Contact',
          limit: 10,
          offset: 0,
        });

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(5);

        // Verify SQL structure
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain('WHERE 1=1');
        expect(sqlCall).toContain('AND type = ?');
        expect(sqlCall).toContain('AND is_current = 1');
        expect(sqlCall).toContain('LIMIT ?');
      });

      it('should query entities with complex property filters', async () => {
        const mockEntities = [createMockEntity('Contact')];
        mockDb.db.prepare().all.mockReturnValue(mockEntities);

        const result = await entityService.queryEntities({
          type: 'Contact',
          properties: {
            company: 'Acme Corp',
            job_title: 'Engineer',
          },
          is_current: true,
          limit: 50,
        });

        expect(result.success).toBe(true);

        // Verify JSON extraction in SQL
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain("json_extract(properties, '$.company') = ?");
        expect(sqlCall).toContain(
          "json_extract(properties, '$.job_title') = ?"
        );
      });

      it('should search entities by name with fuzzy matching', async () => {
        const mockEntities = [
          createMockEntity('Contact', { name: 'John Doe' }),
          createMockEntity('Contact', { name: 'Johnny Doe' }),
        ];

        mockDb.db.prepare().all.mockReturnValue(mockEntities);

        const result = await entityService.searchByName('John', 'Contact');

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(2);

        // Verify LIKE query
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain('name LIKE ?');
      });

      it('should validate pagination parameters', async () => {
        const result = await entityService.queryEntities({
          type: 'Contact',
          limit: -1, // Invalid limit
          offset: -5, // Invalid offset
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Pagination validation failed');
      });

      it('should handle large result sets efficiently', async () => {
        const largeResultSet = Array.from({ length: 1000 }, (_, i) =>
          createMockEntity('Contact', { id: `contact-${i}` })
        );

        mockDb.db.prepare().all.mockReturnValue(largeResultSet);

        const startTime = performance.now();
        const result = await entityService.getEntitiesByType('Contact', 1000);
        const endTime = performance.now();

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(1000);

        // Performance assertion - should handle 1000 entities in reasonable time
        expect(endTime - startTime).toBeLessThan(100); // 100ms threshold
      });
    });

    describe('Entity Existence Checks', () => {
      it('should check entity existence efficiently', async () => {
        mockDb.db.prepare().get.mockReturnValue({ count: 1 });

        const result = await entityService.exists('test-entity-123');

        expect(result.success).toBe(true);
        expect(result.data).toBe(true);

        // Verify efficient COUNT query
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain('SELECT COUNT(*) as count');
        expect(sqlCall).toContain('WHERE id = ? AND is_current = 1');
      });

      it('should return false for non-existent entity', async () => {
        mockDb.db.prepare().get.mockReturnValue({ count: 0 });

        const result = await entityService.exists('non-existent-id');

        expect(result.success).toBe(true);
        expect(result.data).toBe(false);
      });
    });
  });

  describe('Batch Operations', () => {
    describe('Batch Entity Creation', () => {
      it('should create multiple entities in a transaction', async () => {
        const entities: CreateEntityOptions[] = [
          { type: 'Contact', data: createMockContact({ first_name: 'Alice' }) },
          { type: 'Contact', data: createMockContact({ first_name: 'Bob' }) },
          { type: 'Company', data: createMockCompany({ name: 'Tech Corp' }) },
        ];

        const result = await entityService.batchCreate(entities);

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(3);

        // Verify transaction was used
        expect(mockDb.db.transaction).toHaveBeenCalled();
        expect(performanceMetrics.operationCounts.run).toBe(3); // One for each entity
      });

      it('should handle partial failures in batch creation', async () => {
        const entities: CreateEntityOptions[] = [
          { type: 'Contact', data: createMockContact({ first_name: 'Alice' }) },
          { type: 'Contact', data: {} }, // Invalid data
          {
            type: 'Contact',
            data: createMockContact({ first_name: 'Charlie' }),
          },
        ];

        // Mock one creation to fail
        let callCount = 0;
        const originalCreateEntity =
          entityService.createEntity.bind(entityService);
        vi.spyOn(entityService, 'createEntity').mockImplementation(
          async (options) => {
            callCount++;
            if (callCount === 2) {
              return { success: false, error: 'Validation failed' };
            }
            return originalCreateEntity(options);
          }
        );

        const result = await entityService.batchCreate(entities);

        // Should still be successful overall, but with fewer entities
        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(2); // Only successful creations
      });

      it('should rollback transaction on critical errors', async () => {
        const entities: CreateEntityOptions[] = [
          { type: 'Contact', data: createMockContact() },
        ];

        // Mock transaction to throw
        mockDb.db.transaction.mockImplementation(() => {
          throw new Error('Transaction failed');
        });

        const result = await entityService.batchCreate(entities);

        expect(result.success).toBe(false);
        expect(result.error).toContain('Transaction failed');
      });
    });

    it('should handle concurrent batch operations safely', async () => {
      const entities1: CreateEntityOptions[] = [
        { type: 'Contact', data: createMockContact({ first_name: 'User1' }) },
      ];
      const entities2: CreateEntityOptions[] = [
        { type: 'Contact', data: createMockContact({ first_name: 'User2' }) },
      ];

      // Execute batches concurrently
      const [result1, result2] = await Promise.all([
        entityService.batchCreate(entities1),
        entityService.batchCreate(entities2),
      ]);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(performanceMetrics.operationCounts.run).toBe(2);
    });
  });

  describe('Temporal and Versioning Features', () => {
    describe('Entity History', () => {
      it('should retrieve complete entity history', async () => {
        const historyRecords = [
          createMockEntity('Contact', {
            id: 'contact-123',
            created_at: '2024-01-01T00:00:00Z',
            is_current: 0,
            properties: JSON.stringify({
              first_name: 'John',
              last_name: 'Doe',
              version: 1,
            }),
          }),
          createMockEntity('Contact', {
            id: 'contact-123',
            created_at: '2024-06-01T00:00:00Z',
            is_current: 0,
            properties: JSON.stringify({
              first_name: 'John',
              last_name: 'Smith',
              version: 2,
            }),
          }),
          createMockEntity('Contact', {
            id: 'contact-123',
            created_at: '2024-12-01T00:00:00Z',
            is_current: 1,
            properties: JSON.stringify({
              first_name: 'Jonathan',
              last_name: 'Smith',
              version: 3,
            }),
          }),
        ];

        mockDb.db.prepare().all.mockReturnValue(historyRecords);

        const result = await entityService.getEntityHistory('contact-123');

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(3);

        // Verify chronological order (newest first)
        expect(result.data?.[0].created_at?.toISOString()).toBe(
          '2024-12-01T00:00:00.000Z'
        );
        expect(result.data?.[2].created_at?.toISOString()).toBe(
          '2024-01-01T00:00:00.000Z'
        );

        // Verify SQL orders by created_at DESC
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain('ORDER BY created_at DESC');
      });

      it('should handle entities with no history', async () => {
        mockDb.db.prepare().all.mockReturnValue([]);

        const result = await entityService.getEntityHistory('non-existent-id');

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(0);
      });
    });
  });

  describe('Entity Type Validation and Name Extraction', () => {
    describe('Name Extraction Logic', () => {
      const testCases = [
        {
          type: 'Contact' as const,
          data: { first_name: 'John', last_name: 'Doe' },
          expected: 'John Doe',
        },
        {
          type: 'Contact' as const,
          data: { first_name: 'Madonna' }, // Single name
          expected: 'Madonna',
        },
        {
          type: 'Contact' as const,
          data: {}, // No name data
          expected: 'Unnamed Contact',
        },
        {
          type: 'Company' as const,
          data: { name: 'Acme Corporation' },
          expected: 'Acme Corporation',
        },
        {
          type: 'Company' as const,
          data: { company_name: 'Tech Startup Inc' }, // Alternative field
          expected: 'Tech Startup Inc',
        },
        {
          type: 'Company' as const,
          data: {},
          expected: 'Unnamed Company',
        },
        {
          type: 'Email' as const,
          data: { address: 'test@example.com' },
          expected: 'test@example.com',
        },
        {
          type: 'Email' as const,
          data: { email: 'alt@example.com' }, // Alternative field
          expected: 'alt@example.com',
        },
        {
          type: 'Email' as const,
          data: {},
          expected: 'unknown@email.com',
        },
        {
          type: 'Phone' as const,
          data: { number: '+1-555-123-4567' },
          expected: '+1-555-123-4567',
        },
        {
          type: 'Phone' as const,
          data: { phone: '555-123-4567' }, // Alternative field
          expected: '555-123-4567',
        },
        {
          type: 'Meeting' as const,
          data: { title: 'Quarterly Review' },
          expected: 'Quarterly Review',
        },
        {
          type: 'Meeting' as const,
          data: { subject: 'Daily Standup' }, // Alternative field
          expected: 'Daily Standup',
        },
        {
          type: 'Meeting' as const,
          data: {},
          expected: 'Untitled Meeting',
        },
        {
          type: 'Tag' as const,
          data: { name: 'Important' },
          expected: 'Important',
        },
        {
          type: 'Tag' as const,
          data: { label: 'High Priority' }, // Alternative field
          expected: 'High Priority',
        },
        {
          type: 'Setting' as const,
          data: { key: 'theme.mode' },
          expected: 'theme.mode',
        },
        {
          type: 'User' as const,
          data: { username: 'john_doe' },
          expected: 'john_doe',
        },
        {
          type: 'User' as const,
          data: { email: 'user@example.com' }, // Alternative field
          expected: 'user@example.com',
        },
        {
          type: 'VideoConferencePlatform' as const,
          data: { name: 'Zoom Pro' },
          expected: 'Zoom Pro',
        },
        {
          type: 'VideoConferencePlatform' as const,
          data: { platform: 'Microsoft Teams' }, // Custom fallback
          expected: 'Unnamed VideoConferencePlatform',
        },
      ];

      testCases.forEach(({ type, data, expected }) => {
        it(`should extract correct name for ${type} with data: ${JSON.stringify(data)}`, async () => {
          const result = await entityService.createEntity({
            type,
            data,
          });

          expect(result.success).toBe(true);
          expect(result.data?.name).toBe(expected);
        });
      });
    });

    describe('Entity Type Coverage', () => {
      const allEntityTypes = [
        'User',
        'Contact',
        'Company',
        'Tag',
        'Email',
        'Phone',
        'SocialProfile',
        'Meeting',
        'Call',
        'Note',
        'Activity',
        'Setting',
        'Preference',
        'Consent',
        'Integration',
        'VideoConferencePlatform',
        'EmailProvider',
      ] as const;

      allEntityTypes.forEach((entityType) => {
        it(`should handle ${entityType} entity creation`, async () => {
          const testData =
            entityType === 'Contact'
              ? createMockContact()
              : entityType === 'Company'
                ? createMockCompany()
                : { name: `Test ${entityType}` };

          const result = await entityService.createEntity({
            type: entityType,
            data: testData,
          });

          expect(result.success).toBe(true);
          expect(result.data?.type).toBe(entityType);
          expect(result.data?.name).toBeTruthy();
        });
      });
    });
  });

  describe('Performance and Scalability', () => {
    describe('Performance Benchmarks', () => {
      it('should create entities within performance thresholds', async () => {
        const startTime = performance.now();

        const result = await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });

        const endTime = performance.now();
        const duration = endTime - startTime;

        expect(result.success).toBe(true);
        expect(duration).toBeLessThan(50); // 50ms threshold for single entity creation
      });

      it('should handle batch operations efficiently', async () => {
        const entities: CreateEntityOptions[] = Array.from(
          { length: 100 },
          (_, i) => ({
            type: 'Contact',
            data: createMockContact({ first_name: `User${i}` }),
          })
        );

        const startTime = performance.now();
        const result = await entityService.batchCreate(entities);
        const endTime = performance.now();
        const duration = endTime - startTime;

        expect(result.success).toBe(true);
        expect(duration).toBeLessThan(1000); // 1 second threshold for 100 entities

        // Check average time per entity
        const avgTimePerEntity = duration / entities.length;
        expect(avgTimePerEntity).toBeLessThan(10); // 10ms per entity
      });

      it('should maintain performance under concurrent load', async () => {
        const concurrentOperations = Array.from({ length: 10 }, (_, i) =>
          entityService.createEntity({
            type: 'Contact',
            data: createMockContact({ first_name: `Concurrent${i}` }),
          })
        );

        const startTime = performance.now();
        const results = await Promise.all(concurrentOperations);
        const endTime = performance.now();
        const duration = endTime - startTime;

        expect(results.every((r) => r.success)).toBe(true);
        expect(duration).toBeLessThan(200); // 200ms for 10 concurrent operations
      });
    });

    describe('Memory Management', () => {
      it('should handle large property objects efficiently', async () => {
        const largeProperties = {
          ...createMockContact(),
          large_text_field: 'x'.repeat(10000), // 10KB text
          metadata: Array.from({ length: 1000 }, (_, i) => ({
            key: `item${i}`,
            value: `value${i}`,
          })),
        };

        const result = await entityService.createEntity({
          type: 'Contact',
          data: largeProperties,
        });

        expect(result.success).toBe(true);
        expect(result.data?.properties.large_text_field.length).toBe(10000);
        expect(result.data?.properties.metadata.length).toBe(1000);
      });

      it('should handle pagination for large datasets', async () => {
        // Simulate large dataset
        const largeDataset = Array.from({ length: 10000 }, (_, i) =>
          createMockEntity('Contact', { id: `contact-${i}` })
        );

        mockDb.db.prepare().all.mockReturnValue(largeDataset.slice(0, 100)); // Return first page

        const result = await entityService.queryEntities({
          type: 'Contact',
          limit: 100,
          offset: 0,
        });

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(100);

        // Verify pagination parameters were used
        const sqlCall = mockDb.db.prepare.mock.calls[0][0];
        expect(sqlCall).toContain('LIMIT ?');
      });
    });
  });

  describe('Error Handling and Edge Cases', () => {
    describe('Database Error Scenarios', () => {
      it('should handle database connection failures', async () => {
        mockDb.isConnected.mockReturnValue(false);
        mockDb.db.prepare.mockImplementation(() => {
          throw new Error('Database connection lost');
        });

        const result = await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Database connection lost');
      });

      it('should handle SQL constraint violations', async () => {
        mockDb.db.prepare().run.mockImplementation(() => {
          const error = new Error('UNIQUE constraint failed: entities.id');
          (error as any).code = 'SQLITE_CONSTRAINT_UNIQUE';
          throw error;
        });

        const result = await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('UNIQUE constraint failed');
      });

      it('should handle disk space errors', async () => {
        mockDb.db.prepare().run.mockImplementation(() => {
          const error = new Error('database or disk is full');
          (error as any).code = 'SQLITE_FULL';
          throw error;
        });

        const result = await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('disk is full');
      });
    });

    describe('Data Validation Edge Cases', () => {
      it('should handle null and undefined values gracefully', async () => {
        const dataWithNulls = {
          first_name: 'John',
          last_name: null,
          email: undefined,
          phone: '',
          company: null,
        };

        const result = await entityService.createEntity({
          type: 'Contact',
          data: dataWithNulls,
        });

        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('John'); // Should handle null last_name
      });

      it('should handle circular references in properties', async () => {
        const circularData: any = { name: 'Test' };
        circularData.self = circularData; // Create circular reference

        const result = await entityService.createEntity({
          type: 'Contact',
          data: circularData,
        });

        // Should handle gracefully without infinite loops
        expect(result.success).toBe(true);
      });

      it('should handle very long strings gracefully', async () => {
        const veryLongString = 'a'.repeat(100000); // 100KB string

        const result = await entityService.createEntity({
          type: 'Contact',
          data: {
            first_name: 'Test',
            description: veryLongString,
          },
        });

        expect(result.success).toBe(true);
        expect(result.data?.properties.description.length).toBe(100000);
      });

      it('should handle Unicode and special characters', async () => {
        const unicodeData = {
          first_name: '张三', // Chinese characters
          last_name: 'Smith',
          email: 'test@münchen.de', // German umlaut
          notes: '🚀 Rocket emoji and special chars: ñáéíóú',
        };

        const result = await entityService.createEntity({
          type: 'Contact',
          data: unicodeData,
        });

        expect(result.success).toBe(true);
        expect(result.data?.properties.first_name).toBe('张三');
        expect(result.data?.properties.notes).toContain('🚀');
      });
    });

    describe('Concurrent Access Scenarios', () => {
      it('should handle simultaneous updates to same entity', async () => {
        const entityId = 'test-entity-123';
        const existingEntity = createMockEntity('Contact', { id: entityId });

        mockDb.db.prepare().get.mockReturnValue({
          ...existingEntity,
          properties: JSON.stringify(createMockContact()),
        });

        // Simulate concurrent updates
        const update1 = entityService.updateEntity({
          id: entityId,
          data: { first_name: 'Update1' },
        });

        const update2 = entityService.updateEntity({
          id: entityId,
          data: { first_name: 'Update2' },
        });

        const [result1, result2] = await Promise.all([update1, update2]);

        // Both should succeed (last one wins in this simple implementation)
        expect(result1.success).toBe(true);
        expect(result2.success).toBe(true);
      });

      it('should handle concurrent deletions safely', async () => {
        const entityId = 'test-entity-123';

        // First deletion succeeds, second finds no entity to delete
        mockDb.db
          .prepare()
          .run.mockReturnValueOnce({ changes: 1 })
          .mockReturnValueOnce({ changes: 0 });

        const delete1 = entityService.deleteEntity(entityId);
        const delete2 = entityService.deleteEntity(entityId);

        const [result1, result2] = await Promise.all([delete1, delete2]);

        expect(result1.success).toBe(true);
        expect(result2.success).toBe(false);
        expect(result2.error).toContain('not found');
      });
    });
  });

  describe('Integration and Service Lifecycle', () => {
    describe('Service Initialization', () => {
      it('should initialize service successfully', async () => {
        const newService = new EntityService(mockDb as DatabaseService);

        // Should not throw during construction
        expect(newService).toBeInstanceOf(EntityService);
      });

      it('should handle initialization with invalid database', async () => {
        const invalidDb = null as any;

        expect(() => new EntityService(invalidDb)).not.toThrow();
        // Error should be caught during first database operation
      });
    });

    describe('Service Metrics Collection', () => {
      it('should collect performance metrics for all operations', async () => {
        // Perform various operations
        await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });
        await entityService.getEntity('test-id');
        await entityService.queryEntities({ type: 'Contact' });

        // Check that metrics were collected
        expect(performanceMetrics.operations.length).toBeGreaterThan(0);
        expect(performanceMetrics.totalTime).toBeGreaterThan(0);
        expect(performanceMetrics.operationCounts.run).toBeGreaterThan(0);
      });

      it('should track error rates', async () => {
        // Cause an error
        mockDb.db.prepare().run.mockImplementation(() => {
          throw new Error('Test error');
        });

        await entityService.createEntity({
          type: 'Contact',
          data: createMockContact(),
        });

        // Error should be handled gracefully
        expect(performanceMetrics.operations.length).toBeGreaterThan(0);
      });
    });
  });

  describe('Real-world Usage Scenarios', () => {
    describe('Contact Management Workflow', () => {
      it('should handle complete contact lifecycle', async () => {
        // 1. Create contact
        const contactData = createMockContact();
        const createResult = await entityService.createEntity({
          type: 'Contact',
          data: contactData,
          userId: 'user-123',
        });
        expect(createResult.success).toBe(true);
        const contactId = createResult.data!.id;

        // 2. Retrieve contact
        mockDb.db.prepare().get.mockReturnValue({
          ...createMockEntity('Contact', { id: contactId }),
          properties: JSON.stringify(contactData),
        });

        const getResult = await entityService.getEntity(contactId);
        expect(getResult.success).toBe(true);
        expect(getResult.data?.properties.first_name).toBe('John');

        // 3. Update contact
        const updatedData = { ...contactData, job_title: 'Senior Engineer' };
        mockDb.db
          .prepare()
          .get.mockReturnValueOnce({
            ...createMockEntity('Contact', { id: contactId }),
            properties: JSON.stringify(contactData),
          })
          .mockReturnValueOnce({
            ...createMockEntity('Contact', { id: contactId }),
            properties: JSON.stringify(updatedData),
          });

        const updateResult = await entityService.updateEntity({
          id: contactId,
          data: updatedData,
          userId: 'user-123',
        });
        expect(updateResult.success).toBe(true);

        // 4. Soft delete contact
        mockDb.db.prepare().run.mockReturnValue({ changes: 1 });
        const deleteResult = await entityService.deleteEntity(
          contactId,
          'user-123'
        );
        expect(deleteResult.success).toBe(true);
      });
    });

    describe('Bulk Data Import Scenario', () => {
      it('should efficiently import large datasets', async () => {
        const importData: CreateEntityOptions[] = [
          // Mix of different entity types
          ...Array.from({ length: 50 }, (_, i) => ({
            type: 'Contact' as const,
            data: createMockContact({ first_name: `User${i}` }),
          })),
          ...Array.from({ length: 10 }, (_, i) => ({
            type: 'Company' as const,
            data: createMockCompany({ name: `Company${i}` }),
          })),
          ...Array.from({ length: 20 }, (_, i) => ({
            type: 'Email' as const,
            data: { address: `user${i}@example.com` },
          })),
        ];

        const result = await entityService.batchCreate(importData);

        expect(result.success).toBe(true);
        expect(result.data?.length).toBe(80);

        // Should use transaction for efficiency
        expect(mockDb.db.transaction).toHaveBeenCalled();
      });
    });
  });
});
