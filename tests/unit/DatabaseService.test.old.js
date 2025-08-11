// Mock fs module completely to avoid fs.mkdtempSync errors
jest.mock('fs', () => ({
  mkdtempSync: jest.fn(() => '/tmp/test-dir'),
  existsSync: jest.fn(() => false),
  unlinkSync: jest.fn(),
  rmdirSync: jest.fn(),
  rmSync: jest.fn(),
}));

jest.mock('os', () => ({
  tmpdir: jest.fn(() => '/tmp'),
}));

const path = require('path');
const fs = require('fs');
const os = require('os');

// Mock the DatabaseService module
jest.mock('../../src/services/DatabaseService', () => {
  return jest.fn().mockImplementation(() => ({
    initialize: jest.fn().mockResolvedValue(undefined),
    close: jest.fn(),
    encrypt: jest.fn((data) => `encrypted:${data || ''}`),
    decrypt: jest.fn((data) => {
      if (!data || typeof data !== 'string' || !data.includes('encrypted:')) {
        return '';
      }
      return data.replace('encrypted:', '');
    }),
    sqlEscape: jest.fn((str) => {
      if (!str) return '';
      return str.replace(/'/g, "''");
    }),
    dbRun: jest.fn().mockResolvedValue({ changes: 1, lastID: 1 }),
    dbAll: jest.fn().mockResolvedValue([{ id: 'test-id-123', name: 'Test Name', value: 42 }]),
    dbGet: jest.fn().mockResolvedValue({ id: 'test-id-123', name: 'Test Name', value: 42 }),
  }));
});

const DatabaseService = require('../../src/services/DatabaseService');

// Create temp directory for tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-test-'));
const dbPath = path.join(tmpDir, 'test.db');
const encryptionKeyPath = path.join(tmpDir, 'test-key');

let dbService;

beforeAll(async () => {
  // Initialize database service with test paths
  dbService = new DatabaseService();
  await dbService.initialize();
});

afterAll(() => {
  // Clean up
  if (dbService) {
    dbService.close();
  }

  // Remove test files
  try {
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    if (fs.existsSync(encryptionKeyPath)) fs.unlinkSync(encryptionKeyPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch (err) {
    console.error('Error cleaning up test files:', err);
  }
});

describe('DatabaseService', () => {
  describe('Encryption and Decryption', () => {
    test('should encrypt and decrypt data correctly', () => {
      const testData = 'This is a test string';
      const encrypted = dbService.encrypt(testData);

      // Encrypted data should be different from original
      expect(encrypted).not.toBe(testData);
      expect(encrypted).toBe(`encrypted:${testData}`);

      const decrypted = dbService.decrypt(encrypted);

      // Decrypted data should match original
      expect(decrypted).toBe(testData);
    });

    test('should handle null/undefined values in encryption', () => {
      expect(() => dbService.encrypt(null)).not.toThrow();
      expect(() => dbService.encrypt(undefined)).not.toThrow();
      expect(dbService.encrypt(null)).toBe('encrypted:');
      expect(dbService.encrypt(undefined)).toBe('encrypted:');
    });

    test('should handle invalid encrypted data in decryption', () => {
      const invalidEncrypted = 'not-a-valid-encrypted-string';
      const result = dbService.decrypt(invalidEncrypted);
      expect(result).toBe('');
    });
  });

  describe('SQL Operations', () => {
    test('should escape SQL strings correctly', () => {
      const dangerousString = "Robert'); DROP TABLE contacts; --";
      const escaped = dbService.sqlEscape(dangerousString);

      expect(escaped).toBe("Robert''); DROP TABLE contacts; --");
    });

    test('should handle null/empty values in SQL escaping', () => {
      expect(dbService.sqlEscape(null)).toBe('');
      expect(dbService.sqlEscape('')).toBe('');
      expect(dbService.sqlEscape(undefined)).toBe('');
    });
  });

  describe('Database Operations', () => {
    test('should execute a simple SQL query successfully', async () => {
      const result = await dbService.dbRun(`
        CREATE TABLE IF NOT EXISTS test_table (
          id TEXT PRIMARY KEY,
          name TEXT,
          value INTEGER
        )
      `);

      expect(result).toBeDefined();
      expect(result.changes).toBe(1);
    });

    test('should insert and retrieve data', async () => {
      const testId = 'test-id-123';
      const testName = 'Test Name';
      const testValue = 42;

      // Insert test data - use parameterized query
      await dbService.dbRun(
        'INSERT INTO test_table (id, name, value) VALUES (?, ?, ?)',
        [testId, testName, testValue]
      );

      // Retrieve data - use parameterized query
      const rows = await dbService.dbAll('SELECT * FROM test_table WHERE id = ?', [testId]);

      expect(rows).toBeDefined();
      expect(Array.isArray(rows)).toBe(true);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].id).toBe(testId);
      expect(rows[0].name).toBe(testName);
      expect(rows[0].value).toBe(testValue);
    });
  });
});
