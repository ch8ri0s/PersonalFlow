// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  validateEmail,
  validatePhone,
  type ValidationResult,
} from '../../../../src/shared/validation/contactFields';

describe('shared/validation/contactFields', () => {
  describe('validateEmail', () => {
    describe('valid addresses', () => {
      it.each([
        ['user@example.com'],
        ['user+tag@gmail.com'],
        ['user@mail.company.co.uk'],
        ['123@123.com'],
        ['first.last@sub.domain.example.com'],
        ['hyphen-name@my-company.com'],
        ['  user@example.com  '], // surrounding whitespace is trimmed
      ])('accepts %s', (input) => {
        const result = validateEmail(input);
        expect(result).toEqual<ValidationResult>({ valid: true });
      });
    });

    describe('invalid addresses', () => {
      it('rejects empty string with "Email is required"', () => {
        expect(validateEmail('')).toEqual<ValidationResult>({
          valid: false,
          error: 'Email is required',
        });
      });

      it('rejects whitespace-only string with "Email is required"', () => {
        expect(validateEmail('   ')).toEqual<ValidationResult>({
          valid: false,
          error: 'Email is required',
        });
      });

      it('rejects null-ish input as missing', () => {
        // Runtime drift: callers may forward `null`/`undefined`. Cast for
        // the test, but the function's runtime guard must still trigger.
        expect(
          validateEmail(null as unknown as string)
        ).toEqual<ValidationResult>({
          valid: false,
          error: 'Email is required',
        });
        expect(
          validateEmail(undefined as unknown as string)
        ).toEqual<ValidationResult>({
          valid: false,
          error: 'Email is required',
        });
      });

      it('rejects non-string input as missing', () => {
        expect(
          validateEmail(12345 as unknown as string)
        ).toEqual<ValidationResult>({
          valid: false,
          error: 'Email is required',
        });
      });

      it('rejects strings without an @ symbol', () => {
        const result = validateEmail('not-an-email');
        expect(result.valid).toBe(false);
        expect(result.error).toBe('Email must contain an @ symbol');
      });

      it('rejects consecutive dots in local part', () => {
        const result = validateEmail('user..name@example.com');
        expect(result.valid).toBe(false);
        expect(result.error).toBe('Email cannot contain consecutive dots');
      });

      it('rejects missing domain (user@)', () => {
        const result = validateEmail('user@');
        expect(result.valid).toBe(false);
        // Either structural ("must have a domain") or regex ("Invalid email format")
        // depending on path; the message comes from checkEmailStructure here.
        expect(result.error).toBe('Email must have a domain after @');
      });

      it('rejects missing local part (@example.com)', () => {
        const result = validateEmail('@example.com');
        expect(result.valid).toBe(false);
        expect(result.error).toBe('Invalid email format');
      });

      it('rejects domain without TLD (user@example)', () => {
        const result = validateEmail('user@example');
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Email domain must include a TLD (e.g., .com, .org)'
        );
      });

      it('rejects emails over 254 characters', () => {
        // 250 chars before @ + "@x.io" (5) = 255 total
        const longLocal = 'a'.repeat(250);
        const result = validateEmail(`${longLocal}@x.io`);
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Email address is too long (max 254 characters)'
        );
      });

      it('rejects local parts over 64 characters', () => {
        // 65-char local part, valid domain — structural check trips first
        const longLocal = 'a'.repeat(65);
        const result = validateEmail(`${longLocal}@example.com`);
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Email local part is too long (max 64 characters before @)'
        );
      });

      it('rejects malformed addresses with "Invalid email format"', () => {
        const result = validateEmail('user@.com');
        expect(result.valid).toBe(false);
        expect(result.error).toBe('Invalid email format');
      });
    });
  });

  describe('validatePhone', () => {
    describe('valid numbers', () => {
      it.each([
        ['+1 415-555-2671'], // a US number that libphonenumber recognizes as valid
        ['+44 20 7123 4567'], // UK landline
        ['+33 1 42 86 82 00'], // FR landline
        ['  +1 415-555-2671  '], // surrounding whitespace tolerated
      ])('accepts %s', (input) => {
        const result = validatePhone(input);
        expect(result).toEqual<ValidationResult>({ valid: true });
      });
    });

    describe('invalid numbers', () => {
      it('rejects empty string with "Phone number is required"', () => {
        expect(validatePhone('')).toEqual<ValidationResult>({
          valid: false,
          error: 'Phone number is required',
        });
      });

      it('rejects whitespace-only string with "Phone number is required"', () => {
        expect(validatePhone('   ')).toEqual<ValidationResult>({
          valid: false,
          error: 'Phone number is required',
        });
      });

      it('rejects null-ish input as missing', () => {
        expect(
          validatePhone(null as unknown as string)
        ).toEqual<ValidationResult>({
          valid: false,
          error: 'Phone number is required',
        });
        expect(
          validatePhone(undefined as unknown as string)
        ).toEqual<ValidationResult>({
          valid: false,
          error: 'Phone number is required',
        });
      });

      it('rejects non-string input as missing', () => {
        expect(
          validatePhone(5551234 as unknown as string)
        ).toEqual<ValidationResult>({
          valid: false,
          error: 'Phone number is required',
        });
      });

      it('rejects too-short numbers', () => {
        const result = validatePhone('12345');
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Please enter a valid phone number with country code'
        );
      });

      it('rejects non-numeric input', () => {
        const result = validatePhone('abc');
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Please enter a valid phone number with country code'
        );
      });

      it('rejects malformed input', () => {
        const result = validatePhone('+++--()');
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Please enter a valid phone number with country code'
        );
      });

      it('rejects a number with the wrong country prefix shape', () => {
        // Bogus country code → libphonenumber returns invalid (or throws → caught)
        const result = validatePhone('+999 000 000 0000');
        expect(result.valid).toBe(false);
        expect(result.error).toBe(
          'Please enter a valid phone number with country code'
        );
      });
    });
  });
});
