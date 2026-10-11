/**
 * Unit tests for Contact Bulk Operations IPC Handlers
 * Focused on dual-write partial failure scenarios in contact:bulkUpdateTags handler.
 *
 * The handler updates properties.tags on each entity AND syncs tagged_with
 * relations via TagNormalizationService.normalizeEntityTags(). These tests
 * verify that:
 * 1. Both writes succeed in the happy path
 * 2. TagNormalizationService failures are non-blocking (properties.tags still updates)
 * 3. Failures for one contact don't prevent other contacts from being processed
 * 4. Input tags are sanitized via sanitizeTagList before processing
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactBulkOperationsHandlers } from '../../../../src/electron/handlers/migrated/contact/contactBulkOperationsHandlers';
import type { Services } from '../../../../src/types/serviceManager';

// Mock logger with all required methods
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock sanitizeTagList - use actual implementation for accurate behavior
vi.mock('../../../../src/services/kg/utils/tagUtils', async () => {
  const actual = await vi.importActual<
    typeof import('../../../../src/services/kg/utils/tagUtils')
  >('../../../../src/services/kg/utils/tagUtils');
  return {
    sanitizeTagList: vi.fn(actual.sanitizeTagList),
    generateTagColor: actual.generateTagColor,
  };
});

// Mock TagNormalizationService
const mockNormalizeEntityTags = vi.fn();
vi.mock(
  '../../../../src/services/kg/workflows/TagNormalizationService',
  () => ({
    TagNormalizationService: class MockTagNormalizationService {
      normalizeEntityTags = mockNormalizeEntityTags;
      constructor() {
        // no-op
      }
    },
  })
);

// Replace the real broadcast (which needs a live BrowserWindow) with a spy so
// we can assert bulk mutation handlers emit the correct kg:change payload —
// the signal the renderer's cache invalidator relies on to refresh live views.
vi.mock('../../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: vi.fn(),
}));

import { sanitizeTagList } from '../../../../src/services/kg/utils/tagUtils';
import { logger } from '../../../../src/utils/logger';
import { broadcastKgChange } from '../../../../src/electron/handlers/utils/kgChangeBroadcast';

describe('contactBulkOperationsHandlers - dual-write tag scenarios', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  /**
   * Helper to build a mock Contact entity with specified tags.
   */
  function makeContact(id: string, tags: string[] = []) {
    return {
      id,
      type: 'Contact',
      name: `Contact ${id}`,
      properties: {
        first_name: 'Test',
        last_name: id,
        tags,
      },
      confidence: 1.0,
      is_current: true,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-02T00:00:00Z',
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();

    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
        updateEntity: vi.fn(),
        deleteEntity: vi.fn(),
        createEntity: vi.fn(),
        restoreEntity: vi.fn(),
      } as any,
      kgRelationshipService: {
        queryRelations: vi.fn(),
        createRelation: vi.fn(),
      } as any,
      db: {
        db: {
          prepare: vi.fn().mockReturnValue({
            all: vi.fn().mockReturnValue([]),
            get: vi.fn().mockReturnValue({ total: 0 }),
            run: vi.fn(),
          }),
        },
      } as any,
    };

    // Default: normalizeEntityTags succeeds
    mockNormalizeEntityTags.mockResolvedValue({
      tags_created: 1,
      relations_created: 1,
    });

    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    registerContactBulkOperationsHandlers(factory, mockServices as Services);
  });

  // ─── Registration ───────────────────────────────────────────────────────────

  describe('handler registration', () => {
    it('should register contact:bulkUpdateTags with schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 10, windowMs: 60000 });
    });
  });

  // ─── Dual-write success path ────────────────────────────────────────────────

  describe('dual-write success path', () => {
    it('should add tag to properties AND create tagged_with relation for a single contact', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['existing']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          ...contact,
          properties: { ...contact.properties, tags: ['existing', 'new-tag'] },
        },
      });

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['new-tag'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(1);
      expect(result.data.failed).toBe(0);

      // Verify properties.tags was updated
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'c1',
        { tags: ['existing', 'new-tag'] }
      );

      // Verify dual-write: TagNormalizationService was called
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c1');
    });

    it('should add tags to multiple contacts with dual-write for each', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const contacts = [
        makeContact('c1', ['alpha']),
        makeContact('c2', []),
        makeContact('c3', ['beta']),
      ];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          const contact = contacts.find((c) => c.id === id);
          return Promise.resolve({ success: true, data: contact });
        });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await handler.handler({
        contact_ids: ['c1', 'c2', 'c3'],
        tags: ['new-tag'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(3);

      // normalizeEntityTags called once per contact
      expect(mockNormalizeEntityTags).toHaveBeenCalledTimes(3);
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c1');
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c2');
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c3');
    });

    it('should handle remove operation with dual-write', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['keep-me', 'remove-me']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['remove-me'],
        operation: 'remove',
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(1);

      // Only 'keep-me' should remain
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'c1',
        { tags: ['keep-me'] }
      );

      // Dual-write still triggered after remove
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c1');
    });

    it('should handle set operation with dual-write', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['old-tag']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['brand-new'],
        operation: 'set',
      });

      expect(result.success).toBe(true);

      // Set replaces all tags
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'c1',
        { tags: ['brand-new'] }
      );

      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c1');
    });
  });

  // ─── Partial failure isolation ──────────────────────────────────────────────

  describe('partial failure isolation', () => {
    it('should process remaining contacts when normalizeEntityTags throws for one', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const contacts = [
        makeContact('c1', []),
        makeContact('c2', []),
        makeContact('c3', []),
      ];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          const contact = contacts.find((c) => c.id === id);
          return Promise.resolve({ success: true, data: contact });
        });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      // normalizeEntityTags fails only for c2
      mockNormalizeEntityTags
        .mockResolvedValueOnce({ tags_created: 0, relations_created: 1 }) // c1 OK
        .mockRejectedValueOnce(new Error('DB constraint violation')) // c2 FAIL
        .mockResolvedValueOnce({ tags_created: 0, relations_created: 1 }); // c3 OK

      const result = await handler.handler({
        contact_ids: ['c1', 'c2', 'c3'],
        tags: ['team-alpha'],
        operation: 'add',
      });

      // All three still succeed because normalizeEntityTags failure is non-blocking
      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(3);
      expect(result.data.failed).toBe(0);

      // All three had updateEntity called
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledTimes(
        3
      );

      // normalizeEntityTags was attempted for all three
      expect(mockNormalizeEntityTags).toHaveBeenCalledTimes(3);
    });

    it('should log a warning when normalizeEntityTags fails for a contact', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', []);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      mockNormalizeEntityTags.mockRejectedValueOnce(
        new Error('Tag entity creation failed')
      );

      await handler.handler({
        contact_ids: ['c1'],
        tags: ['vip'],
        operation: 'add',
      });

      expect(logger.warn).toHaveBeenCalledWith(
        'Failed to sync tagged_with relations in bulk op',
        expect.objectContaining({
          contactId: 'c1',
          error: 'Tag entity creation failed',
        })
      );
    });

    it('should isolate entity-level failures from dual-write for other contacts', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      // c1 exists, c2 not found, c3 exists
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: makeContact('c1', []) })
        .mockResolvedValueOnce({ success: true, data: null }) // c2 not found
        .mockResolvedValueOnce({ success: true, data: makeContact('c3', []) });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await handler.handler({
        contact_ids: ['c1', 'c2', 'c3'],
        tags: ['urgent'],
        operation: 'add',
      });

      // c2 failed (not found), c1 and c3 succeeded
      expect(result.data.successful).toBe(2);
      expect(result.data.failed).toBe(1);

      // Dual-write only attempted for c1 and c3 (c2 returned early)
      expect(mockNormalizeEntityTags).toHaveBeenCalledTimes(2);
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c1');
      expect(mockNormalizeEntityTags).toHaveBeenCalledWith('c3');
    });
  });

  // ─── Non-blocking dual-write failure ────────────────────────────────────────

  describe('non-blocking dual-write failure', () => {
    it('should report success even when tagged_with sync fails', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['old']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      // Dual-write fails
      mockNormalizeEntityTags.mockRejectedValueOnce(
        new Error('Relation write timeout')
      );

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['new'],
        operation: 'add',
      });

      // The contact is still marked as success
      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(1);
      expect(result.data.failed).toBe(0);

      // properties.tags was updated despite dual-write failure
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'c1',
        { tags: ['old', 'new'] }
      );
    });

    it('should skip dual-write when kgRelationshipService is not available', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      // Re-register with no relationship service
      const servicesWithoutRelations: Partial<Services> = {
        kgEntityService: mockServices.kgEntityService,
        kgRelationshipService: null,
        db: mockServices.db,
      };

      registerContactBulkOperationsHandlers(
        factory,
        servicesWithoutRelations as Services
      );
      const newHandler = registeredHandlers.get('contact:bulkUpdateTags');

      const contact = makeContact('c1', []);
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await newHandler.handler({
        contact_ids: ['c1'],
        tags: ['solo'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(1);

      // Dual-write was NOT attempted
      expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
    });

    it('should skip dual-write when db service is not available', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      // Re-register with no db
      const servicesWithoutDb: Partial<Services> = {
        kgEntityService: mockServices.kgEntityService,
        kgRelationshipService: mockServices.kgRelationshipService,
        db: null,
      };

      registerContactBulkOperationsHandlers(
        factory,
        servicesWithoutDb as Services
      );
      const newHandler = registeredHandlers.get('contact:bulkUpdateTags');

      const contact = makeContact('c1', []);
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await newHandler.handler({
        contact_ids: ['c1'],
        tags: ['solo'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(1);

      // Dual-write was NOT attempted
      expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
    });

    it('should succeed when updateEntity succeeds but normalizeEntityTags throws for every contact', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const contacts = [makeContact('c1', []), makeContact('c2', [])];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          const contact = contacts.find((c) => c.id === id);
          return Promise.resolve({ success: true, data: contact });
        });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      // Dual-write fails for ALL contacts
      mockNormalizeEntityTags.mockRejectedValue(
        new Error('Service unavailable')
      );

      const result = await handler.handler({
        contact_ids: ['c1', 'c2'],
        tags: ['tag-x'],
        operation: 'set',
      });

      // Still success because properties.tags was written
      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(2);
      expect(result.data.failed).toBe(0);
    });
  });

  // ─── Input sanitization ─────────────────────────────────────────────────────

  describe('input sanitization', () => {
    it('should sanitize input tags via sanitizeTagList before processing', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', []);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      await handler.handler({
        contact_ids: ['c1'],
        tags: ['  VIP  ', '', '  ', 'vip', 'Client'],
        operation: 'add',
      });

      // sanitizeTagList should have been called to clean input
      expect(sanitizeTagList).toHaveBeenCalled();

      // updateEntity should receive sanitized tags (trimmed, deduped, no empties)
      const updateCall =
        mockServices.kgEntityService!.updateEntity.mock.calls[0];
      const appliedTags: string[] = updateCall[1].tags;

      // Should not contain empty strings
      expect(appliedTags.every((t: string) => t.trim().length > 0)).toBe(true);

      // Case-insensitive dedup: 'VIP' and 'vip' collapse to one
      const lowerTags = appliedTags.map((t: string) => t.toLowerCase());
      expect(new Set(lowerTags).size).toBe(lowerTags.length);
    });

    it('should trim whitespace from tags in add operation', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['existing']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      await handler.handler({
        contact_ids: ['c1'],
        tags: ['  trimmed  '],
        operation: 'add',
      });

      const updateCall =
        mockServices.kgEntityService!.updateEntity.mock.calls[0];
      const appliedTags: string[] = updateCall[1].tags;

      // The trimmed tag should appear without leading/trailing spaces
      expect(appliedTags).toContain('trimmed');
      expect(appliedTags).not.toContain('  trimmed  ');
    });

    it('should handle case-insensitive removal with sanitized tags', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['Important', 'client', 'VIP']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      await handler.handler({
        contact_ids: ['c1'],
        tags: ['IMPORTANT', 'vip'],
        operation: 'remove',
      });

      const updateCall =
        mockServices.kgEntityService!.updateEntity.mock.calls[0];
      const appliedTags: string[] = updateCall[1].tags;

      // Only 'client' should remain
      expect(appliedTags).toEqual(['client']);
    });
  });

  // ─── Bulk tag update: kg:change broadcast (live list refresh) ───────────────

  describe('contact:bulkUpdateTags kg:change broadcast', () => {
    it('should broadcast one updated event per successfully updated contact — and only for selected ids', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const contacts = [makeContact('c1', []), makeContact('c2', [])];
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation((id: string) => {
          const contact = contacts.find((c) => c.id === id);
          return Promise.resolve({ success: true, data: contact });
        });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await handler.handler({
        contact_ids: ['c1', 'c2'],
        tags: ['live'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      // Exactly one event per selected contact — payload shape mirrors the
      // bulkDelete broadcast the renderer's cache invalidator consumes.
      expect(broadcastKgChange).toHaveBeenCalledTimes(2);
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'updated',
        entityId: 'c1',
      });
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'updated',
        entityId: 'c2',
      });
    });

    it('should broadcast after a remove operation too (graph/list stay in sync live)', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', ['stale']);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      await handler.handler({
        contact_ids: ['c1'],
        tags: ['stale'],
        operation: 'remove',
      });

      expect(broadcastKgChange).toHaveBeenCalledTimes(1);
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'updated',
        entityId: 'c1',
      });
    });

    it('should not broadcast for contacts whose tag update failed', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      // c1 succeeds, c2 not found, c3 succeeds
      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: makeContact('c1', []) })
        .mockResolvedValueOnce({ success: true, data: null })
        .mockResolvedValueOnce({ success: true, data: makeContact('c3', []) });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {},
      });

      const result = await handler.handler({
        contact_ids: ['c1', 'c2', 'c3'],
        tags: ['x'],
        operation: 'add',
      });

      expect(result.data.successful).toBe(2);
      expect(broadcastKgChange).toHaveBeenCalledTimes(2);
      expect(broadcastKgChange).not.toHaveBeenCalledWith(
        expect.objectContaining({ entityId: 'c2' })
      );
    });

    it('should not broadcast when the entity service is unavailable or no contacts were selected', async () => {
      registerContactBulkOperationsHandlers(factory, {} as Services);
      const noServiceHandler = registeredHandlers.get('contact:bulkUpdateTags');
      const noServiceResult = await noServiceHandler.handler({
        contact_ids: ['c1'],
        tags: ['x'],
        operation: 'add',
      });
      expect(noServiceResult.success).toBe(false);
      expect(broadcastKgChange).not.toHaveBeenCalled();

      registerContactBulkOperationsHandlers(factory, mockServices as Services);
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const emptyResult = await handler.handler({
        contact_ids: [],
        tags: ['x'],
        operation: 'add',
      });
      expect(emptyResult.success).toBe(true);
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });
  });

  // ─── Bulk delete: snapshots + kg:change broadcast ───────────────────────────

  describe('contact:bulkDelete', () => {
    it('should capture snake_case (id, deleted_at) snapshots and broadcast kg:change per deleted contact', async () => {
      const handler = registeredHandlers.get('contact:bulkDelete');

      mockServices.kgEntityService!.deleteEntity = vi
        .fn()
        .mockImplementation((id: string) =>
          Promise.resolve({
            success: true,
            data: { deletedAt: `2026-08-08T10:00:00.00${id.slice(-1)}Z` },
          })
        );

      const result = await handler.handler({
        contact_ids: ['c1', 'c2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(2);
      // Snapshots use backend snake_case so the raw IPC round-trip into
      // contact:bulkRestore (schema: deleted_at) is shape-consistent.
      expect(result.data.snapshots).toEqual(
        expect.arrayContaining([
          { id: 'c1', deleted_at: '2026-08-08T10:00:00.001Z' },
          { id: 'c2', deleted_at: '2026-08-08T10:00:00.002Z' },
        ])
      );

      // Live list views refresh via kg:change — one event per deleted row.
      expect(broadcastKgChange).toHaveBeenCalledTimes(2);
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'deleted',
        entityId: 'c1',
      });
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'deleted',
        entityId: 'c2',
      });
    });

    it('should not broadcast kg:change for contacts whose delete failed', async () => {
      const handler = registeredHandlers.get('contact:bulkDelete');

      mockServices.kgEntityService!.deleteEntity = vi
        .fn()
        .mockImplementation((id: string) =>
          id === 'c2'
            ? Promise.resolve({ success: false, error: 'Not found' })
            : Promise.resolve({
                success: true,
                data: { deletedAt: '2026-08-08T10:00:00.000Z' },
              })
        );

      const result = await handler.handler({
        contact_ids: ['c1', 'c2', 'c3'],
      });

      expect(result.data.successful).toBe(2);
      expect(result.data.failed).toBe(1);
      expect(broadcastKgChange).toHaveBeenCalledTimes(2);
      expect(broadcastKgChange).not.toHaveBeenCalledWith(
        expect.objectContaining({ entityId: 'c2' })
      );
    });

    it('should not broadcast when the entity service is unavailable', async () => {
      registerContactBulkOperationsHandlers(factory, {} as Services);
      const handler = registeredHandlers.get('contact:bulkDelete');

      const result = await handler.handler({ contact_ids: ['c1'] });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });
  });

  // ─── Bulk restore: (id, deleted_at) matching + kg:change broadcast ──────────

  describe('contact:bulkRestore', () => {
    it('should restore each snapshot by (id, deleted_at) and broadcast kg:change per restored contact', async () => {
      const handler = registeredHandlers.get('contact:bulkRestore');

      mockServices.kgEntityService!.restoreEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: { restored: true } });

      const result = await handler.handler({
        snapshots: [
          { id: 'c1', deleted_at: '2026-08-08T10:00:00.001Z' },
          { id: 'c2', deleted_at: '2026-08-08T10:00:00.002Z' },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data.successful).toBe(2);
      expect(result.data.failed).toBe(0);

      // restoreEntity must be matched on the exact recorded deletion
      // timestamp, not just the id.
      expect(mockServices.kgEntityService!.restoreEntity).toHaveBeenCalledWith(
        'c1',
        '2026-08-08T10:00:00.001Z'
      );
      expect(mockServices.kgEntityService!.restoreEntity).toHaveBeenCalledWith(
        'c2',
        '2026-08-08T10:00:00.002Z'
      );

      expect(broadcastKgChange).toHaveBeenCalledTimes(2);
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'created',
        entityId: 'c1',
      });
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'created',
        entityId: 'c2',
      });
    });

    it('should isolate per-snapshot failures and only broadcast for restored contacts', async () => {
      const handler = registeredHandlers.get('contact:bulkRestore');

      mockServices.kgEntityService!.restoreEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ success: false, error: 'No matching delete' })
        .mockRejectedValueOnce(new Error('Connection lost'));

      const result = await handler.handler({
        snapshots: [
          { id: 'c1', deleted_at: '2026-08-08T10:00:00.001Z' },
          { id: 'c2', deleted_at: '2026-08-08T10:00:00.002Z' },
          { id: 'c3', deleted_at: '2026-08-08T10:00:00.003Z' },
        ],
      });

      expect(result.success).toBe(false);
      expect(result.data.successful).toBe(1);
      expect(result.data.failed).toBe(2);
      expect(result.data.results).toEqual([
        { id: 'c1', success: true, error: undefined },
        { id: 'c2', success: false, error: 'No matching delete' },
        { id: 'c3', success: false, error: 'Connection lost' },
      ]);

      expect(broadcastKgChange).toHaveBeenCalledTimes(1);
      expect(broadcastKgChange).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'created',
        entityId: 'c1',
      });
    });

    it('should return error when entity service is not available', async () => {
      registerContactBulkOperationsHandlers(factory, {} as Services);
      const handler = registeredHandlers.get('contact:bulkRestore');

      const result = await handler.handler({
        snapshots: [{ id: 'c1', deleted_at: '2026-08-08T10:00:00.001Z' }],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });
  });

  // ─── Edge cases ─────────────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('should handle entity that is not a Contact', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const company = {
        ...makeContact('company-1', []),
        type: 'Company',
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: company,
      });

      const result = await handler.handler({
        contact_ids: ['company-1'],
        tags: ['partner'],
        operation: 'add',
      });

      expect(result.data.failed).toBe(1);
      expect(result.data.results[0].error).toBe('Entity is not a Contact');

      // Dual-write should NOT be attempted for non-contacts
      expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
    });

    it('should handle updateEntity failure without attempting dual-write', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');
      const contact = makeContact('c1', []);

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: contact,
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Write conflict',
      });

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.data.failed).toBe(1);
      expect(result.data.results[0].error).toBe('Write conflict');

      // Since updateEntity failed, dual-write should not have been attempted
      expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
    });

    it('should return error when entity service is not available', async () => {
      const servicesWithout = {} as Services;
      registerContactBulkOperationsHandlers(factory, servicesWithout);
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });

    it('should handle empty contactIds array', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      const result = await handler.handler({
        contact_ids: [],
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(0);
      expect(result.data.successful).toBe(0);
      expect(result.data.failed).toBe(0);
      expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
    });

    it('should handle getEntity throwing an unexpected error', async () => {
      const handler = registeredHandlers.get('contact:bulkUpdateTags');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockRejectedValueOnce(new Error('Connection lost'));

      const result = await handler.handler({
        contact_ids: ['c1'],
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.data.failed).toBe(1);
      expect(result.data.results[0].error).toBe('Connection lost');
      expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
    });
  });
});
