import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  contactValidationRules,
  validateContactForm,
  validateField,
  validateEmail,
  validatePhoneNumber,
  validateLinkedInUrl,
  validateMeetingId,
  formatPhoneNumber,
  formatPhoneNumberForStorage,
  extractDomainFromEmail,
  generateContactMethodId,
  createDebouncedValidator,
  VALIDATION_CONSTANTS,
} from '../../../src/renderer/src/utils/contactValidation';

/** Branch coverage for the pure validators (complements contactValidation.test.ts). */

describe('validateEmail', () => {
  it.each([undefined, '', '   '])('treats %j as valid (optional)', (v) => {
    expect(validateEmail(v as string)).toEqual({ isValid: true });
  });

  it.each(['ada@example.com', '  ada@example.com  ', 'a.b+tag@sub.example.co'])(
    'accepts %j',
    (v) => {
      expect(validateEmail(v).isValid).toBe(true);
    }
  );

  it.each(['plain', 'no@tld', '@example.com', 'a b@example.com', 'a@@b.com'])(
    'rejects %j with the format message',
    (v) => {
      expect(validateEmail(v)).toMatchObject({
        isValid: false,
        message: 'Please enter a valid email address',
        severity: 'error',
      });
    }
  );

  it.each(['a..b@example.com', '.ab@example.com', 'ab@example.com.'])(
    'rejects dot misuse in %j',
    (v) => {
      expect(validateEmail(v)).toMatchObject({
        isValid: false,
        message: 'Email address format is invalid',
      });
    }
  );

  it('rejects an address longer than 254 characters', () => {
    const long = `${'a'.repeat(250)}@example.com`;
    expect(validateEmail(long)).toMatchObject({
      isValid: false,
      message: 'Email address is too long',
    });
  });
});

describe('validatePhoneNumber', () => {
  it.each([undefined, '', '  '])('treats %j as valid (optional)', (v) => {
    expect(validatePhoneNumber(v as string).isValid).toBe(true);
  });

  it('accepts a valid international number', () => {
    expect(validatePhoneNumber('+41 44 668 18 00').isValid).toBe(true);
  });

  it('rejects a number that parses but is invalid for its country', () => {
    expect(validatePhoneNumber('+41 12')).toMatchObject({
      isValid: false,
      severity: 'error',
    });
  });

  it('rejects text with no country code', () => {
    const r = validatePhoneNumber('hello');
    expect(r.isValid).toBe(false);
    expect(r.message).toMatch(/valid phone number/);
  });
});

describe('validateLinkedInUrl', () => {
  it.each([undefined, '', '  '])('treats %j as valid (optional)', (v) => {
    expect(validateLinkedInUrl(v as string).isValid).toBe(true);
  });

  it.each([
    'https://linkedin.com/in/ada',
    'http://www.linkedin.com/in/ada-lovelace/',
    '  https://LinkedIn.com/in/ada_1  ',
  ])('accepts %j', (v) => {
    expect(validateLinkedInUrl(v).isValid).toBe(true);
  });

  it.each([
    'linkedin.com/in/ada',
    'https://linkedin.com/company/acme',
    'https://example.com/in/ada',
    'https://linkedin.com/in/ada/extra',
    'https://linkedin.com/in/',
  ])('rejects %j', (v) => {
    expect(validateLinkedInUrl(v)).toMatchObject({
      isValid: false,
      severity: 'error',
    });
  });
});

describe('validateMeetingId', () => {
  it.each(['', '   '])('requires a value (%j)', (id) => {
    expect(validateMeetingId('zoom', id)).toMatchObject({
      isValid: false,
      message: 'Meeting ID is required',
    });
  });

  it('routes known and unknown platforms to a validator', () => {
    expect(validateMeetingId('zoom', '123 4567 8901').isValid).toBeTypeOf(
      'boolean'
    );
    // unknown platform falls back to the "other" validator rather than throwing
    expect(() => validateMeetingId('not-a-platform', 'abc')).not.toThrow();
  });
});

