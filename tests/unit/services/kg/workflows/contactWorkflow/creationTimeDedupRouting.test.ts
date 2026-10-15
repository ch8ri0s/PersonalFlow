// SPDX-License-Identifier: EUPL-1.2
/**
 * gatherDedupeKeyInput — the creation-time hash-dedup input (moved out of
 * `ContactCreationWorkflow` in Story 54.2 to keep that file under its
 * `max-lines` budget): the scalar email/phone lead, the arrays follow, and
 * blanks never become keys.
 */
import { describe, it, expect } from 'vitest';
import { gatherDedupeKeyInput } from '../../../../../../src/services/kg/workflows/contactWorkflow/creation/creationTimeDedupRouting';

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
