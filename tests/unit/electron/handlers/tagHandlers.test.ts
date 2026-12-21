/**
 * Unit tests for Tag IPC Handlers
 * Tests the tag:search handler (tag:list had no renderer caller and was
 * removed, DW-342).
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

const mockSearchTagsByName = vi.hoisted(() => vi.fn());

vi.mock('../../../../src/repositories/EntityRepository', () => ({
  EntityRepository: class MockEntityRepository {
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
    it('registers only the tag:search handler', () => {
      expect([...registeredHandlers.keys()]).toEqual(['tag:search']);
      // Declared in the renderer contract (tagOperations.ts) and called from
      // the contact table's tag chips, but unregistered until #743 — the call
      // resolved to { success: false } and the graph opened uncentred with no
      // error shown.
      expect(registeredHandlers.has('tag:search')).toBe(true);
    });

    it('should register with correct rate limit', () => {
      const handler = registeredHandlers.get('tag:search');
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should register with a Zod schema for input validation', () => {
      const handler = registeredHandlers.get('tag:search');
      expect(handler.schema).toBeDefined();
      expect(handler.schema.parse).toBeTypeOf('function');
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
