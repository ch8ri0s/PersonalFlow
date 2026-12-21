// @vitest-environment happy-dom
/**
 * ContactModal against the REAL FormVariant / form / workflow hook.
 *
 * ContactModal.test.tsx mocks FormVariant, so validation, submit wiring and the
 * workflow-failure UX were never exercised. Only the IPC boundary is mocked
 * here (workflowContactClient.updateContact for edit, the unified mutation for
 * create).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const h = vi.hoisted(() => ({
  updateContact: vi.fn(),
  changeCompany: vi.fn(),
  createMutate: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => {
  const ipcStub = new Proxy(
    {},
    { get: () => vi.fn().mockResolvedValue({ success: true, data: null }) }
  );
  const named: Record<string, unknown> = {
    workflowContactClient: { updateContact: h.updateContact },
    contactClient: { changeCompany: h.changeCompany },
  };
  return new Proxy(
    {},
    {
      // vitest asks `'name' in mock` before reading an export.
      has: () => true,
      get: (_t, prop: string) =>
        prop === '__esModule' ? false : (named[prop] ?? ipcStub),
    }
  );
});

// Create goes through the unified mutation (dataService.query).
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

type Props = React.ComponentProps<typeof ContactModal>;

function setup(overrides: Partial<Props> = {}) {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <ContactModal
      open
      mode="create"
      onOpenChange={onOpenChange}
      onSubmit={onSubmit}
      {...(overrides as object)}
    />
  );
  return { onSubmit, onOpenChange, user: userEvent.setup() };
}

const submitButton = (name: RegExp) => screen.getByRole('button', { name });
const firstName = () => screen.getByLabelText(/first name/i);
const lastName = () => screen.getByLabelText(/last name/i);

describe('ContactModal with the real form — create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.createMutate.mockResolvedValue({ contactId: 'new-1' });
  });

  it('renders the add form with an enabled submit button', () => {
    setup();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Add Contact')).toBeInTheDocument();
    expect(submitButton(/create contact/i)).toBeEnabled();
  });

  it('empty first and last name: shows both errors, calls nothing', async () => {
    const { user, onSubmit, onOpenChange } = setup();
    await user.click(submitButton(/create contact/i));

    expect(await screen.findByText('First name is required')).toBeVisible();
    expect(screen.getByText('Last name is required')).toBeVisible();
    expect(h.createMutate).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('an invalid email blocks the submit and names the row', async () => {
    const { user } = setup();
    await user.type(firstName(), 'Ada');
    await user.type(lastName(), 'Lovelace');
    await user.type(
      screen.getAllByPlaceholderText(/email/i)[0],
      'not-an-email'
    );
    await user.click(submitButton(/create contact/i));

    expect(await screen.findByText(/Invalid email format/)).toBeVisible();
    expect(h.createMutate).not.toHaveBeenCalled();
  });

  it('clears a field error as soon as the field is corrected', async () => {
    const { user } = setup();
    await user.click(submitButton(/create contact/i));
    expect(await screen.findByText('First name is required')).toBeVisible();

    await user.type(firstName(), 'A');
    expect(
      screen.queryByText('First name is required')
    ).not.toBeInTheDocument();
    expect(screen.getByText('Last name is required')).toBeVisible();
  });

  it('valid data: workflow gets the mapped payload, then onSubmit and close', async () => {
    const { user, onSubmit, onOpenChange } = setup();
    await user.type(firstName(), 'Ada');
    await user.type(lastName(), 'Lovelace');
    await user.type(
      screen.getAllByPlaceholderText(/email/i)[0],
      'ada@example.com'
    );
    await user.click(submitButton(/create contact/i));

    await waitFor(() => expect(h.createMutate).toHaveBeenCalledTimes(1));
    const query = h.createMutate.mock.calls[0][0];
    expect(query.entityType).toBe('contact');
    expect(query.operation).toBe('create');
    // Backend payload is snake_case (AD-5 bridge); the form's camelCase is mapped.
    expect(query.data.streamlinedData).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
    expect(JSON.stringify(query.data.streamlinedData)).toContain(
      'ada@example.com'
    );
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('a duplicate-confirmation response does not close the modal or call onSubmit', async () => {
    h.createMutate.mockResolvedValue({
      contactId: undefined,
      requiresConfirmation: true,
      confirmationData: { type: 'duplicate', duplicates: [] },
    });
    const { user, onSubmit, onOpenChange } = setup();
    await user.type(firstName(), 'Ada');
    await user.type(lastName(), 'Lovelace');
    await user.click(submitButton(/create contact/i));

    await waitFor(() => expect(h.createMutate).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('Cancel closes without touching the workflow', async () => {
    const { user, onSubmit, onOpenChange } = setup();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(h.createMutate).not.toHaveBeenCalled();
  });
});

describe('ContactModal with the real form — update', () => {
  const initialData = { firstName: 'Ada', lastName: 'Lovelace' };
  beforeEach(() => {
    vi.clearAllMocks();
    h.updateContact.mockResolvedValue({ success: true });
  });

  const setupEdit = () =>
    setup({
      mode: 'update',
      contactId: 'c-1',
      initialData,
      displayMode: 'simple',
    });

  it('renders the edit form pre-filled', () => {
    setupEdit();
    expect(screen.getByText('Edit Contact')).toBeInTheDocument();
    expect(firstName()).toHaveValue('Ada');
    expect(lastName()).toHaveValue('Lovelace');
    expect(submitButton(/update contact/i)).toBeEnabled();
  });

  it('clearing the last name shows the required error and does not save', async () => {
    const { user, onSubmit } = setupEdit();
    await user.clear(lastName());
    await user.click(submitButton(/update contact/i));

    expect(await screen.findByText('Last name is required')).toBeVisible();
    expect(h.updateContact).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('saves via workflowContactClient.updateContact with the contact id, then closes', async () => {
    const { user, onSubmit, onOpenChange } = setupEdit();
    await user.clear(lastName());
    await user.type(lastName(), 'King');
    await user.click(submitButton(/update contact/i));

    await waitFor(() => expect(h.updateContact).toHaveBeenCalledTimes(1));
    const arg = h.updateContact.mock.calls[0][0];
    expect(arg.contactId).toBe('c-1');
    expect(JSON.stringify(arg.contactData)).toContain('King');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('a rejected update keeps the modal open and the edits, and does not report success', async () => {
    h.updateContact.mockResolvedValue({ success: false, error: 'Disk full' });
    const { user, onSubmit, onOpenChange } = setupEdit();
    await user.clear(lastName());
    await user.type(lastName(), 'King');
    await user.click(submitButton(/update contact/i));

    await waitFor(() => expect(h.updateContact).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(lastName()).toHaveValue('King');
  });

  // Regression: FormVariant used to clear (never set) validationErrors.submit,
  // so a rejected save left the modal open with no message.
  it('shows the user the error when the update is rejected', async () => {
    h.updateContact.mockResolvedValue({ success: false, error: 'Disk full' });
    const { user } = setupEdit();
    await user.click(submitButton(/update contact/i));
    await waitFor(() => expect(h.updateContact).toHaveBeenCalled());
    // Preconditions: the modal and form are still mounted, so a failure below
    // is the missing error message, not a crash or an unmounted form.
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(lastName()).toHaveValue('Lovelace');
    expect(await screen.findByText(/Disk full/)).toBeVisible();
  });

  it('shows the user the error when the create is rejected', async () => {
    h.createMutate.mockRejectedValue(new Error('Database locked'));
    const { user } = setup();
    await user.type(firstName(), 'Ada');
    await user.type(lastName(), 'Lovelace');
    await user.click(submitButton(/create contact/i));
    await waitFor(() => expect(h.createMutate).toHaveBeenCalled());
    // Preconditions: the modal and form are still mounted with the user's data.
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(lastName()).toHaveValue('Lovelace');
    expect(await screen.findByText(/Database locked/)).toBeVisible();
  });

  it('a retry after a rejected save clears the old error and succeeds', async () => {
    h.updateContact
      .mockResolvedValueOnce({ success: false, error: 'Disk full' })
      .mockResolvedValueOnce({ success: true });
    const { user, onSubmit } = setupEdit();
    await user.click(submitButton(/update contact/i));
    expect(await screen.findByText(/Disk full/)).toBeVisible();

    await user.click(submitButton(/update contact/i));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Disk full/)).not.toBeInTheDocument();
  });

  it('announces a rejected save to assistive tech via role="alert"', async () => {
    h.updateContact.mockResolvedValue({ success: false, error: 'Disk full' });
    const { user } = setupEdit();
    await user.click(submitButton(/update contact/i));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Disk full');
  });

  it('an empty backend error shows the localized workflow message, not a raw key', async () => {
    h.updateContact.mockResolvedValue({ success: false, error: '' });
    const { user } = setupEdit();
    await user.click(submitButton(/update contact/i));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to update contact'
    );
  });

  it('falls back to the localized generic message when the failure carries no text at all', async () => {
    h.updateContact.mockRejectedValue(new Error(''));
    const { user, onSubmit } = setupEdit();
    await user.click(submitButton(/update contact/i));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to save contact'
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
