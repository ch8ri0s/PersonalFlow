// @vitest-environment happy-dom
/**
 * FormVariantDialogs through the real ContactModal / FormVariant:
 * create → duplicate found → merge dialog → "Create Anyway" / cancel, plus the
 * generic confirmation dialog and its failure path.
 * (The update path performs no duplicate check: see the last test.)
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({ createMutate: vi.fn(), updateContact: vi.fn() }));

vi.mock('../../../../src/renderer/src/ipc/clients', () => {
  const ipcStub = new Proxy(
    {},
    { get: () => vi.fn().mockResolvedValue({ success: true, data: null }) }
  );
  const named: Record<string, unknown> = {
    workflowContactClient: { updateContact: h.updateContact },
  };
  return new Proxy(
    {},
    {
      has: () => true,
      get: (_t, prop: string) =>
        prop === '__esModule' ? false : (named[prop] ?? ipcStub),
    }
  );
});
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useUnifiedData',
  async () => ({
    ...(await vi.importActual<object>(
      '../../../../src/renderer/src/hooks/domain/useUnifiedData'
    )),
    useUnifiedMutation: () => ({
      mutate: h.createMutate,
      loading: false,
      error: null,
    }),
  })
);

import { ContactModal } from '../../../../src/renderer/src/components/ContactModal';

const duplicate = {
  id: 'dup-1',
  name: 'Ada Lovelace',
  firstName: 'Ada',
  lastName: 'Lovelace',
  confidence: 0.92,
  emails: [{ value: 'ada@example.com', isPrimary: true }],
  phones: [],
};

async function fillAndSubmit(
  user: ReturnType<typeof userEvent.setup>,
  submitName: RegExp
) {
  await user.type(screen.getByLabelText(/first name/i), 'Ada');
  await user.type(screen.getByLabelText(/last name/i), 'Lovelace');
  await user.click(screen.getByRole('button', { name: submitName }));
}

function setup(props: Record<string, unknown> = {}) {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ContactModal
      open
      mode="create"
      onOpenChange={onOpenChange}
      onSubmit={onSubmit}
      {...props}
    />
  );
  return { onSubmit, onOpenChange, user: userEvent.setup() };
}

describe('ContactModal duplicate dialogs (create)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('a duplicate opens the merge dialog and keeps the form modal open', async () => {
    h.createMutate.mockResolvedValueOnce({
      requiresConfirmation: true,
      confirmationData: { duplicates: [duplicate] },
    });
    const { user, onSubmit, onOpenChange } = setup();
    await fillAndSubmit(user, /create contact/i);

    expect(await screen.findByText('Merge Contacts')).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('"Create Anyway" re-creates with skipDuplicateCheck, then submits and closes', async () => {
    h.createMutate
      .mockResolvedValueOnce({
        requiresConfirmation: true,
        confirmationData: { duplicates: [duplicate] },
      })
      .mockResolvedValueOnce({ contactId: 'new-1' });
    const { user, onSubmit, onOpenChange } = setup();
    await fillAndSubmit(user, /create contact/i);

    const dialog = await screen.findByText('Merge Contacts');
    await user.click(
      within(dialog.closest('[role="dialog"]') as HTMLElement).getByRole(
        'button',
        { name: 'Create Anyway' }
      )
    );

    await waitFor(() => expect(h.createMutate).toHaveBeenCalledTimes(2));
    expect(h.createMutate.mock.calls[1][0].data.workflowOptions).toMatchObject({
      skipDuplicateCheck: true,
    });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('a failing "Create Anyway" does not close or report success', async () => {
    h.createMutate
      .mockResolvedValueOnce({
        requiresConfirmation: true,
        confirmationData: { duplicates: [duplicate] },
      })
      .mockRejectedValueOnce(new Error('db down'));
    const { user, onSubmit, onOpenChange } = setup();
    await fillAndSubmit(user, /create contact/i);
    await user.click(
      await screen.findByRole('button', { name: 'Create Anyway' })
    );

    await waitFor(() => expect(h.createMutate).toHaveBeenCalledTimes(2));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    // The failure is surfaced on the form instead of being swallowed.
    expect(await screen.findByText('db down')).toBeInTheDocument();
  });

  it('a dialog flow failing with an empty-message Error shows the generic message', async () => {
    h.createMutate
      .mockResolvedValueOnce({
        requiresConfirmation: true,
        confirmationData: { duplicates: [duplicate] },
      })
      .mockRejectedValueOnce(new Error(''));
    const { user, onSubmit } = setup();
    await fillAndSubmit(user, /create contact/i);
    await user.click(
      await screen.findByRole('button', { name: 'Create Anyway' })
    );

    expect(await screen.findByText('Failed to save contact')).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('going Back from the merge dialog creates nothing', async () => {
    h.createMutate.mockResolvedValueOnce({
      requiresConfirmation: true,
      confirmationData: { duplicates: [duplicate] },
    });
    const { user, onSubmit } = setup();
    await fillAndSubmit(user, /create contact/i);
    await screen.findByText('Merge Contacts');
    await user.click(screen.getByRole('button', { name: 'Back' }));

    expect(h.createMutate).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a confirmation without duplicates shows the generic dialog; proceeding creates', async () => {
    h.createMutate
      .mockResolvedValueOnce({
        requiresConfirmation: true,
        confirmationData: { message: 'Please confirm' },
      })
      .mockResolvedValueOnce({ contactId: 'new-2' });
    const { user, onSubmit } = setup();
    await fillAndSubmit(user, /create contact/i);

    expect(await screen.findByText('Please confirm')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Create Anyway' }));

    await waitFor(() => expect(h.createMutate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });

  it('update mode runs no duplicate check: changing the email saves directly', async () => {
    h.updateContact.mockResolvedValue({ success: true });
    const { user, onSubmit } = setup({
      mode: 'update',
      contactId: 'c-1',
      initialData: { firstName: 'Ada', lastName: 'Lovelace' },
    });
    await user.type(
      screen.getAllByPlaceholderText(/email/i)[0],
      'taken@example.com'
    );
    await user.click(screen.getByRole('button', { name: /update contact/i }));

    await waitFor(() => expect(h.updateContact).toHaveBeenCalled());
    expect(h.createMutate).not.toHaveBeenCalled();
    expect(screen.queryByText('Merge Contacts')).not.toBeInTheDocument();
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });
});
