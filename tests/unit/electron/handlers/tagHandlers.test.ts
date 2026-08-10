/**
 * Unit tests for Tag IPC Handlers
 * Tests tag:list handler — lists Tag entities sorted by usage count
 *
 * Subtask 10.5: Tag entity normalization
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerTagHandlers } from '../../../../src/electron/handlers/migrated/tagHandlers';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../../src/types/serviceManager';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const mockGetTagsWithUsageCount = vi.hoisted(() => vi.fn());
const mockSearchTagsByName = vi.hoisted(() => vi.fn());

vi.mock('../../../../src/repositories/EntityRepository', () => ({
  EntityRepository: class MockEntityRepository {
    getTagsWithUsageCount = mockGetTagsWithUsageCount;
    searchTagsByName = mockSearchTagsByName;
  },
}));

describe('tagHandlers', () => {
  let mockFactory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  // EntityRepository returns Entity objects with parsed properties and Date timestamps
  const mockTagEntities = [
    {
      id: 'tag-1',
      type: 'Tag',
      name: 'VIP',
      properties: { color: 'red' },
      is_current: 1,
      created_at: '2024-01-01T00:00:00.000Z',
      updated_at: '2024-01-02T00:00:00.000Z',
      usage_count: 15,
    },
    {
      id: 'tag-2',
      type: 'Tag',
      name: 'Client',
      properties: { color: 'blue' },
      is_current: 1,
      created_at: '2024-01-01T00:00:00.000Z',
      updated_at: '2024-01-02T00:00:00.000Z',
      usage_count: 10,
    },
    {
      id: 'tag-3',
      type: 'Tag',
      name: 'Prospect',
      properties: {},
      is_current: 1,
      created_at: '2024-01-03T00:00:00.000Z',
      updated_at: '2024-01-03T00:00:00.000Z',
      usage_count: 3,
    },
  ];

  beforeEach(() => {
    registeredHandlers = new Map();
    mockGetTagsWithUsageCount.mockReset();
    mockSearchTagsByName.mockReset();

    mockFactory = {
      register: vi.fn().mockImplementation((config) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    mockServices = {
      db: {} as any,
    } as any;

    registerTagHandlers(mockFactory, mockServices);
  });

  describe('handler registration', () => {
    it('should register the tag:list handler', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(2);
      expect(registeredHandlers.has('tag:list')).toBe(true);
    });

    it('should register the tag:search handler', () => {
      // Declared in the renderer contract (tagOperations.ts) and called from
      // the contact table's tag chips, but unregistered until #743 — the call
      // resolved to { success: false } and the graph opened uncentred with no
      // error shown.
      expect(registeredHandlers.has('tag:search')).toBe(true);
    });

    it('should register with correct rate limit', () => {
      const handler = registeredHandlers.get('tag:list');
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should register with a Zod schema for input validation', () => {
      const handler = registeredHandlers.get('tag:list');
      expect(handler.schema).toBeDefined();
      expect(handler.schema.parse).toBeTypeOf('function');
    });
  });

  describe('tag:list', () => {
    it('should return tags sorted by usage count', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue(mockTagEntities);

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(result.data[0]).toEqual({
        id: 'tag-1',
        type: 'Tag',
        name: 'VIP',
        properties: { color: 'red' },
        is_current: 1,
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-02T00:00:00.000Z',
        usage_count: 15,
      });
      expect(result.data[1].usage_count).toBe(10);
      expect(result.data[2].usage_count).toBe(3);
    });

    it('should default to limit of 50 when not specified', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      await handler.handler({});

      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith({
        sortBy: 'usage_count',
        order: 'DESC',
        limit: 50,
      });
    });

    it('should respect limit parameter', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue(mockTagEntities.slice(0, 2));

      const result = await handler.handler({ limit: 2 });

      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith({
        sortBy: 'usage_count',
        order: 'DESC',
        limit: 2,
      });
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });

    it('should sort by name when sort_by is name', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      await handler.handler({ sort_by: 'name' });

      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'name' })
      );
    });

    it('should sort by usage_count by default', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      await handler.handler({});

      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'usage_count' })
      );
    });

    it('should support ascending order', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      await handler.handler({ order: 'asc' });

      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith(
        expect.objectContaining({ order: 'ASC' })
      );
    });

    it('should default to descending order', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      await handler.handler({});

      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith(
        expect.objectContaining({ order: 'DESC' })
      );
    });

    it('should pass through parsed properties from EntityRepository', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([
        {
          id: 'tag-1',
          type: 'Tag',
          name: 'VIP',
          properties: { color: 'red', priority: 1 },
          is_current: 1,
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z',
          usage_count: 5,
        },
      ]);

      const result = await handler.handler({});

      expect(result.data[0].properties).toEqual({ color: 'red', priority: 1 });
    });

    it('should return error when database not available', async () => {
      // Re-register with empty services (no db)
      registeredHandlers.clear();
      const emptyServices = {} as Services;
      registerTagHandlers(mockFactory, emptyServices);
      const handler = registeredHandlers.get('tag:list');

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database not available');
    });

    it('should handle database errors gracefully', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockImplementation(() => {
        throw new Error('SQLITE_ERROR: no such table');
      });

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to list tags');
      expect(result.error).toContain('SQLITE_ERROR: no such table');
    });

    it('should handle non-Error thrown exceptions', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockImplementation(() => {
        throw 'string error'; // Non-Error throw
      });

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to list tags');
      expect(result.error).toContain('Unknown error');
    });

    it('should return empty array when no tags exist', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle undefined params', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([]);

      const result = await handler.handler(undefined);

      expect(result.success).toBe(true);
      expect(mockGetTagsWithUsageCount).toHaveBeenCalledWith({
        sortBy: 'usage_count',
        order: 'DESC',
        limit: 50,
      });
    });

    it('should include usage_count of 0 for untagged tags', async () => {
      const handler = registeredHandlers.get('tag:list');
      mockGetTagsWithUsageCount.mockReturnValue([
        {
          id: 'tag-unused',
          type: 'Tag',
          name: 'Unused',
          properties: {},
          is_current: 1,
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z',
          usage_count: 0,
        },
      ]);

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data[0].usage_count).toBe(0);
      expect(result.data[0].name).toBe('Unused');
    });
  });

  describe('tag:search', () => {
    it('resolves tags by name and returns the IPC payload shape', async () => {
      const handler = registeredHandlers.get('tag:search');
      mockSearchTagsByName.mockReturnValue([mockTagEntities[0]]);

      const result = await handler.handler({ query: 'VIP' });

      expect(mockSearchTagsByName).toHaveBeenCalledWith({
        query: 'VIP',
        limit: 50,
      });
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({
        id: 'tag-1',
        type: 'Tag',
        name: 'VIP',
        properties: { color: 'red' },
        usage_count: 15,
      });
    });

    it('passes an explicit limit through to the repository', async () => {
      const handler = registeredHandlers.get('tag:search');
      mockSearchTagsByName.mockReturnValue([]);

      await handler.handler({ query: 'Client', limit: 5 });

      expect(mockSearchTagsByName).toHaveBeenCalledWith({
        query: 'Client',
        limit: 5,
      });
    });

    it('returns an empty list rather than failing when nothing matches', async () => {
      const handler = registeredHandlers.get('tag:search');
      mockSearchTagsByName.mockReturnValue([]);

      const result = await handler.handler({ query: 'no-such-tag' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('parses properties that are still stored as a JSON string', async () => {
      const handler = registeredHandlers.get('tag:search');
      mockSearchTagsByName.mockReturnValue([
        { ...mockTagEntities[0], properties: '{"color":"green"}' },
      ]);

      const result = await handler.handler({ query: 'VIP' });

      expect(result.data[0].properties).toEqual({ color: 'green' });
    });

    it('reports a repository failure instead of degrading silently', async () => {
      const handler = registeredHandlers.get('tag:search');
      mockSearchTagsByName.mockImplementation(() => {
        throw new Error('db exploded');
      });

      const result = await handler.handler({ query: 'VIP' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('db exploded');
    });

    it('fails cleanly when the database is unavailable', async () => {
      registeredHandlers = new Map();
      registerTagHandlers(mockFactory, { db: undefined } as any);
      const handler = registeredHandlers.get('tag:search');

      const result = await handler.handler({ query: 'VIP' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database not available');
    });
  });
});
