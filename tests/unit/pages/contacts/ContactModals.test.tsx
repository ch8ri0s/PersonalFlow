// @vitest-environment happy-dom
/**
 * ContactModals — the add/edit wrapper on the contacts list page (was 0%).
 *
 * G7: `handleEditSubmit` only closes the modal. These tests prove that is NOT a
 * silent drop: the real FormVariant performs the write
 * (workflowContactClient.updateContact) before it ever calls onSubmit, so the
 * wrapper's job is just close (+ refetch on create).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  updateContact: vi.fn(),
  createMutate: vi.fn(),
}));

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

import { ContactModals } from '../../../../src/renderer/src/pages/contacts/ContactModals';
import type { Contact } from '../../../../src/renderer/src/types';

const contact = {
  id: 'c-1',
  firstName: 'Ada',
  lastName: 'Lovelace',
  company: 'Analytical Engines',
  jobTitle: 'Mathematician',
  linkedin: 'https://www.linkedin.com/in/ada',
  emails: [
    { id: 'e1', email: 'ada@example.com', isPrimary: true, type: 'work' },
  ],
  phones: [],
} as unknown as Contact;

function setup(props: Partial<React.ComponentProps<typeof ContactModals>>) {
  const onCloseModals = vi.fn();
  const refetch = vi.fn();
  render(
    <ContactModals
      showAddModal={false}
      showEditModal={false}
      editingContact={null}
      onCloseModals={onCloseModals}
      refetch={refetch}
      {...props}
    />
  );
  return { onCloseModals, refetch, user: userEvent.setup() };
}

describe('ContactModals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.updateContact.mockResolvedValue({ success: true });
    h.createMutate.mockResolvedValue({ contactId: 'new-1' });
  });

  it('renders nothing when both modals are closed', () => {
    setup({});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not open the edit modal without an editing contact', () => {
    setup({ showEditModal: true, editingContact: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('add', () => {
    it('opens the add modal, seeds initialContactData', () => {
      setup({
        showAddModal: true,
        initialContactData: { firstName: 'Grace', lastName: 'Hopper' },
      });
      expect(screen.getByText('Add Contact')).toBeInTheDocument();
      expect(screen.getByLabelText(/first name/i)).toHaveValue('Grace');
      expect(screen.getByLabelText(/last name/i)).toHaveValue('Hopper');
    });

    it('creates through the workflow, then refetches and closes', async () => {
      const { user, refetch, onCloseModals } = setup({
        showAddModal: true,
        initialContactData: { firstName: 'Grace', lastName: 'Hopper' },
      });
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      await waitFor(() => expect(h.createMutate).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
      expect(onCloseModals).toHaveBeenCalled();
    });

    it('does not refetch when the workflow fails', async () => {
      h.createMutate.mockRejectedValue(new Error('fail'));
      const { user, refetch } = setup({
        showAddModal: true,
        initialContactData: { firstName: 'Grace', lastName: 'Hopper' },
      });
      await user.click(screen.getByRole('button', { name: /create contact/i }));

      await waitFor(() => expect(h.createMutate).toHaveBeenCalled());
      expect(refetch).not.toHaveBeenCalled();
    });

    it('works without a refetch callback', async () => {
      const { user, onCloseModals } = setup({
        showAddModal: true,
        refetch: undefined,
        initialContactData: { firstName: 'Grace', lastName: 'Hopper' },
      });
      await user.click(screen.getByRole('button', { name: /create contact/i }));
      await waitFor(() => expect(onCloseModals).toHaveBeenCalled());
    });

    it('Cancel closes without creating', async () => {
      const { user, onCloseModals, refetch } = setup({ showAddModal: true });
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCloseModals).toHaveBeenCalled();
      expect(h.createMutate).not.toHaveBeenCalled();
      expect(refetch).not.toHaveBeenCalled();
    });
  });

  describe('edit (G7)', () => {
    const edit = () => setup({ showEditModal: true, editingContact: contact });

    it('opens pre-filled from the contact', () => {
      edit();
      expect(screen.getByText('Edit Contact')).toBeInTheDocument();
      expect(screen.getByLabelText(/first name/i)).toHaveValue('Ada');
      expect(screen.getByLabelText(/last name/i)).toHaveValue('Lovelace');
    });

    it('a save really writes: updateContact is called for this contact, then the modal closes', async () => {
      const { user, onCloseModals } = edit();
      const last = screen.getByLabelText(/last name/i);
      await user.clear(last);
      await user.type(last, 'King');
      await user.click(screen.getByRole('button', { name: /update contact/i }));

      await waitFor(() => expect(h.updateContact).toHaveBeenCalledTimes(1));
      const arg = h.updateContact.mock.calls[0][0];
      expect(arg.contactId).toBe('c-1');
      expect(arg.contactData.last_name).toBe('King');
      await waitFor(() => expect(onCloseModals).toHaveBeenCalled());
    });

    it('a rejected save does NOT close the modal (edits are not dropped)', async () => {
      h.updateContact.mockResolvedValue({ success: false, error: 'nope' });
      const { user, onCloseModals } = edit();
      await user.click(screen.getByRole('button', { name: /update contact/i }));

      await waitFor(() => expect(h.updateContact).toHaveBeenCalled());
      expect(onCloseModals).not.toHaveBeenCalled();
    });

    it('Cancel closes without writing', async () => {
      const { user, onCloseModals } = edit();
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(onCloseModals).toHaveBeenCalled();
      expect(h.updateContact).not.toHaveBeenCalled();
    });

    // KNOWN BUG: helpers/contactDataMapper.ts emits `linkedInUrl` (capital I)
    // but the form reads `linkedinUrl`, so the edit modal opens with an empty
    // LinkedIn field even though the contact has one. `it.fails` keeps the
    // assertion intact and turns red when the mapper is fixed (then drop
    // `.fails`).
    it.fails(
      'shows the contact stored LinkedIn URL in the edit form',
      async () => {
        const { user } = edit();
        await user.click(
          screen.getByRole('button', { name: /show advanced options/i })
        );
        // Precondition: the field exists, so a failure below is the wrong value.
        const linkedin = await screen.findByLabelText('LinkedIn URL');
        expect(linkedin).toBeInTheDocument();
        expect(linkedin).toHaveValue('https://www.linkedin.com/in/ada');
      }
    );
  });

  describe('focus restoration', () => {
    it('returns focus to the trigger when the add modal closes', async () => {
      const onCloseModals = vi.fn();
      const props = {
        showEditModal: false,
        editingContact: null,
        onCloseModals,
      };
      const { rerender } = render(
        <>
          <button data-testid="trigger">Add</button>
          <ContactModals {...props} showAddModal={false} />
        </>
      );
      const trigger = screen.getByTestId('trigger');
      trigger.focus();

      rerender(
        <>
          <button data-testid="trigger">Add</button>
          <ContactModals {...props} showAddModal />
        </>
      );
      await screen.findByRole('dialog');
      rerender(
        <>
          <button data-testid="trigger">Add</button>
          <ContactModals {...props} showAddModal={false} />
        </>
      );

      await waitFor(() => expect(screen.getByTestId('trigger')).toHaveFocus());
    });
  });
});
