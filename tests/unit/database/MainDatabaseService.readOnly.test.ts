// SPDX-License-Identifier: EUPL-1.2
/**
 * AD-2: an MCP process that does not get the writer lock opens the database
 * read-only for its whole life; Electron's open path is unchanged.
 *
 * Pins the order of operations — the lock decision must precede the open,
 * because read-only is fixed per connection — and every init/close step that
 * would write (journal_mode, optimize, encryption migration, checkpoint).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const calls = vi.hoisted(() => [] as string[]);

const lockHelpers = vi.hoisted(() => ({
  holder: 'mcp' as 'mcp' | 'electron',
  acquired: false,
}));

const ctorArgs = vi.hoisted(() => [] as unknown[][]);
const pragmas = vi.hoisted(() => [] as string[]);
const execs = vi.hoisted(() => [] as string[]);
const ctorShouldThrow = vi.hoisted(() => ({ value: false }));

const mockEncryption = vi.hoisted(() => ({
  enabled: false,
  service: {
    initialize: vi.fn().mockResolvedValue(undefined),
    getEncryptionPragmas: vi.fn(() => [
      "PRAGMA cipher = 'aes256cbc'",
      'PRAGMA key = "x\'00\'"',
    ]),
    cleanup: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockEncryptionHelpers = vi.hoisted(() => {
  const shouldMigrateToEncrypted = vi.fn().mockResolvedValue(true);
  const performEncryptionMigration = vi.fn().mockResolvedValue(undefined);
  return {
    shouldMigrateToEncrypted,
    performEncryptionMigration,
    // The service calls this single entry point (migrate + stale-backup
    // sweep); mirror its migrate step over the two mocks above.
    ensureDatabaseEncrypted: vi.fn(async (service: unknown, dbPath: string) => {
      if (await shouldMigrateToEncrypted(service, dbPath)) {
        await performEncryptionMigration(service, dbPath);
      }
    }),
  };
});

const mockMigrator = vi.hoisted(() => ({
  pending: vi.fn().mockResolvedValue([]),
  up: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../../src/database/migrationConfig', () => ({
  createMigrator: () => {
    calls.push('migrate');
    return mockMigrator;
  },
}));

vi.mock('../../../src/database/sqliteLoader', () => ({
  getDatabaseConstructor: () =>
    class FakeDb {
      open = true;
      constructor(...args: unknown[]) {
        if (ctorShouldThrow.value) throw new Error('unable to open database');
        calls.push('open');
        ctorArgs.push(args);
      }
      pragma = vi.fn((p: string) => {
        calls.push(`pragma:${p}`);
        pragmas.push(p);
      });
      exec = vi.fn((sql: string) => execs.push(sql));
      prepare = vi.fn().mockReturnValue({ run: vi.fn(), get: vi.fn() });
      close = vi.fn();
    },
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: { dbPath: '/mock/data/database.db' },
}));

vi.mock(
  '../../../src/services/database/security/DatabaseEncryptionService',
  () => ({
    DatabaseEncryptionService: {
      isEncryptionEnabled: () => mockEncryption.enabled,
      getInstance: () => mockEncryption.service,
    },
  })
);

vi.mock(
  '../../../src/main/db/helpers/encryption-helpers',
  () => mockEncryptionHelpers
);

vi.mock('../../../src/main/db/helpers/vector-extension-loader', () => ({
  loadVectorExtension: vi.fn(() => {
    calls.push('vector');
    return false;
  }),
}));

const mockEnsureVec = vi.hoisted(() =>
  vi.fn((..._args: unknown[]) => {
    calls.push('ensure-vec');
    return 'skipped_no_extension';
  })
);

vi.mock('../../../src/main/db/helpers/vec-entities-table', () => ({
  ensureVecEntitiesTable: mockEnsureVec,
}));

const mockAcquire = vi.hoisted(() => vi.fn());
const mockRelease = vi.hoisted(() => vi.fn());

vi.mock('../../../src/main/db/helpers/writer-lock-helpers', () => ({
  resolveWriterHolder: () => lockHelpers.holder,
  acquireDbWriterLock: mockAcquire,
  releaseDbWriterLock: mockRelease,
}));

vi.mock('../../../src/database/dbWriterLock', () => ({
  holdsWriterLock: () => lockHelpers.acquired,
}));

import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';

const DB_PATH = '/tmp/pf/database.db';

function boot(holder: 'mcp' | 'electron', acquired: boolean) {
  lockHelpers.holder = holder;
  lockHelpers.acquired = acquired;
  return new MainDatabaseService(DB_PATH);
}

describe('MainDatabaseService — AD-2 read-only MCP', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calls.length = 0;
    ctorArgs.length = 0;
    pragmas.length = 0;
    execs.length = 0;
    ctorShouldThrow.value = false;
    mockEncryption.enabled = false;
    mockAcquire.mockImplementation(() => {
      calls.push('lock');
      return lockHelpers.acquired;
    });
  });

  afterEach(() => {
    mockEncryption.enabled = false;
  });

  describe('MCP without the writer lock', () => {
    it('decides on the lock before opening, then opens read-only', async () => {
      const db = boot('mcp', false);
      await db.initialize();

      expect(calls.indexOf('lock')).toBeLessThan(calls.indexOf('open'));
      expect(ctorArgs).toEqual([
        [DB_PATH, { readonly: true, fileMustExist: true }],
      ]);
      expect(db.isReadOnly()).toBe(true);
      expect(calls).not.toContain('migrate');
    });

    it('never lets the vec_entities repair run DDL on the read-only connection', async () => {
      await boot('mcp', false).initialize();

      expect(mockEnsureVec).toHaveBeenCalledTimes(1);
      expect(mockEnsureVec.mock.calls[0][1]).toEqual({
        vector_extension_loaded: false,
        writable: false,
      });
    });

    it('skips the write-requiring pragmas but keeps the per-connection ones', async () => {
      await boot('mcp', false).initialize();

      expect(pragmas).not.toContain('journal_mode = WAL');
      expect(pragmas).not.toContain('optimize');
      expect(pragmas).toEqual(
        expect.arrayContaining([
          'foreign_keys = ON',
          'cache_size = -64000',
          'temp_store = MEMORY',
          'synchronous = NORMAL',
        ])
      );
    });

    it('still applies the encryption key but never migrates the file', async () => {
      mockEncryption.enabled = true;
      await boot('mcp', false).initialize();

      expect(execs).toEqual(
        mockEncryption.service.getEncryptionPragmas.mock.results[0].value
      );
      expect(
        mockEncryptionHelpers.shouldMigrateToEncrypted
      ).not.toHaveBeenCalled();
      expect(
        mockEncryptionHelpers.performEncryptionMigration
      ).not.toHaveBeenCalled();
    });

    it('does not checkpoint the WAL or release a lock it never held on close', async () => {
      const db = boot('mcp', false);
      await db.initialize();
      pragmas.length = 0;

      await db.close();

      expect(pragmas).not.toContain('wal_checkpoint(TRUNCATE)');
      expect(mockRelease).not.toHaveBeenCalled();
    });
  });

  describe('MCP holding the writer lock', () => {
    it('opens read-write and runs the full init', async () => {
      const db = boot('mcp', true);
      await db.initialize();

      expect(calls.indexOf('lock')).toBeLessThan(calls.indexOf('open'));
      expect(ctorArgs).toEqual([[DB_PATH]]);
      expect(db.isReadOnly()).toBe(false);
      expect(pragmas).toContain('journal_mode = WAL');
      expect(pragmas).toContain('optimize');
      expect(calls).toContain('migrate');
    });

    it('runs the vec_entities repair after migrations on the writable connection', async () => {
      await boot('mcp', true).initialize();

      expect(calls.indexOf('ensure-vec')).toBeGreaterThan(
        calls.indexOf('migrate')
      );
      expect(mockEnsureVec.mock.calls[0][1]).toEqual({
        vector_extension_loaded: false,
        writable: true,
      });
    });

    it('releases the lock it took when the open fails', async () => {
      ctorShouldThrow.value = true;
      const db = boot('mcp', true);

      await expect(db.initialize()).rejects.toThrow('unable to open database');
      expect(mockRelease).toHaveBeenCalledWith(DB_PATH, 'mcp', true);
    });
  });

  describe('Electron', () => {
    it('keeps the original order: open, pragmas, then take the lock', async () => {
      const db = boot('electron', true);
      await db.initialize();

      expect(ctorArgs).toEqual([[DB_PATH]]);
      expect(calls.slice(0, calls.indexOf('vector'))).toEqual([
        'open',
        'pragma:journal_mode = WAL',
        'pragma:foreign_keys = ON',
        'pragma:cache_size = -64000',
        'pragma:temp_store = MEMORY',
        'pragma:mmap_size = 30000000000',
        'pragma:synchronous = NORMAL',
        'pragma:optimize',
        'lock',
      ]);
      expect(db.isReadOnly()).toBe(false);
    });

    it('still runs the encryption migration and checkpoints on close', async () => {
      mockEncryption.enabled = true;
      const db = boot('electron', true);
      await db.initialize();

      expect(
        mockEncryptionHelpers.performEncryptionMigration
      ).toHaveBeenCalled();

      await db.close();
      expect(pragmas).toContain('wal_checkpoint(TRUNCATE)');
      expect(mockRelease).toHaveBeenCalledWith(DB_PATH, 'electron', true);
    });

    it('does not release on a failed open (unchanged behaviour)', async () => {
      ctorShouldThrow.value = true;

      await expect(boot('electron', true).initialize()).rejects.toThrow(
        'unable to open database'
      );
      expect(mockAcquire).not.toHaveBeenCalled();
      expect(mockRelease).not.toHaveBeenCalled();
    });
  });
});
