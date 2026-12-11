// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.6: a text hit is kept for a caller that may not see a kind only
 * if every query token still matches the contact with those values removed.
 */
import { describe, it, expect } from 'vitest';
import {
  matchesWithoutHiddenDetails,
  seesAllContactDetails,
} from '../../../../../src/services/kg/contacts/contactDetailBlind';

const BOTH_HIDDEN = { match_phones: false, match_emails: false };
const PHONES_HIDDEN = { match_phones: false, match_emails: true };
const EMAILS_HIDDEN = { match_phones: true, match_emails: false };

const ALICE = {
  name: 'Alicé Martin',
  properties: {
    email: 'alice.m@example.com',
    emails: [{ address: 'am@corp.example' }],
    work_email: 'a.martin@work.example',
    phone: '+41 79 123 45 67',
    phones: ['+41 21 000 00 00'],
    mobile_number: '078 111 22 33',
    fax: '022 000 11 22',
    job_title: 'Engineer',
    notes: 'Met at the 2024 summit',
  },
};

describe('matchesWithoutHiddenDetails', () => {
  it('drops a match that rests only on a hidden email, whatever the query shape', () => {
    for (const query of [
      'alice.m@example.com',
      'example.com',
      'alicé example.com',
      'corp.example',
      'work.example',
    ]) {
      expect(
        matchesWithoutHiddenDetails(ALICE, query, EMAILS_HIDDEN),
        query
      ).toBe(false);
    }
  });

  it('drops a match that rests only on a hidden phone, mobile or fax', () => {
    for (const query of ['79 123', '45 67', '21 000', '111 22', '000 11']) {
      expect(matchesWithoutHiddenDetails(ALICE, query, PHONES_HIDDEN)).toBe(
        false
      );
    }
  });

  it('keeps name and other-field matches, accent and case folded', () => {
    expect(matchesWithoutHiddenDetails(ALICE, 'alice', BOTH_HIDDEN)).toBe(true);
    expect(
      matchesWithoutHiddenDetails(ALICE, 'MARTIN engineer', BOTH_HIDDEN)
    ).toBe(true);
    expect(matchesWithoutHiddenDetails(ALICE, '2024', BOTH_HIDDEN)).toBe(true);
  });

  it('keeps the visible kind', () => {
    expect(matchesWithoutHiddenDetails(ALICE, '79 123', EMAILS_HIDDEN)).toBe(
      true
    );
    expect(
      matchesWithoutHiddenDetails(ALICE, 'example.com', PHONES_HIDDEN)
    ).toBe(true);
  });

  it('keeps nothing for a blank query or missing properties', () => {
    expect(matchesWithoutHiddenDetails(ALICE, '   ', BOTH_HIDDEN)).toBe(false);
    expect(
      matchesWithoutHiddenDetails({ name: 'Bob' }, 'bob', BOTH_HIDDEN)
    ).toBe(true);
    expect(
      matchesWithoutHiddenDetails(
        { name: null, properties: null },
        'bob',
        BOTH_HIDDEN
      )
    ).toBe(false);
  });
});

describe('seesAllContactDetails', () => {
  it('is true only when both kinds are visible', () => {
    expect(
      seesAllContactDetails({ match_phones: true, match_emails: true })
    ).toBe(true);
    expect(seesAllContactDetails(PHONES_HIDDEN)).toBe(false);
    expect(seesAllContactDetails(EMAILS_HIDDEN)).toBe(false);
  });
});

describe('matchesWithoutHiddenDetails: layered blinding (Story 90.6)', () => {
  const PIA = {
    name: 'Pia Number',
    properties: {
      notes: 'call 079 123 45 67 after six',
      contact_info: {
        primary: 'pia@x.example',
        nested: [{ v: '+41 21 000 11 22' }],
      },
      city: 'Lausanne',
    },
  };

  it('drops a hidden value stored under a key that does not look like one, at any depth', () => {
    expect(matchesWithoutHiddenDetails(PIA, '079 123', PHONES_HIDDEN)).toBe(
      false
    );
    expect(matchesWithoutHiddenDetails(PIA, '21 000', PHONES_HIDDEN)).toBe(
      false
    );
    expect(
      matchesWithoutHiddenDetails(PIA, 'pia@x.example', EMAILS_HIDDEN)
    ).toBe(false);
    expect(matchesWithoutHiddenDetails(PIA, 'x.example', EMAILS_HIDDEN)).toBe(
      false
    );
  });

  it('a query matching only a key or JSON syntax keeps nothing', () => {
    for (const query of [
      'email',
      'phone',
      'contact_info',
      'primary',
      '{',
      '":"',
    ]) {
      expect(
        matchesWithoutHiddenDetails(ALICE, query, BOTH_HIDDEN),
        query
      ).toBe(false);
      expect(matchesWithoutHiddenDetails(PIA, query, BOTH_HIDDEN), query).toBe(
        false
      );
    }
  });

  it('drops a name that carries a hidden kind', () => {
    const named = { name: 'carol@corp.example', properties: {} };
    expect(matchesWithoutHiddenDetails(named, 'carol', EMAILS_HIDDEN)).toBe(
      false
    );
    expect(matchesWithoutHiddenDetails(named, 'carol', PHONES_HIDDEN)).toBe(
      true
    );
  });

  it('matches on word and prefix boundaries, like FTS5', () => {
    expect(matchesWithoutHiddenDetails(PIA, 'laus', BOTH_HIDDEN)).toBe(true);
    expect(matchesWithoutHiddenDetails(PIA, 'sanne', BOTH_HIDDEN)).toBe(false);
    expect(matchesWithoutHiddenDetails(PIA, 'pia num', BOTH_HIDDEN)).toBe(true);
    expect(matchesWithoutHiddenDetails(PIA, 'pia.num', BOTH_HIDDEN)).toBe(true);
    expect(matchesWithoutHiddenDetails(PIA, 'num.pia', BOTH_HIDDEN)).toBe(
      false
    );
  });

  it('visible kinds still match through any key', () => {
    expect(matchesWithoutHiddenDetails(PIA, '079 123', EMAILS_HIDDEN)).toBe(
      true
    );
    expect(matchesWithoutHiddenDetails(PIA, 'x.example', PHONES_HIDDEN)).toBe(
      true
    );
  });
});