describe('validateField', () => {
  const rule = (o: object) => o as Parameters<typeof validateField>[2];

  it('required + empty (undefined, "", whitespace) yields a capitalised message', () => {
    for (const v of [undefined, '', '   ']) {
      expect(validateField('firstName', v, rule({ required: true }))).toEqual({
        isValid: false,
        message: 'FirstName is required',
        severity: 'error',
      });
    }
  });

  it('optional + empty is valid', () => {
    expect(validateField('notes', '', rule({}))).toEqual({ isValid: true });
  });

  it('a custom validator wins over length and pattern rules', () => {
    const validator = vi.fn().mockReturnValue({ isValid: true });
    expect(
      validateField('x', 'abc', rule({ validator, maxLength: 1, pattern: /z/ }))
    ).toEqual({ isValid: true });
    expect(validator).toHaveBeenCalledWith('abc');
  });

  it('enforces minLength on the trimmed value', () => {
    expect(validateField('x', ' a ', rule({ minLength: 2 }))).toMatchObject({
      isValid: false,
      message: 'x must be at least 2 characters',
    });
  });

  it('enforces maxLength on the trimmed value (padding does not count)', () => {
    expect(validateField('x', '  abc  ', rule({ maxLength: 3 })).isValid).toBe(
      true
    );
    expect(validateField('x', 'abcd', rule({ maxLength: 3 }))).toMatchObject({
      isValid: false,
      message: 'x cannot exceed 3 characters',
    });
  });

  it('pattern failure uses the rule message, else a generic one', () => {
    expect(
      validateField('x', '1', rule({ pattern: /^[a-z]+$/, message: 'letters' }))
        .message
    ).toBe('letters');
    expect(validateField('x', '1', rule({ pattern: /^[a-z]+$/ })).message).toBe(
      'x format is invalid'
    );
  });

  it('skips string rules for non-string values', () => {
    expect(validateField('x', 42, rule({ maxLength: 1 })).isValid).toBe(true);
  });
});

describe('contactValidationRules field rules', () => {
  const check = (field: string, value: string) =>
    validateField(field, value, contactValidationRules[field]).isValid;

  it('names accept apostrophes, hyphens, accents and reject digits', () => {
    expect(check('firstName', "Jean-Luc O'Brien")).toBe(true);
    expect(check('firstName', 'José')).toBe(true);
    expect(check('firstName', 'R2D2')).toBe(false);
    expect(check('lastName', 'x'.repeat(51))).toBe(false);
  });

  it('displayName caps at 100 characters', () => {
    expect(check('displayName', 'a'.repeat(100))).toBe(true);
    expect(check('displayName', 'a'.repeat(101))).toBe(false);
  });

  it('company allows digits and punctuation, rejects angle brackets', () => {
    expect(check('company', 'Acme & Sons, Inc. (EU) 2')).toBe(true);
    expect(check('company', '<b>Acme</b>')).toBe(false);
  });

  it('jobTitle rejects digits', () => {
    expect(check('jobTitle', 'Senior Engineer')).toBe(true);
    expect(check('jobTitle', 'Engineer 2')).toBe(false);
  });

  it('notes cap at 1000 characters', () => {
    expect(check('notes', 'n'.repeat(1000))).toBe(true);
    expect(check('notes', 'n'.repeat(1001))).toBe(false);
  });
});

