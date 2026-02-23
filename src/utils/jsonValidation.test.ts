// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  SafeJsonParser,
  parseProperties,
  parseCompanyProperties,
  parseEmbedding,
  JsonParseError,
  JsonValidationError,
  CommonSchemas,
} from './jsonValidation';

describe('SafeJsonParser', () => {
  describe('basic JSON parsing', () => {
    it('should parse valid JSON string', () => {
      const result = SafeJsonParser.parse('{"name": "test"}');
      expect(result).toEqual({ name: 'test' });
    });

    it('should return empty object for null input', () => {
      const result = SafeJsonParser.parse(null);
      expect(result).toEqual({});
    });

    it('should return default value when provided for invalid JSON', () => {
      const result = SafeJsonParser.parse('invalid json', undefined, {
        defaultValue: { default: true },
        logErrors: false,
      });
      expect(result).toEqual({ default: true });
    });

    it('should throw JsonParseError for invalid JSON without default', () => {
      expect(() => {
        SafeJsonParser.parse('invalid json', undefined, { logErrors: false });
      }).toThrow(JsonParseError);
    });
  });

  describe('schema validation', () => {
    it('should validate with schema successfully', () => {
      const result = SafeJsonParser.parse(
        '{"industry": "tech"}',
        CommonSchemas.companyProperties
      );
      expect(result).toEqual({ industry: 'tech' });
    });

    it('should use default value on validation failure', () => {
      const result = SafeJsonParser.parse(
        '{"invalid": "data"}',
        CommonSchemas.numberArray,
        { defaultValue: [1, 2, 3], logErrors: false }
      );
      expect(result).toEqual([1, 2, 3]);
    });
  });

  describe('security validation', () => {
    it('should detect potentially unsafe content', () => {
      expect(() => {
        SafeJsonParser.validateJsonSafety('{"__proto__": {"malicious": true}}');
      }).toThrow(JsonParseError);
    });

    it('should detect script tags', () => {
      expect(() => {
        SafeJsonParser.validateJsonSafety(
          '{"content": "<script>alert(1)</script>"}'
        );
      }).toThrow(JsonParseError);
    });

    it('should detect eval patterns', () => {
      expect(() => {
        SafeJsonParser.validateJsonSafety('{"code": "eval(malicious)"}');
      }).toThrow(JsonParseError);
    });
  });

  describe('convenience functions', () => {
    it('parseProperties should work with valid data', () => {
      const result = parseProperties('{"key": "value"}');
      expect(result).toEqual({ key: 'value' });
    });

    it('parseCompanyProperties should use company schema', () => {
      const result = parseCompanyProperties(
        '{"industry": "tech", "size": "large"}'
      );
      expect(result).toEqual({ industry: 'tech', size: 'large' });
    });

    it('parseEmbedding should parse number arrays', () => {
      const result = parseEmbedding('[1, 2, 3, 4]');
      expect(result).toEqual([1, 2, 3, 4]);
    });

    it('parseEmbedding should return empty array for invalid data', () => {
      const result = parseEmbedding('invalid', { logErrors: false });
      expect(result).toEqual([]);
    });
  });

  describe('length limits', () => {
    it('should reject strings that are too long', () => {
      const longString = 'a'.repeat(2000000); // 2MB
      expect(() => {
        SafeJsonParser.parse(`"${longString}"`, undefined, {
          maxLength: 1000,
          logErrors: false,
        });
      }).toThrow(JsonParseError);
    });
  });

  describe('error handling', () => {
    it('should create proper error messages', () => {
      try {
        SafeJsonParser.parse('invalid json', undefined, { logErrors: false });
      } catch (error) {
        expect(error).toBeInstanceOf(JsonParseError);
        expect((error as JsonParseError).message).toContain(
          'Failed to parse JSON'
        );
      }
    });

    it('should include context in error messages', () => {
      try {
        SafeJsonParser.parse('invalid json', undefined, {
          context: 'test context',
          logErrors: false,
        });
      } catch (error) {
        expect((error as JsonParseError).message).toContain('test context');
      }
    });
  });
});

describe('CommonSchemas', () => {
  it('should validate company properties', () => {
    const validData = {
      industry: 'technology',
      size: 'large',
      location: 'San Francisco',
    };
    const result = CommonSchemas.companyProperties.parse(validData);
    expect(result).toEqual(validData);
  });

  it('should validate employment properties', () => {
    const validData = {
      title: 'Software Engineer',
      start_date: '2023-01-01',
      is_current: true,
    };
    const result = CommonSchemas.employmentProperties.parse(validData);
    expect(result).toEqual(validData);
  });

  it('should validate number arrays', () => {
    const validData = [1.1, 2.2, 3.3];
    const result = CommonSchemas.numberArray.parse(validData);
    expect(result).toEqual(validData);
  });
});
