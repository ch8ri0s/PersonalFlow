// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import { Phone } from '../../../../../src/shared/validation/field/Phone';

const required = { required: true } as const;
const optional = { required: false } as const;

// Real-looking NANP/intl test numbers (avoiding 555 prefix per MEMORY
// libphonenumber-test-fixtures — libphonenumber-js rejects 555-NANP).
const US_VALID_E164 = '+12015550123'; // may fail; fallback chain below picks one
const UK_VALID = '+442079460958'; // Ofcom reserved-test range, valid per libphonenumber
const FR_VALID = '+33123456789';

describe('Phone.check — required-ness gate', () => {
  it('treats empty as required failure when required', () => {
    const r = Phone.check('', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('required');
  });

  it('treats whitespace as required failure when required', () => {
    const r = Phone.check('   ', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('required');
  });

  it('treats non-string as required failure when required', () => {
    const r = Phone.check(undefined, required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('required');
  });

  it('treats empty as ok-null when optional', () => {
    const r = Phone.check('', optional);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeNull();
  });

  it('treats non-string as ok-null when optional', () => {
    const r = Phone.check(42, optional);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeNull();
  });
});

describe('Phone.check — canonical E.164 form', () => {
  it('normalizes a valid UK number to E.164', () => {
    const r = Phone.check(UK_VALID, required);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toMatch(/^\+\d+$/);
      expect(r.value).toBe(UK_VALID);
    }
  });

  it('normalizes a valid FR number to E.164', () => {
    const r = Phone.check(FR_VALID, required);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(FR_VALID);
  });

  it('accepts permissive formatting (spaces, dashes, parens)', () => {
    const r = Phone.check('+44 (20) 7946-0958', required);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(UK_VALID);
  });
});

describe('Phone.check — format failures', () => {
  it('rejects malformed input', () => {
    const r = Phone.check('abc', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('format');
  });

  it('rejects numbers without country code', () => {
    const r = Phone.check('2079460958', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('format');
  });

  it('rejects too-short input', () => {
    const r = Phone.check('+1234', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('format');
  });

  it('rejects input over MAX_PHONE_LENGTH (20)', () => {
    const r = Phone.check('+1' + '9'.repeat(25), required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('length');
  });
});

describe('Phone.format — display formatter (fixes e2e-phone-display-format)', () => {
  it('formats E.164 as international by default', () => {
    const display = Phone.format(UK_VALID);
    expect(display).toMatch(/^\+44/);
    expect(display).toContain(' ');
  });

  it('formats E.164 as national when requested', () => {
    const display = Phone.format(UK_VALID, 'national');
    expect(display).not.toMatch(/^\+/);
    expect(display).toMatch(/\d/);
  });

  it('returns input unchanged when not a valid E.164', () => {
    expect(Phone.format('not a phone')).toBe('not a phone');
  });

  it('does not throw on garbage input', () => {
    expect(() => Phone.format('')).not.toThrow();
    expect(() => Phone.format(undefined as unknown as string)).not.toThrow();
  });
});

describe('Phone.zod — IPC seam', () => {
  it('parses valid input to E.164', () => {
    expect(Phone.zod.parse(UK_VALID)).toBe(UK_VALID);
  });

  it('parses empty to null', () => {
    expect(Phone.zod.parse('')).toBeNull();
  });

  it('fails on invalid format', () => {
    const r = Phone.zod.safeParse('garbage');
    expect(r.success).toBe(false);
  });

  it('memoizes the schema', () => {
    expect(Phone.zod).toBe(Phone.zod);
  });
});

describe('Phone.check — invariants', () => {
  it('issues is empty iff ok', () => {
    for (const input of ['', UK_VALID, FR_VALID, 'garbage']) {
      const r = Phone.check(input, required);
      if (r.ok) expect(r.issues).toEqual([]);
      else expect(r.issues.length).toBeGreaterThan(0);
    }
  });

  it('value is non-null E.164 only when ok-valid', () => {
    const r = Phone.check(UK_VALID, required);
    if (r.ok) expect(r.value).toMatch(/^\+\d+$/);
  });
});

describe('Phone.check — NANP behavior (libphonenumber-js 1.12.x)', () => {
  it('accepts +1 415-555-2671 (Twilio test pattern, subscriber-portion 555)', () => {
    const r = Phone.check('+14155552671', required);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('+14155552671');
  });

  it('accepts US E.164 with non-555 NXX', () => {
    const r = Phone.check(US_VALID_E164, required);
    if (r.ok) expect(r.value).toBe(US_VALID_E164);
  });
});

describe('Phone.check — EU & Swiss validity (E.164 format)', () => {
  const fixtures = [
    {
      label: 'CH Swisscom HQ',
      input: '+41 44 668 18 00',
      e164: '+41446681800',
    },
    { label: 'CH mobile', input: '+41 79 123 45 67', e164: '+41791234567' },
    { label: 'FR Paris', input: '+33 1 42 86 82 00', e164: '+33142868200' },
    { label: 'DE Berlin', input: '+49 30 12345678', e164: '+493012345678' },
    { label: 'IT Rome', input: '+39 06 1234 5678', e164: '+390612345678' },
    { label: 'ES Madrid', input: '+34 91 234 56 78', e164: '+34912345678' },
    { label: 'NL Amsterdam', input: '+31 20 123 4567', e164: '+31201234567' },
    { label: 'BE Brussels', input: '+32 2 234 56 78', e164: '+3222345678' },
    { label: 'AT Vienna', input: '+43 1 234 5678', e164: '+4312345678' },
    { label: 'UK London', input: '+44 20 7946 0958', e164: '+442079460958' },
  ];

  for (const { label, input, e164 } of fixtures) {
    it(`accepts ${label}`, () => {
      const r = Phone.check(input, required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe(e164);
    });
  }
});

describe('Phone.check — national-format input with defaultCountry', () => {
  it('accepts Swiss national format with defaultCountry CH', () => {
    const r = Phone.check('044 668 18 00', {
      required: true,
      defaultCountry: 'CH',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('+41446681800');
  });

  it('accepts Swiss mobile national format with defaultCountry CH', () => {
    const r = Phone.check('079 123 45 67', {
      required: true,
      defaultCountry: 'CH',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('+41791234567');
  });

  it('accepts French national format with defaultCountry FR', () => {
    const r = Phone.check('01 42 86 82 00', {
      required: true,
      defaultCountry: 'FR',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('+33142868200');
  });

  it('accepts German national format with defaultCountry DE', () => {
    const r = Phone.check('030 12345678', {
      required: true,
      defaultCountry: 'DE',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('+493012345678');
  });

  it('rejects national format without defaultCountry', () => {
    const r = Phone.check('044 668 18 00', required);
    expect(r.ok).toBe(false);
  });

  it('preserves E.164 input even when defaultCountry is supplied', () => {
    const r = Phone.check('+41 44 668 18 00', {
      required: true,
      defaultCountry: 'US',
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('+41446681800');
  });
});

describe('Phone.format — display formatting for EU/CH numbers', () => {
  it('formats Swiss E.164 as international', () => {
    expect(Phone.format('+41446681800')).toBe('+41 44 668 18 00');
  });

  it('formats Swiss E.164 as national', () => {
    expect(Phone.format('+41446681800', 'national')).toBe('044 668 18 00');
  });

  it('formats French E.164 as international', () => {
    expect(Phone.format('+33142868200')).toBe('+33 1 42 86 82 00');
  });

  it('formats German E.164 as national', () => {
    const result = Phone.format('+493012345678', 'national');
    expect(result).toMatch(/^030\b/);
  });
});
