import { mkdtemp, readFile, writeFile, rm, stat } from 'fs/promises';
import { existsSync } from 'fs';
import path from 'path';
import sqlite3, { Database, Statement } from 'better-sqlite3';
import DatabaseService from '../DatabaseService';
import { logger } from '../../utils/logger';
import { tmpdir } from 'os';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

jest.mock('better-sqlite3');
jest.mock('../../utils/logger');
jest.mock('crypto');

const MockedSqlite3 = sqlite3 as jest.MockedFunction<typeof sqlite3>;
const MockedCreateCipheriv = createCipheriv as jest.MockedFunction<typeof createCipheriv>;
const MockedCreateDecipheriv = createDecipheriv as jest.MockedFunction<typeof createDecipheriv>;
const MockedRandomBytes = randomBytes as jest.MockedFunction<typeof randomBytes>;

describe('DatabaseService', () => {
  let dbService: DatabaseService;
  let tempDir: string;
  let dbPath: string;
  let keyPath: string;
  let mockDb: jest.Mocked<Database>;
  let mockData: { [key: string]: any[] };

  beforeEach(async () => {
    // Setup temp directory for tests
    tempDir = await mkdtemp(path.join(tmpdir(), 'test-db-'));
    dbPath = path.join(tempDir, 'test.db');
    keyPath = path.join(tempDir, 'key.bin');
    
    // Reset mocks
    jest.clearAllMocks();
    mockData = {};

    // Mock crypto functions
    const mockCipher = {
      update: jest.fn().mockImplementation((data: Buffer) => data),
      final: jest.fn().mockReturnValue(Buffer.alloc(0)),
      setAuthTag: jest.fn(),
      getAuthTag: jest.fn().mockReturnValue(Buffer.alloc(16)),
    };

    const mockDecipher = {
      update: jest.fn().mockImplementation((data: Buffer) => data),
      final: jest.fn().mockReturnValue(Buffer.alloc(0)),
      setAuthTag: jest.fn(),
    };

    MockedCreateCipheriv.mockReturnValue(mockCipher as any);
    MockedCreateDecipheriv.mockReturnValue(mockDecipher as any);
    MockedRandomBytes.mockImplementation((size: number) => Buffer.alloc(size));

    // Create mock database
    mockDb = {
      exec: jest.fn(),
      prepare: jest.fn(),
      transaction: jest.fn(),
      pragma: jest.fn(),
      backup: jest.fn(),
      close: jest.fn(),
      loadExtension: jest.fn(),
      serialize: jest.fn(),
      function: jest.fn(),
      aggregate: jest.fn(),
      table: jest.fn(),
      name: 'test.db',
      memory: false,
      readonly: false,
      open: true,
      inTransaction: false,
    } as unknown as jest.Mocked<Database>;

    // Mock prepare
    mockDb.prepare.mockImplementation((sql: string) => {
      const stmt = {
        run: jest.fn().mockImplementation((...params: any[]) => {
          if (sql.toLowerCase().includes('insert')) {
            const tableName = sql.match(/into\s+(\w+)/i)?.[1];
            if (tableName) {
              mockData[tableName] = mockData[tableName] || [];
              mockData[tableName].push({ ...params[0] });
              return { changes: 1, lastInsertRowid: mockData[tableName].length };
            }
          } else if (sql.toLowerCase().includes('update')) {
            const tableName = sql.match(/update\s+(\w+)/i)?.[1];
            if (tableName) {
              const id = params[0].id;
              const index = mockData[tableName]?.findIndex(item => item.id === id);
              if (index !== -1) {
                mockData[tableName][index] = { ...mockData[tableName][index], ...params[0] };
                return { changes: 1 };
              }
            }
          } else if (sql.toLowerCase().includes('delete')) {
            const tableName = sql.match(/from\s+(\w+)/i)?.[1];
            if (tableName) {
              const id = params[0];
              const index = mockData[tableName]?.findIndex(item => item.id === id);
              if (index !== -1) {
                mockData[tableName].splice(index, 1);
                return { changes: 1 };
              }
            }
          }
          return { changes: 0 };
        }),
        get: jest.fn().mockImplementation((...params: any[]) => {
          if (sql.toLowerCase().includes('select')) {
            const tableName = sql.match(/from\s+(\w+)/i)?.[1];
            if (tableName) {
              const id = params[0];
              return mockData[tableName]?.find(item => item.id === id);
            }
          }
          return undefined;
        }),
        all: jest.fn().mockImplementation((...params: any[]) => {
          if (sql.toLowerCase().includes('select')) {
            const tableName = sql.match(/from\s+(\w+)/i)?.[1];
            if (tableName) {
              if (params.length > 0 && typeof params[0] === 'object') {
                const conditions = params[0];
                return mockData[tableName]?.filter(item => 
                  Object.entries(conditions).every(([key, value]) => item[key] === value)
                ) || [];
              }
              return mockData[tableName] || [];
            }
          }
          return [];
        }),
        iterate: jest.fn(),
        bind: jest.fn(),
        columns: jest.fn(),
        raw: jest.fn(),
        reader: jest.fn(),
        safeIntegers: jest.fn(),
        pluck: jest.fn(),
        expand: jest.fn(),
        database: mockDb,
        source: sql,
        readonly: false,
        busy: false,
      } as unknown as Statement;
      return stmt;
    });

    // Mock SQLite3 constructor
    MockedSqlite3.mockImplementation(() => mockDb);

    // Initialize database service
    dbService = await DatabaseService.createTestInstance({ dbPath, keyPath });
    await dbService.initialize();
  });

  afterEach(async () => {
    // Cleanup temp directory
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('initialization', () => {
    it('should initialize successfully with new encryption key', async () => {
      expect(dbService.isConnected()).toBe(true);
      expect(existsSync(keyPath)).toBe(true);
      const key = await readFile(keyPath);
      expect(key.length).toBe(32); // 256-bit key
    });

    it('should use existing encryption key if available', async () => {
      const testKey = Buffer.from('0123456789abcdef0123456789abcdef');
      await writeFile(keyPath, testKey);
      
      const newService = await DatabaseService.createTestInstance({ dbPath, keyPath });
      await newService.initialize();
      
      const key = await readFile(keyPath);
      expect(key.equals(testKey)).toBe(true);
    });

    it('should retry connection on failure', async () => {
      let attempts = 0;
      MockedSqlite3.mockImplementationOnce(() => {
        attempts++;
        if (attempts === 1) {
          throw new Error('Connection failed');
        }
        return mockDb;
      });

      const newService = await DatabaseService.createTestInstance({ dbPath, keyPath });
      await newService.initialize();
      
      expect(MockedSqlite3).toHaveBeenCalledTimes(2);
    });

    it('should prevent concurrent initialization', async () => {
      const initPromise1 = dbService.initialize();
      const initPromise2 = dbService.initialize();

      await expect(Promise.all([initPromise1, initPromise2])).resolves.toBeDefined();
      expect(MockedSqlite3).toHaveBeenCalledTimes(1);
    });
  });

  describe('schema management', () => {
    it('should initialize schema within transaction', async () => {
      const mockExec = jest.fn();
      MockedSqlite3.mockImplementation(() => ({
        ...mockDb,
        exec: mockExec
      } as unknown as Database));

      DatabaseService.resetSingletonForTest();
      dbService = DatabaseService.createTestInstance({ dbPath, keyPath });
      await dbService.initialize();

      expect(mockExec).toHaveBeenCalledWith('BEGIN TRANSACTION');
      expect(mockExec).toHaveBeenCalledWith('COMMIT');
    });

    it('should rollback transaction on schema error', async () => {
      const mockExec = jest.fn().mockImplementation((sql: string) => {
        if (sql.includes('CREATE TABLE')) {
          throw new Error('Schema error');
        }
      });

      MockedSqlite3.mockImplementation(() => ({
        ...mockDb,
        exec: mockExec
      } as unknown as Database));

      DatabaseService.resetSingletonForTest();
      dbService = DatabaseService.createTestInstance({ dbPath, keyPath });
      await expect(dbService.initialize()).rejects.toThrow('Schema error');
      expect(mockExec).toHaveBeenCalledWith('ROLLBACK');
    });
  });

  describe('CRUD Operations', () => {
    beforeEach(async () => {
      // Ensure database is initialized before each CRUD test
      await dbService.initialize();
    });

    it('should insert and retrieve data', async () => {
      const testData = { id: '1', name: 'test' };
      await dbService.insert('test_table', testData);
      const result = await dbService.getById('test_table', '1');
      expect(result).toEqual(testData);
    });

    it('should update existing data', async () => {
      const testData = { id: '1', name: 'test' };
      const updatedData = { id: '1', name: 'updated' };
      
      await dbService.insert('test_table', testData);
      await dbService.update('test_table', '1', updatedData);
      const result = await dbService.getById('test_table', '1');
      expect(result.name).toBe('updated');
    });

    it('should delete data', async () => {
      const testData = { id: '1', name: 'test' };
      
      await dbService.insert('test_table', testData);
      await dbService.delete('test_table', '1');
      const result = await dbService.getById('test_table', '1');
      expect(result).toBeUndefined();
    });

    it('should get all records with conditions', async () => {
      const testData = [
        { id: '1', name: 'test1', type: 'A' },
        { id: '2', name: 'test2', type: 'A' },
        { id: '3', name: 'test3', type: 'B' }
      ];
      
      for (const data of testData) {
        await dbService.insert('test_table', data);
      }

      const results = await dbService.getAll('test_table', { type: 'A' });
      expect(results).toHaveLength(2);
      expect(results.every(r => r.type === 'A')).toBe(true);
    });

    it('should handle invalid data gracefully', async () => {
      const invalidData = { id: null };
      await expect(dbService.insert('test_table', invalidData)).rejects.toThrow();
    });
  });

  describe('Transaction Management', () => {
    beforeEach(async () => {
      // Ensure database is initialized before each transaction test
      await dbService.initialize();
    });

    it('should commit transaction successfully', async () => {
      await dbService.beginTransaction();
      await dbService.insert('test_table', { id: '1', name: 'test' });
      await dbService.commitTransaction();

      const result = await dbService.getById('test_table', '1');
      expect(result).toBeDefined();
    });

    it('should rollback transaction on error', async () => {
      await dbService.beginTransaction();
      await dbService.insert('test_table', { id: '1', name: 'test' });
      await dbService.rollbackTransaction();

      const result = await dbService.getById('test_table', '1');
      expect(result).toBeUndefined();
    });
  });

  describe('Encryption', () => {
    beforeEach(async () => {
      // Ensure database is initialized before each encryption test
      await dbService.initialize();
    });

    it('should encrypt and decrypt data correctly', () => {
      const testData = { sensitive: 'secret' };
      const encrypted = dbService.encrypt(testData);
      const decrypted = dbService.decrypt(encrypted);
      expect(JSON.parse(decrypted)).toEqual(testData);
    });

    it('should handle encryption of different data types', () => {
      const testCases = [
        123,
        'string',
        true,
        { obj: 'test' },
        ['array'],
        null
      ];

      testCases.forEach(testData => {
        const encrypted = dbService.encrypt(testData);
        const decrypted = dbService.decrypt(encrypted);
        expect(JSON.parse(decrypted)).toEqual(testData);
      });
    });

    it('should handle encryption errors', () => {
      expect(() => dbService.encrypt(undefined)).toThrow();
    });

    it('should handle decryption errors', () => {
      expect(() => dbService.decrypt('invalid-data')).toThrow();
    });
  });

  describe('Backup and Restore', () => {
    beforeEach(async () => {
      // Ensure database is initialized before each backup/restore test
      await dbService.initialize();
    });

    it('should backup database successfully', async () => {
      const backupPath = path.join(tempDir, 'backup.db');
      await dbService.backup(backupPath);
      expect(existsSync(backupPath)).toBe(true);
    });

    it('should restore database from backup', async () => {
      const backupPath = path.join(tempDir, 'backup.db');
      await dbService.backup(backupPath);
      await dbService.restore(backupPath);
    });

    it('should handle backup to invalid location', async () => {
      const invalidPath = '/invalid/path/backup.db';
      await expect(dbService.backup(invalidPath)).rejects.toThrow();
    });

    it('should handle restore from non-existent backup', async () => {
      const nonExistentPath = path.join(tempDir, 'non-existent.db');
      await expect(dbService.restore(nonExistentPath)).rejects.toThrow();
    });

    it('should handle backup progress', async () => {
      const backupPath = path.join(tempDir, 'backup.db');
      const mockBackup = jest.fn().mockImplementation((dest, cb) => {
        cb({ totalPages: 100, remainingPages: 50 });
        cb({ totalPages: 100, remainingPages: 0 });
      });

      MockedSqlite3.mockImplementation(() => ({
        ...mockDb,
        backup: mockBackup
      } as unknown as Database));

      await dbService.backup(backupPath);
      expect(mockBackup).toHaveBeenCalled();
    });
  });

  describe('Performance Optimization', () => {
    beforeEach(async () => {
      // Ensure database is initialized before each performance test
      await dbService.initialize();
    });

    it('should optimize database performance', async () => {
      await dbService.optimizePerformance();
      expect(mockDb.pragma).toHaveBeenCalled();
    });

    it('should vacuum database', async () => {
      await dbService.vacuum();
      expect(mockDb.exec).toHaveBeenCalledWith('VACUUM');
    });

    it('should check database integrity', async () => {
      const mockGet = jest.fn().mockReturnValue({ integrity_check: 'ok' });
      MockedSqlite3.mockImplementation(() => ({
        ...mockDb,
        prepare: jest.fn().mockReturnValue({
          get: mockGet,
          finalize: jest.fn()
        })
      } as unknown as Database));

      const result = await dbService.checkIntegrity();
      expect(result).toBe(true);
    });
  });

  describe('Schema Management', () => {
    beforeEach(async () => {
      // Ensure database is initialized before each schema test
      await dbService.initialize();
    });

    it('should create and verify table schema', async () => {
      const mockAll = jest.fn().mockReturnValue([
        { name: 'id', type: 'TEXT' },
        { name: 'name', type: 'TEXT' }
      ]);

      MockedSqlite3.mockImplementation(() => ({
        ...mockDb,
        prepare: jest.fn().mockReturnValue({
          all: mockAll,
          finalize: jest.fn()
        })
      } as unknown as Database));

      const schema = await dbService.getTableSchema('test_table');
      expect(schema).toHaveLength(2);
    });

    it('should detect schema changes', async () => {
      const expectedSchema = {
        test_table: {
          columns: ['id', 'name'],
          indexes: ['idx_test_name']
        }
      };

      const changes = await dbService.detectSchemaChanges(expectedSchema);
      expect(changes).toBeDefined();
    });

    it('should manage indexes', async () => {
      await dbService.createIndex('test_table', 'name');
      const indexes = await dbService.getIndexes('test_table');
      expect(indexes).toBeDefined();
    });

    it('should handle migrations', async () => {
      const migrator = dbService.getMigrator();
      expect(migrator).toBeDefined();
    });
  });
});