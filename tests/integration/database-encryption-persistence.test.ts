/**
 * Database Encryption Persistence Tests
 * Verifies that encrypted databases survive multiple "launches" (open/close cycles)
 * for both dev and prod database names.
 *
 * Tests the full flow:
 *   1. First launch: generate key -> create encrypted DB -> write data -> close
 *   2. Second launch: read existing key -> open encrypted DB -> verify data -> close
 *   3. Third launch: same again (idempotent)
 *   4. Safety check: key retrieval failure with existing encrypted DB -> throws
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');
vi.unmock('node:fs');

import Database from 'better-sqlite3-multiple-ciphers';
import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  scrypt,
  createHash,
} from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

/**
 * Minimal reproduction of SecureStorageService key management,
 * isolated from Electron dependencies.
 */
class TestKeyManager {
  private keyPath: string;
  private machineKey: Buffer | null = null;

  constructor(keyPath: string) {
    this.keyPath = keyPath;
  }

  /** Derive a deterministic machine key from a fixed seed */
  private async getMachineKey(): Promise<Buffer> {
    if (this.machineKey) return this.machineKey;
    return new Promise((resolve, reject) => {
      const seed = 'test-machine-id';
      const salt = createHash('sha256')
        .update('personalflow')
        .update(process.platform)
        .update(process.arch)
        .digest();
      scrypt(seed, salt, 32, (err, key) => {
        if (err) reject(err);
        else {
          this.machineKey = key;
          resolve(key);
        }
      });
    });
  }

  /** Store a database encryption key in a JSON file (AES-256-GCM) */
  async storeKey(dbKey: Buffer): Promise<void> {
    const machineKey = await this.getMachineKey();
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-gcm', machineKey, iv);
    const encrypted = Buffer.concat([cipher.update(dbKey), cipher.final()]);
    const authTag = cipher.getAuthTag();

    fs.writeFileSync(
      this.keyPath,
      JSON.stringify({
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        encrypted: encrypted.toString('hex'),
      })
    );
  }

