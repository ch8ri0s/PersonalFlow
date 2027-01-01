/**
 * System IPC Handlers Unit Tests
 * Tests for system IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerSystemHandlers } from '../../../src/electron/handlers/migrated/systemHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// Mock electron shell + app (app.isPackaged gates the test-only
// kg:system:resetTestState registration in registerSystemHandlers)
vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn(),
  },
  app: {
    isPackaged: false,
  },
}));

// The reset SQL itself has its own real-SQLite coverage in
// tests/unit/handlers/resetTestState.test.ts; here it is stubbed so the
// HANDLER's dispatch/guard/error paths can be exercised with mocked services.
vi.mock('../../../src/electron/handlers/migrated/resetTestState', () => ({
  resetTestState: vi.fn().mockReturnValue({ deleted_entities: 3 }),
  execTestSql: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 7 }),
}));

import { shell } from 'electron';
import {
  resetTestState,
  execTestSql,
} from '../../../src/electron/handlers/migrated/resetTestState';
import { logger } from '../../../src/utils/logger';
import { entityGetByTypeSchema } from '../../../src/electron/validation/systemSchemas';

describe('System IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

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
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'system:openExternal',
        'kg:system:isReady',
        'kg:subscribe',
        'kg:unsubscribe',
        'kg:entity:getByType',
        'kg:system:operation',
        'kg:system:storageStats',
        // Test-only channels — registered because the mocked
        // app.isPackaged=false + NODE_ENV=test satisfy isTestEnvironment.
        'kg:system:resetTestState',
        'kg:system:execTestSql',
      ]);
    });
  });

  describe('kg:system:execTestSql Handler (test-only)', () => {
    beforeEach(() => {
      vi.mocked(execTestSql).mockClear();
    });

    it('delegates to execTestSql with the live handle and passes the result through', async () => {
      (mockServices as any).db = { db: { fake: 'sqlite-handle' } };
      const handler = registeredHandlers.get('kg:system:execTestSql')!.handler;
      const res = await handler(
        { sql: 'INSERT INTO t (a) VALUES (?)', params: ['x'], mode: 'run' },
        {} as any,
        {} as any
      );

      expect(res).toEqual({
        success: true,
        data: { changes: 1, lastInsertRowid: 7 },
      });
      expect(execTestSql).toHaveBeenCalledWith(
        { fake: 'sqlite-handle' },
        { sql: 'INSERT INTO t (a) VALUES (?)', params: ['x'], mode: 'run' }
      );
    });

    it('returns a failure result when execTestSql throws', async () => {
      (mockServices as any).db = { db: {} };
      vi.mocked(execTestSql).mockImplementationOnce(() => {
        throw new Error('no such table: nope');
      });
      const handler = registeredHandlers.get('kg:system:execTestSql')!.handler;
      const res = await handler(
        { sql: 'INSERT INTO nope VALUES (1)' },
        {} as any,
        {} as any
      );
      expect(res).toEqual({ success: false, error: 'no such table: nope' });
    });

    it('rejects a missing/empty sql string', async () => {
      (mockServices as any).db = { db: {} };
      const handler = registeredHandlers.get('kg:system:execTestSql')!.handler;
      expect(await handler({}, {} as any, {} as any)).toEqual({
        success: false,
        error: 'sql (non-empty string) required',
      });
      expect(await handler({ sql: '   ' }, {} as any, {} as any)).toEqual({
        success: false,
        error: 'sql (non-empty string) required',
      });
      expect(execTestSql).not.toHaveBeenCalled();
    });

    it('fails when the database is unavailable', async () => {
      (mockServices as any).db = null;
      const handler = registeredHandlers.get('kg:system:execTestSql')!.handler;
      expect(await handler({ sql: 'SELECT 1' }, {} as any, {} as any)).toEqual({
        success: false,
        error: 'Database not available',
      });
    });

    it('refuses at call time when the env is no longer a test env', async () => {
      const savedNodeEnv = process.env.NODE_ENV;
      const savedTesting = process.env.TESTING;
      process.env.NODE_ENV = 'production';
      delete process.env.TESTING;
      try {
        (mockServices as any).db = { db: {} };
        const handler = registeredHandlers.get(
          'kg:system:execTestSql'
        )!.handler;
        expect(
          await handler({ sql: 'SELECT 1' }, {} as any, {} as any)
        ).toEqual({ success: false, error: 'execTestSql is test-only' });
      } finally {
        process.env.NODE_ENV = savedNodeEnv;
        if (savedTesting !== undefined) process.env.TESTING = savedTesting;
      }
    });
  });

  describe('kg:system:resetTestState Handler (test-only)', () => {
    beforeEach(() => {
      // mockClear (NOT mockReset) — keep the factory-default return value.
      vi.mocked(resetTestState).mockClear();
      vi.mocked(factory.clearRateLimits as any).mockClear();
    });

    it('wipes via resetTestState and clears rate limits on success', async () => {
      (mockServices as any).db = { db: { fake: 'sqlite-handle' } };
      const handler = registeredHandlers.get(
        'kg:system:resetTestState'
      )!.handler;
      const res = await handler({}, {} as any, {} as any);

      expect(res).toEqual({ success: true, data: { deleted_entities: 3 } });
      expect(resetTestState).toHaveBeenCalledWith({ fake: 'sqlite-handle' });
      expect(factory.clearRateLimits).toHaveBeenCalledTimes(1);
    });

    it('fails when the database is unavailable', async () => {
      (mockServices as any).db = null;
      const handler = registeredHandlers.get(
        'kg:system:resetTestState'
      )!.handler;
      const res = await handler({}, {} as any, {} as any);

      expect(res).toEqual({
        success: false,
        error: 'Database not available',
      });
      expect(resetTestState).not.toHaveBeenCalled();
    });

    it('returns a failure result when the wipe throws', async () => {
      (mockServices as any).db = { db: {} };
      vi.mocked(resetTestState).mockImplementationOnce(() => {
        throw new Error('SQLITE_CORRUPT_VTAB');
      });
      const handler = registeredHandlers.get(
        'kg:system:resetTestState'
      )!.handler;
      const res = await handler({}, {} as any, {} as any);

      expect(res).toEqual({ success: false, error: 'SQLITE_CORRUPT_VTAB' });
      expect(factory.clearRateLimits).not.toHaveBeenCalled();
    });

    it('refuses at call time when the env is no longer a test env', async () => {
      // Registration happened under NODE_ENV=test in beforeEach; flip the env
      // to prove the per-call re-check (defense against a handler that somehow
      // survives into a non-test process) refuses on its own.
      const savedNodeEnv = process.env.NODE_ENV;
      const savedTesting = process.env.TESTING;
      process.env.NODE_ENV = 'production';
      delete process.env.TESTING;
      try {
        const handler = registeredHandlers.get(
          'kg:system:resetTestState'
        )!.handler;
        const res = await handler({}, {} as any, {} as any);
        expect(res).toEqual({
          success: false,
          error: 'resetTestState is test-only',
        });
        expect(resetTestState).not.toHaveBeenCalled();
      } finally {
        process.env.NODE_ENV = savedNodeEnv;
        if (savedTesting !== undefined) process.env.TESTING = savedTesting;
      }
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
    it('should acknowledge subscription with a no-op marker (no per-client filtering — see kg:change broadcast)', async () => {
      const handler = registeredHandlers.get('kg:subscribe');
      const result = await handler.handler({
        entityType: 'Contact',
        relationshipType: 'has_email',
      });

      expect(result.success).toBe(true);
      expect(result.data.subscriptionId).toBe('noop');
      expect(result.data.entityType).toBe('Contact');
      expect(result.data.relationshipType).toBe('has_email');
    });
  });

  describe('kg:unsubscribe Handler', () => {
    it('should acknowledge unsubscribe with a no-op marker', async () => {
      const handler = registeredHandlers.get('kg:unsubscribe');
      const result = await handler.handler({
        subscriberId: 'frontend-abc',
        entityType: 'Contact',
      });

      expect(result.success).toBe(true);
      expect(result.data.unsubscribed).toBe(true);
      expect(result.data.subscriptionId).toBe('noop');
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

    it('forwards verification_stale (+ verification_stale_before) to queryEntities (Story 55.3)', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Contact',
        filters: {
          verification_stale: true,
          verification_stale_before: '2026-01-01T00:00:00Z',
        },
      });

      // The generic filters bag is NOT auto-applied by queryEntities — the
      // handler must explicitly hoist the staleness keys into the filter arg.
      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        {
          type: 'Contact',
          verification_stale: true,
          verification_stale_before: '2026-01-01T00:00:00Z',
        },
        expect.objectContaining({ limit: 5000, offset: 0 })
      );
    });

    it('forwards verification_stale alone when no cutoff override is given', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Contact',
        filters: { verification_stale: true },
      });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact', verification_stale: true },
        expect.anything()
      );
    });

    it('does NOT forward staleness keys unless verification_stale is exactly true, and drops a non-string cutoff', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });
      const handler = registeredHandlers.get('kg:entity:getByType');

      // Truthy-but-not-true value must not activate the filter.
      await handler.handler({
        type: 'Contact',
        filters: { verification_stale: 'yes' },
      });
      expect(
        mockServices.kgEntityService!.queryEntities
      ).toHaveBeenLastCalledWith({ type: 'Contact' }, expect.anything());

      // A non-string cutoff is dropped while the boolean still forwards.
      await handler.handler({
        type: 'Contact',
        filters: { verification_stale: true, verification_stale_before: 123 },
      });
      expect(
        mockServices.kgEntityService!.queryEntities
      ).toHaveBeenLastCalledWith(
        { type: 'Contact', verification_stale: true },
        expect.anything()
      );
    });

    it('forwards filters.company_id into the queryEntities filter (contacts-page company filter)', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Contact',
        filters: { company_id: 'company-123' },
      });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact', company_id: 'company-123' },
        expect.objectContaining({ limit: 5000, offset: 0 })
      );
    });

    it('does not forward an empty-string company_id', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Contact',
        filters: { company_id: '' },
      });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact' },
        expect.anything()
      );
    });

    it('forwards known_personally (the "People I know" filter, Story 95.3) without a warning', async () => {
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      try {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: { entities: [], total: 0 },
          });

        const handler = registeredHandlers.get('kg:entity:getByType');
        await handler.handler({
          type: 'Contact',
          filters: { known_personally: true },
        });

        expect(
          mockServices.kgEntityService!.queryEntities
        ).toHaveBeenCalledWith(
          { type: 'Contact', known_personally: true },
          expect.anything()
        );
        expect(warnSpy).not.toHaveBeenCalledWith(
          expect.stringContaining('known_personally')
        );
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('does not forward known_personally unless it is exactly true', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [], total: 0 } });

      const handler = registeredHandlers.get('kg:entity:getByType');
      await handler.handler({
        type: 'Contact',
        filters: { known_personally: false },
      });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith(
        { type: 'Contact' },
        expect.anything()
      );
    });

    it('validates known_personally as a boolean', () => {
      expect(
        entityGetByTypeSchema.safeParse({
          type: 'Contact',
          filters: { known_personally: 'yes' },
        }).success
      ).toBe(false);
    });

    it('ignores unsupported filter keys (never widens the query) and logs a warning', async () => {
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
      try {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({
            success: true,
            data: { entities: [], total: 0 },
          });

        const handler = registeredHandlers.get('kg:entity:getByType');
        await handler.handler({
          type: 'Contact',
          filters: { company_id: 'company-123', bogus_key: 'x' },
        });

        // The unsupported key is NOT forwarded into the query filter…
        expect(
          mockServices.kgEntityService!.queryEntities
        ).toHaveBeenCalledWith(
          { type: 'Contact', company_id: 'company-123' },
          expect.anything()
        );
        // …and the drop is loud (the silent-drop class shipped the
        // company-filter bug in the first place).
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('bogus_key')
        );
      } finally {
        warnSpy.mockRestore();
      }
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

    it('should handle errors in kg:subscribe gracefully', async () => {
      const handler = registeredHandlers.get('kg:subscribe');
      // Passing null triggers a TypeError reading `.entityType` off it,
      // exercising the handler's catch branch.
      const result = await handler.handler(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });
});
