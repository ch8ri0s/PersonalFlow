// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for pre-migration backup feature in MainDatabaseService.
 *
 * Verifies that runMigrations() creates a backup before applying migrations,
 * skips backup when no migrations are pending, preserves backup on failure,
 * cleans up old backups, and handles cleanup errors gracefully.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoisted mocks ───────────────────────────────────────────────────────────

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

const mockFs = vi.hoisted(() => ({
  copyFileSync: vi.fn(),
  readdirSync: vi.fn().mockReturnValue([]),
  unlinkSync: vi.fn(),
  existsSync: vi.fn().mockReturnValue(true),
  // AD-2 writer lock ({db}.writer.lock) — initialize() acquires before migrations
  writeFileSync: vi.fn(),
  renameSync: vi.fn(),
  readFileSync: vi.fn(() => {
    const err = new Error('ENOENT: no such file or directory');
    (err as NodeJS.ErrnoException).code = 'ENOENT';
    throw err;
  }),
}));

const mockMigrator = vi.hoisted(() => ({
  pending: vi.fn().mockResolvedValue([]),
  up: vi.fn().mockResolvedValue([]),
}));

vi.mock('node:fs', () => ({
  default: mockFs,
  ...mockFs,
}));

vi.mock('node:path', () => ({
  default: {
    dirname: (p: string) => {
      const idx = p.lastIndexOf('/');
      return idx >= 0 ? p.substring(0, idx) : '.';
    },
    basename: (p: string) => {
      const idx = p.lastIndexOf('/');
      return idx >= 0 ? p.substring(idx + 1) : p;
    },
    join: (...parts: string[]) => parts.join('/'),
  },
  dirname: (p: string) => {
    const idx = p.lastIndexOf('/');
    return idx >= 0 ? p.substring(0, idx) : '.';
  },
  basename: (p: string) => {
    const idx = p.lastIndexOf('/');
    return idx >= 0 ? p.substring(idx + 1) : p;
  },
  join: (...parts: string[]) => parts.join('/'),
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: mockLogger,
}));

vi.mock('../../../src/database/migrationConfig', () => ({
  createMigrator: () => mockMigrator,
}));

vi.mock('../../../src/database/sqliteLoader', () => ({
  getDatabaseConstructor: () =>
    class FakeDb {
      open = true;
      pragma = vi.fn();
      exec = vi.fn();
      prepare = vi.fn().mockReturnValue({ run: vi.fn(), get: vi.fn() });
      close = vi.fn();
      transaction = vi.fn((fn: () => void) => fn);
    },
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: { dbPath: '/mock/data/database.db' },
}));

vi.mock(
  '../../../src/services/database/security/DatabaseEncryptionService',
  () => ({
    DatabaseEncryptionService: {
      isEncryptionEnabled: () => false,
      getInstance: vi.fn(),
    },
  })
);

vi.mock('../../../src/main/db/helpers/encryption-helpers', () => ({
  shouldMigrateToEncrypted: vi.fn().mockResolvedValue(false),
  performEncryptionMigration: vi.fn(),
}));

vi.mock('../../../src/main/db/helpers/vector-extension-loader', () => ({
  loadVectorExtension: vi.fn().mockReturnValue(false),
}));

// ── Tests ───────────────────────────────────────────────────────────────────

import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';

describe('MainDatabaseService — pre-migration backup', () => {
  let service: MainDatabaseService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new MainDatabaseService('/mock/data/database.db');
  });

  afterEach(async () => {
    try {
      await service.close();
    } catch {
      // ignore
    }
  });

  // ── AC1: Backup created when pending migrations exist ─────────────────

  it('creates a backup file when there are pending migrations', async () => {
    mockMigrator.pending.mockResolvedValueOnce([{ name: '001_init.ts' }]);
    mockMigrator.up.mockResolvedValueOnce([{ name: '001_init.ts' }]);

    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);

    await service.initialize();

    expect(mockFs.copyFileSync).toHaveBeenCalledWith(
      '/mock/data/database.db',
      `/mock/data/database.db.backup-${now}`
    );
    expect(mockLogger.info).toHaveBeenCalledWith(
      'Created pre-migration backup',
      { path: `/mock/data/database.db.backup-${now}` }
    );
  });

  // ── AC2: No backup when no migrations pending ────────────────────────

  it('does not create a backup when no migrations are pending', async () => {
    mockMigrator.pending.mockResolvedValueOnce([]);

    await service.initialize();

    expect(mockFs.copyFileSync).not.toHaveBeenCalled();
  });

  // ── AC3: Backup survives migration failure ────────────────────────────

  it('preserves the backup file when migration fails', async () => {
    mockMigrator.pending.mockResolvedValueOnce([{ name: '002_fail.ts' }]);
    mockMigrator.up.mockRejectedValueOnce(new Error('Migration failed'));

    await expect(service.initialize()).rejects.toThrow('Migration failed');

    // Backup was created before the failure
    expect(mockFs.copyFileSync).toHaveBeenCalledTimes(1);
    // unlinkSync was never called (no cleanup on failure)
    expect(mockFs.unlinkSync).not.toHaveBeenCalled();
  });

  // ── AC4: Old backups cleaned up, newer ones retained ──────────────────

  it('deletes backup files older than 30 days after successful migration', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);

    const thirtyOneDaysAgo = now - 31 * 24 * 60 * 60 * 1000;
    const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;

    mockMigrator.pending.mockResolvedValueOnce([{ name: '003_add.ts' }]);
    mockMigrator.up.mockResolvedValueOnce([{ name: '003_add.ts' }]);

    mockFs.readdirSync.mockReturnValueOnce([
      `database.db.backup-${thirtyOneDaysAgo}`,
      `database.db.backup-${twoDaysAgo}`,
      'database.db', // unrelated file, should be skipped
    ]);

    await service.initialize();

    // Old backup deleted
    expect(mockFs.unlinkSync).toHaveBeenCalledWith(
      `/mock/data/database.db.backup-${thirtyOneDaysAgo}`
    );
    // Recent backup retained
    expect(mockFs.unlinkSync).not.toHaveBeenCalledWith(
      `/mock/data/database.db.backup-${twoDaysAgo}`
    );
    // Only one file deleted total
    expect(mockFs.unlinkSync).toHaveBeenCalledTimes(1);
  });

  // ── AC5: Cleanup failure is non-fatal ─────────────────────────────────

  it('logs a warning and does not throw when cleanup fails', async () => {
    mockMigrator.pending.mockResolvedValueOnce([{ name: '004_update.ts' }]);
    mockMigrator.up.mockResolvedValueOnce([{ name: '004_update.ts' }]);

    const cleanupError = new Error('Permission denied');
    mockFs.readdirSync.mockImplementationOnce(() => {
      throw cleanupError;
    });

    // Should NOT throw
    await expect(service.initialize()).resolves.not.toThrow();

    expect(mockLogger.warn).toHaveBeenCalledWith(
      'Failed to clean up old migration backups',
      cleanupError
    );
  });
});