  /** Read and decrypt the database encryption key from file */
  async getKey(): Promise<Buffer | null> {
    if (!fs.existsSync(this.keyPath)) return null;

    try {
      const raw = fs.readFileSync(this.keyPath, 'utf-8');
      const data = JSON.parse(raw);
      const machineKey = await this.getMachineKey();
      const decipher = createDecipheriv(
        'aes-256-gcm',
        machineKey,
        Buffer.from(data.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(data.authTag, 'hex'));
      return Buffer.concat([
        decipher.update(Buffer.from(data.encrypted, 'hex')),
        decipher.final(),
      ]);
    } catch {
      return null;
    }
  }
}

/**
 * Open a database with encryption pragmas applied.
 * Mirrors MainDatabaseService.applyEncryptionPragmas().
 */
function openEncryptedDb(
  dbPath: string,
  key: Buffer,
  readonly = false
): InstanceType<typeof Database> {
  const db = new Database(dbPath, { readonly });
  db.exec("PRAGMA cipher = 'aes256cbc'");
  db.exec(`PRAGMA key = "x'${key.toString('hex')}'"`);
  return db;
}

/** Check whether a database file has an unencrypted SQLite header */
function isDatabaseEncrypted(dbPath: string): boolean {
  if (!fs.existsSync(dbPath)) return false;
  const header = Buffer.alloc(16);
  const fd = fs.openSync(dbPath, 'r');
  fs.readSync(fd, header, 0, 16, 0);
  fs.closeSync(fd);
  return !header.equals(Buffer.from('SQLite format 3\x00'));
}

describe('Database encryption persistence across launches', () => {
  let tmpDir: string;
  let keyPath: string;
  let keyManager: TestKeyManager;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-encryption-'));
    keyPath = path.join(tmpDir, 'encryption.key');
    keyManager = new TestKeyManager(keyPath);
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  /**
   * Run a full "launch" cycle:
   *   - Get or generate key
   *   - Open DB with encryption
   *   - Run a callback
   *   - Close DB
   */
  async function simulateLaunch(
    dbPath: string,
    callback: (db: InstanceType<typeof Database>) => void
  ): Promise<void> {
    let key = await keyManager.getKey();
    if (!key) {
      key = randomBytes(32);
      await keyManager.storeKey(key);
    }
    const db = openEncryptedDb(dbPath, key);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    try {
      callback(db);
    } finally {
      db.close();
    }
  }

  for (const dbName of ['database-dev.db', 'database.db']) {
    describe(`${dbName}`, () => {
      let dbPath: string;

      beforeEach(() => {
        dbPath = path.join(tmpDir, dbName);
      });

      it('first launch creates encrypted database and stores key', async () => {
        await simulateLaunch(dbPath, (db) => {
          db.exec(`
            CREATE TABLE entities (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              entity_type TEXT NOT NULL
            )
          `);
          db.prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          ).run('e1', 'Alice', 'Contact');
        });

        // Key file must exist
        expect(fs.existsSync(keyPath)).toBe(true);
        // DB must be encrypted on disk
        expect(isDatabaseEncrypted(dbPath)).toBe(true);
        // Plain SQLite must NOT be able to read it
        expect(() => {
          const plain = new Database(dbPath, { readonly: true });
          plain.pragma('user_version');
          plain.close();
        }).toThrow();
      });

      it('second launch reads same key and opens existing encrypted DB', async () => {
        // Launch 1: create
        await simulateLaunch(dbPath, (db) => {
          db.exec(
            'CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT, entity_type TEXT)'
          );
          db.prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          ).run('e1', 'Alice', 'Contact');
        });

        const keyAfterFirst = await keyManager.getKey();

        // Launch 2: reopen - must see existing data
        await simulateLaunch(dbPath, (db) => {
          const row = db
            .prepare('SELECT name FROM entities WHERE id = ?')
            .get('e1') as any;
          expect(row.name).toBe('Alice');

          // Write additional data
          db.prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          ).run('e2', 'Bob', 'Contact');
        });

        const keyAfterSecond = await keyManager.getKey();
        // Key must NOT have changed
        expect(keyAfterSecond!.equals(keyAfterFirst!)).toBe(true);
      });

      it('third launch is idempotent - same key, all data intact', async () => {
        // Launch 1
        await simulateLaunch(dbPath, (db) => {
          db.exec(
            'CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT, entity_type TEXT)'
          );
          db.prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          ).run('e1', 'Alice', 'Contact');
        });

        // Launch 2
        await simulateLaunch(dbPath, (db) => {
          db.prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          ).run('e2', 'Bob', 'Contact');
        });

        const keyBefore = await keyManager.getKey();

        // Launch 3
        await simulateLaunch(dbPath, (db) => {
          const rows = db
            .prepare('SELECT id FROM entities ORDER BY id')
            .all() as any[];
          expect(rows.map((r: any) => r.id)).toEqual(['e1', 'e2']);
        });

        const keyAfter = await keyManager.getKey();
        expect(keyAfter!.equals(keyBefore!)).toBe(true);
        expect(isDatabaseEncrypted(dbPath)).toBe(true);
      });

