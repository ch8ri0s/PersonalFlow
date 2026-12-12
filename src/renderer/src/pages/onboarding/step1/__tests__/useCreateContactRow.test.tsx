// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The "Create a contact" row and step 1's contact form (Story 93.6): the I/O
 * matrix rows (open, blank save, bad email, save failure, saved, merged, Add
 * another, Back to choices) through the real form, with the create client
 * mocked.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createContact = vi.hoisted(() => vi.fn());
const warn = vi.hoisted(() => vi.fn());

vi.mock('../../../../utils/logger', () => ({
  logger: { warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../../../ipc/clients', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../ipc/clients')>();
  return {
    ...actual,
    workflowContactClient: { ...actual.workflowContactClient, createContact },
  };
});

import { ChoiceRow } from '../../../../components/setup/ChoiceRow';
import { getWayInState, resetWaysInSession } from '../waysInSession';
import { useCreateContactRow } from '../useCreateContactRow';

const Harness = ({ storedCount = 0 }: { storedCount?: number | null }) => {
  const { formOpen, contactForm, ...row } = useCreateContactRow({
    storedCount,
  });
  return formOpen ? (
    contactForm
  ) : (
    <ul>
      <ChoiceRow
        id="way-in-createContact"
        title="Create a contact"
        detail="Type in one person's details."
        {...row}
      />
    </ul>
  );
};

const field = (label: RegExp) => screen.getByLabelText(label);
const type = (label: RegExp, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const openForm = async () => {
  click('Create a contact');
  await waitFor(() => expect(field(/^First name/)).toHaveFocus());
};
const fillAda = () => {
  type(/^First name/, 'Ada');
  type(/^Last name/, 'Lovelace');
  type(/^Company/, 'Analytical Engines');
};

describe('useCreateContactRow + ContactForm (Story 93.6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWaysInSession();
  });

  it('open: the form replaces the row, focus on First name; labels say "required"', async () => {
    render(<Harness />);
    await openForm();

    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    expect(field(/^First name/)).toHaveAccessibleName('First name required');
    expect(field(/^First name/)).toHaveAttribute('aria-required', 'true');
    expect(field(/^Email/)).not.toHaveAttribute('aria-required');
    expect(field(/^First name/)).toHaveAttribute('maxlength', '100');
    expect(field(/^Company/)).toHaveAttribute('maxlength', '200');
    expect(field(/^Email/)).not.toHaveAttribute('maxlength');
    expect(screen.getByTestId('create-contact-save')).toHaveTextContent('Save');
  });

  it('all blank: a message under each name, focus on First name, no save', async () => {
    render(<Harness />);
    await openForm();
    field(/^Company/).focus();
    click('Save');

    await waitFor(() => expect(field(/^First name/)).toHaveFocus());
    expect(field(/^First name/)).toHaveAttribute('aria-invalid', 'true');
    expect(field(/^First name/)).toHaveAccessibleDescription(
      'Enter a first name.'
    );
    expect(field(/^Last name/)).toHaveAccessibleDescription(
      'Enter a last name.'
    );
    expect(createContact).not.toHaveBeenCalled();

    type(/^First name/, 'A');
    expect(field(/^First name/)).not.toHaveAttribute('aria-invalid');
    expect(field(/^Last name/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('bad email only: focus on Email with its message', async () => {
    render(<Harness />);
    await openForm();
    fillAda();
    type(/^Email/, 'ada@');
    click('Save');

    await waitFor(() => expect(field(/^Email/)).toHaveFocus());
    expect(field(/^Email/)).toHaveAccessibleDescription(
      'Enter an email address like name@example.com, or leave it empty.'
    );
    expect(createContact).not.toHaveBeenCalled();
  });

  it.each([
    [
      'success:false',
      () => createContact.mockResolvedValue({ success: false }),
    ],
    ['a rejection', () => createContact.mockRejectedValue(new Error('ipc'))],
  ])(
    'save failure (%s): alert above Save, values kept, row unchanged',
    async (_name, arrange) => {
      arrange();
      render(<Harness />);
      await openForm();
      fillAda();
      click('Save');

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(
        'The contact was not saved. What you typed is still here; try Save again.'
      );
      expect(
        alert.compareDocumentPosition(screen.getByTestId('create-contact-save'))
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(field(/^First name/)).toHaveValue('Ada');
      expect(field(/^Company/)).toHaveValue('Analytical Engines');
      expect(getWayInState('createContact').state).toBe('idle');
    }
  );

  it.each([
    [
      'success:false',
      () =>
        createContact.mockResolvedValue({
          success: false,
          error:
            'Validation failed: Ada Lovelace <ada@example.com> at Analytical Engines',
        }),
    ],
    [
      'a rejection',
      () =>
        createContact.mockRejectedValue(
          new Error('Ada Lovelace ada@example.com Analytical Engines')
        ),
    ],
  ])(
    'save failure (%s) logs no typed value (no sensitive data to logs)',
    async (_name, arrange) => {
      arrange();
      render(<Harness />);
      await openForm();
      fillAda();
      type(/^Email/, 'ada@example.com');
      click('Save');
      await screen.findByRole('alert');

      expect(warn).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(warn.mock.calls);
      for (const value of [
        'Ada',
        'Lovelace',
        'ada@example.com',
        'Analytical',
      ]) {
        expect(logged).not.toContain(value);
      }
    }
  );

  it('saved: one create through the existing writer, focused line, Add another + Back to choices', async () => {
    createContact.mockResolvedValue({
      success: true,
      data: { wasMerged: false },
    });
    render(<Harness />);
    await openForm();
    fillAda();
    click('Save');

    const line = await screen.findByTestId('create-contact-saved-line');
    await waitFor(() => expect(line).toHaveFocus());
    expect(line).toHaveTextContent(
      'Ada Lovelace was added. Continue is available.'
    );
    expect(createContact).toHaveBeenCalledTimes(1);
    expect(createContact).toHaveBeenCalledWith({
      contact_data: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: undefined,
        company: 'Analytical Engines',
        jobTitle: undefined,
      },
    });
    expect(
      screen.getByRole('button', { name: 'Add another' })
    ).toBeInTheDocument();
    // One "Back to choices" on screen: no duplicate labels.
    expect(
      screen.getAllByRole('button', { name: 'Back to choices' })
    ).toHaveLength(1);
    expect(
      screen.queryByRole('button', { name: 'Continue' })
    ).not.toBeInTheDocument();
    expect(getWayInState('createContact')).toMatchObject({
      state: 'done',
      count: 1,
    });
  });

  it('merged: says the contact was already there and counts nothing', async () => {
    createContact.mockResolvedValue({
      success: true,
      data: { wasMerged: true },
    });
    render(<Harness />);
    await openForm();
    fillAda();
    click('Save');

    expect(
      await screen.findByTestId('create-contact-saved-line')
    ).toHaveTextContent(
      'Ada Lovelace was already in your contacts. The details were added to it.'
    );
    expect(getWayInState('createContact')).toMatchObject({ count: 0 });

    // Only merges this session: the row says no new contacts.
    click('Back to choices');
    await screen.findByRole('button', { name: 'Create a contact' });
    expect(screen.getByRole('listitem')).toHaveAttribute('data-state', 'done');
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Done: no new contacts'
    );
  });

  it('a second press while saving is ignored', async () => {
    let resolve: (value: unknown) => void = () => undefined;
    createContact.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<Harness />);
    await openForm();
    fillAda();
    click('Save');
    const saving = await screen.findByRole('button', { name: 'Saving…' });
    expect(saving).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(saving);
    expect(createContact).toHaveBeenCalledTimes(1);
    // Back is refused while the save runs (no lost outcome, no duplicate).
    const back = screen.getByRole('button', { name: 'Back to choices' });
    expect(back).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(back);
    expect(screen.getByTestId('create-contact-form')).toBeInTheDocument();
    resolve({ success: true, data: { wasMerged: false } });
    await screen.findByTestId('create-contact-saved-line');
  });

  it('Add another: an empty form with focus on First name; the row counts both', async () => {
    createContact.mockResolvedValue({
      success: true,
      data: { wasMerged: false },
    });
    render(<Harness />);
    await openForm();
    fillAda();
    click('Save');
    await screen.findByTestId('create-contact-saved-line');
    click('Add another');

    await waitFor(() => expect(field(/^First name/)).toHaveFocus());
    expect(field(/^First name/)).toHaveValue('');
    type(/^First name/, 'Charles');
    type(/^Last name/, 'Babbage');
    click('Save');
    await screen.findByTestId('create-contact-saved-line');
    click('Back to choices');

    const primary = await screen.findByRole('button', {
      name: 'Create a contact',
    });
    await waitFor(() => expect(primary).toHaveFocus());
    expect(screen.getByRole('listitem')).toHaveAttribute('data-state', 'done');
    expect(screen.getByRole('listitem')).toHaveTextContent(
      'Done: 2 contacts added'
    );
  });

  it('Back to choices from the form: the row as it was, with focus', async () => {
    render(<Harness />);
    await openForm();
    type(/^First name/, 'Ada');
    click('Back to choices');

    const primary = await screen.findByRole('button', {
      name: 'Create a contact',
    });
    await waitFor(() => expect(primary).toHaveFocus());
    expect(screen.getByRole('listitem')).toHaveAttribute('data-state', 'idle');

    // Re-activating opens an empty form.
    await openForm();
    expect(field(/^First name/)).toHaveValue('');
  });

  it('Save is the one primary button only while no contact is stored', async () => {
    const { rerender } = render(<Harness storedCount={0} />);
    await openForm();
    const save = screen.getByTestId('create-contact-save');
    expect(save.className).toContain('bg-setup-accent-orange');
    rerender(<Harness storedCount={3} />);
    expect(screen.getByTestId('create-contact-save').className).not.toContain(
      'bg-setup-accent-orange'
    );
  });
});
