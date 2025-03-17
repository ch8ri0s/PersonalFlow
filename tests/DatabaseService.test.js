const path = require('path');
const fs = require('fs');
const os = require('os');
const DatabaseService = require('../src/services/DatabaseService');

// Create temp directory for tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'personalflow-test-'));
const dbPath = path.join(tmpDir, 'test.db');
const encryptionKeyPath = path.join(tmpDir, 'test-key');

let dbService;

beforeAll(async () => {
  // Initialize database service with test paths
  dbService = new DatabaseService(dbPath, encryptionKeyPath);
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
      
      // Encrypted data should contain an IV separator
      expect(encrypted).toContain(':');
      
      const decrypted = dbService.decrypt(encrypted);
      
      // Decrypted data should match original
      expect(decrypted).toBe(testData);
    });
    
    test('should handle null/undefined values in encryption', () => {
      expect(() => dbService.encrypt(null)).not.toThrow();
      expect(() => dbService.encrypt(undefined)).not.toThrow();
    });
    
    test('should handle invalid encrypted data in decryption', () => {
      const invalidEncrypted = 'not-a-valid-encrypted-string';
      // Our implementation returns empty string instead of throwing
      const result = dbService.decrypt(invalidEncrypted);
      expect(result).toBe('');
    });
  });
  
  describe('SQL Operations', () => {
    test('should escape SQL strings correctly', () => {
      // Test SQL injection prevention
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
      // Simple test query
      const result = await dbService.dbRun(`
        CREATE TABLE IF NOT EXISTS test_table (
          id TEXT PRIMARY KEY,
          name TEXT,
          value INTEGER
        )
      `);
      
      expect(result).toBeDefined();
    });
    
    test('should insert and retrieve data', async () => {
      const testId = 'test-id-123';
      const testName = 'Test Name';
      const testValue = 42;
      
      // First, make sure the test table exists
      await dbService.dbRun(`
        CREATE TABLE IF NOT EXISTS test_table (
          id TEXT PRIMARY KEY,
          name TEXT,
          value INTEGER
        )
      `);
      
      // Insert test data using direct SQL
      await dbService.dbRun(`
        INSERT INTO test_table (id, name, value)
        VALUES ('${testId}', '${testName}', ${testValue})
      `);
      
      // Retrieve data using direct SQL without parameters
      const sql = `SELECT * FROM test_table WHERE id = '${testId}'`;
      const rows = await dbService.dbAll(sql);
      
      expect(rows).toBeDefined();
      expect(Array.isArray(rows)).toBe(true);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].id).toBe(testId);
      expect(rows[0].name).toBe(testName);
      expect(rows[0].value).toBe(testValue);
    });
  });
}); 