/**
 * Unit tests for Contact Tag IPC Handlers
 * Tests contact:updateTags and contact:getAvailableTags handlers
 *
 * Feature: 006-contact-details-page
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactTagHandlers } from '../../../../src/electron/handlers/migrated/contact/contactTagHandlers';
import type { Services } from '../../../../src/types/serviceManager';
import type { Entity } from '../../../../src/types/kg';

// ---- Module mocks (hoisted by Vitest) ----

// Mock logger so handler logging does not fail and we can assert on logger.warn
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock TagNormalizationService as a class whose normalizeEntityTags we control
const mockNormalizeEntityTags = vi
  .fn()
  .mockResolvedValue({ tags_created: 0, relations_created: 0 });

vi.mock(
  '../../../../src/services/kg/workflows/TagNormalizationService',
  () => ({
    TagNormalizationService: class MockTagNormalizationService {
      normalizeEntityTags = mockNormalizeEntityTags;
      constructor() {
        // no-op — avoids BaseService super() side effects
      }
    },
  })
);

// Keep sanitizeTagList real so existing tests keep working, but import through
// the mock layer so we can spy on calls via vi.mocked().
vi.mock(
  '../../../../src/services/kg/utils/tagUtils',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../../src/services/kg/utils/tagUtils')
      >();
    return {
      ...actual,
      sanitizeTagList: vi.fn(actual.sanitizeTagList),
    };
  }
);

// Replace the real broadcast (which needs a live BrowserWindow) with a spy so
// we can assert the tag mutation emits the kg:change payload the renderer's
// cache invalidator relies on to refresh live views.
vi.mock('../../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: vi.fn(),
}));

// Import the mocked logger for assertions
import { logger } from '../../../../src/utils/logger';
import { sanitizeTagList } from '../../../../src/services/kg/utils/tagUtils';
import { broadcastKgChange } from '../../../../src/electron/handlers/utils/kgChangeBroadcast';

describe('contactTagHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  // Mock contact entity
  const mockContactEntity: Entity = {
    id: 'contact-123',
    type: 'Contact',
    name: 'John Doe',
    properties: {
      first_name: 'John',
      last_name: 'Doe',
      tags: ['existing-tag', 'client'],
    },
    confidence: 1.0,
    is_current: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-02T00:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    // Create mock database with prepare method
    const mockDb = {
      prepare: vi.fn().mockReturnValue({
        all: vi.fn().mockReturnValue([]),
        get: vi.fn().mockReturnValue({ total: 0 }),
        run: vi.fn(),
      }),
    };

    // Create mock services — include kgRelationshipService so the dual-write
    // path (if services.kgRelationshipService && services.db) is entered.
    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
        updateEntity: vi.fn(),
      } as any,
      kgRelationshipService: {
        queryRelations: vi.fn(),
        createRelation: vi.fn(),
      } as any,
      db: {
        db: mockDb,
      } as any,
    };

    // Create factory and capture registered handlers
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    // Register handlers
    registerContactTagHandlers(factory, mockServices as Services);
  });

  describe('contact:updateTags', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:updateTags');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should set tags (replace all)', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          ...mockContactEntity,
          properties: { ...mockContactEntity.properties, tags: ['new-tag'] },
        },
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['new-tag'],
        operation: 'set',
      });

      expect(result.success).toBe(true);
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'contact-123',
        { tags: ['new-tag'] }
      );
    });

    it('should add tags to existing tags', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['new-tag', 'another-tag'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      // Should have merged existing + new tags (deduplicated)
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          tags: expect.arrayContaining([
            'existing-tag',
            'client',
            'new-tag',
            'another-tag',
          ]),
        })
      );
    });

    it('should remove tags from existing tags', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['existing-tag'],
        operation: 'remove',
      });

      expect(result.success).toBe(true);
      // Should have removed 'existing-tag', keeping 'client'
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'contact-123',
        { tags: ['client'] }
      );
    });

    it('should handle case-insensitive tag removal', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['EXISTING-TAG'], // Different case
        operation: 'remove',
      });

      expect(result.success).toBe(true);
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'contact-123',
        { tags: ['client'] }
      );
    });

    it('should deduplicate tags when adding', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['existing-tag', 'new-tag', 'new-tag'], // Duplicate
        operation: 'add',
      });

      expect(result.success).toBe(true);
      const updateCall =
        mockServices.kgEntityService!.updateEntity.mock.calls[0];
      const tagsArg = updateCall[1].tags;
      // Should not have duplicates
      expect(new Set(tagsArg).size).toBe(tagsArg.length);
    });

    it('should return error when contact not found', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await handler.handler({
        contact_id: 'non-existent',
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should return error when entity is not a taggable type', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { ...mockContactEntity, type: 'Note' },
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        'Entity is not a taggable type (Contact or Company)'
      );
    });

    it('should accept Company entities for tagging', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: {
          ...mockContactEntity,
          type: 'Company',
          properties: { tags: [] },
        },
      });

      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'contact-123' },
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        tags: ['enterprise'],
        operation: 'add',
      });

      expect(result.success).toBe(true);
      expect(result.data.tags).toContain('enterprise');
    });

    it('should return error when service not available', async () => {
      const handler = registeredHandlers.get('contact:updateTags');

      // Register with empty services
      const emptyServices = {} as Services;
      registerContactTagHandlers(factory, emptyServices);
      const newHandler = registeredHandlers.get('contact:updateTags');

      const result = await newHandler.handler({
        contact_id: 'contact-123',
        tags: ['tag'],
        operation: 'add',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service not available');
    });

    // ===== DUAL-WRITE BEHAVIOR TESTS =====

    describe('dual-write: tagged_with relation sync', () => {
      /**
       * Helper that sets up the common mocks for a successful updateTags flow.
       * Returns the handler function for convenience.
       */
      function setupSuccessfulUpdate() {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({
          success: true,
          data: {
            ...mockContactEntity,
            properties: { ...mockContactEntity.properties, tags: ['new-tag'] },
          },
        });

        return handler;
      }

      it('should call TagNormalizationService.normalizeEntityTags after updating entity', async () => {
        const handler = setupSuccessfulUpdate();

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        expect(result.success).toBe(true);

        // Entity was updated first
        expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
          'contact-123',
          { tags: ['new-tag'] }
        );

        // Then TagNormalizationService was constructed and normalizeEntityTags called
        expect(mockNormalizeEntityTags).toHaveBeenCalledTimes(1);
        expect(mockNormalizeEntityTags).toHaveBeenCalledWith('contact-123');
      });

      it('should pass the contactId to normalizeEntityTags for the add operation', async () => {
        const handler = setupSuccessfulUpdate();

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['extra-tag'],
          operation: 'add',
        });

        expect(result.success).toBe(true);
        expect(mockNormalizeEntityTags).toHaveBeenCalledWith('contact-123');
      });

      it('should pass the contactId to normalizeEntityTags for the remove operation', async () => {
        const handler = setupSuccessfulUpdate();

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['existing-tag'],
          operation: 'remove',
        });

        expect(result.success).toBe(true);
        expect(mockNormalizeEntityTags).toHaveBeenCalledWith('contact-123');
      });

      it('should return success with correct data even when dual-write succeeds', async () => {
        const handler = setupSuccessfulUpdate();
        mockNormalizeEntityTags.mockResolvedValue({
          tags_created: 1,
          relations_created: 2,
        });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        expect(result.success).toBe(true);
        expect(result.data).toEqual({
          contactId: 'contact-123',
          tags: ['new-tag'],
        });
      });

      it('should still succeed when TagNormalizationService throws an error', async () => {
        const handler = setupSuccessfulUpdate();
        mockNormalizeEntityTags.mockRejectedValue(
          new Error('DB connection lost')
        );

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        // The dual-write failure is non-blocking
        expect(result.success).toBe(true);
        expect(result.data).toEqual({
          contactId: 'contact-123',
          tags: ['new-tag'],
        });
      });

      it('should log a warning when TagNormalizationService throws', async () => {
        const handler = setupSuccessfulUpdate();
        mockNormalizeEntityTags.mockRejectedValue(
          new Error('Relation table locked')
        );

        await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        expect(logger.warn).toHaveBeenCalledWith(
          'Failed to sync tagged_with relations',
          expect.objectContaining({
            contact_id: 'contact-123',
            error: 'Relation table locked',
          })
        );
      });

      it('should not log a warning when TagNormalizationService succeeds', async () => {
        const handler = setupSuccessfulUpdate();
        mockNormalizeEntityTags.mockResolvedValue({
          tags_created: 0,
          relations_created: 0,
        });

        await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        expect(logger.warn).not.toHaveBeenCalled();
      });

      it('should skip dual-write when kgRelationshipService is not available', async () => {
        // Remove the relationship service
        delete (mockServices as any).kgRelationshipService;
        registerContactTagHandlers(factory, mockServices as Services);
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        expect(result.success).toBe(true);
        // normalizeEntityTags should NOT have been called
        expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
      });

      it('should skip dual-write when db service is not available', async () => {
        // Remove the db service
        delete (mockServices as any).db;
        registerContactTagHandlers(factory, mockServices as Services);
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['new-tag'],
          operation: 'set',
        });

        expect(result.success).toBe(true);
        expect(mockNormalizeEntityTags).not.toHaveBeenCalled();
      });
    });

    // ===== INPUT SANITIZATION TESTS =====

    describe('input sanitization', () => {
      it('should call sanitizeTagList on input tags', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        await handler.handler({
          contact_id: 'contact-123',
          tags: ['  spaced  ', '', '  '],
          operation: 'set',
        });

        // sanitizeTagList should have been called with the raw input tags
        expect(sanitizeTagList).toHaveBeenCalledWith(['  spaced  ', '', '  ']);
      });

      it('should trim whitespace from tags before storage', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['  trimme  ', '  padded  '],
          operation: 'set',
        });

        expect(result.success).toBe(true);
        // The tags stored via updateEntity should be trimmed
        const updateCall = (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mock.calls[0];
        const storedTags: string[] = updateCall[1].tags;
        for (const tag of storedTags) {
          expect(tag).toBe(tag.trim());
        }
      });

      it('should filter out empty and whitespace-only tags', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({
          success: true,
          data: {
            ...mockContactEntity,
            properties: { ...mockContactEntity.properties, tags: [] },
          },
        });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['valid', '', '   ', 'also-valid'],
          operation: 'set',
        });

        expect(result.success).toBe(true);
        const updateCall = (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mock.calls[0];
        const storedTags: string[] = updateCall[1].tags;
        expect(storedTags).toEqual(['valid', 'also-valid']);
      });

      it('should handle all-empty input tags gracefully', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({
          success: true,
          data: {
            ...mockContactEntity,
            properties: { ...mockContactEntity.properties, tags: [] },
          },
        });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['', '   ', '  '],
          operation: 'set',
        });

        expect(result.success).toBe(true);
        const updateCall = (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mock.calls[0];
        const storedTags: string[] = updateCall[1].tags;
        expect(storedTags).toEqual([]);
      });
    });

    // ===== kg:change (LIVE VIEW REFRESH) — owned by the services =====
    // Story 80.2: the tags write (updateEntity) announces the Contact/Company
    // and each tag relation its endpoints, through the GraphChangePort
    // (EntityServiceFacade / RelationshipServiceFacade graphChange tests and
    // tests/integration/graph-change-entity-writes.test.ts). The handler only
    // delegates and never broadcasts itself.

    describe('kg:change (service-owned)', () => {
      it('should write the tags through the entity service without broadcasting itself', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['existing-tag'],
          operation: 'remove',
        });

        expect(result.success).toBe(true);
        expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
          'contact-123',
          { tags: ['client'] }
        );
        expect(broadcastKgChange).not.toHaveBeenCalled();
      });

      it('should tag a Company entity through the entity service without broadcasting itself', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({
          success: true,
          data: {
            ...mockContactEntity,
            id: 'company-9',
            type: 'Company',
            properties: { name: 'Acme', tags: [] },
          },
        });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: {} });

        await handler.handler({
          contact_id: 'company-9',
          tags: ['partner'],
          operation: 'add',
        });

        expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
          'company-9',
          { tags: ['partner'] }
        );
        expect(broadcastKgChange).not.toHaveBeenCalled();
      });

      it('should not broadcast when updateEntity fails', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: mockContactEntity });
        (
          mockServices.kgEntityService!.updateEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: false, error: 'Write conflict' });

        const result = await handler.handler({
          contact_id: 'contact-123',
          tags: ['x'],
          operation: 'add',
        });

        expect(result.success).toBe(false);
        expect(broadcastKgChange).not.toHaveBeenCalled();
      });

      it('should not broadcast when the contact is not found', async () => {
        const handler = registeredHandlers.get('contact:updateTags');

        (
          mockServices.kgEntityService!.getEntity as ReturnType<typeof vi.fn>
        ).mockResolvedValue({ success: true, data: null });

        const result = await handler.handler({
          contact_id: 'ghost',
          tags: ['x'],
          operation: 'add',
        });

        expect(result.success).toBe(false);
        expect(broadcastKgChange).not.toHaveBeenCalled();
      });
    });
  });

  describe('contact:getAvailableTags', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should return all unique tags', async () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      const mockPrepare = vi
        .fn()
        .mockReturnValueOnce({
          all: vi
            .fn()
            .mockReturnValue([
              { tag: 'client' },
              { tag: 'important' },
              { tag: 'prospect' },
            ]),
        })
        .mockReturnValueOnce({
          get: vi.fn().mockReturnValue({ total: 3 }),
        });

      mockServices.db!.db!.prepare = mockPrepare;

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.tags).toEqual(['client', 'important', 'prospect']);
      expect(result.data.total).toBe(3);
    });

    it('should filter tags by search term', async () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      const mockPrepare = vi
        .fn()
        .mockReturnValueOnce({
          all: vi.fn().mockReturnValue([{ tag: 'client' }]),
        })
        .mockReturnValueOnce({
          get: vi.fn().mockReturnValue({ total: 1 }),
        });

      mockServices.db!.db!.prepare = mockPrepare;

      const result = await handler.handler({
        search: 'cli',
      });

      expect(result.success).toBe(true);
      // Verify search parameter is passed to query
      expect(mockPrepare).toHaveBeenCalled();
    });

    it('should respect limit parameter', async () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      const mockPrepare = vi
        .fn()
        .mockReturnValueOnce({
          all: vi.fn().mockReturnValue([{ tag: 'tag1' }, { tag: 'tag2' }]),
        })
        .mockReturnValueOnce({
          get: vi.fn().mockReturnValue({ total: 10 }),
        });

      mockServices.db!.db!.prepare = mockPrepare;

      const result = await handler.handler({
        limit: 2,
      });

      expect(result.success).toBe(true);
      expect(result.data.tags).toHaveLength(2);
      expect(result.data.total).toBe(10);
    });

    it('should return error when database not available', async () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      // Register with empty services
      const emptyServices = {} as Services;
      registerContactTagHandlers(factory, emptyServices);
      const newHandler = registeredHandlers.get('contact:getAvailableTags');

      const result = await newHandler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database not available');
    });

    it('should handle database errors gracefully', async () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      mockServices.db!.db!.prepare = vi.fn().mockImplementation(() => {
        throw new Error('Database error');
      });

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to get available tags');
    });

    it('should filter out null/empty tags', async () => {
      const handler = registeredHandlers.get('contact:getAvailableTags');

      const mockPrepare = vi
        .fn()
        .mockReturnValueOnce({
          all: vi
            .fn()
            .mockReturnValue([
              { tag: 'client' },
              { tag: '' },
              { tag: null },
              { tag: 'important' },
            ]),
        })
        .mockReturnValueOnce({
          get: vi.fn().mockReturnValue({ total: 2 }),
        });

      mockServices.db!.db!.prepare = mockPrepare;

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.tags).toEqual(['client', 'important']);
    });
  });
});
