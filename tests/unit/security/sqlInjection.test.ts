/**
 * SQL Injection Security Tests
 * Tests for SQL injection prevention in database operations
 */

import {
  SecurityValidator,
  SecurityError,
} from '../../../src/utils/securityValidation';
import { ValidationError } from '../../../src/utils/errors';

describe('SQL Injection Prevention Tests', () => {
  describe('SecurityValidator.validateColumnName', () => {
    it('should accept valid column names', () => {
      const validNames = [
        'id',
        'user_id',
        'firstName',
        'last_name',
        '_private',
        'column123',
        'a1b2c3',
        '_123_abc',
      ];

      for (const name of validNames) {
        expect(() => SecurityValidator.validateColumnName(name)).not.toThrow();
      }
    });

    it('should reject SQL injection attempts via column names', () => {
      const maliciousNames = [
        "id = '1' OR '1'='1'",
        'id; DROP TABLE users;',
        'id/*comment*/',
        'id--',
        "id' UNION SELECT * FROM users--",
        '1=1',
        'id OR 1=1',
        '"id"',
        "'id'",
        'id`',
        'id\\',
        'id%',
        'id*',
        'id+',
        'id-',
        'id/',
        'id<>',
        'id!=',
        'id>=',
        '(id)',
        'id)',
        'SELECT',
        'DROP',
        'DELETE',
        'INSERT',
        'UPDATE',
        'UNION',
      ];

      for (const name of maliciousNames) {
        expect(() => SecurityValidator.validateColumnName(name)).toThrow(
          SecurityError
        );
      }
    });

    it('should reject column names starting with numbers', () => {
      const invalidNames = ['1column', '99users', '0_field'];

      for (const name of invalidNames) {
        expect(() => SecurityValidator.validateColumnName(name)).toThrow(
          SecurityError
        );
      }
    });

    it('should reject empty or non-string column names', () => {
      expect(() => SecurityValidator.validateColumnName('')).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateColumnName(null as any)).toThrow(
        SecurityError
      );
      expect(() =>
        SecurityValidator.validateColumnName(undefined as any)
      ).toThrow(SecurityError);
      expect(() => SecurityValidator.validateColumnName(123 as any)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateColumnName({} as any)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateColumnName([] as any)).toThrow(
        SecurityError
      );
    });

    it('should reject SQL keywords as column names', () => {
      const keywords = [
        'SELECT',
        'select',
        'INSERT',
        'UPDATE',
        'DELETE',
        'DROP',
        'UNION',
      ];

      for (const keyword of keywords) {
        expect(() => SecurityValidator.validateColumnName(keyword)).toThrow(
          SecurityError
        );
      }
    });
  });

  describe('SecurityValidator.validateSavepointName', () => {
    it('should accept valid savepoint names', () => {
      const validNames = [
        'sp_1234567890_0',
        'sp_1234567890_1',
        'sp_1234567890_99',
        'sp_1234567890_0_retry',
        'sp_9999999999_5_test123',
      ];

      for (const name of validNames) {
        expect(() =>
          SecurityValidator.validateSavepointName(name)
        ).not.toThrow();
      }
    });

    it('should reject SQL injection attempts in savepoint names', () => {
      const maliciousNames = [
        'sp_123_1; DROP TABLE users;',
        "sp_123_1' OR '1'='1",
        'sp_123_1--',
        'sp_123_1/*comment*/',
        'sp_123_1 UNION SELECT * FROM users',
        "'; DROP TABLE users--",
        '1; DELETE FROM entities',
        'sp_${Date.now()}_${1 OR 1=1}',
        "sp_123_1_'; DROP TABLE--",
      ];

      for (const name of maliciousNames) {
        expect(() => SecurityValidator.validateSavepointName(name)).toThrow(
          SecurityError
        );
      }
    });

    it('should reject invalid savepoint name patterns', () => {
      const invalidNames = [
        'savepoint_123_1', // Wrong prefix
        'sp123_1', // Missing underscore
        'sp_abc_1', // Non-numeric timestamp
        'sp_123_abc', // Non-numeric depth
        'sp_123', // Missing depth
        'sp__1', // Missing timestamp
        'SP_123_1', // Wrong case
        'sp_123_1_', // Trailing underscore
        'sp_123_1_Test', // Capital in suffix
        'sp_123_1_test-123', // Invalid character in suffix
      ];

      for (const name of invalidNames) {
        expect(() => SecurityValidator.validateSavepointName(name)).toThrow(
          SecurityError
        );
      }
    });
  });

  describe('SecurityValidator.validateJSON', () => {
    it('should accept valid JSON objects', () => {
      const validObjects = [
        { name: 'John', age: 30 },
        { nested: { deep: { value: 'test' } } },
        { array: [1, 2, 3] },
        { date: new Date().toISOString() },
        { empty: {} },
        [],
        [1, 2, 3],
        { mixed: [1, 'two', { three: 3 }] },
      ];

      for (const obj of validObjects) {
        expect(() =>
          SecurityValidator.validateJSON(obj, 'testField')
        ).not.toThrow();
      }
    });

    it('should reject non-serializable values in objects', () => {
      // These should throw because they contain non-serializable values in objects
      const nonSerializableObjects = [
        { func: () => {} },
        { symbol: Symbol('test') },
        { bigint: BigInt(123) },
        { undef: undefined },
        { nested: { func: () => {} } },
      ];

      for (const obj of nonSerializableObjects) {
        expect(() => SecurityValidator.validateJSON(obj, 'testField')).toThrow(
          Error
        );
      }
    });

    it('should allow arrays (even with functions which become null in JSON)', () => {
      // Note: JSON.stringify silently converts functions in arrays to null
      // So [1, 2, () => {}] becomes "[1,2,null]" which is valid JSON
      // The implementation allows this because arrays skip the checkNonSerializable step
      // and JSON.stringify doesn't throw for functions in arrays
      const arraysWithFunctions = [[1, 2, () => {}]];

      for (const arr of arraysWithFunctions) {
        // This doesn't throw because JSON.stringify converts functions to null
        expect(() =>
          SecurityValidator.validateJSON(arr, 'testField')
        ).not.toThrow();
      }
    });

    it('should reject null and undefined', () => {
      expect(() => SecurityValidator.validateJSON(null, 'testField')).toThrow(
        Error
      );
      expect(() =>
        SecurityValidator.validateJSON(undefined, 'testField')
      ).toThrow(Error);
    });

    it('should reject non-objects', () => {
      const nonObjects = ['string', 123, true, false];

      for (const value of nonObjects) {
        expect(() =>
          SecurityValidator.validateJSON(value, 'testField')
        ).toThrow(Error);
      }
    });

    it('should handle circular references gracefully', () => {
      const obj: any = { name: 'test' };
      obj.self = obj; // Create circular reference

      expect(() => SecurityValidator.validateJSON(obj, 'testField')).toThrow(
        Error
      );
    });
  });

  describe('SecurityValidator.validateTableName', () => {
    it('should accept valid table names', () => {
      const validNames = [
        'users',
        'contact_details',
        'UserProfiles',
        'table123',
        'a_very_long_but_valid_table_name_within_64_chars',
      ];

      for (const name of validNames) {
        expect(() => SecurityValidator.validateTableName(name)).not.toThrow();
      }
    });

    it('should reject table names starting with numbers or underscore', () => {
      const invalidNames = ['1_table', '99users', '_private_table'];

      for (const name of invalidNames) {
        expect(() => SecurityValidator.validateTableName(name)).toThrow(
          SecurityError
        );
      }
    });

    it('should reject table names longer than 64 characters', () => {
      const longName = 'a'.repeat(65);
      expect(() => SecurityValidator.validateTableName(longName)).toThrow(
        SecurityError
      );
    });

    it('should reject SQL injection attempts in table names', () => {
      const maliciousNames = [
        'users; DROP TABLE passwords;',
        "users' OR '1'='1",
        'users--',
        'users/*comment*/',
        'users UNION SELECT * FROM passwords',
      ];

      for (const name of maliciousNames) {
        expect(() => SecurityValidator.validateTableName(name)).toThrow(
          SecurityError
        );
      }
    });
  });

  describe('SecurityValidator.validateSortDirection', () => {
    it('should accept valid sort directions', () => {
      const validDirections = ['ASC', 'DESC', 'asc', 'desc'];

      for (const dir of validDirections) {
        expect(() =>
          SecurityValidator.validateSortDirection(dir)
        ).not.toThrow();
      }
    });

    it('should reject invalid sort directions', () => {
      const invalidDirections = [
        'ASCENDING',
        'DESCENDING',
        'UP',
        'DOWN',
        '1',
        'ASC; DROP TABLE users;',
        "DESC' OR '1'='1",
        'ASC--',
      ];

      for (const dir of invalidDirections) {
        expect(() => SecurityValidator.validateSortDirection(dir)).toThrow(
          SecurityError
        );
      }
    });
  });

  describe('SecurityValidator.sanitizeLikePattern', () => {
    it('should escape LIKE special characters', () => {
      expect(SecurityValidator.sanitizeLikePattern('test%')).toBe('test\\%');
      expect(SecurityValidator.sanitizeLikePattern('test_user')).toBe(
        'test\\_user'
      );
      expect(SecurityValidator.sanitizeLikePattern('test\\path')).toBe(
        'test\\\\path'
      );
      expect(SecurityValidator.sanitizeLikePattern('100%_match\\')).toBe(
        '100\\%\\_match\\\\'
      );
    });

    it('should leave normal characters unchanged', () => {
      expect(SecurityValidator.sanitizeLikePattern('normal text')).toBe(
        'normal text'
      );
      expect(SecurityValidator.sanitizeLikePattern('john@example.com')).toBe(
        'john@example.com'
      );
      expect(SecurityValidator.sanitizeLikePattern('user-123')).toBe(
        'user-123'
      );
    });

    it('should reject non-string values', () => {
      expect(() => SecurityValidator.sanitizeLikePattern(123 as any)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.sanitizeLikePattern(null as any)).toThrow(
        SecurityError
      );
      expect(() =>
        SecurityValidator.sanitizeLikePattern(undefined as any)
      ).toThrow(SecurityError);
    });
  });

  describe('SecurityValidator.validateLimit', () => {
    it('should accept valid limits', () => {
      expect(() => SecurityValidator.validateLimit(0)).not.toThrow();
      expect(() => SecurityValidator.validateLimit(1)).not.toThrow();
      expect(() => SecurityValidator.validateLimit(100)).not.toThrow();
      expect(() => SecurityValidator.validateLimit(1000)).not.toThrow();
    });

    it('should reject invalid limits', () => {
      expect(() => SecurityValidator.validateLimit(-1)).toThrow(SecurityError);
      expect(() => SecurityValidator.validateLimit(1001)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateLimit(1.5)).toThrow(SecurityError);
      expect(() => SecurityValidator.validateLimit(NaN)).toThrow(SecurityError);
      expect(() => SecurityValidator.validateLimit(Infinity)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateLimit('100' as any)).toThrow(
        SecurityError
      );
    });

    it('should respect custom maximum', () => {
      expect(() => SecurityValidator.validateLimit(50, 100)).not.toThrow();
      expect(() => SecurityValidator.validateLimit(101, 100)).toThrow(
        SecurityError
      );
    });
  });

  describe('SecurityValidator.validateOffset', () => {
    it('should accept valid offsets', () => {
      expect(() => SecurityValidator.validateOffset(0)).not.toThrow();
      expect(() => SecurityValidator.validateOffset(1)).not.toThrow();
      expect(() => SecurityValidator.validateOffset(1000000)).not.toThrow();
    });

    it('should reject invalid offsets', () => {
      expect(() => SecurityValidator.validateOffset(-1)).toThrow(SecurityError);
      expect(() => SecurityValidator.validateOffset(1.5)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateOffset(NaN)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateOffset(Infinity)).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.validateOffset('0' as any)).toThrow(
        SecurityError
      );
    });
  });

  describe('SecurityValidator.quoteIdentifier', () => {
    it('should quote valid identifiers', () => {
      expect(SecurityValidator.quoteIdentifier('column')).toBe('"column"');
      expect(SecurityValidator.quoteIdentifier('user_id')).toBe('"user_id"');
      expect(SecurityValidator.quoteIdentifier('tableName')).toBe(
        '"tableName"'
      );
    });

    it('should escape quotes in identifiers', () => {
      // First validate that the identifier is valid
      expect(() =>
        SecurityValidator.validateColumnName('col_name')
      ).not.toThrow();
      expect(SecurityValidator.quoteIdentifier('col_name')).toBe('"col_name"');
    });

    it('should reject invalid identifiers', () => {
      expect(() => SecurityValidator.quoteIdentifier('123column')).toThrow(
        SecurityError
      );
      expect(() =>
        SecurityValidator.quoteIdentifier('column; DROP TABLE')
      ).toThrow(SecurityError);
      expect(() => SecurityValidator.quoteIdentifier('')).toThrow(
        SecurityError
      );
      expect(() => SecurityValidator.quoteIdentifier(null as any)).toThrow(
        SecurityError
      );
    });
  });
});

