// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.1 — the one person-to-person vocabulary. Locks the list, the
 * symmetric set, the inverse map and the en/fr wording keys.
 */
import { describe, it, expect } from 'vitest';
import {
  INVERSE_PERSON_RELATION,
  PERSON_RELATION_PHRASES,
  PERSON_RELATION_TYPES,
  SYMMETRIC_PERSON_RELATION_TYPES,
  isPersonRelationType,
  personRelationLabelKey,
  reversePersonRelationType,
} from '../../../../src/shared/relations/personRelationTypes';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

function lookup(locale: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      locale
    );
}

describe('PERSON_RELATION_TYPES (Story 95.1)', () => {
  it('lists exactly the ten person-to-person types', () => {
    expect([...PERSON_RELATION_TYPES].sort()).toEqual(
      [
        'knows',
        'colleague_of',
        'classmate_of',
        'neighbor_of',
        'family_of',
        'reports_to',
        'manages',
        'mentored_by',
        'referred_by',
        'introduced_by',
      ].sort()
    );
  });

  it('marks exactly the five symmetric types', () => {
    expect([...SYMMETRIC_PERSON_RELATION_TYPES].sort()).toEqual(
      [
        'knows',
        'colleague_of',
        'classmate_of',
        'neighbor_of',
        'family_of',
      ].sort()
    );
  });

  it('pairs reports_to and manages as inverses, round-trip', () => {
    expect(INVERSE_PERSON_RELATION).toEqual({
      reports_to: 'manages',
      manages: 'reports_to',
    });
    for (const [type, inverse] of Object.entries(INVERSE_PERSON_RELATION)) {
      expect(
        INVERSE_PERSON_RELATION[inverse as keyof typeof INVERSE_PERSON_RELATION]
      ).toBe(type);
    }
  });

  it('reverse type: itself when symmetric, the inverse for reports_to/manages, null otherwise', () => {
    expect(reversePersonRelationType('knows')).toBe('knows');
    expect(reversePersonRelationType('family_of')).toBe('family_of');
    expect(reversePersonRelationType('reports_to')).toBe('manages');
    expect(reversePersonRelationType('manages')).toBe('reports_to');
    expect(reversePersonRelationType('mentored_by')).toBeNull();
    expect(reversePersonRelationType('referred_by')).toBeNull();
    expect(reversePersonRelationType('introduced_by')).toBeNull();
  });

  it('isPersonRelationType accepts members only', () => {
    for (const type of PERSON_RELATION_TYPES) {
      expect(isPersonRelationType(type)).toBe(true);
    }
    for (const other of ['colleagues', 'works_at', 'met_at', '', null, 1]) {
      expect(isPersonRelationType(other)).toBe(false);
    }
  });

  it('builds relationTypes.<type>.<side> label keys', () => {
    expect(personRelationLabelKey('reports_to', 'from')).toBe(
      'relationTypes.reports_to.from'
    );
    expect(personRelationLabelKey('reports_to', 'to')).toBe(
      'relationTypes.reports_to.to'
    );
  });

  it.each(PERSON_RELATION_TYPES)(
    'every type has en + fr wording for both sides: %s',
    (type) => {
      for (const side of ['from', 'to'] as const) {
        const key = personRelationLabelKey(type, side);
        for (const locale of [en, fr]) {
          const text = lookup(locale, key);
          expect(typeof text).toBe('string');
          expect((text as string).length).toBeGreaterThan(0);
        }
      }
    }
  );

  it('symmetric types are worded the same from both sides', () => {
    for (const type of SYMMETRIC_PERSON_RELATION_TYPES) {
      for (const locale of [en, fr]) {
        expect(lookup(locale, personRelationLabelKey(type, 'from'))).toBe(
          lookup(locale, personRelationLabelKey(type, 'to'))
        );
      }
      expect(PERSON_RELATION_PHRASES[type].from).toBe(
        PERSON_RELATION_PHRASES[type].to
      );
    }
  });

  it('inverse types swap their wording', () => {
    expect(PERSON_RELATION_PHRASES.reports_to.from).toBe(
      PERSON_RELATION_PHRASES.manages.to
    );
    expect(PERSON_RELATION_PHRASES.manages.from).toBe(
      PERSON_RELATION_PHRASES.reports_to.to
    );
    expect(lookup(en, 'relationTypes.reports_to.from')).toBe(
      lookup(en, 'relationTypes.manages.to')
    );
  });
});
