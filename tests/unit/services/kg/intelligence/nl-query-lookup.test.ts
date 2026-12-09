// SPDX-License-Identifier: EUPL-1.2
/**
 * Lookup detection for plain-language questions (Story 91.5): phone runs of
 * 6+ digits in any format and email addresses are lookups; years, dates and
 * plain questions are not.
 */
import { describe, it, expect } from 'vitest';
import { findLookupTerm } from '../../../../../src/services/kg/intelligence/nl-query-lookup';

describe('findLookupTerm', () => {
  it.each([
    ['who has 079 123 45 67', '079 123 45 67'],
    ['who has +41 (79) 123-45-67', '+41 (79) 123-45-67'],
    ['who has 0041791234567?', '0041791234567'],
    ['whose number is 079/123.45.67', '079/123.45.67'],
    ['find 12345678', '12345678'],
    ['who has 012345', '012345'],
    [
      'Can you tell me which of my contacts has the phone number 079 123 45 67',
      '079 123 45 67',
    ],
    [
      `${'please look this up for me, '.repeat(6)}who has +41 (79) 123-45-67?`,
      '+41 (79) 123-45-67',
    ],
    ['who has 079 123 45 67?', '079 123 45 67'],
    ['who is +1 415-555-0100 x12', '+1 415-555-0100'],
  ])('phone: %j → %j', (question, term) => {
    expect(findLookupTerm(question)).toBe(term);
  });

  it.each([
    ['whose email is anna@example.com?', 'anna@example.com'],
    ['who is <Anna.Muster+crm@mail.example.ch>', 'Anna.Muster+crm@mail.example.ch'],
    ['find (jean-luc@exemple.fr)', 'jean-luc@exemple.fr'],
    ["what is anna@example.com's phone", 'anna@example.com'],
    ['what is anna@example.com’s phone?', 'anna@example.com'],
    ['who uses anna.2024@example.com', 'anna.2024@example.com'],
  ])('email: %j → %j', (question, term) => {
    expect(findLookupTerm(question)).toBe(term);
  });

  it('prefers the email over digits inside the same question', () => {
    expect(findLookupTerm('is 079 123 45 67 anna@example.com?')).toBe(
      'anna@example.com'
    );
  });

  it.each([
    'who did I meet in 2024?',
    'who did I meet since 2024-01-15?',
    'contacts added on 15.01.2024',
    'meetings on 15/01/2024',
    'who has 4567',
    'who did I meet in 2023-2024',
    'who did I meet in 2023 2024',
    'who did I meet in 2023 / 2024',
    'contacts from 01/2024',
    'since 2024/01',
    'meetings 2024-01-15 - 2024-02-01',
    'meetings 15.01.2024-20.01.2024',
    'companies with more than 1 000 000 employees',
    'revenue over 100000',
    'find 123456',
    'who works at Acme?',
    'find Anna Muster',
    'who is @anna on twitter',
    'email me at anna@',
    '',
  ])('not a lookup: %j', (question) => {
    expect(findLookupTerm(question)).toBeNull();
  });

  it('stays fast on a hostile input', () => {
    const hostile = `${'a'.repeat(5000)}@${'b.'.repeat(5000)} ${'1 '.repeat(5000)}`;
    const start = performance.now();
    findLookupTerm(hostile);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