describe('validateContactForm', () => {
  const valid = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    emails: [{ id: 'e1', value: 'ada@example.com', isPrimary: true }],
  };

  it('accepts a valid form', () => {
    const r = validateContactForm(valid);
    expect(r.isValid).toBe(true);
    expect(r.errors).toEqual({});
  });

  it('collects an error per invalid field and is invalid', () => {
    const r = validateContactForm({
      ...valid,
      firstName: '',
      linkedinUrl: 'nope',
    });
    expect(r.isValid).toBe(false);
    expect(Object.keys(r.errors)).toEqual(
      expect.arrayContaining(['firstName', 'linkedinUrl'])
    );
    expect(r.errors.firstName.severity).toBe('error');
  });

  it('flags an invalid entry in the emails list', () => {
    const r = validateContactForm({
      ...valid,
      emails: [{ id: 'e1', value: 'bad', isPrimary: true }],
    });
    expect(r.isValid).toBe(false);
  });

  it('flags an invalid phone entry', () => {
    const r = validateContactForm({
      ...valid,
      phones: [{ id: 'p1', value: 'xyz', isPrimary: true }],
    });
    expect(r.isValid).toBe(false);
  });

  it('validates non-empty meeting IDs per platform', () => {
    const bad = validateContactForm({
      ...valid,
      meetingIds: [
        { id: 'm1', platform: 'zoom', meetingId: '12', isPrimary: true },
      ],
    });
    expect(bad.isValid).toBe(false);
    expect(bad.errors.meeting_0.message).toMatch(/Zoom meeting ID/);

    const good = validateContactForm({
      ...valid,
      meetingIds: [
        {
          id: 'm1',
          platform: 'zoom',
          meetingId: '123-456-7890',
          isPrimary: true,
        },
      ],
    });
    expect(good.isValid).toBe(true);
  });

  it('skips entries whose meeting ID is empty (blank rows are ignored)', () => {
    const r = validateContactForm({
      ...valid,
      meetingIds: [
        { id: 'm1', platform: 'zoom', meetingId: '', isPrimary: true },
      ],
    });
    expect(r.isValid).toBe(true);
  });

  it('a form with no contact method is only a warning, still valid', () => {
    const r = validateContactForm({ firstName: 'Ada', lastName: 'Lovelace' });
    expect(r.isValid).toBe(true);
    expect(r.hasWarnings).toBe(true);
  });
});

describe('phone formatting', () => {
  it('formats internationally and for storage (E.164)', () => {
    expect(formatPhoneNumber('+41446681800')).toBe('+41 44 668 18 00');
    expect(formatPhoneNumberForStorage('+41 44 668 18 00')).toBe(
      '+41446681800'
    );
  });

  it('returns empty for empty and the input when unparseable', () => {
    expect(formatPhoneNumber('')).toBe('');
    expect(formatPhoneNumberForStorage('')).toBe('');
    expect(formatPhoneNumber('garbage')).toBe('garbage');
    expect(formatPhoneNumberForStorage('garbage')).toBe('garbage');
  });
});

describe('extractDomainFromEmail', () => {
  it('lower-cases the domain', () => {
    expect(extractDomainFromEmail('Ada@Example.COM')).toBe('example.com');
  });
  it.each(['', 'plain', 'a@b', 'a b@c.com'])('returns null for %j', (v) => {
    expect(extractDomainFromEmail(v)).toBeNull();
  });
});

describe('small helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('generateContactMethodId is prefixed and unique', () => {
    const a = generateContactMethodId('email');
    const b = generateContactMethodId('email');
    expect(a).toMatch(/^email-\d+-[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });

  it('createDebouncedValidator resolves only the last call within the delay', async () => {
    vi.useFakeTimers();
    const validator = vi.fn((v: string) => ({ isValid: v === 'ok' }));
    const debounced = createDebouncedValidator(validator, 100);

    debounced('first');
    const last = debounced('ok');
    await vi.advanceTimersByTimeAsync(100);

    expect(await last).toEqual({ isValid: true });
    expect(validator).toHaveBeenCalledTimes(1);
    expect(validator).toHaveBeenCalledWith('ok');
  });

  it('exposes the documented limits', () => {
    expect(VALIDATION_CONSTANTS.EMAIL_MAX_LENGTH).toBe(254);
    expect(VALIDATION_CONSTANTS.NAME_MAX_LENGTH).toBe(50);
  });
});
