// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 49.3 — ContactInfoTab's hooks into the Profile Gaps panel:
 *   - `onFieldSaved` fires once, after `updateField` resolves, when the inline
 *     job title is saved (the panel refetches on it);
 *   - it does not fire for fields that cannot change a gap (location, bio),
 *     whose own kg:change already reaches the panel;
 *   - the inline job-title element `onAddRole` focuses is
 *     `data-testid="contact-job-title-field"`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';

const { updateFieldMock } = vi.hoisted(() => ({ updateFieldMock: vi.fn() }));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  contactEntityClient: { markVerified: vi.fn() },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));
vi.mock(
  '../../../../../src/renderer/src/hooks/contacts/useContactInlineEdit',
  () => ({ useContactInlineEdit: () => ({ updateField: updateFieldMock }) })
);
vi.mock('../../../../../src/renderer/src/components/ContactMethods', () => ({
  ContactMethodsList: () => <div data-testid="contact-methods" />,
}));
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/components/TagsDisplay',
  () => ({ TagsDisplay: () => <div data-testid="tags-display" /> })
);
vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ContactInfoTab } from '../../../../../src/renderer/src/components/ContactDetail/tabs/ContactInfoTab';
import type { Contact } from '../../../../../src/renderer/src/types/domain/contact';

const contact = { id: 'c1', firstName: 'Ada', jobTitle: '' } as Contact;

beforeEach(() => {
  updateFieldMock.mockReset();
});

describe('ContactInfoTab — Story 49.3 gap hooks', () => {
  it('renders the inline job-title element the role gap action focuses', () => {
    render(
      <ContactInfoTab contact={contact} setContact={vi.fn()} contactId="c1" />
    );

    expect(screen.getByTestId('contact-job-title-field')).toBeInTheDocument();
  });

  it('calls onFieldSaved once, after updateField resolves, on a job-title save', async () => {
    let resolveUpdate!: () => void;
    updateFieldMock.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveUpdate = resolve;
      })
    );
    const onFieldSaved = vi.fn();
    render(
      <ContactInfoTab
        contact={contact}
        setContact={vi.fn()}
        contactId="c1"
        onFieldSaved={onFieldSaved}
      />
    );

    fireEvent.click(screen.getByTestId('contact-job-title-field'));
    const input = await within(
      screen.getByTestId('contact-job-title')
    ).findByRole('textbox');
    fireEvent.change(input, { target: { value: 'CTO' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(updateFieldMock).toHaveBeenCalledWith('jobTitle', 'CTO')
    );
    expect(onFieldSaved).not.toHaveBeenCalled();

    resolveUpdate();

    await waitFor(() => expect(onFieldSaved).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['location', 'contact-location'],
    ['bio', 'contact-bio'],
  ])('does not call onFieldSaved on a %s save', async (field, testId) => {
    updateFieldMock.mockResolvedValue(undefined);
    const onFieldSaved = vi.fn();
    render(
      <ContactInfoTab
        contact={contact}
        setContact={vi.fn()}
        contactId="c1"
        onFieldSaved={onFieldSaved}
      />
    );

    fireEvent.click(screen.getByTestId(`${testId}-field`));
    const input = await within(screen.getByTestId(testId)).findByRole(
      'textbox'
    );
    fireEvent.change(input, { target: { value: 'Geneva' } });
    fireEvent.blur(input);

    await waitFor(() =>
      expect(updateFieldMock).toHaveBeenCalledWith(field, 'Geneva')
    );
    // Let the save settle: the field leaves edit mode once onSave resolved.
    await act(async () => {
      await updateFieldMock.mock.results[0].value;
    });
    await waitFor(() =>
      expect(
        within(screen.getByTestId(testId)).queryByRole('textbox')
      ).toBeNull()
    );
    expect(onFieldSaved).not.toHaveBeenCalled();
  });
});
