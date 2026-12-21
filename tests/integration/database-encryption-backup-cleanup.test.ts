// SPDX-License-Identifier: EUPL-1.2
/**
 * The encryption migration must not leave a plaintext copy of the database on
 * disk. Runs the real helpers against real files: earlier builds kept
 * `<db>.unencrypted.backup` forever next to the encrypted database.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import Database from 'better-sqlite3-multiple-ciphers';
import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  performEncryptionMigration,
  removeStaleUnencryptedBackup,
} from '../../src/main/db/helpers/encryption-helpers';
import type { DatabaseEncryptionService } from '../../src/services/database/security/DatabaseEncryptionService';

const SQLITE_HEADER = 'SQLite format 3\0';

function isEncrypted(dbPath: string): boolean {
  const header = Buffer.alloc(16);
  const fd = fs.openSync(dbPath, 'r');
  try {
    fs.readSync(fd, header, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  return header.toString('latin1') !== SQLITE_HEADER;
}

/** Same cipher and rekey path as DatabaseEncryptionService.encryptInPlace. */
function makeEncryptionService(key: Buffer): DatabaseEncryptionService {
  return {
    isDatabaseEncrypted: async (dbPath: string) => isEncrypted(dbPath),
    encryptInPlace: async (dbPath: string) => {
      const db = new Database(dbPath);
      try {
        db.exec("PRAGMA cipher = 'aes256cbc'");
        db.exec(`PRAGMA rekey = "x'${key.toString('hex')}'"`);
      } finally {
        db.close();
      }
    },
  } as unknown as DatabaseEncryptionService;
}

function createPlaintextDb(dbPath: string): void {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec('CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT)');
  db.prepare('INSERT INTO entities (id, name) VALUES (?, ?)').run(
    'e1',
    'Alice'
  );
  db.close();
}

describe('encryption migration leaves no plaintext backup', () => {
  let tmpDir: string;
  let dbPath: string;
  let backupPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-enc-backup-'));
    dbPath = path.join(tmpDir, 'database.db');
    backupPath = `${dbPath}.unencrypted.backup`;
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('deletes the plaintext backup after a successful migration', async () => {
    createPlaintextDb(dbPath);
    const key = randomBytes(32);

    await performEncryptionMigration(makeEncryptionService(key), dbPath);

    expect(isEncrypted(dbPath)).toBe(true);
    expect(fs.existsSync(backupPath)).toBe(false);

    const db = new Database(dbPath);
    db.exec("PRAGMA cipher = 'aes256cbc'");
    db.exec(`PRAGMA key = "x'${key.toString('hex')}'"`);
    const row = db.prepare('SELECT name FROM entities WHERE id = ?').get('e1');
    db.close();
    expect(row).toEqual({ name: 'Alice' });
  });

  it('sweeps a backup left by an earlier build once the DB is encrypted', async () => {
    createPlaintextDb(dbPath);
    const key = randomBytes(32);
    const service = makeEncryptionService(key);
    // What earlier builds did: copy, encrypt, keep the copy.
    fs.copyFileSync(dbPath, backupPath);
    await service.encryptInPlace(dbPath);
    expect(isEncrypted(backupPath)).toBe(false);

    await removeStaleUnencryptedBackup(service, dbPath);

    expect(fs.existsSync(backupPath)).toBe(false);
  });

  it('keeps the backup while the live database is still plaintext', async () => {
    createPlaintextDb(dbPath);
    fs.copyFileSync(dbPath, backupPath);

    await removeStaleUnencryptedBackup(
      makeEncryptionService(randomBytes(32)),
      dbPath
    );

    expect(fs.existsSync(backupPath)).toBe(true);
  });
});
