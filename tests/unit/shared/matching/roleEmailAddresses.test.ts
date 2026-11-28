// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  AUTOMATED_LOCAL_PARTS,
  ROLE_LOCAL_PARTS,
  isRoleEmailAddress,
} from '../../../../src/shared/matching/roleEmailAddresses';

describe('isRoleEmailAddress (DW-359)', () => {
  it('matches a role or automated local part, any case', () => {
    expect(isRoleEmailAddress('info@acme.com')).toBe(true);
    expect(isRoleEmailAddress('INFO@Acme.com')).toBe(true);
    expect(isRoleEmailAddress('  Team@acme.com ')).toBe(true);
    expect(isRoleEmailAddress('noreply@acme.com')).toBe(true);
  });

  it('removes a +tag before matching', () => {
    expect(isRoleEmailAddress('info+sales@acme.com')).toBe(true);
    expect(isRoleEmailAddress('Support+EU@acme.com')).toBe(true);
  });

  it('matches the exact local part, not a prefix of it', () => {
    expect(isRoleEmailAddress('ada@acme.com')).toBe(false);
    expect(isRoleEmailAddress('information@acme.com')).toBe(false);
    expect(isRoleEmailAddress('info.desk@acme.com')).toBe(false);
    expect(isRoleEmailAddress('ada+info@acme.com')).toBe(false);
  });

  it('is false for a malformed address', () => {
    expect(isRoleEmailAddress('info')).toBe(false);
    expect(isRoleEmailAddress('@acme.com')).toBe(false);
    expect(isRoleEmailAddress('info@')).toBe(false);
    expect(isRoleEmailAddress('+info@acme.com')).toBe(false);
    expect(isRoleEmailAddress('')).toBe(false);
  });

  it('covers every entry of both lists', () => {
    for (const local of [...AUTOMATED_LOCAL_PARTS, ...ROLE_LOCAL_PARTS]) {
      expect(isRoleEmailAddress(`${local}@acme.com`)).toBe(true);
    }
  });

  it('freezes both lists', () => {
    expect(Object.isFrozen(AUTOMATED_LOCAL_PARTS)).toBe(true);
    expect(Object.isFrozen(ROLE_LOCAL_PARTS)).toBe(true);
  });
});
