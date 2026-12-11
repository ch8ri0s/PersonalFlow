// SPDX-License-Identifier: EUPL-1.2
/** Step 1's contact form rules (Story 93.6). */
import { describe, expect, it } from 'vitest';
import {
  EMPTY_CONTACT_FORM,
  contactDisplayName,
  contactSaveOutcome,
  firstInvalidField,
  toContactData,
  validateContactForm,
} from '../contactFormModel';
import { afterContactSave } from '../useCreateContactRow';

const ada = {
  ...EMPTY_CONTACT_FORM,
  firstName: ' Ada ',
  lastName: 'Lovelace',
};

describe('contactFormModel', () => {
  it('requires both names (the create workflow rule) and nothing else', () => {
    expect(validateContactForm(EMPTY_CONTACT_FORM)).toEqual({
      firstName: 'required',
      lastName: 'required',
    });
    expect(validateContactForm({ ...ada, firstName: '   ' })).toEqual({
      firstName: 'required',
    });
    expect(validateContactForm(ada)).toEqual({});
  });

  it('checks a filled email only', () => {
    expect(validateContactForm({ ...ada, email: 'ada@' })).toEqual({
      email: 'emailInvalid',
    });
    expect(validateContactForm({ ...ada, email: ' ada@example.com ' })).toEqual(
      {}
    );
  });

  it('names the first invalid field in form order', () => {
    expect(
      firstInvalidField({ email: 'emailInvalid', lastName: 'required' })
    ).toBe('lastName');
    expect(firstInvalidField({})).toBeUndefined();
  });

  it('trims the payload and leaves blank optional fields out', () => {
    expect(
      toContactData({ ...ada, company: ' Analytical ', jobTitle: ' ' })
    ).toEqual({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: undefined,
      company: 'Analytical',
      jobTitle: undefined,
    });
    expect(contactDisplayName(ada)).toBe('Ada Lovelace');
  });

  it('reads the save result: failed, added or merged', () => {
    expect(contactSaveOutcome({ success: false })).toBeNull();
    expect(
      contactSaveOutcome({ success: true, data: { wasMerged: false } })
    ).toBe('added');
    expect(contactSaveOutcome({ success: true })).toBe('added');
    expect(
      contactSaveOutcome({ success: true, data: { wasMerged: true } })
    ).toBe('merged');
  });

  it('counts added contacts on the row, never merges', () => {
    const once = afterContactSave({ state: 'idle' }, 'added');
    expect(once).toEqual({ state: 'done', count: 1 });
    expect(afterContactSave(once, 'added')).toEqual({
      state: 'done',
      count: 2,
    });
    expect(afterContactSave(once, 'merged')).toEqual({
      state: 'done',
      count: 1,
    });
    expect(afterContactSave({ state: 'idle' }, 'merged')).toEqual({
      state: 'done',
      count: 0,
    });
  });
});
