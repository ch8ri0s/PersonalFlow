// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';

import { ContactName } from '../../../../../src/shared/validation/field/ContactName';

const required = { required: true } as const;
const optional = { required: false } as const;

describe('ContactName.check — required-ness gate', () => {
  it('empty + required → fail', () => {
    const r = ContactName.check('', required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('required');
  });

  it('empty + optional → ok-null', () => {
    const r = ContactName.check('', optional);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBeNull();
  });
});

describe('ContactName.check — canonical form', () => {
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

describe('ContactName.check — safety rules', () => {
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

describe('ContactName.check — length limits', () => {
  it('rejects names longer than MAX_NAME_LENGTH (100)', () => {
    const r = ContactName.check('A'.repeat(101), required);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].code).toBe('length');
  });
});

describe('ContactName.zod', () => {
  it('parses + normalizes', () => {
    expect(ContactName.zod.parse('  Ada   Lovelace  ')).toBe('Ada Lovelace');
  });

  it('empty → null', () => {
    expect(ContactName.zod.parse('')).toBeNull();
  });

  it('memoizes', () => {
    expect(ContactName.zod).toBe(ContactName.zod);
  });
});
