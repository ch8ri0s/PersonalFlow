/**
 * System IPC Handlers Unit Tests
 * Tests for system IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSystemHandlers } from '../../../src/electron/handlers/migrated/systemHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock electron shell
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn(),
  },
}));

import { shell } from 'electron';

describe('System IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services
    mockServices = {
      kgEntityService: {
        queryEntities: vi.fn(),
      },
      kgRelationshipService: {},
      kgSearchService: {},
      kgIntelligenceService: {},
      kgSettingsService: {},
      kgUserService: {},
      db: {},
      contactHydrationService: {
        hydrateContacts: vi.fn(),
      },
    } as any;

    // Reset electron mocks
    vi.mocked(shell.openExternal).mockReset();

    // Register handlers
    registerSystemHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 7 system handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(7);
    });

    it('should register system:openExternal handler', () => {
      expect(registeredHandlers.has('system:openExternal')).toBe(true);
      const handler = registeredHandlers.get('system:openExternal');
      expect(handler.rateLimit).toEqual({
        maxRequests: 20,
        windowMs: 60000,
      });
    });

    it('should register kg:system:isReady handler', () => {
      expect(registeredHandlers.has('kg:system:isReady')).toBe(true);
    });

    it('should register kg:subscribe handler', () => {
      expect(registeredHandlers.has('kg:subscribe')).toBe(true);
    });

    it('should register kg:unsubscribe handler', () => {
      expect(registeredHandlers.has('kg:unsubscribe')).toBe(true);
    });

    it('should register kg:entity:getByType handler', () => {
      expect(registeredHandlers.has('kg:entity:getByType')).toBe(true);
    });

    it('should register kg:system:operation handler', () => {
      expect(registeredHandlers.has('kg:system:operation')).toBe(true);
    });

    it('should register kg:system:storageStats handler', () => {
      expect(registeredHandlers.has('kg:system:storageStats')).toBe(true);
    });
  });

  describe('kg:system:storageStats Handler (Story 40.4)', () => {
    function mockSqlite(opts: {
      pageCount: number;
      pageSize: number;
      obsCount: number;
      obsBytes: number;
    }) {
      return {
        pragma: (name: string) =>
          name === 'page_count'
            ? opts.pageCount
            : name === 'page_size'
              ? opts.pageSize
              : 0,
        prepare: (sql: string) => ({
          get: () =>
            sql.includes('COUNT(*)')
              ? { n: opts.obsCount }
              : sql.includes('dbstat')
                ? { bytes: opts.obsBytes }
                : undefined,
        }),
      };
    }

    it('returns numeric stats with no warning when under 10%', async () => {
      (mockServices as any).db.db = mockSqlite({
        pageCount: 1000,
        pageSize: 4096,
        obsCount: 500,
        obsBytes: 100_000,
      });
      const handler = registeredHandlers.get('kg:system:storageStats').handler;
      const res = await handler({}, {} as any, {} as any);
      expect(res.success).toBe(true);
      expect(res.data.total_db_bytes).toBe(4_096_000);
      expect(res.data.observations_row_count).toBe(500);
      expect(res.data.warning).toBeUndefined();
    });

    it('flags NFR3_BREACH when observations exceed 10%', async () => {
      (mockServices as any).db.db = mockSqlite({
        pageCount: 100,
        pageSize: 4096,
        obsCount: 5000,
        obsBytes: 100_000,
      });
      const handler = registeredHandlers.get('kg:system:storageStats').handler;
      const res = await handler({}, {} as any, {} as any);
      expect(res.success).toBe(true);
      expect(res.data.warning).toBe('NFR3_BREACH');
    });

    it('fails gracefully when the database is unavailable', async () => {
      (mockServices as any).db = null;
      const handler = registeredHandlers.get('kg:system:storageStats').handler;
      const res = await handler({}, {} as any, {} as any);
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/not available/i);
    });

    it('returns a failure result when the query throws (no crash)', async () => {
      (mockServices as any).db.db = {
        pragma: () => {
          throw new Error('disk I/O error');
        },
        prepare: () => ({ get: () => undefined }),
      };
      const handler = registeredHandlers.get('kg:system:storageStats').handler;
      const res = await handler({}, {} as any, {} as any);
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/disk I\/O/);
    });
  });

  describe('system:openExternal Handler', () => {
    it('should open external URL successfully', async () => {
      vi.mocked(shell.openExternal).mockResolvedValue();

      const handler = registeredHandlers.get('system:openExternal');
      const result = await handler.handler({
        url: 'https://example.com',
      });

      expect(result).toEqual({ success: true, data: true });
      expect(shell.openExternal).toHaveBeenCalledWith('https://example.com');
    });

    it('should throw error when opening URL fails', async () => {
      vi.mocked(shell.openExternal).mockRejectedValue(
        new Error('Failed to open')
      );

      const handler = registeredHandlers.get('system:openExternal');

      await expect(
        handler.handler({ url: 'https://example.com' })
      ).rejects.toThrow('Failed to open external URL');
    });
  });

  describe('kg:system:isReady Handler', () => {
    it('should return ready status when all services available', async () => {
      const handler = registeredHandlers.get('kg:system:isReady');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.ready).toBe(true);
      expect(result.data.coreServicesReady).toBe(true);
      expect(result.data.availableServices).toContain('entity');
      expect(result.data.availableServices).toContain('relationship');
      expect(result.data.availableServices).toContain('search');
      expect(result.data.unavailableServices).toHaveLength(0);
      expect(result.data.totalServices).toBe(6);
    });

    it('should return not ready when core services missing', async () => {
      const partialServices = {
        kgEntityService: {},
        kgSettingsService: {},
      } as any;

      registerSystemHandlers(factory, partialServices);

      const handler = registeredHandlers.get('kg:system:isReady');
      const result = await handler.handler();

      expect(result.data.ready).toBe(false);
      expect(result.data.coreServicesReady).toBe(false);
      expect(result.data.unavailableServices).toContain('relationship');
      expect(result.data.unavailableServices).toContain('search');
    });

    it('should return service status map for backward compatibility', async () => {
      const handler = registeredHandlers.get('kg:system:isReady');
      const result = await handler.handler();

      expect(result.data.services).toBeDefined();
      expect(result.data.services.entity).toBe(true);
      expect(result.data.services.relationship).toBe(true);
    });

    it('should handle errors gracefully', async () => {
      const errorServices = {
        kgEntityService: null,
      } as any;

      Object.defineProperty(errorServices, 'kgEntityService', {
        get() {
          throw new Error('Service error');
        },
      });

      registerSystemHandlers(factory, mockServices);

      const handler = registeredHandlers.get('kg:system:isReady');
      // Should not throw even with problematic service access
      const result = await handler.handler();

      expect(result.success).toBe(true);
    });
  });

  describe('kg:subscribe Handler', () => {
    it('should create subscription', async () => {
      const handler = registeredHandlers.get('kg:subscribe');
      const result = await handler.handler({
        entityType: 'Contact',
        relationshipType: 'has_email',
      });

      expect(result.success).toBe(true);
      expect(result.data.subscriptionId).toMatch(/^sub_\d+$/);
      expect(result.data.entityType).toBe('Contact');
      expect(result.data.relationshipType).toBe('has_email');
    });

    it('should create unique subscription IDs', async () => {
      const handler = registeredHandlers.get('kg:subscribe');
      const result1 = await handler.handler({ entityType: 'Contact' });

      // Wait 5ms to ensure different timestamp (1ms may not be enough on fast systems)
      await new Promise((resolve) => setTimeout(resolve, 5));

      const result2 = await handler.handler({ entityType: 'Company' });

      expect(result1.data.subscriptionId).not.toBe(result2.data.subscriptionId);
    });
  });

  describe('kg:unsubscribe Handler', () => {
    it('should unsubscribe successfully', async () => {
      const handler = registeredHandlers.get('kg:unsubscribe');
      const result = await handler.handler({
        subscriptionId: 'sub_123',
        entityType: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data.unsubscribed).toBe(true);
      expect(result.data.subscriptionId).toBe('sub_123');
      expect(result.data.entityType).toBe('Contact');
    });
  });

  describe('kg:entity:getByType Handler', () => {
    it('should get entities by type', async () => {
      const mockEntities = {
        success: true,
        data: {
          entities: [
            { id: 'c1', type: 'Contact', properties: { first_name: 'John' } },
            { id: 'c2', type: 'Contact', properties: { first_name: 'Jane' } },
          ],
          total: 2,
        },
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue(mockEntities);

      const handler = registeredHandlers.get('kg:entity:getByType');
      const result = await handler.handler({
        type: 'Note',
        limit: 50,
        offset: 0,
      });

      expect(result).toEqual(mockEntities);
      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Note' },
        expect.objectContaining({ limit: 50, offset: 0 })
      );
    });

    it('should use default limit and offset', async () => {
      const mockEntities = {
        success: true,
        data: { entities: [], total: 0 },
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue(mockEntities);

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({ type: 'Contact' });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact' },
        expect.objectContaining({ limit: 5000, offset: 0 })
      );
    });

    it('should return error when entity service not available', async () => {
      const servicesWithoutEntity = {} as Services;
      registerSystemHandlers(factory, servicesWithoutEntity);

      const handler = registeredHandlers.get('kg:entity:getByType');
      const result = await handler.handler({ type: 'Contact' });

      expect(result).toEqual({
        success: false,
        error: 'Entity service not available',
      });
    });

    it('should apply sorting parameters', async () => {
      const mockEntities = {
        success: true,
        data: { entities: [], total: 0 },
      };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue(mockEntities);

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Contact',
        sort: [{ field: 'created_at', direction: 'DESC' }],
      });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact' },
        expect.objectContaining({
          order_by: 'created_at',
          order_direction: 'DESC',
        })
      );
    });
  });

  // The Company + contact_count sort branch uses a dedicated JOIN query. It was
  // migrated off the raw better-sqlite3 reach-through
  // (`(services.db as any).db.prepare(...).get()/.all()`) onto the canonical
  // IDatabaseAccess seam: `services.db.get(sql)` + `services.db.all(sql, params)`.
  describe('kg:entity:getByType — Company contact_count sort (DB seam)', () => {
    let mockDb: {
      get: ReturnType<typeof vi.fn>;
      all: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      mockDb = { get: vi.fn(), all: vi.fn() };
      // No entityProjectionService -> handler returns the raw mapped rows,
      // keeping the assertion focused on the IDatabaseAccess seam.
      (mockServices as any).db = mockDb;
      (mockServices as any).entityProjectionService = undefined;
    });

    it('routes counts and rows through services.db.get/.all, not the raw handle', async () => {
      mockDb.get.mockResolvedValueOnce({ total: 2 });
      mockDb.all.mockResolvedValueOnce([
        {
          id: 'c1',
          name: 'Acme',
          properties: '{"domain":"acme.com"}',
          _contact_count: 5,
        },
        {
          id: 'c2',
          name: 'Globex',
          properties: { domain: 'globex.com' },
          _contact_count: 3,
        },
      ]);

      const handler = registeredHandlers.get('kg:entity:getByType');
      const result = await handler.handler({
        type: 'Company',
        sort: [{ field: 'contact_count', direction: 'DESC' }],
        limit: 50,
        offset: 0,
        lightweight: false,
      });

      expect(mockDb.get).toHaveBeenCalledTimes(1);
      expect(mockDb.all).toHaveBeenCalledTimes(1);
      // all() receives the SQL plus a positional [limit, offset] param array.
      const [sqlArg, paramsArg] = mockDb.all.mock.calls[0];
      expect(sqlArg).toContain('ORDER BY _contact_count DESC');
      expect(paramsArg).toEqual([50, 0]);

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(2);
      expect(result.data.limit).toBe(50);
      expect(result.data.offset).toBe(0);
      expect(result.data.entities).toHaveLength(2);
      // String properties get JSON-parsed; object properties pass through.
      expect(result.data.entities[0].properties).toEqual({
        domain: 'acme.com',
      });
      expect(result.data.entities[1].properties).toEqual({
        domain: 'globex.com',
      });
    });

    it('honors ASC direction and default-derived params in the generated SQL', async () => {
      mockDb.get.mockResolvedValueOnce({ total: 0 });
      mockDb.all.mockResolvedValueOnce([]);

      const handler = registeredHandlers.get('kg:entity:getByType');
      const result = await handler.handler({
        type: 'Company',
        sort: [{ field: 'contact_count', direction: 'ASC' }],
        limit: 10,
        offset: 20,
        lightweight: false,
      });

      const [sqlArg, paramsArg] = mockDb.all.mock.calls[0];
      expect(sqlArg).toContain('ORDER BY _contact_count ASC');
      expect(paramsArg).toEqual([10, 20]);
      expect(result.success).toBe(true);
      expect(result.data.total).toBe(0);
      expect(result.data.entities).toEqual([]);
    });

    it('falls back to the entity-service path when db is absent', async () => {
      (mockServices as any).db = null;
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Company',
        sort: [{ field: 'contact_count', direction: 'DESC' }],
        lightweight: false,
      });

      // No db -> the JOIN branch is skipped, query goes through the service.
      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalled();
    });
  });

  describe('kg:system:operation Handler', () => {
    it('should handle log action', async () => {
      const handler = registeredHandlers.get('kg:system:operation');
      const result = await handler.handler({
        action: 'log',
        data: { message: 'Test log' },
      });

      expect(result.success).toBe(true);
      expect(result.data.action).toBe('log');
    });

    it('should validate action field via schema', () => {
      const handler = registeredHandlers.get('kg:system:operation');
      // Schema should be wired (not undefined)
      expect(handler.schema).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should handle errors in kg:system:isReady', async () => {
      // Create services that throw on access
      const errorServices = {} as Services;
      registerSystemHandlers(factory, errorServices);

      const handler = registeredHandlers.get('kg:system:isReady');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.ready).toBe(false);
    });

    it('should handle errors in kg:entity:getByType', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockRejectedValue(new Error('Query failed'));

      const handler = registeredHandlers.get('kg:entity:getByType');
      const result = await handler.handler({ type: 'Contact' });

      expect(result).toEqual({
        success: false,
        error: 'Query failed',
      });
    });

    it('should handle errors in kg:subscribe', async () => {
      // Mock Date.now to throw
      const originalDateNow = Date.now;
      Date.now = () => {
        throw new Error('Date error');
      };

      const handler = registeredHandlers.get('kg:subscribe');
      const result = await handler.handler({ entityType: 'Contact' });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Date error');

      Date.now = originalDateNow;
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have rate limit for openExternal', () => {
      const handler = registeredHandlers.get('system:openExternal');
      expect(handler.rateLimit.maxRequests).toBe(20);
      expect(handler.rateLimit.windowMs).toBe(60000);
    });

    it('should not have rate limits for system check handlers', () => {
      const isReadyHandler = registeredHandlers.get('kg:system:isReady');
      const subscribeHandler = registeredHandlers.get('kg:subscribe');

      // These handlers may not have rate limits defined
      expect(isReadyHandler.rateLimit).toBeUndefined();
      expect(subscribeHandler.rateLimit).toBeUndefined();
    });
  });
});