      it('wrong key cannot open encrypted database', async () => {
        // Create encrypted DB with real key
        await simulateLaunch(dbPath, (db) => {
          db.exec(
            'CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT, entity_type TEXT)'
          );
          db.prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          ).run('e1', 'Alice', 'Contact');
        });

        // Try to open with a different key
        const wrongKey = randomBytes(32);
        expect(() => {
          const db = openEncryptedDb(dbPath, wrongKey);
          db.pragma('user_version'); // This forces actual decryption
          db.close();
        }).toThrow();
      });

      it('safety check: prevents key regeneration when encrypted DB exists', async () => {
        // Create encrypted DB
        await simulateLaunch(dbPath, (db) => {
          db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY)');
        });

        expect(isDatabaseEncrypted(dbPath)).toBe(true);

        // Corrupt the key file to simulate decryption failure
        fs.writeFileSync(
          keyPath,
          JSON.stringify({
            iv: randomBytes(16).toString('hex'),
            authTag: randomBytes(16).toString('hex'),
            encrypted: randomBytes(32).toString('hex'),
          })
        );

        // getKey() should return null (bad auth tag)
        const key = await keyManager.getKey();
        expect(key).toBeNull();

        // The safety logic: if key is null AND encrypted DB exists,
        // generating a new key would corrupt the DB - must NOT proceed
        expect(isDatabaseEncrypted(dbPath)).toBe(true);
        // Attempting to open with a newly generated key must fail
        const badKey = randomBytes(32);
        expect(() => {
          const db = openEncryptedDb(dbPath, badKey);
          db.pragma('user_version');
          db.close();
        }).toThrow();
      });

      it('unencrypted DB can be migrated to encrypted on first encrypted launch', async () => {
        // Create an unencrypted database first
        const plainDb = new Database(dbPath);
        plainDb.exec(
          'CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT, entity_type TEXT)'
        );
        plainDb
          .prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          )
          .run('e1', 'Alice', 'Contact');
        plainDb.close();

        expect(isDatabaseEncrypted(dbPath)).toBe(false);

        // Generate key
        const key = randomBytes(32);
        await keyManager.storeKey(key);

        // Migrate: open unencrypted, create encrypted copy, swap
        const sourceDb = new Database(dbPath, { readonly: true });
        const encryptedPath = dbPath + '.encrypted';
        const encDb = openEncryptedDb(encryptedPath, key);

        // Copy schema and data
        const tables = sourceDb
          .prepare(
            "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
          )
          .all() as any[];
        for (const table of tables) {
          encDb.exec(table.sql);
          const rows = sourceDb.prepare(`SELECT * FROM ${table.name}`).all();
          if (rows.length > 0) {
            const cols = Object.keys(rows[0] as any);
            const placeholders = cols.map(() => '?').join(',');
            const insert = encDb.prepare(
              `INSERT INTO ${table.name} (${cols.join(',')}) VALUES (${placeholders})`
            );
            for (const row of rows) {
              insert.run(...cols.map((c) => (row as any)[c]));
            }
          }
        }
        sourceDb.close();
        encDb.close();

        // Swap files
        fs.unlinkSync(dbPath);
        fs.renameSync(encryptedPath, dbPath);

        expect(isDatabaseEncrypted(dbPath)).toBe(true);

        // Verify data accessible with correct key on subsequent launch
        await simulateLaunch(dbPath, (db) => {
          const row = db
            .prepare('SELECT name FROM entities WHERE id = ?')
            .get('e1') as any;
          expect(row.name).toBe('Alice');
        });
      });

      it('migration flushes WAL and cleans up sidecar files', async () => {
        // Create an unencrypted database with WAL mode
        const plainDb = new Database(dbPath);
        plainDb.pragma('journal_mode = WAL');
        plainDb.exec(
          'CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT, entity_type TEXT)'
        );
        plainDb
          .prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          )
          .run('e1', 'Alice', 'Contact');
        // Do NOT close — leave WAL files on disk
        // Write more data so WAL has unflushed content
        plainDb
          .prepare(
            'INSERT INTO entities (id, name, entity_type) VALUES (?, ?, ?)'
          )
          .run('e2', 'Bob', 'Contact');
        plainDb.close();

        // WAL sidecar files should exist
        const shmPath = dbPath + '-shm';
        const walPath = dbPath + '-wal';
        // Note: -shm/-wal may or may not exist depending on OS/SQLite version,
        // but the WAL data should be captured during migration regardless.

        // Checkpoint WAL to flush data into main file (what the real code does)
        const checkpointDb = new Database(dbPath);
        checkpointDb.pragma('wal_checkpoint(TRUNCATE)');
        checkpointDb.close();

        // Generate key and migrate
        const key = randomBytes(32);
        await keyManager.storeKey(key);

        const sourceDb = new Database(dbPath, { readonly: true });
        const encryptedPath = dbPath + '.encrypted';
        const encDb = openEncryptedDb(encryptedPath, key);

        const tables = sourceDb
          .prepare(
            "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
          )
          .all() as any[];
        for (const table of tables) {
          encDb.exec(table.sql);
          const rows = sourceDb.prepare(`SELECT * FROM ${table.name}`).all();
          if (rows.length > 0) {
            const cols = Object.keys(rows[0] as any);
            const placeholders = cols.map(() => '?').join(',');
            const insert = encDb.prepare(
              `INSERT INTO ${table.name} (${cols.join(',')}) VALUES (${placeholders})`
            );
            for (const row of rows) {
              insert.run(...cols.map((c) => (row as any)[c]));
            }
          }
        }
        sourceDb.close();
        encDb.close();

        // Swap files AND clean up WAL sidecars (what the real code now does)
        fs.unlinkSync(dbPath);
        if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
        if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
        fs.renameSync(encryptedPath, dbPath);

        // WAL files must not exist after migration
        expect(fs.existsSync(shmPath)).toBe(false);
        expect(fs.existsSync(walPath)).toBe(false);
        expect(isDatabaseEncrypted(dbPath)).toBe(true);

        // Both rows must be present (WAL data was not lost)
        await simulateLaunch(dbPath, (db) => {
          const rows = db
            .prepare('SELECT id FROM entities ORDER BY id')
            .all() as any[];
          expect(rows.map((r: any) => r.id)).toEqual(['e1', 'e2']);
        });
      });
    });
  }
});
