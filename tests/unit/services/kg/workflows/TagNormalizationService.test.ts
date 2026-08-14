/**
 * TagNormalizationService Unit Tests
 *
 * Tests for subtask 10.2 (findOrCreateTag, normalizeEntityTags) and 10.3 (migrateHasTagRelations).
 *
 * Coverage areas:
 * - findOrCreateTag: case-insensitive matching, creation, color preservation
 * - normalizeEntityTags: tag entity + relation creation, idempotency, tag cleanup
 * - migrateHasTagRelations: has_tag -> tagged_with migration, duplicate prevention
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TagNormalizationService } from '../../../../../src/services/kg/workflows/TagNormalizationService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

// Helper to build a Tag entity
function makeTagEntity(name: string, color: string, id?: string): Entity {
  return {
    id: id || `tag-${name.toLowerCase()}`,
    type: 'Tag',
    name,
    properties: { name, color },
    confidence: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
  } as Entity;
}

// Helper to build a Contact entity with tags
function makeContactEntity(
  id: string,
  tags: string[],
  overrides: Partial<Entity> = {}
): Entity {
  return {
    id,
    type: 'Contact',
    name: 'Test Contact',
    properties: { first_name: 'Test', last_name: 'Contact', tags },
    confidence: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_current: true,
    ...overrides,
  } as Entity;
}

describe('TagNormalizationService', () => {
  let service: TagNormalizationService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockRelationshipService: any;

  beforeEach(() => {
    // fetchEntityBatch routes through the canonical single-hop this.db.prepare();
    // expose prepare() at the top level (default returns an empty result set).
    mockDb = {
      prepare: vi.fn().mockReturnValue({ all: vi.fn().mockReturnValue([]) }),
      isConnected: () => true,
    } as unknown as DatabaseService;

    mockEntityService = {
      getEntitiesByType: vi.fn(),
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
    };

    mockRelationshipService = {
      queryRelations: vi.fn(),
      createRelation: vi.fn(),
      deleteRelation: vi.fn(),
    };

    service = new TagNormalizationService(
      mockDb,
      mockEntityService,
      mockRelationshipService
    );

    // Bypass BaseService initialization guard
    (service as any).initialized = true;
  });

  // ─── findOrCreateTag ────────────────────────────────────────────────

  describe('findOrCreateTag', () => {
    it('should return existing Tag entity when name matches (exact case)', async () => {
      const existingTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [existingTag],
      });

      const result = await service.findOrCreateTag('VIP');

      expect(result.entity).toBe(existingTag);
      expect(result.created).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should match case-insensitively: "vip" resolves to existing "VIP" Tag', async () => {
      const existingTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [existingTag],
      });

      const result = await service.findOrCreateTag('vip');

      expect(result.entity).toBe(existingTag);
      expect(result.created).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should match case-insensitively: "Vip" resolves to existing "VIP" Tag', async () => {
      const existingTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [existingTag],
      });

      const result = await service.findOrCreateTag('Vip');

      expect(result.entity).toBe(existingTag);
      expect(result.created).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should create a new Tag entity when no match exists', async () => {
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });

      const newTag = makeTagEntity('Sales', '#45B7D1');
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: newTag,
      });

      const result = await service.findOrCreateTag('Sales');

      expect(result.entity).toEqual(newTag);
      expect(result.created).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: { name: 'Sales', color: expect.any(String) },
        userId: undefined,
      });
    });

    it('should pass userId when creating a new Tag entity', async () => {
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });

      const newTag = makeTagEntity('Lead', '#96CEB4');
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: newTag,
      });

      await service.findOrCreateTag('Lead', 'user-123');

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-123' })
      );
    });

    it('should preserve existing Tag entity color (AC #15)', async () => {
      const existingTag = makeTagEntity('VIP', '#CUSTOM_COLOR', 'tag-vip');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [existingTag],
      });

      const result = await service.findOrCreateTag('VIP');

      // Returns the existing tag with its original color, not a recalculated one
      expect(result.entity.properties?.color).toBe('#CUSTOM_COLOR');
      expect(result.created).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });

    it('should throw when createEntity fails', async () => {
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'DB error',
      });

      await expect(service.findOrCreateTag('Broken')).rejects.toThrow(
        'Failed to create Tag entity for "Broken"'
      );
    });

    it('should handle getEntitiesByType returning success: false gracefully', async () => {
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: false,
        data: null,
      });

      const newTag = makeTagEntity('Fallback', '#DDA0DD');
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: newTag,
      });

      // When getEntitiesByType fails, it falls through and creates a new tag
      const result = await service.findOrCreateTag('Fallback');
      expect(result.entity).toEqual(newTag);
      expect(result.created).toBe(true);
      expect(mockEntityService.createEntity).toHaveBeenCalled();
    });

    it('should trim whitespace when matching tag names', async () => {
      const existingTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [existingTag],
      });

      const result = await service.findOrCreateTag('  VIP  ');

      expect(result.entity).toBe(existingTag);
      expect(result.created).toBe(false);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });
  });

  // ─── normalizeEntityTags ────────────────────────────────────────────

  describe('normalizeEntityTags', () => {
    it('should create 2 Tag entities and 2 tagged_with relations for a contact with 2 tags', async () => {
      const contact = makeContactEntity('contact-1', ['VIP', 'Sales']);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      // No existing tags
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockImplementation(async (opts: any) => {
        const tag = makeTagEntity(opts.data.name, opts.data.color);
        return { success: true, data: tag };
      });

      // No existing tagged_with relations
      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      const result = await service.normalizeEntityTags('contact-1');

      expect(result.tags_created).toBe(2);
      expect(result.relations_created).toBe(2);
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(2);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledTimes(2);

      // Verify tagged_with relation parameters
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith(
        expect.objectContaining({
          from: 'contact-1',
          type: 'tagged_with',
          properties: {},
        })
      );
    });

    it('should create 1 shared Tag entity when two contacts share the same tag name', async () => {
      // Simulate first contact normalization
      const contact1 = makeContactEntity('contact-1', ['VIP']);
      const contact2 = makeContactEntity('contact-2', ['VIP']);

      const vipTag = makeTagEntity('VIP', '#FF6B6B', 'tag-vip');

      // Cache loads once (empty), then createEntity adds to cache
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: vipTag,
      });

      mockEntityService.getEntity
        .mockResolvedValueOnce({ success: true, data: contact1 })
        .mockResolvedValueOnce({ success: true, data: contact2 });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      await service.normalizeEntityTags('contact-1');
      await service.normalizeEntityTags('contact-2');

      // createEntity called only once (for the first contact), second reuses from cache
      expect(mockEntityService.createEntity).toHaveBeenCalledTimes(1);

      // getEntitiesByType called only once (cache loaded on first findOrCreateTag)
      expect(mockEntityService.getEntitiesByType).toHaveBeenCalledTimes(1);

      // But both contacts get a tagged_with relation
      expect(mockRelationshipService.createRelation).toHaveBeenCalledTimes(2);
    });

    it('should not create duplicate tagged_with relations (idempotency)', async () => {
      const contact = makeContactEntity('contact-1', ['VIP']);
      const vipTag = makeTagEntity('VIP', '#FF6B6B', 'tag-vip');

      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [vipTag],
      });

      // A tagged_with relation already exists for this entity-tag pair
      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'rel-existing',
            from_entity_id: 'contact-1',
            to_entity_id: 'tag-vip',
            relation_type: 'tagged_with',
          },
        ],
      });

      const result = await service.normalizeEntityTags('contact-1');

      expect(result.relations_created).toBe(0);
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
    });

    it('should resolve "VIP" and "vip" to same Tag entity (case-insensitive)', async () => {
      const contact = makeContactEntity('contact-1', ['VIP', 'vip']);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      // sanitizeTagList will deduplicate "VIP" and "vip" -> ["VIP"]
      // So only 1 tag lookup/creation should happen
      const vipTag = makeTagEntity('VIP', '#FF6B6B', 'tag-vip');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: vipTag,
      });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      // tags get sanitized: ["VIP", "vip"] -> ["VIP"] (deduped)
      mockEntityService.updateEntity.mockResolvedValue({ success: true });

      const result = await service.normalizeEntityTags('contact-1');

      // Only 1 relation created because sanitizeTagList deduplicates
      expect(result.relations_created).toBe(1);
    });

    it('should clean properties.tags by removing empty/whitespace entries', async () => {
      const contact = makeContactEntity('contact-1', [
        'VIP',
        '',
        '  ',
        'Sales',
      ]);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      const vipTag = makeTagEntity('VIP', '#FF6B6B');
      const salesTag = makeTagEntity('Sales', '#45B7D1');

      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });

      mockEntityService.createEntity
        .mockResolvedValueOnce({ success: true, data: vipTag })
        .mockResolvedValueOnce({ success: true, data: salesTag });

      mockEntityService.updateEntity.mockResolvedValue({ success: true });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      await service.normalizeEntityTags('contact-1');

      // updateEntity called to clean the tags list
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith('contact-1', {
        tags: ['VIP', 'Sales'],
      });
    });

    it('should return zero counts for entity with no tags and no relations', async () => {
      const contact = makeContactEntity('contact-1', []);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      // Retire pass still queries active tagged_with relations (none here)
      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.normalizeEntityTags('contact-1');

      expect(result).toEqual({
        tags_created: 0,
        relations_created: 0,
        relations_retired: 0,
      });
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });

    it('should throw when entity is not found', async () => {
      mockEntityService.getEntity.mockResolvedValue({
        success: false,
        data: null,
      });

      await expect(service.normalizeEntityTags('nonexistent')).rejects.toThrow(
        'Entity not found: nonexistent'
      );
    });

    it('should not call updateEntity when tags are already clean', async () => {
      const contact = makeContactEntity('contact-1', ['VIP']);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      const vipTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [vipTag],
      });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      await service.normalizeEntityTags('contact-1');

      // Tags are already clean ['VIP'] -> ['VIP'], no update needed
      expect(mockEntityService.updateEntity).not.toHaveBeenCalled();
    });
  });

  // ─── normalizeEntityTags — retire pass ──────────────────────────────

  describe('normalizeEntityTags retire pass (tag removal sync)', () => {
    /**
     * Route the shared queryRelations mock by call shape:
     * - per-pair existence checks (hasTaggedWithRelation) carry
     *   `to_entity_id` → answered from `pairChecks`
     * - the retire pass lists ALL active tagged_with relations for the
     *   entity (no `to_entity_id`) → answered from `activeListings`,
     *   one queued response per normalizeEntityTags call
     */
    function routeQueryRelations(
      pairChecks: Array<Record<string, unknown>>,
      activeListings: Array<Array<Record<string, unknown>>>
    ) {
      let listingCall = 0;
      mockRelationshipService.queryRelations.mockImplementation(
        async (opts: Record<string, unknown>) => {
          if (opts.to_entity_id) {
            return {
              success: true,
              data: pairChecks.filter(
                (r) => r.to_entity_id === opts.to_entity_id
              ),
            };
          }
          const data = activeListings[listingCall] ?? [];
          listingCall++;
          return { success: true, data };
        }
      );
    }

    it('should soft-delete the tagged_with relation for a removed tag and keep the surviving one', async () => {
      // properties.tags already updated by the handler: only 'Keep' remains
      const contact = makeContactEntity('contact-1', ['Keep']);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      const keepTag = makeTagEntity('Keep', '#AAAAAA', 'tag-keep');
      const staleTag = makeTagEntity('Stale', '#BBBBBB', 'tag-stale');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [keepTag, staleTag],
      });

      const relKeep = {
        id: 'rel-keep',
        from_entity_id: 'contact-1',
        to_entity_id: 'tag-keep',
        relation_type: 'tagged_with',
      };
      const relStale = {
        id: 'rel-stale',
        from_entity_id: 'contact-1',
        to_entity_id: 'tag-stale',
        relation_type: 'tagged_with',
      };
      routeQueryRelations([relKeep, relStale], [[relKeep, relStale]]);
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.normalizeEntityTags('contact-1');

      // Only the stale relation is retired — exactly once, by id
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledTimes(1);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-stale'
      );
      expect(result.relations_retired).toBe(1);
      // The surviving pair is untouched: no re-create, no delete
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
      expect(result.relations_created).toBe(0);
    });

    it('should retire ALL active tagged_with relations when every tag was removed', async () => {
      const contact = makeContactEntity('contact-1', []);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      routeQueryRelations(
        [],
        [
          [
            {
              id: 'rel-a',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-a',
              relation_type: 'tagged_with',
            },
            {
              id: 'rel-b',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-b',
              relation_type: 'tagged_with',
            },
          ],
        ]
      );
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.normalizeEntityTags('contact-1');

      expect(result.relations_retired).toBe(2);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-a'
      );
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-b'
      );
      // Tag entities themselves are NEVER deleted by the retire pass
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
    });

    it('should support the retire-then-re-add cycle: removal soft-deletes, re-add creates a fresh active relation', async () => {
      const vipTag = makeTagEntity('VIP', '#FF6B6B', 'tag-vip');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [vipTag],
      });

      // Cycle 1: tag removed (properties.tags now empty) → relation retired
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: makeContactEntity('contact-1', []),
      });
      // Cycle 2: same tag re-added → soft-deleted row is invisible to the
      // is_current=1 pair check, so a fresh relation is created (the
      // unique-active index slot was freed by the soft delete)
      mockEntityService.getEntity.mockResolvedValueOnce({
        success: true,
        data: makeContactEntity('contact-1', ['VIP']),
      });

      const relOld = {
        id: 'rel-old',
        from_entity_id: 'contact-1',
        to_entity_id: 'tag-vip',
        relation_type: 'tagged_with',
      };
      const relNew = {
        id: 'rel-new',
        from_entity_id: 'contact-1',
        to_entity_id: 'tag-vip',
        relation_type: 'tagged_with',
      };
      let listingCall = 0;
      mockRelationshipService.queryRelations.mockImplementation(
        async (opts: Record<string, unknown>) => {
          if (opts.to_entity_id) {
            // Pair check during cycle 2 — old relation is soft-deleted,
            // is_current=1 filter returns nothing
            return { success: true, data: [] };
          }
          const listings = [[relOld], [relNew]];
          return { success: true, data: listings[listingCall++] ?? [] };
        }
      );
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: relNew,
      });

      const removal = await service.normalizeEntityTags('contact-1');
      expect(removal.relations_retired).toBe(1);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-old'
      );

      const readd = await service.normalizeEntityTags('contact-1');
      expect(readd.relations_created).toBe(1);
      expect(readd.relations_retired).toBe(0);
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'contact-1',
        to: 'tag-vip',
        type: 'tagged_with',
        properties: {},
        userId: undefined,
      });
      // The re-added active relation must NOT be retired again
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledTimes(1);
    });

    it('should not count a relation as retired when deleteRelation fails, and must not throw', async () => {
      const contact = makeContactEntity('contact-1', []);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      routeQueryRelations(
        [],
        [
          [
            {
              id: 'rel-x',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-x',
              relation_type: 'tagged_with',
            },
          ],
        ]
      );
      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: false,
        error: 'locked',
      });

      const result = await service.normalizeEntityTags('contact-1');

      expect(result.relations_retired).toBe(0);
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-x'
      );
    });

    it('should retire nothing when the active-relations query fails', async () => {
      const contact = makeContactEntity('contact-1', []);
      mockEntityService.getEntity.mockResolvedValue({
        success: true,
        data: contact,
      });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await service.normalizeEntityTags('contact-1');

      expect(result.relations_retired).toBe(0);
      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });
  });

  // ─── normalizeAllTags ───────────────────────────────────────────────

  describe('normalizeAllTags', () => {
    it('should process entities in batches from the database', async () => {
      const mockPrepare = vi.fn().mockReturnValue({
        all: vi
          .fn()
          .mockReturnValueOnce([
            {
              id: 'contact-1',
              type: 'Contact',
              name: 'Alice',
              properties: JSON.stringify({ tags: ['VIP'] }),
            },
          ])
          .mockReturnValueOnce([]),
      });

      (mockDb as any).prepare = mockPrepare;

      const vipTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: vipTag,
      });
      mockEntityService.updateEntity.mockResolvedValue({ success: true });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      const stats = await service.normalizeAllTags({ batch_size: 10 });

      expect(stats.entities_processed).toBe(1);
      expect(stats.tags_created).toBe(1);
      expect(stats.relations_created).toBe(1);
      expect(mockPrepare).toHaveBeenCalled();
    });

    it('should continue processing when a single entity fails', async () => {
      const mockPrepare = vi.fn().mockReturnValue({
        all: vi
          .fn()
          .mockReturnValueOnce([
            {
              id: 'contact-bad',
              type: 'Contact',
              name: 'Bad',
              properties: 'INVALID JSON{{{',
            },
            {
              id: 'contact-good',
              type: 'Contact',
              name: 'Good',
              properties: JSON.stringify({ tags: ['VIP'] }),
            },
          ])
          .mockReturnValueOnce([]),
      });

      (mockDb as any).prepare = mockPrepare;

      const vipTag = makeTagEntity('VIP', '#FF6B6B');
      mockEntityService.getEntitiesByType.mockResolvedValue({
        success: true,
        data: [],
      });
      mockEntityService.createEntity.mockResolvedValue({
        success: true,
        data: vipTag,
      });

      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });
      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      const stats = await service.normalizeAllTags({ batch_size: 50 });

      // The bad entity should have been skipped, the good one processed
      expect(stats.entities_processed).toBe(1);
    });
  });

  // ─── migrateHasTagRelations ─────────────────────────────────────────

  describe('migrateHasTagRelations', () => {
    it('should create tagged_with and soft-delete has_tag relation', async () => {
      mockRelationshipService.queryRelations
        .mockResolvedValueOnce({
          // First call: fetch has_tag relations
          success: true,
          data: [
            {
              id: 'rel-has-tag-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-vip',
              relation_type: 'has_tag',
              properties: { custom: 'data' },
            },
          ],
        })
        .mockResolvedValueOnce({
          // Second call: check if tagged_with already exists
          success: true,
          data: [],
        });

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-tagged-with-1' },
      });

      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.migrateHasTagRelations();

      expect(result.migrated).toBe(1);
      expect(result.duplicates_skipped).toBe(0);

      // Should create tagged_with with same from/to and preserved properties
      expect(mockRelationshipService.createRelation).toHaveBeenCalledWith({
        from: 'contact-1',
        to: 'tag-vip',
        type: 'tagged_with',
        properties: { custom: 'data' },
      });

      // Should soft-delete the has_tag relation
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-has-tag-1'
      );
    });

    it('should skip creation but still soft-delete when tagged_with already exists', async () => {
      mockRelationshipService.queryRelations
        .mockResolvedValueOnce({
          // First call: fetch has_tag relations
          success: true,
          data: [
            {
              id: 'rel-has-tag-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-vip',
              relation_type: 'has_tag',
              properties: {},
            },
          ],
        })
        .mockResolvedValueOnce({
          // Second call: tagged_with already exists
          success: true,
          data: [
            {
              id: 'rel-tagged-with-existing',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-vip',
              relation_type: 'tagged_with',
            },
          ],
        });

      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.migrateHasTagRelations();

      expect(result.migrated).toBe(0);
      expect(result.duplicates_skipped).toBe(1);

      // Should NOT create a new tagged_with relation
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();

      // Should still soft-delete the has_tag relation
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledWith(
        'rel-has-tag-1'
      );
    });

    it('should migrate multiple has_tag relations in one pass', async () => {
      mockRelationshipService.queryRelations
        .mockResolvedValueOnce({
          // Fetch all has_tag relations
          success: true,
          data: [
            {
              id: 'rel-1',
              from_entity_id: 'contact-1',
              to_entity_id: 'tag-vip',
              relation_type: 'has_tag',
              properties: {},
            },
            {
              id: 'rel-2',
              from_entity_id: 'contact-2',
              to_entity_id: 'tag-sales',
              relation_type: 'has_tag',
              properties: {},
            },
          ],
        })
        // Check tagged_with for first relation: does not exist
        .mockResolvedValueOnce({ success: true, data: [] })
        // Check tagged_with for second relation: already exists
        .mockResolvedValueOnce({
          success: true,
          data: [{ id: 'rel-existing', relation_type: 'tagged_with' }],
        });

      mockRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'rel-new' },
      });

      mockRelationshipService.deleteRelation.mockResolvedValue({
        success: true,
      });

      const result = await service.migrateHasTagRelations();

      expect(result.migrated).toBe(1);
      expect(result.duplicates_skipped).toBe(1);

      // createRelation called once (for first), not for second (duplicate)
      expect(mockRelationshipService.createRelation).toHaveBeenCalledTimes(1);

      // deleteRelation called for both has_tag relations
      expect(mockRelationshipService.deleteRelation).toHaveBeenCalledTimes(2);
    });

    it('should return zero counts when no has_tag relations exist', async () => {
      mockRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.migrateHasTagRelations();

      expect(result).toEqual({ migrated: 0, duplicates_skipped: 0 });
      expect(mockRelationshipService.createRelation).not.toHaveBeenCalled();
      expect(mockRelationshipService.deleteRelation).not.toHaveBeenCalled();
    });

    it('should return zero counts when queryRelations returns failure', async () => {
      mockRelationshipService.queryRelations.mockResolvedValue({
        success: false,
        data: null,
      });

      const result = await service.migrateHasTagRelations();

      expect(result).toEqual({ migrated: 0, duplicates_skipped: 0 });
    });
  });
});
