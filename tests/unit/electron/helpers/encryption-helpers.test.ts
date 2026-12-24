// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for database encryption helpers.
 * Mocks fs, logger, and getDatabaseConstructor to keep tests pure.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Hoist shared mock fns so vi.mock factories can reference them ─────────────
const { mockExistsSync, mockCopyFileSync, mockUnlinkSync } = vi.hoisted(() => ({
  mockExistsSync: vi.fn(),
  mockCopyFileSync: vi.fn(),
  mockUnlinkSync: vi.fn(),
}));

// ── fs mock ───────────────────────────────────────────────────────────────────
vi.mock('fs', () => ({
  default: {
    existsSync: mockExistsSync,
    copyFileSync: mockCopyFileSync,
    unlinkSync: mockUnlinkSync,
  },
  existsSync: mockExistsSync,
  copyFileSync: mockCopyFileSync,
  unlinkSync: mockUnlinkSync,
}));

// ── logger mock ───────────────────────────────────────────────────────────────
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ── sqliteLoader mock ─────────────────────────────────────────────────────────
// The source calls: new (getDatabaseConstructor())(dbPath)
// so getDatabaseConstructor must return a real constructor class.
const { mockPragma, mockClose } = vi.hoisted(() => ({
  mockPragma: vi.fn(),
  mockClose: vi.fn(),
}));

vi.mock('../../../../src/database/sqliteLoader', () => {
  class MockDB {
    pragma = mockPragma;
    close = mockClose;
  }
  return {
    getDatabaseConstructor: vi.fn(() => MockDB),
  };
});

import {
  shouldMigrateToEncrypted,
  performEncryptionMigration,
  removeStaleUnencryptedBackup,
  ensureDatabaseEncrypted,
} from '../../../../src/main/db/helpers/encryption-helpers';

// ── Minimal DatabaseEncryptionService stub ────────────────────────────────────
function makeEncService(opts: {
  isDatabaseEncrypted?: boolean;
  encryptInPlaceError?: Error;
}) {
  return {
    isDatabaseEncrypted: vi
      .fn()
      .mockResolvedValue(opts.isDatabaseEncrypted ?? false),
    encryptInPlace: opts.encryptInPlaceError
      ? vi.fn().mockRejectedValue(opts.encryptInPlaceError)
      : vi.fn().mockResolvedValue(undefined),
  } as any;
}

// ─────────────────────────────────────────────────────────────────────────────

