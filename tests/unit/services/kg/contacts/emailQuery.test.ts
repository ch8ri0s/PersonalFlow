// SPDX-License-Identifier: EUPL-1.2
/**
 * emailQuery (Story 90.3): the pure fold and email matcher behind the
 * contacts search's email leg.
 */
import { describe, it, expect } from 'vitest';
import {
  emailMatches,
  emailQueryToken,
  foldSearchText,
  MAX_EMAIL_QUERY_CHARS,
} from '../../../../../src/services/kg/contacts/emailQuery';

describe('foldSearchText', () => {
  it.each([
    ['Zoé', 'zoe'],
    ['ÅNGSTRÖM', 'angstrom'],
    ['François.Müller@Exämple.ch', 'francois.muller@example.ch'],
    ['plain', 'plain'],
    ['', ''],
  ])('folds %j to %j', (input, expected) => {
    expect(foldSearchText(input)).toBe(expected);
  });
});

describe('emailQueryToken', () => {
  it('folds a single token of three characters or more', () => {
    expect(emailQueryToken('  Zoé.L@Example.org ')).toBe('zoe.l@example.org');
    expect(emailQueryToken('gma')).toBe('gma');
  });

  it('accepts a short token that holds an @', () => {
    expect(emailQueryToken('@g')).toBe('@g');
    expect(emailQueryToken('@')).toBe('@');
  });

  it.each([[''], ['   '], ['al'], ['zoe lef'], ['a\tb@c']])(
    'returns null for %j',
    (query) => {
      expect(emailQueryToken(query)).toBeNull();
    }
  );

  it('returns null past the RFC 5321 length', () => {
    expect(emailQueryToken('a'.repeat(MAX_EMAIL_QUERY_CHARS))).toBe(
      'a'.repeat(MAX_EMAIL_QUERY_CHARS)
    );
    expect(emailQueryToken('a'.repeat(MAX_EMAIL_QUERY_CHARS + 1))).toBeNull();
  });
});

describe('emailMatches', () => {
  it('matches a full address, a fragment and a domain, folded', () => {
    expect(emailMatches('zoe@example.org', 'Zoé@Example.org')).toBe(true);
    expect(emailMatches('@example', 'zoe@example.org')).toBe(true);
    expect(emailMatches('oe@ex', 'zoe@example.org')).toBe(true);
  });

  it('does not match a different address or a missing one', () => {
    expect(emailMatches('bob@', 'zoe@example.org')).toBe(false);
    expect(emailMatches('zoe', null)).toBe(false);
    expect(emailMatches('zoe', '')).toBe(false);
  });
});
