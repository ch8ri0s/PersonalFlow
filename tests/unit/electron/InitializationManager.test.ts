// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock electron before importing the module under test
vi.mock('electron', () => ({
  app: {
    requestSingleInstanceLock: vi.fn().mockReturnValue(true),
    exit: vi.fn(),
  },
  dialog: { showErrorBox: vi.fn() },
}));

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock appSetup paths
vi.mock('../../../src/electron/appSetup', () => ({
  paths: { dbPath: ':memory:', notesPath: '/mock/test-notes' },
}));

// Mock MainDatabaseService.
// verifyDatabaseConnection() routes through the canonical IDatabaseAccess
// get()/all() accessors, so the mock implements those (get() discriminates by
// SQL: PRAGMA quick_check vs the SELECT 1 probe). The raw `db` handle is
// retained for any other code path that still references it.
vi.mock('../../../src/main/db/MainDatabaseService', () => ({
  MainDatabaseService: class {
    db = {
      pragma: vi.fn().mockReturnValue('ok'),
      prepare: vi.fn().mockReturnValue({
        get: vi.fn().mockReturnValue({ test: 1 }),
        all: vi
          .fn()
          .mockReturnValue([
            { name: 'entities' },
            { name: 'relations' },
            { name: 'observations' },
          ]),
      }),
    };
    async get(sql: string) {
      if (sql.includes('quick_check')) return { quick_check: 'ok' };
      if (sql.includes('SELECT 1')) return { test: 1 };
      return undefined;
    }
    async all(_sql: string) {
      return [
        { name: 'entities' },
        { name: 'relations' },
        { name: 'observations' },
      ];
    }
    async initialize() {}
  },
}));

// Mock SecureConfigService
vi.mock('../../../src/services/kg/SecureConfigService', () => ({
  SecureConfigService: class {
    async initialize() {}
    isEncryptionAvailable() {
      return true;
    }
  },
}));

import {
  InitializationPhase,
  ServiceStatus,
} from '../../../src/main/initialization/InitializationManager';
import type { PluginRegistry } from '../../../src/plugins/core/PluginRegistry';
import type { PluginStatus } from '../../../src/plugins/core/types';

/**
 * Create a fresh InitializationManager instance for each test.
 * The singleton pattern requires resetting the static instance.
 */
async function createFreshManager() {
  // Reset module to clear singleton
  vi.resetModules();
  const mod =
    await import('../../../src/main/initialization/InitializationManager');
  return mod.default.getInstance();
}

function createMockPluginRegistry(
  plugins: Array<{
    name: string;
    status: PluginStatus;
    healthResult?: { ok: boolean; message?: string };
  }>
): PluginRegistry {
  return {
    listPlugins: () => plugins.map((p) => ({ name: p.name, status: p.status })),
    getPlugin: (name: string) => {
      const p = plugins.find((pl) => pl.name === name);
      if (!p) return undefined;
      return {
        plugin: {
          name: p.name,
          onLoad: vi.fn(),
          onUnload: vi.fn(),
          healthCheck: vi
            .fn()
            .mockResolvedValue(
              p.healthResult ?? { ok: true, message: 'healthy' }
            ),
        },
        status: p.status,
      };
    },
  } as unknown as PluginRegistry;
}

