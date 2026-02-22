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

describe('tagHandlers', () => {
  let mockFactory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;
  let mockPrepare: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    registeredHandlers = new Map();

    mockFactory = {
      register: vi.fn().mockImplementation((config) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    mockPrepare = vi.fn();

    mockServices = {
      db: {
        db: {
          prepare: mockPrepare,
        },
      },
    } as any;

    registerTagHandlers(mockFactory, mockServices);
  });

  describe('handler registration', () => {
    it('should register the tag:list handler', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(1);
      expect(registeredHandlers.has('tag:list')).toBe(true);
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
    const mockTagRows = [
      {
        id: 'tag-1',
        type: 'Tag',
        name: 'VIP',
        properties: '{"color":"red"}',
        is_current: 1,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
        usage_count: 15,
      },
      {
        id: 'tag-2',
        type: 'Tag',
        name: 'Client',
        properties: '{"color":"blue"}',
        is_current: 1,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
        usage_count: 10,
      },
      {
        id: 'tag-3',
        type: 'Tag',
        name: 'Prospect',
        properties: '{}',
        is_current: 1,
        created_at: '2024-01-03T00:00:00Z',
        updated_at: '2024-01-03T00:00:00Z',
        usage_count: 3,
      },
    ];

    it('should return tags sorted by usage count', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue(mockTagRows),
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(result.data[0]).toEqual({
        id: 'tag-1',
        type: 'Tag',
        name: 'VIP',
        properties: { color: 'red' },
        is_current: 1,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-02T00:00:00Z',
        usage_count: 15,
      });
      expect(result.data[1].usage_count).toBe(10);
      expect(result.data[2].usage_count).toBe(3);
    });

    it('should default to limit of 50 when not specified', async () => {
      const handler = registeredHandlers.get('tag:list');

      const mockAll = vi.fn().mockReturnValue([]);
      mockPrepare.mockReturnValue({ all: mockAll });

      await handler.handler({});

      // The prepare().all() should be called with limit=50
      expect(mockAll).toHaveBeenCalledWith(50);
    });

    it('should respect limit parameter', async () => {
      const handler = registeredHandlers.get('tag:list');

      const mockAll = vi.fn().mockReturnValue(mockTagRows.slice(0, 2));
      mockPrepare.mockReturnValue({ all: mockAll });

      const result = await handler.handler({ limit: 2 });

      expect(mockAll).toHaveBeenCalledWith(2);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });

    it('should only count active tagged_with relations (is_current = 1)', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue(mockTagRows),
      });

      await handler.handler({});

      // Verify the SQL contains the is_current = 1 constraint for relations
      const sqlArg = mockPrepare.mock.calls[0][0] as string;
      expect(sqlArg).toContain("r.is_current = 1");
      expect(sqlArg).toContain("r.relation_type = 'tagged_with'");
      expect(sqlArg).toContain("e.type = 'Tag'");
      expect(sqlArg).toContain("e.is_current = 1");
    });

    it('should sort by name when sort_by is name', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      await handler.handler({ sort_by: 'name' });

      const sqlArg = mockPrepare.mock.calls[0][0] as string;
      expect(sqlArg).toContain('ORDER BY e.name');
    });

    it('should sort by usage_count by default', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      await handler.handler({});

      const sqlArg = mockPrepare.mock.calls[0][0] as string;
      expect(sqlArg).toContain('ORDER BY usage_count');
    });

    it('should support ascending order', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      await handler.handler({ order: 'asc' });

      const sqlArg = mockPrepare.mock.calls[0][0] as string;
      expect(sqlArg).toContain('ASC');
    });

    it('should default to descending order', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      await handler.handler({});

      const sqlArg = mockPrepare.mock.calls[0][0] as string;
      expect(sqlArg).toContain('DESC');
    });

    it('should parse JSON properties from string', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'tag-1',
            type: 'Tag',
            name: 'VIP',
            properties: '{"color":"red","priority":1}',
            is_current: 1,
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
            usage_count: 5,
          },
        ]),
      });

      const result = await handler.handler({});

      expect(result.data[0].properties).toEqual({ color: 'red', priority: 1 });
    });

    it('should handle non-string properties gracefully', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'tag-1',
            type: 'Tag',
            name: 'VIP',
            properties: { already: 'parsed' }, // Already an object
            is_current: 1,
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
            usage_count: 5,
          },
        ]),
      });

      const result = await handler.handler({});

      expect(result.data[0].properties).toEqual({ already: 'parsed' });
    });

    it('should handle invalid JSON properties without crashing', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'tag-1',
            type: 'Tag',
            name: 'Broken',
            properties: '{invalid-json}',
            is_current: 1,
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
            usage_count: 2,
          },
        ]),
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data[0].properties).toEqual({});
    });

    it('should handle null properties', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'tag-1',
            type: 'Tag',
            name: 'Simple',
            properties: null,
            is_current: 1,
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
            usage_count: 0,
          },
        ]),
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data[0].properties).toEqual({});
    });

    it('should return error when database not available', async () => {
      // Re-register with empty services
      registeredHandlers.clear();
      const emptyServices = {} as Services;
      registerTagHandlers(mockFactory, emptyServices);
      const handler = registeredHandlers.get('tag:list');

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database not available');
    });

    it('should return error when db.db is undefined', async () => {
      registeredHandlers.clear();
      const servicesNoPrepare = { db: {} } as any;
      registerTagHandlers(mockFactory, servicesNoPrepare);
      const handler = registeredHandlers.get('tag:list');

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database not available');
    });

    it('should handle database errors gracefully', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockImplementation(() => {
        throw new Error('SQLITE_ERROR: no such table');
      });

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to list tags');
      expect(result.error).toContain('SQLITE_ERROR: no such table');
    });

    it('should handle non-Error thrown exceptions', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockImplementation(() => {
        throw 'string error'; // Non-Error throw
      });

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to list tags');
      expect(result.error).toContain('Unknown error');
    });

    it('should return empty array when no tags exist', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([]),
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should handle undefined params', async () => {
      const handler = registeredHandlers.get('tag:list');

      const mockAll = vi.fn().mockReturnValue([]);
      mockPrepare.mockReturnValue({ all: mockAll });

      const result = await handler.handler(undefined);

      expect(result.success).toBe(true);
      // Should default to limit 50
      expect(mockAll).toHaveBeenCalledWith(50);
    });

    it('should include usage_count of 0 for untagged tags', async () => {
      const handler = registeredHandlers.get('tag:list');

      mockPrepare.mockReturnValue({
        all: vi.fn().mockReturnValue([
          {
            id: 'tag-unused',
            type: 'Tag',
            name: 'Unused',
            properties: '{}',
            is_current: 1,
            created_at: '2024-01-01T00:00:00Z',
            updated_at: '2024-01-01T00:00:00Z',
            usage_count: 0,
          },
        ]),
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data[0].usage_count).toBe(0);
      expect(result.data[0].name).toBe('Unused');
    });
  });
});
