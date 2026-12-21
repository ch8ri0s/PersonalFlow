// SPDX-License-Identifier: EUPL-1.2
/**
 * Characterization tests for `collectAllEmails` / `collectAllPhones`.
 *
 * ## Read this before "fixing" a failure here
 *
 * These assertions pin a DELIBERATE behavior change that landed with commit
 * 08bad3b81. Before it, the collectors pushed the raw DB rows
 * (`{ address, is_primary }` / `{ number, is_primary }`) into the list, and
 * `EmailNormalizer` / `PhoneNormalizer` silently turned each object into `''`
 * and dropped it — so only the PRIMARY email/phone ever reached the dedupe
 * keys. The collectors now unwrap `address` / `number` (and the legacy `value`
 * spelling), so SECONDARY addresses and numbers take part in dedupe-key
 * matching.
 *
 * That is the intended behavior: two contacts that share only a secondary
 * work email are the same person and should now key-match. If these tests go
 * red, the collectors regressed to dropping secondaries — do not "restore" the
 * old shape.
 *
 * Contact rows here use backend `snake_case` (`is_primary`), matching what the
 * KG hands `ContactDeduplicationStrategy.normalizeEntity`.
 */

import { describe, it, expect } from 'vitest';
import {
  collectAllEmails,
  collectAllPhones,
  extractPrimaryEmail,
  extractPrimaryPhone,
} from '../../../../../../../src/services/kg/workflows/deduplication/contact/contactPropertyAccess';

describe('extractPrimaryEmail / extractPrimaryPhone', () => {
  it('prefers the legacy flat `email` / `phone` string over the arrays', () => {
    expect(
      extractPrimaryEmail({
        email: 'flat@x.com',
        emails: [{ address: 'row@x.com', is_primary: true }],
      })
    ).toBe('flat@x.com');
    expect(
      extractPrimaryPhone({
        phone: '+41790000000',
        phones: [{ number: '+41791111111', is_primary: true }],
      })
    ).toBe('+41790000000');
  });

  it('honours the camelCase `isPrimary` spelling as well as `is_primary`', () => {
    expect(
      extractPrimaryEmail({
        emails: [
          { address: 'first@x.com' },
          { address: 'flagged@x.com', isPrimary: true },
        ],
      })
    ).toBe('flagged@x.com');
    expect(
      extractPrimaryPhone({
        phones: [
          { number: '+41790000000' },
          { number: '+41791111111', isPrimary: true },
        ],
      })
    ).toBe('+41791111111');
  });

  it('returns undefined when the array holds bare strings rather than rows', () => {
    // Deliberate asymmetry: the extractors require object rows, while the
    // collectors below DO pick bare strings up.
    expect(extractPrimaryEmail({ emails: ['plain@x.com'] })).toBeUndefined();
    expect(extractPrimaryPhone({ phones: ['+41790000000'] })).toBeUndefined();
  });

  it('returns undefined when there is no email/phone data at all', () => {
    expect(extractPrimaryEmail({ first_name: 'Ada' })).toBeUndefined();
    expect(extractPrimaryPhone({ first_name: 'Ada' })).toBeUndefined();
  });
});

