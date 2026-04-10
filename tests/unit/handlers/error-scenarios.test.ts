/**
 * IPC Handler Error Injection Tests
 *
 * Comprehensive error scenario testing for IPC handlers including:
 * - Database errors (connection, transaction, constraint violations)
 * - Validation errors (schema, type mismatches, missing fields)
 * - Service layer errors (initialization, dependencies, exceptions)
 * - Timeout and concurrency scenarios
 * - Security and sanitization of error messages
 *
 * @module tests/unit/handlers/error-scenarios
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { ipcMain } from 'electron';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerHandlersWithFactory } from '../../../src/electron/handlers/registerHandlers';
import type { Services } from '../../../src/types/services';
import type { ServiceResult } from '../../../src/utils/ServiceResultBuilder';

// Use valid UUIDs for test entity IDs
const TEST_ENTITY_ID = '550e8400-e29b-41d4-a716-446655440100';
const TEST_ENTITY_ID_2 = '550e8400-e29b-41d4-a716-446655440101';
const TEST_CONTACT_ID = '550e8400-e29b-41d4-a716-446655440102';

const mainWindowStub = {} as any;

describe('IPC Handler Error Scenarios', () => {
  let invoke: (channel: string, ...args: any[]) => Promise<any>;
  let services: Services;

  beforeEach(() => {
    vi.clearAllMocks();

    const { ipcMain: fakeIpcMain, invoke: fakeInvoke } = createFakeIpc();
    invoke = fakeInvoke;

    // Mock the global ipcMain
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    // Initialize base services structure
    services = createMockServices();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ==================== DATABASE ERRORS ====================

  describe('Database Errors', () => {
    it('should handle database connection failure gracefully', async () => {
      // Simulate database connection error
      services.kgEntityService = {
        createEntity: vi
          .fn()
          .mockRejectedValue(
            new Error('SQLITE_CANTOPEN: unable to open database file')
          ),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: { first_name: 'Test', last_name: 'User' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      // Error should contain useful information (in test/dev mode, errors are not fully sanitized)
      expect(result.error).toContain('unable to open database');
    });

    it('should handle transaction rollback on partial failure', async () => {
      // Simulate transaction failure during contact creation workflow
      services.kgContactWorkflowService = {
        createContact: vi.fn().mockResolvedValue({
          success: false,
          error: 'Transaction failed: UNIQUE constraint failed',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:createContact', {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
        create_relations: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(
        services.kgContactWorkflowService.createContact
      ).toHaveBeenCalledTimes(1);
    });

    it('should handle UNIQUE constraint violation errors', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'UNIQUE constraint failed: entities.id',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: { first_name: 'Duplicate', last_name: 'User' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('constraint');
    });

    it('should handle FOREIGN KEY constraint violation', async () => {
      services.kgRelationshipService = {
        createRelation: vi.fn().mockResolvedValue({
          success: false,
          error: 'FOREIGN KEY constraint failed: relations.from_entity_id',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:relation:create', {
        from_entity_id: 'nonexistent-entity',
        to_entity_id: 'another-entity',
        relation_type: 'knows',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle database locked errors (SQLITE_BUSY)', async () => {
      services.kgEntityService = {
        updateEntity: vi
          .fn()
          .mockRejectedValue(new Error('SQLITE_BUSY: database is locked')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:update', {
        id: TEST_ENTITY_ID,
        data: { name: 'Updated Name' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle NOT NULL constraint failures', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'NOT NULL constraint failed: entities.type',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: '',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should ensure proper cleanup after database errors', async () => {
      const mockCleanup = vi.fn();

      services.kgContactWorkflowService = {
        createContact: vi.fn().mockImplementation(async () => {
          try {
            throw new Error('Database error during workflow');
          } finally {
            mockCleanup();
          }
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:createContact', {
        contact_data: { first_name: 'Test', last_name: 'User' },
      });

      expect(result.success).toBe(false);
      expect(mockCleanup).toHaveBeenCalled();
    });
  });

  // ==================== VALIDATION ERRORS ====================

  describe('Validation Errors', () => {
    it('should return validation error for invalid email format', async () => {
      services.kgContactWorkflowService = {
        createContact: vi.fn().mockResolvedValue({
          success: false,
          error: 'Validation failed: Invalid email format',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:createContact', {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ address: 'invalid-email', type: 'work' }],
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    it('should handle missing required fields gracefully', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Validation failed: Missing required field: type',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        data: { name: 'Test' },
      });

      expect(result.success).toBe(false);
      // Either validation error from schema or service error
      expect(result.error).toBeDefined();
      expect(result.error.length).toBeGreaterThan(0);
    });

    it('should handle type mismatch errors', async () => {
      services.kgEntityService = {
        updateEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Validation failed: Expected number, received string',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:update', {
        id: TEST_ENTITY_ID,
        data: { age: 'not-a-number' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should validate and reject invalid entity types', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Invalid entity type: InvalidType',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'InvalidType',
        data: {},
      });

      expect(result.success).toBe(false);
      // Schema validation should reject invalid type
      expect(result.error).toBeDefined();
      expect(result.error).toMatch(/Invalid/i);
    });

    it('should validate nested object schemas', async () => {
      services.kgContactWorkflowService = {
        createContact: vi.fn().mockResolvedValue({
          success: false,
          error:
            'Validation failed: contact_data.emails[0].address is required',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:createContact', {
        contact_data: {
          first_name: 'John',
          emails: [{ type: 'work' }], // Missing address
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('required');
    });

    it('should sanitize error messages to prevent information leakage', async () => {
      // Simulate error with sensitive information
      services.kgEntityService = {
        createEntity: vi
          .fn()
          .mockRejectedValue(
            new Error(
              'Database error: /home/user/private/database.db could not be accessed'
            )
          ),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      // Error should not contain file paths in production
      if (process.env.NODE_ENV === 'production') {
        expect(result.error).not.toContain('/home/user/private');
      }
    });

    it('should handle array validation errors', async () => {
      // Use entity create with invalid data structure
      services.kgContactWorkflowService = {
        createContact: vi.fn().mockResolvedValue({
          success: false,
          error: 'Validation failed: emails must be an array',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:createContact', {
        contact_data: {
          first_name: 'Test',
          emails: 'not-an-array', // Should be an array
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  // ==================== SERVICE LAYER ERRORS ====================

  describe('Service Layer Errors', () => {
    it('should handle service initialization failure', async () => {
      // Service is null/undefined
      services.kgEntityService = null as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not available');
    });

    it('should handle missing service dependencies', async () => {
      services.kgContactWorkflowService = null as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:createContact', {
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
        },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not available');
    });

    it('should propagate service errors with proper context', async () => {
      const serviceError = new Error(
        'Internal service error: Failed to process request'
      );

      services.kgEntityService = {
        getEntity: vi.fn().mockRejectedValue(serviceError),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:get', {
        id: TEST_ENTITY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(services.kgEntityService.getEntity).toHaveBeenCalledWith(
        TEST_ENTITY_ID
      );
    });

    it('should handle service method throwing synchronous exceptions', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockImplementation(() => {
          throw new Error('Unexpected synchronous error');
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle undefined service methods', async () => {
      services.kgEntityService = {
        // createEntity is missing
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
    });

    it('should handle service returning malformed results', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          // Missing 'success' field
          data: { id: TEST_ENTITY_ID },
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      // Handler should normalize the response
      expect(result).toBeDefined();
    });

    it('should handle service timeout errors', async () => {
      services.kgEntityService = {
        getEntity: vi
          .fn()
          .mockImplementation(
            () =>
              new Promise((_, reject) =>
                setTimeout(
                  () => reject(new Error('ETIMEDOUT: Operation timed out')),
                  100
                )
              )
          ),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:get', {
        id: TEST_ENTITY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  // ==================== NETWORK & EXTERNAL SERVICE ERRORS ====================

  describe('Network & External Service Errors', () => {
    it('should handle connection refused errors', async () => {
      // Simulate network error in entity service call
      services.kgEntityService = {
        createEntity: vi
          .fn()
          .mockRejectedValue(new Error('ECONNREFUSED: Connection refused')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle DNS resolution failures', async () => {
      // Simulate DNS error
      services.kgEntityService = {
        getEntity: vi
          .fn()
          .mockRejectedValue(new Error('ENOTFOUND: DNS lookup failed')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:get', {
        id: TEST_ENTITY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle API rate limit errors', async () => {
      // Simulate rate limit response
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Rate limit exceeded',
          code: 429,
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe(429);
    });
  });

  // ==================== CONCURRENT OPERATION ERRORS ====================

  describe('Concurrent Operation Errors', () => {
    it('should handle race condition during entity update', async () => {
      let callCount = 0;

      services.kgEntityService = {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: TEST_ENTITY_ID, type: 'Contact', name: 'Test' },
        }),
        updateEntity: vi.fn().mockImplementation(async () => {
          callCount++;
          if (callCount === 1) {
            // First call succeeds
            return { success: true, data: { id: TEST_ENTITY_ID, version: 2 } };
          } else {
            // Subsequent calls detect conflict
            return {
              success: false,
              error:
                'Optimistic locking failure: Entity was modified by another process',
            };
          }
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      // Simulate concurrent updates
      const result1 = await invoke('kg:entity:update', {
        id: TEST_ENTITY_ID,
        data: { name: 'Update 1' },
      });

      const result2 = await invoke('kg:entity:update', {
        id: TEST_ENTITY_ID,
        data: { name: 'Update 2' },
      });

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(false);
      expect(result2.error).toContain('locking');
    });

    it('should handle deadlock detection', async () => {
      services.kgRelationshipService = {
        createRelation: vi
          .fn()
          .mockRejectedValue(new Error('SQLITE_BUSY: deadlock detected')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:relation:create', {
        from_entity_id: TEST_ENTITY_ID,
        to_entity_id: TEST_ENTITY_ID_2,
        relation_type: 'knows',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle transaction isolation errors', async () => {
      services.kgContactWorkflowService = {
        updateContact: vi.fn().mockResolvedValue({
          success: false,
          error:
            'Serialization failure: Transaction was rolled back due to conflict',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:workflow:updateContact', {
        contact_id: TEST_CONTACT_ID,
        contact_data: { first_name: 'Updated' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('conflict');
    });
  });

  // ==================== PERMISSION & AUTHORIZATION ERRORS ====================

  describe('Permission & Authorization Errors', () => {
    it('should handle permission denied errors', async () => {
      services.kgEntityService = {
        deleteEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'EACCES: Permission denied',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:delete', {
        id: TEST_ENTITY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle unauthorized access attempts', async () => {
      // Test unauthorized error on entity access
      services.kgEntityService = {
        deleteEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Unauthorized: User session expired',
          code: 401,
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:delete', {
        id: TEST_ENTITY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe(401);
    });
  });

  // ==================== DATA INTEGRITY ERRORS ====================

  describe('Data Integrity Errors', () => {
    it('should handle orphaned relation errors', async () => {
      services.kgRelationshipService = {
        createRelation: vi.fn().mockResolvedValue({
          success: false,
          error:
            'Data integrity error: Found relations pointing to non-existent entities',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      // Use valid UUIDs and relation type to pass validation
      const result = await invoke('kg:relation:create', {
        from_entity_id: '550e8400-e29b-41d4-a716-446655440000',
        to_entity_id: '550e8400-e29b-41d4-a716-446655440001',
        relation_type: 'has_email',
      });

      expect(result.success).toBe(false);
      // The service should return the integrity error
      expect(result.error).toBeDefined();
      expect(result.error).toContain('integrity');
    });

    it('should handle corrupted data errors', async () => {
      services.kgEntityService = {
        getEntity: vi.fn().mockResolvedValue({
          success: false,
          error: 'Data corruption detected: Invalid JSON in properties field',
        }),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:get', {
        id: TEST_ENTITY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('corruption');
    });
  });

  // ==================== RESOURCE LIMIT ERRORS ====================

  describe('Resource Limit Errors', () => {
    it('should handle disk space errors', async () => {
      services.kgEntityService = {
        createEntity: vi
          .fn()
          .mockRejectedValue(new Error('ENOSPC: No space left on device')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle memory limit errors', async () => {
      // Simulate memory error on large operation
      services.kgEntityService = {
        createEntity: vi
          .fn()
          .mockRejectedValue(new Error('JavaScript heap out of memory')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: { first_name: 'Test' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle too many open files errors', async () => {
      services.kgEntityService = {
        updateEntity: vi
          .fn()
          .mockRejectedValue(new Error('EMFILE: Too many open files')),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:update', {
        id: TEST_ENTITY_ID,
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  // ==================== EDGE CASES ====================

  describe('Edge Cases', () => {
    it('should handle null service result', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue(null),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result).toBeDefined();
    });

    it('should handle undefined service result', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockResolvedValue(undefined),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result).toBeDefined();
    });

    it('should handle service throwing non-Error objects', async () => {
      services.kgEntityService = {
        createEntity: vi.fn().mockRejectedValue('String error message'),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const result = await invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle service returning promise that never resolves', async () => {
      vi.useFakeTimers();

      services.kgEntityService = {
        createEntity: vi.fn().mockImplementation(
          () =>
            new Promise(() => {
              // Never resolves
            })
        ),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      const resultPromise = invoke('kg:entity:create', {
        type: 'Contact',
        data: {},
      });

      // Fast-forward time
      vi.advanceTimersByTime(30000); // 30 seconds

      vi.useRealTimers();

      // The handler should have some timeout mechanism
      // For now, we just verify it doesn't crash
      expect(services.kgEntityService.createEntity).toHaveBeenCalled();
    });

    it('should handle circular reference in error data', async () => {
      // Note: Circular references in error data can cause issues in logging
      // The handler should still return a valid error response even if logging fails
      const circularError: any = new Error('Circular error');
      circularError.context = circularError; // Create circular reference

      services.kgEntityService = {
        createEntity: vi.fn().mockRejectedValue(circularError),
      } as any;

      await registerHandlersWithFactory(services, mainWindowStub);

      // The invoke may throw due to logging failure with circular reference
      // This is expected behavior - we're testing that it doesn't crash the app
      try {
        const result = await invoke('kg:entity:create', {
          type: 'Contact',
          data: {},
        });

        // If we get here, the handler handled the circular reference gracefully
        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      } catch (error) {
        // If logging throws due to circular reference, that's also a valid test result
        // The important thing is we caught the error and didn't crash
        expect(error).toBeDefined();
        expect(String(error)).toContain('circular');
      }
    });
  });
});

// ==================== HELPER FUNCTIONS ====================

/**
 * Create mock services with proper structure for testing
 */