describe('InitializationManager.registerPluginHealth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers READY health for loaded plugins with ok healthCheck', async () => {
    const manager = await createFreshManager();
    const registry = createMockPluginRegistry([
      {
        name: 'gmail',
        status: 'loaded',
        healthResult: { ok: true, message: 'connected' },
      },
      {
        name: 'linkedin',
        status: 'loaded',
        healthResult: { ok: true, message: 'server running' },
      },
      {
        name: 'apple-contacts',
        status: 'loaded',
        healthResult: { ok: true, message: 'syncing' },
      },
    ]);

    await manager.registerPluginHealth(registry);

    const gmailHealth = manager.getServiceHealth('gmail');
    expect(gmailHealth).toBeDefined();
    expect(gmailHealth!.status).toBe(ServiceStatus.READY);
    expect(gmailHealth!.phase).toBe(InitializationPhase.INTEGRATION);
    expect(gmailHealth!.metadata?.message).toBe('connected');

    const linkedinHealth = manager.getServiceHealth('linkedin');
    expect(linkedinHealth!.status).toBe(ServiceStatus.READY);

    const appleHealth = manager.getServiceHealth('apple-contacts');
    expect(appleHealth!.status).toBe(ServiceStatus.READY);
  });

  it('registers no health row for a hidden plugin (Story 89.1, AD-31)', async () => {
    const manager = await createFreshManager();
    const registry = createMockPluginRegistry([
      { name: 'gmail', status: 'hidden' },
      {
        name: 'apple-contacts',
        status: 'loaded',
        healthResult: { ok: true, message: 'syncing' },
      },
    ]);

    await manager.registerPluginHealth(registry);

    expect(manager.getServiceHealth('gmail')).toBeUndefined();
    expect(manager.getServiceHealth('apple-contacts')!.status).toBe(
      ServiceStatus.READY
    );
  });

  it('registers DEGRADED health for loaded plugins with failing healthCheck', async () => {
    const manager = await createFreshManager();
    const registry = createMockPluginRegistry([
      {
        name: 'gmail',
        status: 'loaded',
        healthResult: { ok: false, message: 'no token' },
      },
    ]);

    await manager.registerPluginHealth(registry);

    const health = manager.getServiceHealth('gmail');
    expect(health!.status).toBe(ServiceStatus.DEGRADED);
    expect(health!.metadata?.message).toBe('no token');
  });

  it('registers DEGRADED health for disabled plugins', async () => {
    const manager = await createFreshManager();
    const registry = createMockPluginRegistry([
      { name: 'linkedin', status: 'disabled' },
    ]);

    await manager.registerPluginHealth(registry);

    const health = manager.getServiceHealth('linkedin');
    expect(health!.status).toBe(ServiceStatus.DEGRADED);
    expect(health!.metadata?.pluginStatus).toBe('disabled');
  });

  it('registers FAILED health for errored plugins', async () => {
    const manager = await createFreshManager();
    const registry = createMockPluginRegistry([
      { name: 'apple-contacts', status: 'error' },
    ]);

    await manager.registerPluginHealth(registry);

    const health = manager.getServiceHealth('apple-contacts');
    expect(health!.status).toBe(ServiceStatus.FAILED);
    expect(health!.error).toBeDefined();
  });

  it('handles null pluginRegistry gracefully', async () => {
    const manager = await createFreshManager();

    // Should not throw
    await manager.registerPluginHealth(null);

    // No integration services should be registered
    const allHealth = manager.getAllServiceHealth();
    const integrationServices = [...allHealth.values()].filter(
      (s) => s.phase === InitializationPhase.INTEGRATION
    );
    expect(integrationServices).toHaveLength(0);
  });

  it('handles healthCheck throwing an error', async () => {
    const manager = await createFreshManager();
    const registry = {
      listPlugins: () => [{ name: 'gmail', status: 'loaded' as PluginStatus }],
      getPlugin: () => ({
        plugin: {
          name: 'gmail',
          onLoad: vi.fn(),
          onUnload: vi.fn(),
          healthCheck: vi.fn().mockRejectedValue(new Error('timeout')),
        },
        status: 'loaded' as PluginStatus,
      }),
    } as unknown as PluginRegistry;

    await manager.registerPluginHealth(registry);

    const health = manager.getServiceHealth('gmail');
    expect(health!.status).toBe(ServiceStatus.DEGRADED);
    expect(health!.error?.message).toBe('timeout');
  });

  it('runs health checks in parallel for multiple plugins', async () => {
    const manager = await createFreshManager();
    const registry = createMockPluginRegistry([
      { name: 'gmail', status: 'loaded', healthResult: { ok: true } },
      { name: 'linkedin', status: 'loaded', healthResult: { ok: true } },
      { name: 'apple-contacts', status: 'disabled' },
    ]);

    await manager.registerPluginHealth(registry);

    const allHealth = manager.getAllServiceHealth();
    const integrationServices = [...allHealth.values()].filter(
      (s) => s.phase === InitializationPhase.INTEGRATION
    );
    expect(integrationServices).toHaveLength(3);
  });
});

describe('InitializationManager.verifyDatabaseConnection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Fake IDatabaseAccess-style db: get() answers the integrity-check and the
  // SELECT 1 probe; all() returns the table list. Each is overridable per test.
  function makeFakeDb(overrides?: {
    integrity?: unknown;
    selectOne?: unknown;
    tables?: Array<{ name: string }>;
  }) {
    const tables = overrides?.tables ?? [
      { name: 'entities' },
      { name: 'relations' },
      { name: 'observations' },
    ];
    return {
      get: vi.fn(async (sql: string) => {
        if (sql.includes('quick_check')) {
          return overrides && 'integrity' in overrides
            ? overrides.integrity
            : { quick_check: 'ok' };
        }
        if (sql.includes('SELECT 1')) {
          return overrides && 'selectOne' in overrides
            ? overrides.selectOne
            : { test: 1 };
        }
        return undefined;
      }),
      all: vi.fn(async () => tables),
    };
  }

  async function runVerify(fakeDb: unknown) {
    const manager = await createFreshManager();
    (manager as unknown as { db: unknown }).db = fakeDb;
    return (
      manager as unknown as {
        verifyDatabaseConnection: () => Promise<{
          success: boolean;
          error?: string;
          tables?: string[];
          integrityOk?: boolean;
        }>;
      }
    ).verifyDatabaseConnection();
  }

  it('returns success with tables + integrityOk for a healthy database', async () => {
    const result = await runVerify(makeFakeDb());
    expect(result.success).toBe(true);
    expect(result.integrityOk).toBe(true);
    expect(result.tables).toEqual(['entities', 'relations', 'observations']);
  });

  it('fails when the database has not been initialized (db is null)', async () => {
    const result = await runVerify(null);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Database not initialized');
  });

  it('fails when the integrity check does not return "ok"', async () => {
    const result = await runVerify(
      makeFakeDb({ integrity: { quick_check: 'malformed database' } })
    );
    expect(result.success).toBe(false);
    expect(result.integrityOk).toBe(false);
    expect(result.error).toContain('integrity check failed');
    expect(result.error).toContain('malformed database');
  });

  it('fails when the SELECT 1 probe returns an unexpected value', async () => {
    const result = await runVerify(makeFakeDb({ selectOne: { test: 0 } }));
    expect(result.success).toBe(false);
    expect(result.error).toBe('Database query test failed');
  });

  it('fails when a required table is missing', async () => {
    const result = await runVerify(
      makeFakeDb({ tables: [{ name: 'entities' }, { name: 'relations' }] })
    );
    expect(result.success).toBe(false);
    expect(result.error).toContain('Missing required tables');
    expect(result.error).toContain('observations');
  });
});
