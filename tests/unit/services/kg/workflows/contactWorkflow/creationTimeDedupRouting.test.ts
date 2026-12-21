// SPDX-License-Identifier: EUPL-1.2
/**
 * gatherDedupeKeyInput — the creation-time hash-dedup input (moved out of
 * `ContactCreationWorkflow` in Story 54.2 to keep that file under its
 * `max-lines` budget): the scalar email/phone lead, the arrays follow, and
 * blanks never become keys.
 *
 * scoreBestMatchCandidate (DW-359) — the creation-time check scores through
 * the shared pair builder (`buildFsPair`, also used by the sweep and the
 * scan), so a role or automated mailbox is no email evidence: neither a
 * match nor a mismatch. (Tested here, through an entry point, because the
 * ADR-009 gate keeps `scoring/` imports out of the dedup unit directory.)
 */
import { describe, it, expect, vi } from 'vitest';
import {
  gatherDedupeKeyInput,
  scoreBestMatchCandidate,
} from '../../../../../../src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting';
import { UnifiedDedupMatcher } from '../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import type { Entity } from '../../../../../../src/types/kg';

describe('gatherDedupeKeyInput', () => {
  it('puts the scalar email/phone first, then every array entry', () => {
    expect(
      gatherDedupeKeyInput({
        first_name: 'Ada',
        email: 'ada@example.com',
        emails: [{ address: 'ada.work@example.com' }],
        phone: '+41791234567',
        phones: [{ number: '+41221234567' }],
      })
    ).toEqual({
      primaryEmail: 'ada@example.com',
      primaryPhone: '+41791234567',
      allEmails: ['ada@example.com', 'ada.work@example.com'],
      allPhones: ['+41791234567', '+41221234567'],
    });
  });

  it('arrays alone (the contact-sync shape) still feed allEmails/allPhones', () => {
    expect(
      gatherDedupeKeyInput({
        first_name: 'Mom',
        emails: [{ address: 'mom@example.com', is_primary: true }],
        phones: [{ number: '+41791234567', is_primary: true }],
      })
    ).toEqual({
      primaryEmail: '',
      primaryPhone: '',
      allEmails: ['mom@example.com'],
      allPhones: ['+41791234567'],
    });
  });

  it('a contact without any method yields empty keys', () => {
    expect(gatherDedupeKeyInput({ first_name: 'Solo' })).toEqual({
      primaryEmail: '',
      primaryPhone: '',
      allEmails: [],
      allPhones: [],
    });
  });
});

describe('scoreBestMatchCandidate (DW-359 role mailboxes)', () => {
  function score(
    newContact: Record<string, unknown>,
    candidateProperties: Record<string, unknown>
  ) {
    const matcher = new UnifiedDedupMatcher();
    const scorePair = vi.spyOn(matcher, 'scorePair');
    const candidate = {
      id: 'candidate',
      type: 'Contact',
      name: 'Ada Lovelace',
      properties: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        ...candidateProperties,
      },
    } as unknown as Entity;
    const result = scoreBestMatchCandidate(
      matcher,
      { first_name: 'Ada', last_name: 'Lovelace', ...newContact } as never,
      candidate
    );
    const [newRecord, candidateRecord] = scorePair.mock.calls[0];
    return {
      emails: [newRecord.email, candidateRecord.email],
      email: result?.fieldBreakdown.find((entry) => entry.field === 'email')
        ?.agreement,
    };
  }

  it('two contacts sharing only info@acme.com score email as missing, not agree', () => {
    const { emails, email } = score(
      { email: 'info@acme.com' },
      { email: 'Info@Acme.com' }
    );

    expect(emails).toEqual([null, null]);
    expect(email).toBe('missing');
  });

  it('a role precedence plus a shared personal address scores agree on the personal one', () => {
    const { emails, email } = score(
      {
        email: 'info@acme.com',
        emails: [{ address: 'info@acme.com' }, { address: 'ada@acme.com' }],
      },
      { email: 'info@acme.com', emails: [{ address: 'ADA@acme.com' }] }
    );

    expect(emails).toEqual(['ada@acme.com', 'ADA@acme.com']);
    expect(email).toBe('agree');
  });

  it('a role precedence with no shared address falls back to the first non-role address, so a real mismatch scores disagree', () => {
    const { emails, email } = score(
      {
        email: 'info@acme.com',
        emails: [{ address: 'info@acme.com' }, { address: 'ada@x.ch' }],
      },
      { email: 'bob@y.ch' }
    );

    expect(emails).toEqual(['ada@x.ch', 'bob@y.ch']);
    expect(email).toBe('disagree');
  });

  it('a contact whose only address is a role address gets no email', () => {
    const { emails, email } = score(
      { email: 'team+eu@acme.com' },
      { email: 'ada@lovelace.org' }
    );

    expect(emails).toEqual([null, 'ada@lovelace.org']);
    expect(email).toBe('missing');
  });

  it('personal addresses are unchanged: shared agrees, different disagrees', () => {
    expect(
      score({ email: 'ada@acme.com' }, { email: 'ada@acme.com' }).email
    ).toBe('agree');
    expect(
      score({ email: 'ada@acme.com' }, { email: 'ada@lovelace.org' }).email
    ).toBe('disagree');
  });
});
