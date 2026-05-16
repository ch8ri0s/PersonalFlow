// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import { Email } from '../../../../../src/shared/validation/field/Email';

import { describeRequirednessGate, describeZodMemoization } from './_helpers';

const required = { required: true } as const;

describe('Email', () => {
  describeRequirednessGate({ field: Email });
  describeZodMemoization(Email);

  describe('canonical form', () => {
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

  describe('format failures', () => {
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

  describe('length limits', () => {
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

  describe('zod — IPC seam', () => {
    it('parses valid input to canonical form', () => {
      expect(Email.zod.parse('Ada@Example.com')).toBe('ada@example.com');
    });

    it('fails on invalid format with custom Zod issue', () => {
      const r = Email.zod.safeParse('garbage');
      expect(r.success).toBe(false);
      if (!r.success) {
        expect(r.error.issues[0].code).toBe('custom');
        expect(r.error.issues[0].message).toMatch(/@/);
      }
    });
  });

  describe('invariants', () => {
    it('issues is empty iff ok is true', () => {
      for (const input of ['', 'valid@example.com', 'garbage', '..@.com']) {
        const r = Email.check(input, required);
        if (r.ok) expect(r.issues).toEqual([]);
        else expect(r.issues.length).toBeGreaterThan(0);
      }
    });

    it('value is canonical string when ok-valid', () => {
      const r = Email.check('Foo@Bar.com', required);
      if (r.ok) expect(typeof r.value).toBe('string');
    });
  });
});
