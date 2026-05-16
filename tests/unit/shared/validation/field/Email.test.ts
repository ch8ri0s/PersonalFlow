// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import { Email } from '../../../../../src/shared/validation/field/Email';

const required = { required: true } as const;
const optional = { required: false } as const;

describe('Email.check — required-ness gate', () => {
  it('treats empty string as required failure when required', () => {
    const r = Email.check('', required);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.value).toBeNull();
      expect(r.issues).toHaveLength(1);
      expect(r.issues[0].code).toBe('required');
    }
  });

  it('treats whitespace-only as required failure when required', () => {
    const r = Email.check('   ', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('required');
  });

  it('treats non-string as required failure when required', () => {
    const r = Email.check(null, required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('required');
  });

  it('treats empty string as ok-null when optional', () => {
    const r = Email.check('', optional);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toBeNull();
      expect(r.issues).toEqual([]);
    }
  });

  it('treats whitespace as ok-null when optional', () => {
    const r = Email.check('  \t\n ', optional);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeNull();
  });

  it('treats non-string as ok-null when optional', () => {
    const r = Email.check(undefined, optional);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeNull();
  });
});

describe('Email.check — canonical form', () => {
  it('lowercases and trims valid input', () => {
    const r = Email.check('  Ada@Example.COM  ', required);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('ada@example.com');
  });

  it('preserves plus addressing', () => {
    const r = Email.check('user+tag@gmail.com', required);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('user+tag@gmail.com');
  });

  it('accepts hyphens in domain labels', () => {
    const r = Email.check('user@my-company.com', required);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('user@my-company.com');
  });

  it('accepts subdomains', () => {
    const r = Email.check('user@mail.company.com', required);
    expect(r.ok).toBe(true);
  });

  it('accepts international TLDs', () => {
    const r = Email.check('user@example.co.uk', required);
    expect(r.ok).toBe(true);
  });
});

describe('Email.check — format failures', () => {
  it('rejects missing @ symbol', () => {
    const r = Email.check('invalid', required);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues[0].code).toBe('format');
      expect(r.issues[0].message).toMatch(/@/);
    }
  });

  it('rejects consecutive dots', () => {
    const r = Email.check('user..name@example.com', required);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues[0].code).toBe('format');
      expect(r.issues[0].message).toMatch(/consecutive dots/i);
    }
  });

  it('rejects missing TLD', () => {
    const r = Email.check('user@example', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('format');
  });

  it('rejects malformed local part', () => {
    const r = Email.check('user @example.com', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('format');
  });
});

describe('Email.check — length limits', () => {
  it('rejects input longer than 254 chars', () => {
    const long = 'a'.repeat(250) + '@b.co';
    const r = Email.check(long, required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('length');
  });

  it('rejects local part longer than 64 chars', () => {
    const local = 'a'.repeat(65);
    const r = Email.check(`${local}@example.com`, required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('length');
  });
});

describe('Email.zod — IPC seam', () => {
  it('parses valid input to canonical form', () => {
    expect(Email.zod.parse('Ada@Example.com')).toBe('ada@example.com');
  });

  it('parses empty string to null (optional-friendly)', () => {
    expect(Email.zod.parse('')).toBeNull();
  });

  it('parses non-string to null', () => {
    expect(Email.zod.parse(null)).toBeNull();
  });

  it('fails on invalid format with custom Zod issue', () => {
    const r = Email.zod.safeParse('garbage');
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].code).toBe('custom');
      expect(r.error.issues[0].message).toMatch(/@/);
    }
  });

  it('memoizes the schema (same reference across reads)', () => {
    expect(Email.zod).toBe(Email.zod);
  });
});

describe('Email.check — invariants', () => {
  it('issues is empty iff ok is true', () => {
    for (const input of ['', 'valid@example.com', 'garbage', '..@.com']) {
      const r = Email.check(input, required);
      if (r.ok) expect(r.issues).toEqual([]);
      else expect(r.issues.length).toBeGreaterThan(0);
    }
  });

  it('value is null when ok-empty (optional + empty)', () => {
    const r = Email.check('', optional);
    if (r.ok) expect(r.value).toBeNull();
  });

  it('value is canonical string when ok-valid', () => {
    const r = Email.check('Foo@Bar.com', required);
    if (r.ok) expect(typeof r.value).toBe('string');
  });
});
