// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import { ContactName } from '../../../../../src/shared/validation/field/ContactName';

import { describeRequirednessGate, describeZodMemoization } from './_helpers';

const required = { required: true } as const;

describe('ContactName', () => {
  describeRequirednessGate({ field: ContactName });
  describeZodMemoization(ContactName);

  describe('canonical form', () => {
    it('trims surrounding whitespace', () => {
      const r = ContactName.check('  Ada Lovelace  ', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('Ada Lovelace');
    });

    it('collapses internal whitespace runs to single space', () => {
      const r = ContactName.check('Ada   Augusta\tKing', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('Ada Augusta King');
    });

    it('preserves international characters', () => {
      const r = ContactName.check('Élise Müller', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('Élise Müller');
    });

    it('preserves hyphens', () => {
      const r = ContactName.check('Marie-Claire', required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('Marie-Claire');
    });

    it("preserves apostrophes (O'Brien et al.)", () => {
      const r = ContactName.check("O'Brien", required);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe("O'Brien");
    });
  });

  describe('safety rules', () => {
    it('rejects HTML angle brackets', () => {
      const r = ContactName.check('<script>', required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsafe');
    });

    it('rejects quote characters', () => {
      const r = ContactName.check('O"Brien', required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsafe');
    });

    it('rejects backslashes', () => {
      const r = ContactName.check('Path\\Hack', required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('unsafe');
    });
  });

  describe('length limits', () => {
    it('rejects names longer than MAX_NAME_LENGTH (100)', () => {
      const r = ContactName.check('A'.repeat(101), required);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issues[0].code).toBe('length');
    });
  });

  describe('zod — IPC seam', () => {
    it('parses + normalizes', () => {
      expect(ContactName.zod.parse('  Ada   Lovelace  ')).toBe('Ada Lovelace');
    });
  });
});
