// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import {
  generateBlockingKeys,
  generateNamePrefixBlockingKeys,
} from './blockingKeys';

describe('name_prefix blocking key', () => {
  it('emits a 3-letter lowercased surname prefix', () => {
    expect(generateNamePrefixBlockingKeys({ last_name: 'Schmidt' })).toEqual([
      'name_prefix:sch',
    ]);
  });

  it('reads the camelCase lastName property too', () => {
    expect(generateNamePrefixBlockingKeys({ lastName: 'Müller' })).toEqual([
      'name_prefix:mül',
    ]);
  });

  it('uses the whole surname when shorter than 3 letters', () => {
    expect(generateNamePrefixBlockingKeys({ last_name: 'Li' })).toEqual([
      'name_prefix:li',
    ]);
  });

  it('emits nothing when there is no last name', () => {
    expect(generateNamePrefixBlockingKeys({ first_name: 'Ann' })).toEqual([]);
  });

  it('is wired into generateBlockingKeys for Contacts', () => {
    const keys = generateBlockingKeys(
      { properties: { last_name: 'Schmidt', email: 'a@example.com' } },
      'Contact'
    );
    expect(keys).toContain('name_prefix:sch');
    expect(keys).toContain('lastname_initial:s');
    expect(keys).toContain('email_domain:example.com');
  });

  it('groups Schmidt and Schmitt into the same prefix block (regression of intent)', () => {
    const a = generateBlockingKeys(
      { properties: { last_name: 'Schmidt' } },
      'Contact'
    );
    const b = generateBlockingKeys(
      { properties: { last_name: 'Schmitt' } },
      'Contact'
    );
    expect(a).toContain('name_prefix:sch');
    expect(b).toContain('name_prefix:sch');
  });

  it('preserves existing keys (regression)', () => {
    const keys = generateBlockingKeys(
      { properties: { phone: '+41 79 123 45 67' } },
      'Contact'
    );
    expect(keys).toContain('phone_area:417');
  });
});