describe('shouldMigrateToEncrypted', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns false when encryptionService is null', async () => {
    const result = await shouldMigrateToEncrypted(null, '/path/to/db');
    expect(result).toBe(false);
  });

  it('returns false when database file does not exist', async () => {
    mockExistsSync.mockReturnValue(false);
    const encService = makeEncService({});

    const result = await shouldMigrateToEncrypted(
      encService,
      '/nonexistent/db'
    );

    expect(result).toBe(false);
    // Should short-circuit — isDatabaseEncrypted never called
    expect(encService.isDatabaseEncrypted).not.toHaveBeenCalled();
  });

  it('returns false when database is already encrypted', async () => {
    mockExistsSync.mockReturnValue(true);
    const encService = makeEncService({ isDatabaseEncrypted: true });

    const result = await shouldMigrateToEncrypted(encService, '/path/to/db');

    expect(result).toBe(false);
    expect(encService.isDatabaseEncrypted).toHaveBeenCalledWith('/path/to/db');
  });

  it('returns true when database exists and is NOT encrypted', async () => {
    mockExistsSync.mockReturnValue(true);
    const encService = makeEncService({ isDatabaseEncrypted: false });

    const result = await shouldMigrateToEncrypted(encService, '/path/to/db');

    expect(result).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('performEncryptionMigration', () => {
  const DB_PATH = '/data/database.db';
  const BACKUP_PATH = `${DB_PATH}.unencrypted.backup`;

  beforeEach(() => {
    vi.clearAllMocks();
    // Default: WAL sidecar files do not exist, main DB file doesn't exist for backup check
    mockExistsSync.mockReturnValue(false);
  });

  it('happy path: checkpoints WAL, creates backup, encrypts in-place', async () => {
    const encService = makeEncService({});

    await performEncryptionMigration(encService, DB_PATH);

    // WAL checkpoint was triggered (pragma called on DB instance via shared spy)
    expect(mockPragma).toHaveBeenCalledWith('wal_checkpoint(TRUNCATE)');
    expect(mockClose).toHaveBeenCalled();

    // Backup was created before encryption
    expect(mockCopyFileSync).toHaveBeenCalledWith(DB_PATH, BACKUP_PATH);

    // In-place encryption was called with path and progress callback
    expect(encService.encryptInPlace).toHaveBeenCalledWith(
      DB_PATH,
      expect.any(Function)
    );
  });

  it('removes WAL sidecar files when they exist', async () => {
    const encService = makeEncService({});
    // Make all existsSync calls return true so sidecar removal triggers
    mockExistsSync.mockReturnValue(true);

    await performEncryptionMigration(encService, DB_PATH);

    expect(mockUnlinkSync).toHaveBeenCalledWith(`${DB_PATH}-shm`);
    expect(mockUnlinkSync).toHaveBeenCalledWith(`${DB_PATH}-wal`);
  });

  it('restores backup and re-throws when encryptInPlace throws', async () => {
    const encryptionError = new Error('encryption failed');
    const encService = makeEncService({ encryptInPlaceError: encryptionError });

    // Backup file exists so restore path is exercised
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);

    await expect(
      performEncryptionMigration(encService, DB_PATH)
    ).rejects.toThrow('Database encryption migration failed');

    // Restore: copy backup back over the original DB path
    expect(mockCopyFileSync).toHaveBeenCalledWith(BACKUP_PATH, DB_PATH);
  });

  it('deletes the plaintext backup once encryption succeeded', async () => {
    const encService = makeEncService({});
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);

    await performEncryptionMigration(encService, DB_PATH);

    expect(mockUnlinkSync).toHaveBeenCalledWith(BACKUP_PATH);
    // Deleted only after the encrypted file was produced and verified
    expect(encService.encryptInPlace.mock.invocationCallOrder[0]).toBeLessThan(
      mockUnlinkSync.mock.invocationCallOrder.at(-1)!
    );
  });

  it('deletes the backup after a successful restore (DB is plaintext again)', async () => {
    const encService = makeEncService({
      encryptInPlaceError: new Error('encryption failed'),
    });
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);

    await expect(
      performEncryptionMigration(encService, DB_PATH)
    ).rejects.toThrow('Database encryption migration failed');

    expect(mockCopyFileSync).toHaveBeenCalledWith(BACKUP_PATH, DB_PATH);
    expect(mockUnlinkSync).toHaveBeenCalledWith(BACKUP_PATH);
  });

  it('keeps the backup when the restore itself failed (only good copy)', async () => {
    const encService = makeEncService({
      encryptInPlaceError: new Error('encryption failed'),
    });
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);
    mockCopyFileSync.mockImplementation((src: string) => {
      if (src === BACKUP_PATH) throw new Error('disk full');
    });

    await expect(
      performEncryptionMigration(encService, DB_PATH)
    ).rejects.toThrow('Database encryption migration failed');

    expect(mockUnlinkSync).not.toHaveBeenCalledWith(BACKUP_PATH);
    mockCopyFileSync.mockReset();
  });

  it('re-throws even when backup does not exist to restore from', async () => {
    const encService = makeEncService({
      encryptInPlaceError: new Error('oops'),
    });
    mockExistsSync.mockReturnValue(false);

    await expect(
      performEncryptionMigration(encService, DB_PATH)
    ).rejects.toThrow('Database encryption migration failed');
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('removeStaleUnencryptedBackup', () => {
  const DB_PATH = '/data/database.db';
  const BACKUP_PATH = `${DB_PATH}.unencrypted.backup`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deletes a leftover plaintext backup when the database is encrypted', async () => {
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);
    const encService = makeEncService({ isDatabaseEncrypted: true });

    await removeStaleUnencryptedBackup(encService, DB_PATH);

    expect(encService.isDatabaseEncrypted).toHaveBeenCalledWith(DB_PATH);
    expect(mockUnlinkSync).toHaveBeenCalledWith(BACKUP_PATH);
  });

  it('keeps the backup when the database is not encrypted', async () => {
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);
    const encService = makeEncService({ isDatabaseEncrypted: false });

    await removeStaleUnencryptedBackup(encService, DB_PATH);

    expect(mockUnlinkSync).not.toHaveBeenCalled();
  });

  it('does nothing when there is no backup', async () => {
    mockExistsSync.mockReturnValue(false);
    const encService = makeEncService({ isDatabaseEncrypted: true });

    await removeStaleUnencryptedBackup(encService, DB_PATH);

    expect(encService.isDatabaseEncrypted).not.toHaveBeenCalled();
    expect(mockUnlinkSync).not.toHaveBeenCalled();
  });

  it('does not throw when the delete fails', async () => {
    mockExistsSync.mockImplementation((p: string) => p === BACKUP_PATH);
    mockUnlinkSync.mockImplementationOnce(() => {
      throw new Error('EPERM');
    });
    const encService = makeEncService({ isDatabaseEncrypted: true });

    await expect(
      removeStaleUnencryptedBackup(encService, DB_PATH)
    ).resolves.toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe('ensureDatabaseEncrypted', () => {
  const DB_PATH = '/data/database.db';
  const BACKUP_PATH = `${DB_PATH}.unencrypted.backup`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('migrates a plaintext database and leaves no backup', async () => {
    mockExistsSync.mockReturnValue(true);
    const encService = makeEncService({ isDatabaseEncrypted: false });
    // Plaintext before rekey, encrypted after
    encService.encryptInPlace.mockImplementation(async () => {
      encService.isDatabaseEncrypted.mockResolvedValue(true);
    });

    await ensureDatabaseEncrypted(encService, DB_PATH);

    expect(encService.encryptInPlace).toHaveBeenCalledWith(
      DB_PATH,
      expect.any(Function)
    );
    expect(mockUnlinkSync).toHaveBeenCalledWith(BACKUP_PATH);
  });

  it('only sweeps the stale backup when the database is already encrypted', async () => {
    mockExistsSync.mockReturnValue(true);
    const encService = makeEncService({ isDatabaseEncrypted: true });

    await ensureDatabaseEncrypted(encService, DB_PATH);

    expect(encService.encryptInPlace).not.toHaveBeenCalled();
    expect(mockUnlinkSync).toHaveBeenCalledWith(BACKUP_PATH);
  });
});
