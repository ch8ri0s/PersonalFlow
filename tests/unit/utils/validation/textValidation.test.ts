// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  formatToPascalCase,
  validateTextField,
  validateCSVField,
} from '../../../../src/utils/validation/textValidation';

describe('formatToPascalCase', () => {
  it('capitalizes a space-separated string', () => {
    expect(formatToPascalCase('hello world')).toBe('Hello World');
  });

  it('capitalizes a hyphen-separated string', () => {
    expect(formatToPascalCase('hello-world')).toBe('Hello World');
  });

  it('capitalizes an underscore-separated string', () => {
    expect(formatToPascalCase('hello_world')).toBe('Hello World');
  });

  it('handles already-cased strings', () => {
    expect(formatToPascalCase('JOHN DOE')).toBe('John Doe');
  });

  it('handles single word', () => {
    expect(formatToPascalCase('alice')).toBe('Alice');
  });

  it('returns empty string for empty input', () => {
    expect(formatToPascalCase('')).toBe('');
  });

  it('handles mixed separators', () => {
    const result = formatToPascalCase('foo-bar_baz');
    expect(result).toBe('Foo Bar Baz');
  });
});

describe('validateTextField', () => {
  it('returns invalid when required field is empty', () => {
    const result = validateTextField('', 'name', { required: true });
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('returns valid when optional field is empty', () => {
    const result = validateTextField('', 'name');
    expect(result.isValid).toBe(true);
  });

  it('returns invalid when value exceeds maxLength', () => {
    const longValue = 'x'.repeat(2000);
    const result = validateTextField(longValue, 'name', { maxLength: 1000 });
    expect(result.isValid).toBe(false);
    expect(
      result.errors.some(
        (e) =>
          e.toLowerCase().includes('exceed') ||
          e.toLowerCase().includes('maximum')
      )
    ).toBe(true);
  });

  it('returns invalid or sanitized when XSS content detected', () => {
    const result = validateTextField('<script>xss()</script>', 'name');
    // Either isValid is false or the sanitizedValue has the script removed
    const isSafeOutcome =
      result.isValid === false ||
      (result.sanitizedValue as string)?.includes('script') === false;
    expect(isSafeOutcome).toBe(true);
  });

  it('returns valid for safe short text', () => {
    const result = validateTextField('John Doe', 'name');
    expect(result.isValid).toBe(true);
  });

  it('includes fieldName in error messages', () => {
    const result = validateTextField('', 'firstName', { required: true });
    expect(result.errors[0]).toContain('firstName');
  });

  it('returns valid when value is within maxLength', () => {
    const result = validateTextField('hello', 'name', { maxLength: 100 });
    expect(result.isValid).toBe(true);
  });

  it('detects control characters as invalid', () => {
    const result = validateTextField('text\x01control', 'notes');
    expect(result.isValid).toBe(false);
  });
});

describe('validateCSVField', () => {
  it('returns valid for clean text', () => {
    const result = validateCSVField('John Doe', 'name');
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('returns invalid for formula starting with =', () => {
    const result = validateCSVField('=SUM(A1:B1)', 'formula');
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('returns invalid for formula starting with +', () => {
    const result = validateCSVField('+cmd', 'cmd');
    expect(result.isValid).toBe(false);
  });

  it('returns invalid for formula starting with -', () => {
    const result = validateCSVField('-attack', 'field');
    expect(result.isValid).toBe(false);
  });

  it('returns invalid for formula starting with @', () => {
    const result = validateCSVField('@SUM(A1)', 'field');
    expect(result.isValid).toBe(false);
  });

  it('prefixes dangerous value with quote in sanitizedValue', () => {
    const result = validateCSVField('=HYPERLINK("evil")', 'field');
    expect(result.sanitizedValue).toMatch(/^'/);
  });

  it('returns valid for empty string', () => {
    const result = validateCSVField('', 'field');
    expect(result.isValid).toBe(true);
  });

  it('returns valid for a normal email address', () => {
    const result = validateCSVField('user@example.com', 'email');
    // email contains @ but not at start — check it's not flagged for injection
    // The CSV_INJECTION_PATTERNS only flag @ at start (^[=@+-])
    // 'user@example.com' does NOT start with @ so it should be valid
    expect(result.isValid).toBe(true);
  });
});
