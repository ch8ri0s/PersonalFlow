import { describe, it, expect } from 'vitest';
import {
  contactValidationRules,
  validateContactForm,
  validateField,
} from '../../../src/renderer/src/utils/contactValidation';

/**
 * Direct unit coverage for the firstName/lastName validation rules in
 * contactValidation.ts.
 *
 * This file replaces the boundary-value cases that used to live in
 * tests/e2e/contacts/contact-validation.spec.ts ("should handle very
 * long names", "special characters (XSS)", "unicode names",
 * "whitespace-only input"). Those e2e tests only asserted the app
 * "did not crash" after submitting the boundary value — they never
 * asserted what validateField() actually decides for those inputs, so
 * this file is the first place those rules get a real assertion.
 *
 * Boundary values mirror tests/e2e/helpers/seed-data.ts BOUNDARY_VALUES
 * (kept as local literals here — a unit test for renderer validation
 * logic should not import from tests/e2e/).
 */

const LONG_NAME = 'A'.repeat(500);
const XSS_NAME = '<script>alert("xss")</script>';
const UNICODE_NAME = '日本語テスト 中文测试 العربية';
const WHITESPACE_ONLY = '   ';

describe('contactValidation - firstName/lastName rules', () => {
  const firstNameRule = contactValidationRules.firstName;
  const lastNameRule = contactValidationRules.lastName;

  it('accepts a normal Latin name', () => {
    expect(validateField('firstName', 'John', firstNameRule)).toEqual({
      isValid: true,
    });
  });

  it("accepts names with hyphens and apostrophes (e.g. Anne-Marie, O'Brien)", () => {
    expect(
      validateField('firstName', 'Anne-Marie', firstNameRule).isValid
    ).toBe(true);
    expect(validateField('lastName', "O'Brien", lastNameRule).isValid).toBe(
      true
    );
  });

  it('rejects an empty first name as required', () => {
    const result = validateField('firstName', '', firstNameRule);
    expect(result.isValid).toBe(false);
    expect(result.message).toBe('FirstName is required');
  });

  it('rejects an empty last name as required', () => {
    const result = validateField('lastName', '', lastNameRule);
    expect(result.isValid).toBe(false);
    expect(result.message).toBe('LastName is required');
  });

  it('rejects whitespace-only input as if it were empty (required)', () => {
    const firstResult = validateField(
      'firstName',
      WHITESPACE_ONLY,
      firstNameRule
    );
    expect(firstResult.isValid).toBe(false);
    expect(firstResult.message).toBe('FirstName is required');

    const lastResult = validateField('lastName', WHITESPACE_ONLY, lastNameRule);
    expect(lastResult.isValid).toBe(false);
    expect(lastResult.message).toBe('LastName is required');
  });

  it('rejects a name over the 50-character maxLength (e.g. 500 chars)', () => {
    expect(LONG_NAME.length).toBe(500);
    const result = validateField('firstName', LONG_NAME, firstNameRule);
    expect(result.isValid).toBe(false);
    expect(result.message).toContain('cannot exceed');
  });

  it('rejects script-tag / XSS-shaped input via the letters-only pattern', () => {
    const result = validateField('firstName', XSS_NAME, firstNameRule);
    expect(result.isValid).toBe(false);
    expect(result.message).toBe(firstNameRule.message);
  });

  it('rejects CJK/Arabic unicode names — the pattern only allows Latin + Latin-1 Supplement/Extended-A ranges', () => {
    // Documents actual current behavior: contactValidationRules.firstName's
    // pattern (/^[a-zA-Z\sÀ-ſ'-]+$/u) does not include CJK or
    // Arabic code points, so these are rejected as "invalid characters",
    // not silently accepted. The former e2e test only checked the app
    // didn't crash and never asserted this either way.
    const result = validateField('firstName', UNICODE_NAME, firstNameRule);
    expect(result.isValid).toBe(false);
    expect(result.message).toBe(firstNameRule.message);
  });

  it('accepts accented Latin-1 Supplement names (e.g. François, Müller)', () => {
    expect(validateField('firstName', 'François', firstNameRule).isValid).toBe(
      true
    );
    expect(validateField('lastName', 'Müller', lastNameRule).isValid).toBe(
      true
    );
  });
});

describe('contactValidation - validateContactForm integration', () => {
  it('flags the form invalid when both firstName and lastName are empty', () => {
    const result = validateContactForm({ firstName: '', lastName: '' });
    expect(result.isValid).toBe(false);
    expect(result.errors.firstName).toBeDefined();
    expect(result.errors.lastName).toBeDefined();
  });

  it('flags the form invalid when firstName/lastName are whitespace-only', () => {
    const result = validateContactForm({
      firstName: WHITESPACE_ONLY,
      lastName: WHITESPACE_ONLY,
    });
    expect(result.isValid).toBe(false);
    expect(result.errors.firstName.message).toBe('FirstName is required');
    expect(result.errors.lastName.message).toBe('LastName is required');
  });

  it('is valid for a well-formed name with no required-field errors', () => {
    const result = validateContactForm({ firstName: 'Jane', lastName: 'Doe' });
    expect(result.errors.firstName).toBeUndefined();
    expect(result.errors.lastName).toBeUndefined();
  });
});
