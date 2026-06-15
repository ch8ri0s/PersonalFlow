/**
 * BulkImportService Unit Tests
 *
 * Tests for bulk import operations with batching, deduplication, and error handling.
 *
 * Coverage areas:
 * - Input validation (entity_type, data structure, type-specific requirements)
 * - Batch processing (batch_size, progress tracking)
 * - Duplicate detection (auto_deduplicate option)
 * - Error handling (fail_on_error, batch failures)
 * - Progress callbacks
 * - CSV import orchestration
 * - Import statistics calculation
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { BulkImportService } from '../../../../../src/services/kg/workflows/BulkImportService';
import type {
  BulkImportItem,
  BulkImportOptions,
} from '../../../../../src/services/kg/workflows/helpers/types';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/types/kg';

// Helper to create test entities
function createTestEntity(
  type: string,
  overrides: Partial<Entity> = {}
): Entity {
  return {
    id:
      overrides.id ||
      `${type.toLowerCase()}-${Math.random().toString(36).substr(2, 9)}`,
    type,
    properties: overrides.properties || {},
    confidence: overrides.confidence || 1.0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
    ...overrides,
  } as Entity;
}

// Helper to create bulk import items
function createImportItem(
  entityType: string,
  data: Record<string, any>,
  options: Partial<BulkImportItem> = {}
): BulkImportItem {
  return {
    entity_type: entityType as any,
    data,
    ...options,
  };
}

describe('BulkImportService', () => {
  let bulkImportService: BulkImportService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockRelationshipService: any;
  let mockSearchService: any;
  let mockTransactionManager: any;

  beforeEach(() => {
    // Mock DatabaseService
    mockDb = {} as DatabaseService;

    // Mock EntityService
    mockEntityService = {
      createEntity: vi.fn(),
      updateEntity: vi.fn(),
      getEntity: vi.fn(),
      deleteEntity: vi.fn(),
    };

    // Mock RelationshipService
    mockRelationshipService = {
      createRelation: vi.fn(),
      getEntityRelations: vi.fn(),
    };

    // Mock SearchService
    mockSearchService = {
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };

    // Mock TransactionManager
    mockTransactionManager = {
      withTransaction: vi.fn(async (fn) => await fn(mockDb)),
    };

    bulkImportService = new BulkImportService(
      mockDb,
      mockEntityService,
      mockRelationshipService,
      mockSearchService,
      mockTransactionManager
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Input Validation', () => {
    it('should reject empty data array', async () => {
      const result = await bulkImportService.bulkImport({
        items: [],
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No data or items provided');
    });

    it('should reject undefined data', async () => {
      const result = await bulkImportService.bulkImport(
        {} as BulkImportOptions
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No data or items provided');
    });

    it('should accept both "items" and "data" parameter names', async () => {
      const item = createImportItem('Contact', {
        first_name: 'John',
        last_name: 'Doe',
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact', {
          properties: { first_name: 'John', last_name: 'Doe' },
        }),
      });

      // Test with 'items' parameter
      const result1 = await bulkImportService.bulkImport({ items: [item] });
      expect(result1.success).toBe(true);

      // Test with 'data' parameter (legacy)
      const result2 = await bulkImportService.bulkImport({ data: [item] });
      expect(result2.success).toBe(true);
    });

    it('should reject items with missing entity_type', async () => {
      const items = [
        { entity_type: '', data: { first_name: 'John' } } as BulkImportItem,
      ];

      mockTransactionManager.withTransaction.mockImplementation(async (fn) => {
        await fn(mockDb);
        return [];
      });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain('Entity type is required');
    });

    it('should reject items with non-object data', async () => {
      const items = [{ entity_type: 'Contact', data: 'invalid' as any }];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain(
        'Entity data must be an object'
      );
    });

    it('should reject Contact without name or email', async () => {
      const items = [
        createImportItem('Contact', { bio: 'Some bio' }), // No first_name, last_name, or email
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain(
        'must have at least first_name, last_name, or email'
      );
    });

    it('should accept Contact with only email', async () => {
      const items = [
        createImportItem('Contact', { email: 'test@example.com' }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact', {
          properties: { email: 'test@example.com' },
        }),
      });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
    });

    it('should reject Company without name', async () => {
      const items = [
        createImportItem('Company', { website: 'https://example.com' }), // No name
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain(
        'Company must have a name'
      );
    });

    it('should reject Tag without name', async () => {
      const items = [
        createImportItem('Tag', { color: 'blue' }), // No name
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain('Tag must have a name');
    });
  });

  describe('validateImportData', () => {
    it('should validate valid Contact data', async () => {
      const data = [
        createImportItem('Contact', { first_name: 'John', last_name: 'Doe' }),
        createImportItem('Contact', { email: 'jane@example.com' }),
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
      expect(result.data?.errors.length).toBe(0);
    });

    it('should return errors for invalid data', async () => {
      const data = [
        { entity_type: '', data: { name: 'Test' } } as BulkImportItem,
        createImportItem('Company', {}), // Missing name
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.errors.length).toBe(2);
    });

    it('should return warnings for Contact without identifying info', async () => {
      const data = [
        createImportItem('Contact', { bio: 'Developer' }), // No first_name, last_name, or email
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data?.warnings.length).toBeGreaterThan(0);
      expect(result.data?.warnings[0]).toContain('should have at least');
    });

    it('should validate Email entity requires address', async () => {
      const data = [
        createImportItem('Email', { label: 'work' }), // Missing address
      ];

      const result = await bulkImportService.validateImportData(data);

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(false);
      expect(result.data?.errors[0]).toContain('Email must have an address');
    });
  });

  describe('Batch Processing', () => {
    it('should process items in batches', async () => {
      const items = Array.from({ length: 150 }, (_, i) =>
        createImportItem('Contact', {
          first_name: `User${i}`,
          email: `user${i}@example.com`,
        })
      );

      let entityCreateCount = 0;
      mockEntityService.createEntity.mockImplementation(async () => {
        entityCreateCount++;
        return {
          success: true,
          data: createTestEntity('Contact', {
            id: `contact-${entityCreateCount}`,
          }),
        };
      });

      const result = await bulkImportService.bulkImport({
        items,
        batch_size: 50,
      });

      expect(result.success).toBe(true);
      expect(result.data?.total_processed).toBe(150);
      expect(result.data?.created.length).toBe(150);
      // Should have been processed in 3 batches
      expect(mockTransactionManager.withTransaction).toHaveBeenCalledTimes(3);
    });

    it('should use default batch_size of 50', async () => {
      const items = Array.from({ length: 75 }, (_, i) =>
        createImportItem('Contact', {
          first_name: `User${i}`,
          email: `user${i}@example.com`,
        })
      );

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      await bulkImportService.bulkImport({ items });

      // 75 items with batch_size 50 = 2 batches
      expect(mockTransactionManager.withTransaction).toHaveBeenCalledTimes(2);
    });

    it('should track processing time', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.processing_time_ms).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Progress Callbacks', () => {
    it('should notify progress callbacks during import', async () => {
      const items = Array.from({ length: 100 }, (_, i) =>
        createImportItem('Contact', {
          first_name: `User${i}`,
          email: `user${i}@example.com`,
        })
      );

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const progressUpdates: any[] = [];
      const progressCallback = vi.fn((progress) => {
        progressUpdates.push({ ...progress });
      });

      bulkImportService.onProgress(progressCallback);

      await bulkImportService.bulkImport({
        items,
        batch_size: 50,
      });

      expect(progressCallback).toHaveBeenCalledTimes(2); // 2 batches
      expect(progressUpdates[0]).toMatchObject({
        total: 100,
        processed: 50,
        current_batch: 1,
        total_batches: 2,
      });
      expect(progressUpdates[1]).toMatchObject({
        total: 100,
        processed: 100,
        current_batch: 2,
        total_batches: 2,
      });
    });

    it('should allow removing progress callbacks', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const progressCallback = vi.fn();
      bulkImportService.onProgress(progressCallback);
      bulkImportService.removeProgressCallback(progressCallback);

      await bulkImportService.bulkImport({ items });

      expect(progressCallback).not.toHaveBeenCalled();
    });

    it('should handle errors in progress callbacks gracefully', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const errorCallback = vi.fn(() => {
        throw new Error('Callback error');
      });

      bulkImportService.onProgress(errorCallback);

      // Should not throw despite callback error
      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(errorCallback).toHaveBeenCalled();
    });
  });

  describe('Duplicate Detection', () => {
    it('should merge with existing entity when duplicate found (auto_deduplicate=true)', async () => {
      const existingEntity = createTestEntity('Contact', {
        id: 'existing-contact-1',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1-555-0123',
        }),
      ];

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [{ entity: existingEntity, similarity: 0.95 }],
      });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          ...existingEntity,
          properties: { ...existingEntity.properties, phone: '+1-555-0123' },
        },
      });

      const result = await bulkImportService.bulkImport({
        items,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.merged.length).toBe(1);
      expect(result.data?.created.length).toBe(0);
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith({
        id: 'existing-contact-1',
        data: expect.objectContaining({ phone: '+1-555-0123' }),
        userId: undefined,
      });
    });

    it('should create new entity when no duplicate found', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@example.com',
        }),
      ];

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact', {
          properties: { first_name: 'Jane' },
        }),
      });

      const result = await bulkImportService.bulkImport({
        items,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      expect(result.data?.merged.length).toBe(0);
    });

    it('should skip deduplication when auto_deduplicate=false', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const result = await bulkImportService.bulkImport({
        items,
        auto_deduplicate: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      expect(mockSearchService.findDuplicates).not.toHaveBeenCalled();
    });

    it('should find duplicate Company by name', async () => {
      const existingCompany = createTestEntity('Company', {
        id: 'company-1',
        properties: { name: 'Acme Corp' },
      });

      const items = [
        createImportItem('Company', {
          name: 'Acme Corp',
          website: 'https://acme.com',
        }),
      ];

      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [existingCompany],
      });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {
          ...existingCompany,
          properties: { name: 'Acme Corp', website: 'https://acme.com' },
        },
      });

      const result = await bulkImportService.bulkImport({
        items,
        auto_deduplicate: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.merged.length).toBe(1);
    });
  });

  describe('Error Handling', () => {
    it('should continue processing when fail_on_error=false (default)', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
        createImportItem('Contact', {
          first_name: 'Jane',
          email: 'jane@example.com',
        }),
        createImportItem('Contact', {
          first_name: 'Bob',
          email: 'bob@example.com',
        }),
      ];

      mockEntityService.createEntity
        .mockResolvedValueOnce({
          success: true,
          data: createTestEntity('Contact'),
        })
        .mockResolvedValueOnce({ success: false, error: 'Database error' })
        .mockResolvedValueOnce({
          success: true,
          data: createTestEntity('Contact'),
        });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(2);
      expect(result.data?.errors.length).toBe(1);
      expect(result.data?.errors[0].error).toBe('Database error');
    });

    it('should stop processing when fail_on_error=true and error occurs', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
        createImportItem('Contact', {
          first_name: 'Jane',
          email: 'jane@example.com',
        }),
      ];

      mockTransactionManager.withTransaction.mockRejectedValue(
        new Error('Critical error')
      );

      const result = await bulkImportService.bulkImport({
        items,
        fail_on_error: true,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Critical error');
    });

    it('should record batch failure errors when transaction fails', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
        createImportItem('Contact', {
          first_name: 'Jane',
          email: 'jane@example.com',
        }),
      ];

      mockTransactionManager.withTransaction.mockRejectedValue(
        new Error('Transaction failed')
      );

      const result = await bulkImportService.bulkImport({
        items,
        fail_on_error: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBe(2);
      expect(result.data?.errors[0].error).toContain('Batch failed');
    });

    it('should handle entity creation failure gracefully', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Constraint violation',
      });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBe(1);
      expect(result.data?.errors[0].error).toBe('Constraint violation');
    });
  });

  describe('Relation Creation', () => {
    it('should create relations when create_relations=true for Contact', async () => {
      const createdContact = createTestEntity('Contact', {
        id: 'new-contact-1',
        properties: {
          first_name: 'John',
          email: 'john@example.com',
          company: 'Acme',
        },
      });

      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
          company: 'Acme',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createdContact,
      });

      const result = await bulkImportService.bulkImport({
        items,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      // Note: createEntityRelations is simplified and returns relation count
    });

    it('should skip relation creation when create_relations=false', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const result = await bulkImportService.bulkImport({
        items,
        create_relations: false,
      });

      expect(result.success).toBe(true);
      expect(result.data?.warnings.length).toBe(0);
    });

    it('should add warning when relation creation fails', async () => {
      const createdContact = createTestEntity('Contact', {
        id: 'contact-1',
        type: 'Contact',
        properties: { first_name: 'John', email: 'john@example.com' },
      });

      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createdContact,
      });

      // Inject a ContactRelationService that throws — the service
      // should catch the error and surface it as a warning rather
      // than failing the whole import.
      const failingRelationService = {
        createContactRelations: vi
          .fn()
          .mockRejectedValue(new Error('Database locked')),
      };
      (bulkImportService as any).setContactRelationService(
        failingRelationService
      );

      const result = await bulkImportService.bulkImport({
        items,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.warnings.length).toBeGreaterThan(0);
      expect(result.data?.warnings[0]).toContain('Failed to create relations');
      expect(result.data?.warnings[0]).toContain('Database locked');
    });

    // ── Story 10.1 post-review C2 regression guards ───────────────
    //
    // Before the C2 fix, createEntityRelations was a stub that
    // counted `entity.properties.email` and `entity.properties.company`
    // and returned those numbers without ever writing to the database.
    // Imported contacts had zero graph relations — a silent data
    // integrity bug. These tests verify that when
    // ContactRelationService IS injected, bulkImport delegates to
    // its real createContactRelations method and the call actually
    // receives the fresh Contact entity.

    it('should delegate to ContactRelationService.createContactRelations when injected (C2 regression)', async () => {
      const createdContact = createTestEntity('Contact', {
        id: 'contact-c2',
        properties: {
          first_name: 'Alice',
          last_name: 'Johnson',
          email: 'alice@acme.com',
          company: 'Acme Corp',
        },
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createdContact,
      });

      const mockContactRelationService = {
        createContactRelations: vi.fn().mockResolvedValue([
          {
            id: 'rel-email-1',
            from_entity_id: 'contact-c2',
            to_entity_id: 'email-1',
            relation_type: 'has_email',
          },
          {
            id: 'rel-works-at-1',
            from_entity_id: 'contact-c2',
            to_entity_id: 'company-1',
            relation_type: 'works_at',
          },
        ]),
      };
      (bulkImportService as any).setContactRelationService(
        mockContactRelationService
      );

      const result = await bulkImportService.bulkImport({
        items: [
          createImportItem('Contact', {
            first_name: 'Alice',
            last_name: 'Johnson',
            email: 'alice@acme.com',
            company: 'Acme Corp',
          }),
        ],
        create_relations: true,
        user_id: 'user-123',
      });

      expect(result.success).toBe(true);
      expect(result.data?.warnings.length).toBe(0);

      // The critical assertion: createContactRelations was actually
      // called with the fresh Contact entity and the user_id.
      expect(
        mockContactRelationService.createContactRelations
      ).toHaveBeenCalledTimes(1);
      expect(
        mockContactRelationService.createContactRelations
      ).toHaveBeenCalledWith(createdContact, 'user-123');
    });

    // Story 10.1 post-review W3 regression guards:
    // Cancellation must stop BETWEEN batches, preserving work
    // already committed and not interrupting the batch in flight.
    // Pre-fix, BulkImportService had no abort signal at all — the
    // "Cancel" button in ImportContacts fired an IPC that did
    // nothing once the import started.

    it('should skip all batches when abort_signal is pre-fired (W3 regression)', async () => {
      const items = Array.from({ length: 6 }, (_, i) =>
        createImportItem('Contact', {
          first_name: `Person${i}`,
          email: `person${i}@example.com`,
        })
      );

      let callCount = 0;
      mockEntityService.createEntity.mockImplementation(() => {
        const entity = createTestEntity('Contact', {
          id: `contact-${callCount++}`,
        });
        return Promise.resolve({ success: true, data: entity });
      });

      // Pre-fire the abort so the loop exits on the very first
      // check, before any batch starts.
      const controller = new AbortController();
      controller.abort();

      const result = await bulkImportService.bulkImport({
        items,
        batch_size: 2,
        abort_signal: controller.signal,
      });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(0);
      expect(result.data?.warnings.some((w) => /cancelled/i.test(w))).toBe(
        true
      );
    });

    it('should process committed batches then stop when abort_signal fires mid-import (W3 regression)', async () => {
      // 6 items, batch_size 2 → 3 batches. Abort after the first
      // batch has been processed; the next iteration of the loop
      // should see `abort_signal.aborted` and stop.
      const items = Array.from({ length: 6 }, (_, i) =>
        createImportItem('Contact', {
          first_name: `Person${i}`,
          email: `person${i}@example.com`,
        })
      );

      const controller = new AbortController();
      let itemsSeen = 0;
      mockEntityService.createEntity.mockImplementation(() => {
        itemsSeen++;
        // Fire the abort after batch 1's 2 items have been created.
        // The outer loop's pre-batch check will catch it next.
        if (itemsSeen === 2) {
          controller.abort();
        }
        return Promise.resolve({
          success: true,
          data: createTestEntity('Contact', { id: `contact-${itemsSeen}` }),
        });
      });

      const result = await bulkImportService.bulkImport({
        items,
        batch_size: 2,
        abort_signal: controller.signal,
      });

      expect(result.success).toBe(true);
      // Batch 1 (2 items) committed; batches 2 and 3 skipped.
      expect(result.data?.created.length).toBe(2);
      expect(result.data?.warnings.some((w) => /cancelled/i.test(w))).toBe(
        true
      );
    });

    it('should fall back to a no-op warning when ContactRelationService is not injected (C2 regression)', async () => {
      // Reproduces the pre-fix behavior: when no ContactRelationService
      // is available, bulk import still succeeds but emits a log
      // warning and creates no relations. This test documents the
      // fallback so production init errors don't crash the whole
      // import — they just silently skip relations. The
      // corresponding production wiring lives in
      // electron/serviceInitialization.ts and must call
      // setContactRelationService.
      const createdContact = createTestEntity('Contact', {
        id: 'contact-c2-fallback',
        properties: { first_name: 'Bob', email: 'bob@example.com' },
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createdContact,
      });

      // NOTE: deliberately NOT calling setContactRelationService

      const result = await bulkImportService.bulkImport({
        items: [
          createImportItem('Contact', {
            first_name: 'Bob',
            email: 'bob@example.com',
          }),
        ],
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      // Fallback path: no warnings (success=true, count=0).
      expect(result.data?.warnings.length).toBe(0);
    });
  });

  describe('Import Statistics', () => {
    it('should calculate correct success rate', () => {
      const mockResult = {
        total_processed: 100,
        created: Array(80).fill(createTestEntity('Contact')),
        updated: Array(10).fill(createTestEntity('Contact')),
        merged: Array(5).fill(createTestEntity('Contact')),
        errors: Array(5).fill({
          index: 0,
          item: {} as BulkImportItem,
          error: 'Error',
        }),
        warnings: [],
        processing_time_ms: 1000,
      };

      const stats = bulkImportService.getImportStatistics(mockResult);

      expect(stats.success_rate).toBe(0.95); // (80 + 10 + 5) / 100
      expect(stats.total_entities_affected).toBe(95);
      expect(stats.average_processing_time_per_item).toBe(10); // 1000ms / 100 items
    });

    it('should handle zero processed items', () => {
      const mockResult = {
        total_processed: 0,
        created: [],
        updated: [],
        merged: [],
        errors: [],
        warnings: [],
        processing_time_ms: 0,
      };

      const stats = bulkImportService.getImportStatistics(mockResult);

      expect(stats.success_rate).toBe(0); // 0/0 guarded
      expect(stats.total_entities_affected).toBe(0);
    });
  });

  describe('Source Tracking', () => {
    it('should apply default source to created entities', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      await bulkImportService.bulkImport({ items });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'bulk_import',
        })
      );
    });

    it('should apply custom source when provided', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      await bulkImportService.bulkImport({
        items,
        source: 'csv_import',
      });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'csv_import',
        })
      );
    });

    it('should use item-level source when provided', async () => {
      const items = [
        createImportItem(
          'Contact',
          { first_name: 'John' },
          { source: 'linkedin' }
        ),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      await bulkImportService.bulkImport({ items });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'linkedin',
        })
      );
    });
  });

  describe('User ID Propagation', () => {
    it('should pass user_id to entity creation', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      await bulkImportService.bulkImport({
        items,
        user_id: 'user-123',
      });

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
        })
      );
    });

    it('should pass user_id to entity update during merge', async () => {
      const existingEntity = createTestEntity('Contact', {
        id: 'contact-1',
        properties: { first_name: 'John' },
      });

      const items = [
        createImportItem('Contact', { first_name: 'John', last_name: 'Doe' }),
      ];

      mockSearchService.findDuplicates.mockResolvedValue({
        success: true,
        data: [{ entity: existingEntity, similarity: 0.9 }],
      });

      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: existingEntity,
      });

      await bulkImportService.bulkImport({
        items,
        user_id: 'user-456',
        auto_deduplicate: true,
      });

      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-456',
        })
      );
    });
  });

  describe('CSV Import Orchestration', () => {
    it('should create ImportSession entity', async () => {
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('ImportSession', {
          id: 'session-1',
          properties: {
            filename: 'contacts.csv',
            status: 'pending',
            total_rows: 100,
          },
        }),
      });

      const result = await bulkImportService.createImportSession({
        filename: 'contacts.csv',
        file_size: 1024,
        total_rows: 100,
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      // BulkImportCSV.createImportSession calls createEntity(type, data) with positional args
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'ImportSession',
        expect.objectContaining({
          filename: 'contacts.csv',
          file_size: 1024,
          total_rows: 100,
          status: 'pending',
        })
      );
    });

    it('should update session progress', async () => {
      mockEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('ImportSession'),
      });

      const result = await bulkImportService.updateSessionProgress(
        'session-1',
        {
          status: 'processing',
          processed_rows: 50,
          successful_rows: 48,
          failed_rows: 2,
        }
      );

      expect(result.success).toBe(true);
      // BulkImportCSV.updateSessionProgress calls updateEntity(sessionId, data) with positional args
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'session-1',
        expect.objectContaining({
          status: 'processing',
          processed_rows: 50,
        })
      );
    });
  });

  describe('Edge Cases', () => {
    it('should handle very large batch sizes', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const result = await bulkImportService.bulkImport({
        items,
        batch_size: 10000, // Very large
      });

      expect(result.success).toBe(true);
      expect(mockTransactionManager.withTransaction).toHaveBeenCalledTimes(1);
    });

    it('should handle mixed entity types in single import', async () => {
      const items = [
        createImportItem('Contact', {
          first_name: 'John',
          email: 'john@example.com',
        }),
        createImportItem('Company', { name: 'Acme Corp' }),
        createImportItem('Tag', { name: 'VIP' }),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(3);
    });

    it('should preserve external_id in import items', async () => {
      const items = [
        createImportItem(
          'Contact',
          { first_name: 'John' },
          { external_id: 'ext-123' }
        ),
      ];

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      // external_id is tracked for error reporting
    });

    it('should handle whitespace-only entity_type', async () => {
      const items = [
        { entity_type: '   ', data: { name: 'Test' } } as BulkImportItem,
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain('Entity type is required');
    });

    it('should handle null data property', async () => {
      const items = [{ entity_type: 'Contact', data: null } as any];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.errors.length).toBeGreaterThan(0);
      expect(result.data?.errors[0].error).toContain(
        'Entity data must be an object'
      );
    });
  });

  // ── Story 48.2: Structural wiring in CSV import pipeline ─────────────────────

  describe('Structural Relation Wiring (Story 48.2)', () => {
    let mockStructuralRelationService: {
      wireRelations: ReturnType<typeof vi.fn>;
    };
    let contactId: string;

    beforeEach(() => {
      contactId = 'contact-struct-123';
      mockStructuralRelationService = {
        wireRelations: vi.fn().mockResolvedValue({ created: 2, skipped: 0 }),
      };
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact', { id: contactId }),
      });
    });

    // AC1 + 6.1: wireRelations is called with source: 'csv-import'
    it('calls wireRelations with source csv-import after entity creation (AC1)', async () => {
      bulkImportService.setStructuralRelationService(
        mockStructuralRelationService as any
      );

      const items = [
        createImportItem('Contact', {
          first_name: 'Alice',
          company: 'Acme Corp',
          email: 'alice@acme.com',
        }),
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      expect(mockStructuralRelationService.wireRelations).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: contactId,
          source: 'csv-import',
          fields: expect.objectContaining({
            company: 'Acme Corp',
            email: 'alice@acme.com',
          }),
        })
      );
    });

    // AC5: wireRelations is only called for Contacts, not other entity types
    it('does not call wireRelations for non-Contact entity types (AC5)', async () => {
      bulkImportService.setStructuralRelationService(
        mockStructuralRelationService as any
      );
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Company', { id: 'company-1' }),
      });

      const items = [createImportItem('Company', { name: 'Acme Corp' })];

      await bulkImportService.bulkImport({ items });

      expect(mockStructuralRelationService.wireRelations).not.toHaveBeenCalled();
    });

    // AC6: import succeeds even when wireRelations throws
    it('import succeeds when wireRelations throws (AC6 graceful degradation)', async () => {
      mockStructuralRelationService.wireRelations.mockRejectedValue(
        new Error('DB unavailable')
      );
      bulkImportService.setStructuralRelationService(
        mockStructuralRelationService as any
      );

      const items = [
        createImportItem('Contact', {
          first_name: 'Bob',
          email: 'bob@example.com',
        }),
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
      expect(result.data?.errors.length).toBe(0);
    });

    // AC7: when no structuralRelationService is set, import works unchanged
    it('import works normally with no structuralRelationService set (AC7)', async () => {
      const items = [
        createImportItem('Contact', { first_name: 'Carol', email: 'c@ex.com' }),
      ];

      const result = await bulkImportService.bulkImport({ items });

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1);
    });

    // AC8: 1,000-row structural wiring completes in < 2s
    it('wires structural relations for 1000 rows in under 2s (AC8)', async () => {
      // wireRelations uses near-zero-latency mock — asserts no per-row ML/network calls
      mockStructuralRelationService.wireRelations.mockResolvedValue({
        created: 1,
        skipped: 0,
      });
      bulkImportService.setStructuralRelationService(
        mockStructuralRelationService as any
      );

      const items = Array.from({ length: 1000 }, (_, i) =>
        createImportItem('Contact', {
          first_name: `User${i}`,
          email: `user${i}@example.com`,
          company: `Company${i}`,
        })
      );
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: createTestEntity('Contact'),
      });

      const start = Date.now();
      const result = await bulkImportService.bulkImport({ items });
      const elapsed = Date.now() - start;

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(1000);
      expect(mockStructuralRelationService.wireRelations).toHaveBeenCalledTimes(
        1000
      );
      expect(elapsed).toBeLessThan(2000);
    });
  });
});
