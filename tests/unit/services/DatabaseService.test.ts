import { jest } from '@jest/globals';

// Mock better-sqlite3 and other dependencies
jest.mock('better-sqlite3');
jest.mock('../../../src/database/migrationConfig');

describe('DatabaseService', () => {
  let DatabaseService: any;
  let dbService: any;
  let mockDatabase: any;

  beforeAll(async () => {
    // Import DatabaseService after mocks are set up
    const { default: DatabaseServiceClass } = await import('../../../src/services/DatabaseService');
    DatabaseService = DatabaseServiceClass;
  });

  beforeEach(async () => {
    // Create mock database instance
    mockDatabase = {
      prepare: jest.fn(() => ({
        run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
        get: jest.fn().mockReturnValue(null),
        all: jest.fn().mockReturnValue([]),
        finalize: jest.fn(),
      })),
      exec: jest.fn(),
      close: jest.fn(),
      backup: jest.fn(),
      serialize: jest.fn(),
      pragma: jest.fn().mockReturnValue([]),
      readonly: false,
      name: ':memory:',
      open: true,
      inTransaction: false,
      memory: true,
      // Add missing methods for proper mocking
      transaction: jest.fn().mockImplementation((fn) => fn),
      query: jest.fn().mockReturnValue([]),
      function: jest.fn(),
      aggregate: jest.fn(),
      checkpoint: jest.fn(),
      defaultSafeIntegers: jest.fn(),
      unsafeMode: jest.fn(),
    };

    // Mock the better-sqlite3 constructor
    const BetterSqlite3 = (await import('better-sqlite3')).default as jest.MockedFunction<any>;
    BetterSqlite3.mockReturnValue(mockDatabase);

    dbService = new DatabaseService();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Initialization', () => {
    test('should initialize successfully', async () => {
      await expect(dbService.initialize()).resolves.not.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalled();
    });

    test('should handle initialization errors gracefully', async () => {
      mockDatabase.exec.mockImplementationOnce(() => {
        throw new Error('Database initialization failed');
      });

      await expect(dbService.initialize()).rejects.toThrow('Database initialization failed');
    });

    test('should set up encryption on first run', async () => {
      const encryptionSpy = jest.spyOn(dbService, 'setupEncryption');
      
      await dbService.initialize();
      
      expect(encryptionSpy).toHaveBeenCalled();
    });

    test('should run pending migrations during initialization', async () => {
      const migrationSpy = jest.spyOn(dbService, 'runPendingMigrations');
      
      await dbService.initialize();
      
      expect(migrationSpy).toHaveBeenCalled();
    });
  });

  describe('Database Operations', () => {
    beforeEach(async () => {
      await dbService.initialize();
    });

    test('should execute SQL queries successfully', async () => {
      const mockStatement = {
        run: jest.fn().mockReturnValue({ changes: 1, lastInsertRowid: 123 }),
      };
      mockDatabase.prepare.mockReturnValue(mockStatement);

      const result = await dbService.dbRun('INSERT INTO test (name) VALUES (?)', ['test']);

      expect(result.changes).toBe(1);
      expect(result.lastID).toBe(123);
      expect(mockDatabase.prepare).toHaveBeenCalledWith('INSERT INTO test (name) VALUES (?)');
      expect(mockStatement.run).toHaveBeenCalledWith(['test']);
    });

    test('should fetch single row successfully', async () => {
      const mockData = { id: 1, name: 'test' };
      const mockStatement = {
        get: jest.fn().mockReturnValue(mockData),
      };
      mockDatabase.prepare.mockReturnValue(mockStatement);

      const result = await dbService.dbGet('SELECT * FROM test WHERE id = ?', [1]);

      expect(result).toEqual(mockData);
      expect(mockDatabase.prepare).toHaveBeenCalledWith('SELECT * FROM test WHERE id = ?');
      expect(mockStatement.get).toHaveBeenCalledWith([1]);
    });

    test('should fetch multiple rows successfully', async () => {
      const mockData = [
        { id: 1, name: 'test1' },
        { id: 2, name: 'test2' },
      ];
      const mockStatement = {
        all: jest.fn().mockReturnValue(mockData),
      };
      mockDatabase.prepare.mockReturnValue(mockStatement);

      const result = await dbService.dbAll('SELECT * FROM test', []);

      expect(result).toEqual(mockData);
      expect(result).toHaveLength(2);
      expect(mockDatabase.prepare).toHaveBeenCalledWith('SELECT * FROM test');
    });

    test('should execute raw SQL successfully', async () => {
      await expect(dbService.dbExec('CREATE TABLE test (id INTEGER PRIMARY KEY)')).resolves.not.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalledWith('CREATE TABLE test (id INTEGER PRIMARY KEY)');
    });

    test('should handle SQL errors gracefully', async () => {
      mockDatabase.prepare.mockImplementation(() => {
        throw new Error('SQL syntax error');
      });

      await expect(dbService.dbRun('INVALID SQL')).rejects.toThrow('SQL syntax error');
    });
  });

  describe('Transaction Management', () => {
    beforeEach(async () => {
      await dbService.initialize();
    });

    test('should begin transaction successfully', async () => {
      await expect(dbService.beginTransaction()).resolves.not.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalledWith('BEGIN TRANSACTION');
    });

    test('should commit transaction successfully', async () => {
      await expect(dbService.commitTransaction()).resolves.not.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalledWith('COMMIT');
    });

    test('should rollback transaction successfully', async () => {
      await expect(dbService.rollbackTransaction()).resolves.not.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalledWith('ROLLBACK');
    });

    test('should handle nested transactions', async () => {
      await dbService.beginTransaction();
      await dbService.beginTransaction(); // Nested
      
      expect(mockDatabase.exec).toHaveBeenCalledTimes(3); // 2 begins + initialization
    });

    test('should auto-rollback on error', async () => {
      await dbService.beginTransaction();
      
      mockDatabase.exec.mockImplementationOnce(() => {
        throw new Error('Transaction error');
      });

      await expect(dbService.dbExec('INVALID SQL')).rejects.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalledWith('ROLLBACK');
    });
  });

  describe('Encryption/Decryption', () => {
    beforeEach(async () => {
      await dbService.initialize();
    });

    test('should encrypt data correctly', () => {
      const plaintext = 'sensitive data';
      const encrypted = dbService.encrypt(plaintext);

      expect(encrypted).toBeDefined();
      expect(encrypted).not.toBe(plaintext);
      expect(typeof encrypted).toBe('string');
    });

    test('should decrypt data correctly', () => {
      const plaintext = 'sensitive data';
      const encrypted = dbService.encrypt(plaintext);
      const decrypted = dbService.decrypt(encrypted);

      expect(decrypted).toBe(plaintext);
    });

    test('should handle null/undefined values in encryption', () => {
      expect(dbService.encrypt(null)).toBe('');
      expect(dbService.encrypt(undefined)).toBe('');
      expect(dbService.encrypt('')).toBe('');
    });

    test('should handle invalid encrypted data in decryption', () => {
      expect(dbService.decrypt('invalid-data')).toBe('');
      expect(dbService.decrypt(null)).toBe('');
      expect(dbService.decrypt(undefined)).toBe('');
    });

    test('should use different encryption keys for different instances', () => {
      const dbService2 = new DatabaseService();
      
      const plaintext = 'test data';
      const encrypted1 = dbService.encrypt(plaintext);
      const encrypted2 = dbService2.encrypt(plaintext);

      // Different services should produce different encrypted results
      expect(encrypted1).not.toBe(encrypted2);
    });
  });

  describe('SQL Safety', () => {
    test('should escape SQL strings correctly', () => {
      const dangerousString = "Robert'; DROP TABLE users; --";
      const escaped = dbService.sqlEscape(dangerousString);

      expect(escaped).toBe("Robert''; DROP TABLE users; --");
      expect(escaped).not.toContain("'; DROP");
    });

    test('should handle special characters in SQL escaping', () => {
      const specialChars = "Test's \"quoted\" string with \\backslashes";
      const escaped = dbService.sqlEscape(specialChars);

      expect(escaped).toBe("Test''s \"quoted\" string with \\backslashes");
    });

    test('should handle null/empty values in SQL escaping', () => {
      expect(dbService.sqlEscape(null)).toBe('');
      expect(dbService.sqlEscape(undefined)).toBe('');
      expect(dbService.sqlEscape('')).toBe('');
    });

    test('should prevent SQL injection in prepared statements', async () => {
      const maliciousInput = "'; DROP TABLE users; --";
      const mockStatement = {
        get: jest.fn().mockReturnValue(null),
      };
      mockDatabase.prepare.mockReturnValue(mockStatement);

      await dbService.dbGet('SELECT * FROM users WHERE name = ?', [maliciousInput]);

      // Verify the malicious input was passed as a parameter, not concatenated
      expect(mockStatement.get).toHaveBeenCalledWith([maliciousInput]);
    });
  });

  describe('Connection Management', () => {
    test('should report connection status correctly', () => {
      expect(dbService.isConnected()).toBe(false); // Before initialization
    });

    test('should report connected after successful initialization', async () => {
      await dbService.initialize();
      expect(dbService.isConnected()).toBe(true);
    });

    test('should handle database closure gracefully', async () => {
      await dbService.initialize();
      await dbService.shutdown();

      expect(mockDatabase.close).toHaveBeenCalled();
      expect(dbService.isConnected()).toBe(false);
    });

    test('should handle multiple shutdown calls gracefully', async () => {
      await dbService.initialize();
      await dbService.shutdown();
      await dbService.shutdown(); // Second call should not throw

      expect(mockDatabase.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('Backup and Maintenance', () => {
    beforeEach(async () => {
      await dbService.initialize();
    });

    test('should create backup successfully', async () => {
      const backupPath = '/tmp/backup.db';
      
      await expect(dbService.backup(backupPath)).resolves.not.toThrow();
      expect(mockDatabase.backup).toHaveBeenCalledWith(backupPath);
    });

    test('should run vacuum operation successfully', async () => {
      await expect(dbService.vacuum()).resolves.not.toThrow();
      expect(mockDatabase.exec).toHaveBeenCalledWith('VACUUM');
    });

    test('should analyze database statistics', async () => {
      mockDatabase.pragma.mockReturnValue([
        { name: 'page_count', value: 100 },
        { name: 'page_size', value: 4096 },
      ]);

      const stats = await dbService.getDatabaseStats();

      expect(stats).toBeDefined();
      expect(stats.page_count).toBe(100);
      expect(stats.page_size).toBe(4096);
    });

    test('should check database integrity', async () => {
      mockDatabase.pragma.mockReturnValue([{ integrity_check: 'ok' }]);

      const result = await dbService.checkIntegrity();

      expect(result).toBe(true);
      expect(mockDatabase.pragma).toHaveBeenCalledWith('integrity_check');
    });
  });

  describe('Performance Optimization', () => {
    beforeEach(async () => {
      await dbService.initialize();
    });

    test('should configure performance settings', async () => {
      await dbService.optimizePerformance();

      expect(mockDatabase.pragma).toHaveBeenCalledWith('journal_mode = WAL');
      expect(mockDatabase.pragma).toHaveBeenCalledWith('synchronous = NORMAL');
      expect(mockDatabase.pragma).toHaveBeenCalledWith('cache_size = 10000');
    });

    test('should enable foreign key constraints', async () => {
      await dbService.enableForeignKeys();

      expect(mockDatabase.pragma).toHaveBeenCalledWith('foreign_keys = ON');
    });

    test('should prepare statements for reuse', async () => {
      const sql = 'SELECT * FROM users WHERE id = ?';
      
      // Call the same query multiple times
      await dbService.dbGet(sql, [1]);
      await dbService.dbGet(sql, [2]);
      await dbService.dbGet(sql, [3]);

      // Statement should be prepared only once and reused
      expect(mockDatabase.prepare).toHaveBeenCalledTimes(1);
      expect(mockDatabase.prepare).toHaveBeenCalledWith(sql);
    });
  });

  describe('Error Recovery', () => {
    test('should recover from database corruption', async () => {
      mockDatabase.pragma
        .mockReturnValueOnce([{ integrity_check: 'corruption detected' }])
        .mockReturnValueOnce([{ integrity_check: 'ok' }]);

      const recovered = await dbService.recoverFromCorruption();

      expect(recovered).toBe(true);
      expect(mockDatabase.exec).toHaveBeenCalledWith(expect.stringContaining('REINDEX'));
    });

    test('should handle disk full errors', async () => {
      mockDatabase.prepare.mockImplementation(() => {
        throw new Error('SQLITE_FULL: database or disk is full');
      });

      await expect(dbService.dbRun('INSERT INTO test VALUES (?)', ['data']))
        .rejects.toThrow('database or disk is full');
    });

    test('should retry failed operations', async () => {
      let attempts = 0;
      mockDatabase.prepare.mockImplementation(() => {
        attempts++;
        if (attempts < 3) {
          throw new Error('SQLITE_BUSY: database is locked');
        }
        return {
          run: jest.fn().mockReturnValue({ changes: 1 }),
        };
      });

      const result = await dbService.dbRunWithRetry('INSERT INTO test VALUES (?)', ['data'], 3);

      expect(result.changes).toBe(1);
      expect(attempts).toBe(3);
    });
  });

  describe('Schema Validation', () => {
    beforeEach(async () => {
      await dbService.initialize();
    });

    test('should validate table schema', async () => {
      mockDatabase.pragma.mockReturnValue([
        { cid: 0, name: 'id', type: 'INTEGER', notnull: 1, pk: 1 },
        { cid: 1, name: 'name', type: 'TEXT', notnull: 1, pk: 0 },
      ]);

      const schema = await dbService.getTableSchema('users');

      expect(schema).toHaveLength(2);
      expect(schema[0].name).toBe('id');
      expect(schema[0].pk).toBe(1);
    });

    test('should detect schema changes', async () => {
      const expectedSchema = {
        users: [
          { name: 'id', type: 'INTEGER', pk: 1 },
          { name: 'name', type: 'TEXT', pk: 0 },
        ],
      };

      mockDatabase.pragma.mockReturnValue([
        { cid: 0, name: 'id', type: 'INTEGER', pk: 1 },
        { cid: 1, name: 'email', type: 'TEXT', pk: 0 }, // Changed field
      ]);

      const changes = await dbService.detectSchemaChanges(expectedSchema);

      expect(changes).toBeDefined();
      expect(changes.users).toBeDefined();
      expect(changes.users.modified).toContain('name');
    });
  });
});