describe('collectAllEmails', () => {
  it('collects the secondary address alongside the primary (DB-shaped rows)', () => {
    const properties = {
      emails: [
        { address: 'a@x.com', is_primary: true },
        { address: 'b@x.com' },
      ],
    };
    const primary = extractPrimaryEmail(properties);

    expect(primary).toBe('a@x.com');
    // Primary appears twice: once as the passed-in primary, once from the
    // array walk. Dedup happens downstream in `normalizeAllUnique`.
    expect(collectAllEmails(properties, primary)).toEqual([
      'a@x.com',
      'a@x.com',
      'b@x.com',
    ]);
  });

  it('collects secondaries when no row is flagged primary', () => {
    const properties = {
      emails: [{ address: 'first@x.com' }, { address: 'second@x.com' }],
    };
    const primary = extractPrimaryEmail(properties);

    expect(primary).toBe('first@x.com');
    expect(collectAllEmails(properties, primary)).toEqual([
      'first@x.com',
      'first@x.com',
      'second@x.com',
    ]);
  });

  it('unwraps legacy `{ value }` rows the same way as `{ address }`', () => {
    const properties = {
      emails: [
        { value: 'legacy@x.com', is_primary: true },
        { value: 'legacy2@x.com' },
      ],
    };
    const primary = extractPrimaryEmail(properties);

    expect(primary).toBe('legacy@x.com');
    expect(collectAllEmails(properties, primary)).toEqual([
      'legacy@x.com',
      'legacy@x.com',
      'legacy2@x.com',
    ]);
  });

  it('accepts a mix of plain strings, `{ address }` and `{ value }` rows', () => {
    const properties = {
      emails: [
        'plain@x.com',
        { address: 'addr@x.com' },
        { value: 'val@x.com' },
      ],
    };

    expect(collectAllEmails(properties, undefined)).toEqual([
      'plain@x.com',
      'addr@x.com',
      'val@x.com',
    ]);
  });

  it('skips rows with no usable address and drops empty strings', () => {
    const properties = {
      emails: [
        { address: '', is_primary: true },
        { label: 'work' },
        null,
        '',
        { address: 'kept@x.com' },
      ],
    };

    expect(collectAllEmails(properties, undefined)).toEqual(['kept@x.com']);
  });

  it('returns only the primary when there is no emails array', () => {
    expect(collectAllEmails({ email: 'solo@x.com' }, 'solo@x.com')).toEqual([
      'solo@x.com',
    ]);
  });

  it('returns an empty list for properties with no email data', () => {
    expect(collectAllEmails({ first_name: 'Ada' }, undefined)).toEqual([]);
  });

  it('appends the `email` string when it differs from the supplied primary', () => {
    // Defensive branch: `extractPrimaryEmail` returns `properties.email`
    // verbatim, so this only fires when a caller supplies a primary from
    // somewhere else (e.g. an already-normalized value). Both spellings are
    // kept so neither is lost from the dedupe keys.
    const properties = { email: 'Ada.Lovelace@X.com' };

    expect(collectAllEmails(properties, 'ada.lovelace@x.com')).toEqual([
      'ada.lovelace@x.com',
      'Ada.Lovelace@X.com',
    ]);
  });

  it('does not duplicate the `email` string when it equals the primary', () => {
    const properties = { email: 'ada@x.com' };

    expect(collectAllEmails(properties, 'ada@x.com')).toEqual(['ada@x.com']);
  });
});

describe('collectAllPhones', () => {
  it('collects the secondary number alongside the primary (DB-shaped rows)', () => {
    const properties = {
      phones: [
        { number: '+41791234567', is_primary: true },
        { number: '+41449876543' },
      ],
    };
    const primary = extractPrimaryPhone(properties);

    expect(primary).toBe('+41791234567');
    expect(collectAllPhones(properties, primary)).toEqual([
      '+41791234567',
      '+41791234567',
      '+41449876543',
    ]);
  });

  it('unwraps legacy `{ value }` rows the same way as `{ number }`', () => {
    const properties = {
      phones: [
        { value: '+41791111111', is_primary: true },
        { value: '+41792222222' },
      ],
    };
    const primary = extractPrimaryPhone(properties);

    expect(primary).toBe('+41791111111');
    expect(collectAllPhones(properties, primary)).toEqual([
      '+41791111111',
      '+41791111111',
      '+41792222222',
    ]);
  });

  it('accepts a mix of plain strings, `{ number }` and `{ value }` rows', () => {
    const properties = {
      phones: [
        '+41790000000',
        { number: '+41791111111' },
        { value: '+41792222222' },
      ],
    };

    expect(collectAllPhones(properties, undefined)).toEqual([
      '+41790000000',
      '+41791111111',
      '+41792222222',
    ]);
  });

  it('skips rows with no usable number and drops empty strings', () => {
    const properties = {
      phones: [
        { number: '' },
        { label: 'mobile' },
        null,
        '',
        { number: '+41793333333' },
      ],
    };

    expect(collectAllPhones(properties, undefined)).toEqual(['+41793333333']);
  });

  it('returns only the primary when there is no phones array', () => {
    expect(collectAllPhones({ phone: '+41794444444' }, '+41794444444')).toEqual(
      ['+41794444444']
    );
  });

  it('returns an empty list for properties with no phone data', () => {
    expect(collectAllPhones({ last_name: 'Lovelace' }, undefined)).toEqual([]);
  });

  it('appends the `phone` string when it differs from the supplied primary', () => {
    // Same defensive branch as the email collector: only reachable when the
    // caller passes a primary that did not come from `properties.phone`.
    const properties = { phone: '079 555 44 33' };

    expect(collectAllPhones(properties, '+41795554433')).toEqual([
      '+41795554433',
      '079 555 44 33',
    ]);
  });

  it('does not duplicate the `phone` string when it equals the primary', () => {
    const properties = { phone: '+41795554433' };

    expect(collectAllPhones(properties, '+41795554433')).toEqual([
      '+41795554433',
    ]);
  });
});
