// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  detectXSSPatterns,
  preventCsvInjection,
  sanitizeInput,
  sanitizeFileName,
  validateSQLInput,
} from '../../../../src/utils/validation/sanitization';

describe('detectXSSPatterns', () => {
  it('returns empty array for a clean string', () => {
    expect(detectXSSPatterns('Hello, World!')).toEqual([]);
  });

  it('returns empty array for empty string', () => {
    expect(detectXSSPatterns('')).toEqual([]);
  });

  it('detects script tag', () => {
    const result = detectXSSPatterns('<script>xss()</script>');
    expect(result.length).toBeGreaterThan(0);
  });

  it('detects javascript: protocol', () => {
    const result = detectXSSPatterns('javascript:void(0)');
    expect(result.length).toBeGreaterThan(0);
  });

  it('detects onerror= event handler', () => {
    const result = detectXSSPatterns('<img onerror=bad()>');
    expect(result.length).toBeGreaterThan(0);
  });

  it('detects iframe tag', () => {
    const result = detectXSSPatterns('<iframe src="evil.com">');
    expect(result.length).toBeGreaterThan(0);
  });

  it('detects svg tag', () => {
    const result = detectXSSPatterns('<svg onload="evil()">');
    expect(result.length).toBeGreaterThan(0);
  });

  it('detects alert keyword', () => {
    const result = detectXSSPatterns('something alert here');
    expect(result).toContain('keyword:alert');
  });

  it('detects constructor keyword', () => {
    const result = detectXSSPatterns('constructor exploit');
    expect(result).toContain('keyword:constructor');
  });

  it('detects data: protocol pattern', () => {
    const result = detectXSSPatterns('data:text/html,<h1>hi</h1>');
    expect(result.length).toBeGreaterThan(0);
  });

  it('handles invalid URI encoding gracefully', () => {
    const result = detectXSSPatterns('%zz%invalid');
    expect(result).toContain('invalid-encoding');
  });
});

describe('preventCsvInjection', () => {
  it('allows clean strings', () => {
    const result = preventCsvInjection('John Doe');
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('allows empty values', () => {
    const result = preventCsvInjection('');
    expect(result.isValid).toBe(true);
  });

  it('flags strings starting with =', () => {
    const result = preventCsvInjection('=SUM(A1:B1)');
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('flags strings starting with +', () => {
    const result = preventCsvInjection('+cmd');
    expect(result.isValid).toBe(false);
  });

  it('flags strings starting with -', () => {
    const result = preventCsvInjection('-cmd|echo');
    expect(result.isValid).toBe(false);
  });

  it('flags strings starting with @', () => {
    const result = preventCsvInjection('@SUM(A1)');
    expect(result.isValid).toBe(false);
  });

  it('sanitizes injection when sanitize option is true', () => {
    const result = preventCsvInjection('=SUM(A1)', { sanitize: true });
    expect(result.isValid).toBe(false);
    expect(result.sanitizedValue).toBe("'=SUM(A1)");
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('does not modify clean strings when sanitize is true', () => {
    const result = preventCsvInjection('safe text', { sanitize: true });
    expect(result.isValid).toBe(true);
    expect(result.sanitizedValue).toBe('safe text');
  });
});

describe('sanitizeInput', () => {
  it('returns empty string for empty input', () => {
    expect(sanitizeInput('')).toBe('');
  });

  it('strips null bytes', () => {
    const input = 'hello\x00world';
    const result = sanitizeInput(input);
    expect(result).not.toContain('\x00');
    expect(result).toContain('hello');
    expect(result).toContain('world');
  });

  it('strips control characters', () => {
    const input = 'text\x01\x02\x1Fend';
    const result = sanitizeInput(input);
    expect(result).toBe('textend');
  });

  it('trims whitespace', () => {
    expect(sanitizeInput('  hello  ')).toBe('hello');
  });

  it('returns empty string for non-string input', () => {
    expect(sanitizeInput(null as any)).toBe('');
    expect(sanitizeInput(undefined as any)).toBe('');
  });

  it('preserves normal alphanumeric content', () => {
    expect(sanitizeInput('Hello World 123')).toBe('Hello World 123');
  });
});

describe('sanitizeFileName', () => {
  it('replaces forward slash with underscore', () => {
    expect(sanitizeFileName('path/to/file.txt')).not.toContain('/');
  });

  it('replaces backslash with underscore', () => {
    const result = sanitizeFileName('file\\name.txt');
    expect(result).not.toContain('\\');
  });

  it('replaces colon with underscore', () => {
    expect(sanitizeFileName('C:file.txt')).not.toContain(':');
  });

  it('replaces asterisk with underscore', () => {
    expect(sanitizeFileName('file*.txt')).not.toContain('*');
  });

  it('replaces question mark with underscore', () => {
    expect(sanitizeFileName('file?.txt')).not.toContain('?');
  });

  it('replaces double quote with underscore', () => {
    expect(sanitizeFileName('file"name.txt')).not.toContain('"');
  });

  it('replaces angle brackets with underscore', () => {
    const result = sanitizeFileName('file<name>.txt');
    expect(result).not.toContain('<');
    expect(result).not.toContain('>');
  });

  it('replaces pipe with underscore', () => {
    expect(sanitizeFileName('file|name.txt')).not.toContain('|');
  });

  it('truncates filename at 255 characters', () => {
    const longName = 'a'.repeat(300);
    expect(sanitizeFileName(longName).length).toBeLessThanOrEqual(255);
  });

  it('returns empty string for empty input (early return path)', () => {
    // Empty string triggers the early return `if (!fileName ...)` before the fallback
    expect(sanitizeFileName('')).toBe('');
  });

  it('preserves safe filenames', () => {
    const result = sanitizeFileName('contacts.csv');
    expect(result).toContain('contacts');
  });
});

describe('validateSQLInput', () => {
  it('returns true for a plain safe name', () => {
    expect(validateSQLInput('John Doe')).toBe(true);
  });

  it('returns true for a safe alphanumeric string', () => {
    expect(validateSQLInput('contactname123')).toBe(true);
  });

  it('returns false for DROP TABLE attack', () => {
    expect(validateSQLInput('DROP TABLE entities')).toBe(false);
  });

  it('returns false for injection with semicolon', () => {
    expect(validateSQLInput('admin;--')).toBe(false);
  });

  it('returns false for SELECT statement', () => {
    expect(validateSQLInput('SELECT star FROM users')).toBe(false);
  });

  it('returns false for INSERT statement', () => {
    expect(validateSQLInput('INSERT INTO users')).toBe(false);
  });

  it('returns false for comment pattern --', () => {
    expect(validateSQLInput('admin--')).toBe(false);
  });

  it('returns false for single quote', () => {
    expect(validateSQLInput("John's")).toBe(false);
  });

  it('returns false for empty input', () => {
    expect(validateSQLInput('')).toBe(false);
  });

  it('returns false for null input', () => {
    expect(validateSQLInput(null as any)).toBe(false);
  });
});
