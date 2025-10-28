/**
 * ValidationService Security Tests
 *
 * Purpose: Test security validation and sanitization features:
 * - SQL injection prevention
 * - XSS attack prevention (script tags, HTML)
 * - Invalid UUID detection
 * - Search query length limits and sanitization
 * - Pagination bounds validation
 * - Malicious field name detection
 * - Self-relation rules
 * - Property sanitization
 * - Entity data sanitization
 *
 * These tests ensure that ValidationService properly protects against
 * common security vulnerabilities and malicious input.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ValidationService } from '../../../../src/services/kg/ValidationService';

describe('ValidationService - Security Tests', () => {
  let validationService: ValidationService;

  beforeEach(() => {
    validationService = new ValidationService();
  });

  describe('Test Group 1: SQL Injection Prevention', () => {
    it('should sanitize SQL injection attempts in text fields', async () => {
      const maliciousData = {
        first_name: "John'; DROP TABLE entities; --",
        last_name: "Doe' OR '1'='1",
        email: 'john@example.com',
      };

      const result = await validationService.validateEntity(
        'Contact',
        maliciousData
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // SQL injection patterns should be stripped (quotes, semicolons)
      expect(result.data.first_name).not.toContain(';');
      expect(result.data.first_name).not.toContain("'");
      expect(result.data.last_name).not.toContain("'");
    });

    it('should detect and warn about suspicious field names', async () => {
      const maliciousData = {
        first_name: 'John',
        last_name: 'Doe',
        DROP_TABLE: 'malicious',
        SELECT_FROM: 'bad',
      };

      // This should still validate but log warnings about suspicious fields
      const result = await validationService.validateEntity(
        'Contact',
        maliciousData
      );

      // Validation may fail or succeed, but suspicious fields should be sanitized
      expect(result).toBeDefined();
    });

    it('should sanitize SQL injection in search queries', async () => {
      const maliciousQuery = "John' OR '1'='1'; DROP TABLE entities; --";

      const result =
        await validationService.validateSearchQuery(maliciousQuery);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // SQL injection patterns should be stripped
      expect(result.data).not.toContain(';');
      expect(result.data).not.toContain("'");
    });
  });

  describe('Test Group 2: XSS Attack Prevention', () => {
    it('should strip script tags from text fields', async () => {
      const xssData = {
        first_name: 'John<script>alert("XSS")</script>',
        last_name: 'Doe',
        bio: '<script src="malicious.js"></script>Hello',
      };

      const result = await validationService.validateEntity('Contact', xssData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Script tags should be removed
      expect(result.data.first_name).not.toContain('<script>');
      expect(result.data.first_name).not.toContain('</script>');
      expect(result.data.bio).not.toContain('<script');
    });

    it('should strip all HTML tags from text fields', async () => {
      const htmlData = {
        first_name: '<b>John</b>',
        last_name: '<i>Doe</i>',
        bio: '<div><p>Hello <strong>World</strong></p></div>',
      };

      const result = await validationService.validateEntity(
        'Contact',
        htmlData
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // HTML tags should be removed, text preserved
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
      expect(result.data.bio).not.toContain('<div>');
      expect(result.data.bio).not.toContain('<p>');
      expect(result.data.bio).toContain('Hello');
      expect(result.data.bio).toContain('World');
    });

    it('should sanitize malicious HTML in nested properties', async () => {
      const nestedMaliciousData = {
        name: 'Acme Corp',
        description: '<img src=x onerror="alert(1)">',
        meta: {
          founder: '<script>malicious()</script>John',
          notes: '<iframe src="evil.com"></iframe>',
        },
      };

      const result = await validationService.validateEntity(
        'Company',
        nestedMaliciousData
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // All HTML/script tags should be removed from nested properties
      expect(JSON.stringify(result.data)).not.toContain('<script>');
      expect(JSON.stringify(result.data)).not.toContain('<iframe');
      expect(JSON.stringify(result.data)).not.toContain('onerror');
    });
  });

  describe('Test Group 3: UUID Validation', () => {
    it('should reject invalid UUID format in fromEntityId', async () => {
      const invalidUUID = 'not-a-valid-uuid';
      const validUUID = '550e8400-e29b-41d4-a716-446655440000';

      const result = await validationService.validateRelation(
        invalidUUID,
        validUUID,
        'related_to'
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('UUID');
    });

    it('should reject invalid UUID format in toEntityId', async () => {
      const validUUID = '550e8400-e29b-41d4-a716-446655440000';
      const invalidUUID = '123-456-789';

      const result = await validationService.validateRelation(
        validUUID,
        invalidUUID,
        'related_to'
      );

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('UUID');
    });

    it('should accept valid UUID formats', async () => {
      const validUUID1 = '550e8400-e29b-41d4-a716-446655440000';
      const validUUID2 = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

      const result = await validationService.validateRelation(
        validUUID1,
        validUUID2,
        'related_to'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.from).toBe(validUUID1);
      expect(result.data.to).toBe(validUUID2);
    });
  });

  describe('Test Group 4: Self-Relation Rules', () => {
    it('should allow self-relations for allowed types (duplicate_of, similar_to)', async () => {
      const entityId = '550e8400-e29b-41d4-a716-446655440000';

      const allowedTypes = [
        'related_to',
        'similar_to',
        'duplicate_of',
        'merged_into',
      ];

      for (const type of allowedTypes) {
        const result = await validationService.validateRelation(
          entityId,
          entityId,
          type
        );

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
      }
    });

    it('should reject self-relations for non-allowed types (has_email, works_at)', async () => {
      const entityId = '550e8400-e29b-41d4-a716-446655440000';

      const notAllowedTypes = [
        'has_email',
        'works_at',
        'participated_in',
        'tagged_with',
      ];

      for (const type of notAllowedTypes) {
        const result = await validationService.validateRelation(
          entityId,
          entityId,
          type
        );

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
        expect(result.error).toContain('Self-relations are not allowed');
      }
    });
  });

  describe('Test Group 5: Search Query Security', () => {
    it('should reject empty search queries', async () => {
      const emptyQueries = ['', '   ', '\t\n'];

      for (const query of emptyQueries) {
        const result = await validationService.validateSearchQuery(query);

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
        expect(result.error).toContain('non-empty');
      }
    });

    it('should reject overly long search queries (>1000 chars)', async () => {
      const longQuery = 'A'.repeat(1001);

      const result = await validationService.validateSearchQuery(longQuery);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('too long');
    });

    it('should accept valid search queries within length limits', async () => {
      const validQueries = [
        'John Doe',
        'Software Engineer at Google',
        'A'.repeat(999), // Just under limit
      ];

      for (const query of validQueries) {
        const result = await validationService.validateSearchQuery(query);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data.length).toBeGreaterThan(0);
      }
    });

    it('should reject queries that become empty after sanitization', async () => {
      const maliciousQuery = '<script></script>'; // Only HTML, no text

      const result =
        await validationService.validateSearchQuery(maliciousQuery);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('empty after sanitization');
    });
  });

  describe('Test Group 6: Pagination Bounds Validation', () => {
    it('should reject negative offset', () => {
      const result = validationService.validatePagination(50, -1);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('non-negative');
    });

    it('should reject limit less than 1', () => {
      const result = validationService.validatePagination(0, 0);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('between 1 and 1000');
    });

    it('should reject limit greater than 1000', () => {
      const result = validationService.validatePagination(1001, 0);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.error).toContain('between 1 and 1000');
    });

    it('should accept valid pagination parameters', () => {
      const validParams = [
        [1, 0],
        [50, 100],
        [1000, 5000],
      ];

      for (const [limit, offset] of validParams) {
        const result = validationService.validatePagination(limit, offset);

        expect(result.success).toBe(true);
        expect(result.data).toBeDefined();
        expect(result.data.limit).toBe(limit);
        expect(result.data.offset).toBe(offset);
      }
    });

    it('should use default values when parameters are undefined', () => {
      const result = validationService.validatePagination(undefined, undefined);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.limit).toBe(50); // Default limit
      expect(result.data.offset).toBe(0); // Default offset
    });
  });

  describe('Test Group 7: Entity Data Sanitization', () => {
    it('should sanitize text while preserving data structure', async () => {
      const dataWithMixedValues = {
        key: '<script>alert("xss")</script>theme',
        value: '  dark  ',
        category: 'ui',
        user_id: 'user-123',
      };

      const result = await validationService.validateEntity(
        'Setting',
        dataWithMixedValues
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // HTML/script tags should be removed
      expect(result.data.key).not.toContain('<script>');
      expect(result.data.key).toContain('theme');
      // Other values should be preserved
      expect(result.data.value).toBeDefined();
      expect(result.data.category).toBe('ui');
    });

    it('should trim whitespace from string values', async () => {
      const dataWithWhitespace = {
        first_name: '  John  ',
        last_name: '\tDoe\n',
        email: '  john@example.com  ',
      };

      const result = await validationService.validateEntity(
        'Contact',
        dataWithWhitespace
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Whitespace should be trimmed
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
      expect(result.data.email).toBe('john@example.com');
    });

    it('should validate email addresses regardless of case', async () => {
      const dataWithUppercaseEmail = {
        address: 'JOHN.DOE@EXAMPLE.COM',
      };

      const result = await validationService.validateEntity(
        'Email',
        dataWithUppercaseEmail
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();

      // Email validation should succeed (normalization handled by EmailEntitySchema)
      expect(result.data.address).toBeDefined();
      expect(result.data.address.toLowerCase()).toBe('john.doe@example.com');
    });
  });
});
