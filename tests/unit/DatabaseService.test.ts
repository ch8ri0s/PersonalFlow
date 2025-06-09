import path from 'path';
import fs from 'fs';
import os from 'os';
// Use dynamic import to handle ES module issues
import { jest } from '@jest/globals';

// Mock problematic dependencies before importing DatabaseService
jest.mock('umzug', () => ({
  Umzug: function() {
    return {
      up: () => Promise.resolve([]),
      executed: () => Promise.resolve([]),
      pending: () => Promise.resolve([]),
    };
  }
}));

jest.mock('../../src/database/migrationConfig', () => ({
  createMigrator: () => ({
    up: () => Promise.resolve([]),
    executed: () => Promise.resolve([]),
    pending: () => Promise.resolve([]),
  }),
  createMigrationFile: () => Promise.resolve('mock-migration.js'),
}));

// Mock electron app
jest.mock('electron', () => ({
  app: {
    getPath: () => '/tmp/userData',
  },
}));

// Mock fs for tests
jest.mock('fs', () => ({
  mkdtempSync: () => '/tmp/test-dir',
  existsSync: () => false,
  unlinkSync: () => {},
  rmdirSync: () => {},
  rmSync: () => {},
  mkdirSync: () => {},
  writeFileSync: () => {},
  readFileSync: () => 'mock-key-data',
}));

jest.mock('os', () => ({
  tmpdir: () => '/tmp',
}));

// Mock crypto
jest.mock('crypto', () => ({
  randomBytes: () => Buffer.from('mock-key-data'),
}));

// Create proper mock objects that can be spied on
const mockStatement = {
  run: () => ({ changes: 1, lastInsertRowid: 123 }),
  get: () => ({ id: 1, name: 'test' }),
  all: () => [{ id: 1, name: 'test' }],
  finalize: () => {},
};

const mockDatabase = {
  exec: () => {},
  prepare: () => mockStatement,
  close: () => {},
  pragma: () => {},
  backup: jest.fn(() => Promise.resolve()),
  transaction: (fn: () => void) => fn,
};

// Mock better-sqlite3 with proper constructor
jest.mock('better-sqlite3', () => {
  // Create a constructor function that returns our mock database
  function MockDatabase(path: string, options?: any) {
    return mockDatabase;
  }
  
  // Set it up as both default and named export
  MockDatabase.default = MockDatabase;
  
  return MockDatabase;
});

// Mock logger with correct named export format
jest.mock('../../src/utils/logger', () => ({
  logger: {
    error: () => {},
    info: () => {},
    debug: () => {},
    warn: () => {},
  }
}));

// Mock schema and crypto
jest.mock('../../src/utils/dbSchema', () => ({
  SCHEMA_VERSION: '1.0.0',
  TABLES: ['contacts', 'organizations'],
  INDEXES: [],
  VIEWS: [],
}));

// Mock migration config
jest.mock('../../src/database/migrationConfig', () => ({
  createMigrator: () => ({
    up: () => Promise.resolve(),
    down: () => Promise.resolve(),
    pending: () => Promise.resolve([]),
    executed: () => Promise.resolve([]),
  }),
  createMigrationFile: () => '/tmp/migration.sql',
}));

// Import the DatabaseService after mocks
import DatabaseService from '../../src/services/DatabaseService';

