// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  validateURL,
  validateUrl,
} from '../../../../src/utils/validation/urlValidation';

describe('validateURL', () => {
  it('returns valid for empty string (URL is optional)', () => {
    const result = validateURL('');
    expect(result.isValid).toBe(true);
  });

  it('returns valid for https URL', () => {
    const result = validateURL('https://example.com');
    expect(result.isValid).toBe(true);
  });

  it('returns valid for http URL', () => {
    const result = validateURL('http://example.com');
    expect(result.isValid).toBe(true);
  });

  it('returns invalid for javascript: protocol', () => {
    const result = validateURL('javascript:void(0)');
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('returns invalid for ftp: protocol', () => {
    const result = validateURL('ftp://example.com');
    expect(result.isValid).toBe(false);
  });

  it('warns for localhost', () => {
    const result = validateURL('http://localhost');
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toMatch(/local/i);
  });

  it('warns for 127.0.0.1', () => {
    const result = validateURL('http://127.0.0.1');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('warns for 192.168.x.x', () => {
    const result = validateURL('http://192.168.1.1');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('returns invalid for malformed string', () => {
    const result = validateURL('not-a-url');
    expect(result.isValid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('uses custom fieldName in error messages', () => {
    const result = validateURL('not-a-url', 'LinkedIn URL');
    expect(result.errors[0]).toContain('LinkedIn URL');
  });

  it('returns sanitizedValue as trimmed URL', () => {
    const result = validateURL('  https://example.com  ');
    expect(result.sanitizedValue).toBe('https://example.com');
  });
});

describe('validateUrl', () => {
  it('returns invalid for empty string (this variant requires a value)', () => {
    const result = validateUrl('');
    expect(result.isValid).toBe(false);
  });

  it('returns valid for https URL', () => {
    const result = validateUrl('https://example.com');
    expect(result.isValid).toBe(true);
  });

  it('returns valid for http URL', () => {
    const result = validateUrl('http://example.com');
    expect(result.isValid).toBe(true);
  });

  it('returns invalid for javascript: protocol', () => {
    const result = validateUrl('javascript:void(0)');
    expect(result.isValid).toBe(false);
  });

  it('returns invalid for data: protocol', () => {
    const result = validateUrl('data:text/html,content');
    expect(result.isValid).toBe(false);
  });

  it('returns invalid for ftp: protocol', () => {
    const result = validateUrl('ftp://files.example.com');
    expect(result.isValid).toBe(false);
  });

  it('returns invalid for malformed string', () => {
    const result = validateUrl('this is not a url');
    expect(result.isValid).toBe(false);
  });

  it('returns sanitizedValue as trimmed URL on success', () => {
    const result = validateUrl('  https://example.com  ');
    expect(result.sanitizedValue).toBe('https://example.com');
  });
});