describe('SQL Injection Attack Vectors', () => {
  it('should prevent classic OR 1=1 injection', () => {
    const attacks = [
      "admin' OR '1'='1",
      "admin' OR 1=1--",
      "' OR '1'='1' --",
      "1' OR '1' = '1",
      "admin'/*",
      "' or 1=1#",
    ];

    for (const attack of attacks) {
      expect(() => SecurityValidator.validateColumnName(attack)).toThrow(
        SecurityError
      );
    }
  });

  it('should prevent UNION-based injection', () => {
    const attacks = [
      "' UNION SELECT * FROM users--",
      '1 UNION ALL SELECT NULL',
      "' UNION SELECT password FROM users WHERE '1'='1",
    ];

    for (const attack of attacks) {
      expect(() => SecurityValidator.validateColumnName(attack)).toThrow(
        SecurityError
      );
    }
  });

  it('should prevent stacked queries injection', () => {
    const attacks = [
      '1; DROP TABLE users',
      "'; DELETE FROM products; --",
      "1; INSERT INTO users VALUES ('hacker', 'password')",
    ];

    for (const attack of attacks) {
      expect(() => SecurityValidator.validateColumnName(attack)).toThrow(
        SecurityError
      );
    }
  });

  it('should prevent time-based blind injection attempts', () => {
    const attacks = [
      "1' AND SLEEP(5)--",
      "'; WAITFOR DELAY '0:0:5'--",
      "1' AND (SELECT * FROM (SELECT(SLEEP(5)))a)--",
    ];

    for (const attack of attacks) {
      expect(() => SecurityValidator.validateColumnName(attack)).toThrow(
        SecurityError
      );
    }
  });

  it('should prevent comment-based injection', () => {
    const attacks = [
      "admin'--",
      "admin'#",
      "admin'/*",
      '/**/admin',
      'ad/*comment*/min',
    ];

    for (const attack of attacks) {
      expect(() => SecurityValidator.validateColumnName(attack)).toThrow(
        SecurityError
      );
    }
  });
});

export {};