describe('DatabaseService', () => {
  let service: DatabaseService;

  beforeEach(async () => {
    // Reset singleton before each test
    DatabaseService.resetSingletonForTest();
    
    // Create spy methods on mocks
    jest.spyOn(mockDatabase, 'exec');
    jest.spyOn(mockDatabase, 'prepare');
    jest.spyOn(mockDatabase, 'close');
    jest.spyOn(mockDatabase, 'transaction');
    jest.spyOn(mockDatabase, 'backup');
    jest.spyOn(mockStatement, 'run');
    jest.spyOn(mockStatement, 'get');
    jest.spyOn(mockStatement, 'all');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Singleton Pattern', () => {
    it('should return the same instance', async () => {
      const instance1 = await DatabaseService.getInstance();
      const instance2 = await DatabaseService.getInstance();
      expect(instance1).toBe(instance2);
    });

    it('should reset singleton for testing', () => {
      DatabaseService.resetSingletonForTest();
      expect(() => DatabaseService.resetSingletonForTest()).not.toThrow();
    });
  });

  describe('Connection Management', () => {
    it('should initialize database connection successfully', async () => {
      service = await DatabaseService.getInstance();
      expect(service).toBeDefined();
      expect(service.isConnected()).toBe(true);
    });

    it('should track connection state', async () => {
      service = await DatabaseService.getInstance();
      expect(service.isConnected()).toBe(true);
      
      service.close();
      expect(service.isConnected()).toBe(false);
    });
  });

  describe('Database Operations', () => {
    beforeEach(async () => {
      service = await DatabaseService.getInstance();
    });

    it('should execute dbRun operations', async () => {
      const result = await service.dbRun('INSERT INTO test VALUES (?, ?)', ['value1', 'value2']);
      expect(result).toEqual({ changes: 1, lastID: 123 });
      expect(mockDatabase.prepare).toHaveBeenCalled();
      expect(mockStatement.run).toHaveBeenCalled();
    });

    it('should execute dbGet operations', async () => {
      const result = await service.dbGet('SELECT * FROM test WHERE id = ?', [1]);
      expect(result).toEqual({ id: 1, name: 'test' });
      expect(mockDatabase.prepare).toHaveBeenCalled();
      expect(mockStatement.get).toHaveBeenCalled();
    });

    it('should execute dbAll operations', async () => {
      const result = await service.dbAll('SELECT * FROM test');
      expect(result).toEqual([{ id: 1, name: 'test' }]);
      expect(mockDatabase.prepare).toHaveBeenCalled();
      expect(mockStatement.all).toHaveBeenCalled();
    });

    it('should execute dbExec operations', async () => {
      await service.dbExec('CREATE TABLE test (id INTEGER PRIMARY KEY)');
      expect(mockDatabase.exec).toHaveBeenCalledWith('CREATE TABLE test (id INTEGER PRIMARY KEY)');
    });
  });

  describe('Transaction Management', () => {
    beforeEach(async () => {
      service = await DatabaseService.getInstance();
    });

    it('should begin transactions', async () => {
      await service.beginTransaction();
      expect(mockDatabase.exec).toHaveBeenCalledWith('BEGIN TRANSACTION');
    });

    it('should commit transactions', async () => {
      await service.commitTransaction();
      expect(mockDatabase.exec).toHaveBeenCalledWith('COMMIT');
    });

    it('should rollback transactions', async () => {
      await service.rollbackTransaction();
      expect(mockDatabase.exec).toHaveBeenCalledWith('ROLLBACK');
    });
  });

  describe('Schema Operations', () => {
    beforeEach(async () => {
      service = await DatabaseService.getInstance();
    });

    it('should get table info', async () => {
      const result = await service.getTableInfo('test_table');
      expect(result).toEqual([{ id: 1, name: 'test' }]);
    });

    it('should get table names', async () => {
      // Mock dbAll to return the expected database response format
      jest.spyOn(service, 'dbAll').mockResolvedValueOnce([{ name: 'contacts' }, { name: 'users' }]);
      
      const result = await service.getTableNames();
      expect(result).toEqual(['contacts', 'users']);
    });
  });

  describe('CRUD Operations', () => {
    beforeEach(async () => {
      service = await DatabaseService.getInstance();
    });

    it('should insert records', async () => {
      const result = await service.insert('test_table', { name: 'test', value: 123 });
      expect(typeof result).toBe('string'); // Should return a string ID
      expect(mockDatabase.prepare).toHaveBeenCalled();
    });

    it('should update records', async () => {
      const result = await service.update('test_table', 'test-id', { name: 'updated' });
      expect(result).toBe(true);
      expect(mockDatabase.prepare).toHaveBeenCalled();
    });

    it('should delete records', async () => {
      const result = await service.delete('test_table', 'test-id');
      expect(result).toBe(true);
      expect(mockDatabase.prepare).toHaveBeenCalled();
    });

    it('should get records by ID', async () => {
      const result = await service.getById('test_table', 'test-id');
      expect(result).toEqual({ id: 1, name: 'test' });
    });

    it('should get all records', async () => {
      const result = await service.getAll('test_table', { active: true });
      expect(result).toEqual([{ id: 1, name: 'test' }]);
    });
  });

  describe('Maintenance Operations', () => {
    beforeEach(async () => {
      service = await DatabaseService.getInstance();
    });

    it('should vacuum database', async () => {
      await service.vacuum();
      expect(mockDatabase.exec).toHaveBeenCalledWith('VACUUM');
    });

    it('should backup database', async () => {
      await service.backup('/tmp/backup.db');
      expect(mockDatabase.backup).toHaveBeenCalledWith('/tmp/backup.db');
    });
  });

  describe('Error Handling', () => {
    it('should handle database errors gracefully', async () => {
      service = await DatabaseService.getInstance();
      
      // Mock an error
      jest.spyOn(mockStatement, 'run').mockImplementationOnce(() => {
        throw new Error('Database error');
      });

      await expect(service.dbRun('INVALID SQL')).rejects.toThrow('Database error');
      expect(service.getLastError()).toBeTruthy();
    });

    it('should ensure connection before operations', async () => {
      service = await DatabaseService.getInstance();
      service.close();
      
      await expect(service.dbRun('SELECT 1')).rejects.toThrow('Database not connected');
    });
  });

  describe('Utility Methods', () => {
    beforeEach(async () => {
      service = await DatabaseService.getInstance();
    });

    it('should clear last error', () => {
      // Set an error first by triggering a failure
      expect(() => service.clearLastError()).not.toThrow();
    });

    it('should provide raw database access', () => {
      const rawDb = service.getRawDatabase();
      expect(rawDb).toBe(mockDatabase);
    });

    it('should shutdown gracefully', async () => {
      await service.shutdown();
      expect(mockDatabase.close).toHaveBeenCalled();
    });
  });
});