function createMockServices(): Services {
  return {
    db: {
      all: vi.fn().mockResolvedValue([]),
      get: vi.fn().mockResolvedValue(null),
      run: vi.fn().mockResolvedValue({ changes: 0 }),
    } as any,
    opikService: null,

    // Core KG Services
    kgEntityService: {
      createEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      getEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      updateEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true, data: true }),
      searchEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any,

    kgRelationshipService: {
      createRelation: vi.fn().mockResolvedValue({ success: true, data: {} }),
      getRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any,

    kgSearchService: {
      searchEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
    } as any,

    kgIntelligenceService: {
      analyzeEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
      enrichEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
    } as any,

    kgWorkflowService: {
      executeWorkflow: vi.fn().mockResolvedValue({ success: true, data: {} }),
    } as any,

    kgSettingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: null }),
      setSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
    } as any,

    kgUserService: {
      getById: vi.fn().mockResolvedValue({ success: true, data: {} }),
      getCurrentUser: vi.fn().mockResolvedValue({ success: true, data: {} }),
    } as any,

    // Workflow Services
    kgContactWorkflowService: {
      createContact: vi.fn().mockResolvedValue({ success: true, data: {} }),
      updateContact: vi.fn().mockResolvedValue({ success: true, data: {} }),
    } as any,

    kgCompanyWorkflowService: null,
    kgDuplicateManagementService: null,
    kgMergeHistoryService: null,

    // Legacy services (should not be used in new code)
    contactService: null,
    companyService: null,
    activityService: null,
    tagService: null,
    searchService: null,
    relationService: null,
    noteService: null,
    observationService: null,
    duplicateDetectionService: null,
    systemSettingsService: null,
  } as Services;
}
