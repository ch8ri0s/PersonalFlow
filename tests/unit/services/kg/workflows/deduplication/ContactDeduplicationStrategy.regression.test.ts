// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { calculateFullNameSimilarity } from '../../../../../../src/services/kg/workflows/deduplication/scoring/contactNameSimilarity';
import { phoneticSimilarity } from '../../../../../../src/services/kg/workflows/deduplication/scoring/phoneticMatching';
import type { Entity } from '../../../../../../src/types/kg';

describe('ContactDeduplicationStrategy regression coverage', () => {
  it('retains secondary email and phone values as dedupe keys', () => {
    const strategy = new ContactDeduplicationStrategy();
    const contact: Entity = {
      id: 'contact-multiple-methods',
      type: 'Contact',
      properties: {
        emails: [
          {
            address: 'primary@example.com',
            is_primary: true,
            type: 'work',
          },
          { value: 'PRIMARY@example.com', type: 'other' },
          { value: 'secondary@example.net', type: 'personal' },
        ],
        phones: [
          { number: '+1 202 555 0100', is_primary: true, type: 'work' },
          { value: '+1-202-555-0100', type: 'other' },
          { value: '+41 44 668 18 00', type: 'personal' },
        ],
      },
    };

    const normalized = strategy.normalizeEntity(contact);

    expect(normalized.dedupeKeys.email_keys).toHaveLength(2);
    expect(new Set(normalized.dedupeKeys.email_keys).size).toBe(2);
    expect(normalized.dedupeKeys.phone_keys).toHaveLength(2);
    expect(new Set(normalized.dedupeKeys.phone_keys).size).toBe(2);
  });

  it('uses aligned Double Metaphone primary and alternate matches', () => {
    expect(phoneticSimilarity('Smith', 'Smyth')).toBe(1);
    expect(phoneticSimilarity('Schmidt', 'Smith')).toBe(0.8);
    expect(phoneticSimilarity('Smith', 'Schmidt')).toBe(0.8);
  });

  it('recognizes a source that reverses first and last names', () => {
    expect(
      calculateFullNameSimilarity('Ada', 'Lovelace', 'Lovelace', 'Ada')
    ).toBe(1);
  });
});
