// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 95.2 — the Relationships card on the contact profile: wording per
 * side, a collapsed "Past" group, the duplicate refusal shown in the dialog,
 * End without a confirmation, Delete with one, the contacts-only picker and
 * the refetch on a matching `kg:change`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  listForContact: vi.fn(),
  create: vi.fn(),
  end: vi.fn(),
  remove: vi.fn(),
  fullText: vi.fn(),
  confirm: vi.fn(),
  toastError: vi.fn(),
  changeListener: null as
    | null
    | ((
        changes: Array<{
          entityId: string;
          entityIds?: string[];
          operation: string;
        }>
      ) => void),
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  kgRelationClient: {
    listForContact: mocks.listForContact,
    create: mocks.create,
    end: mocks.end,
    delete: mocks.remove,
  },
  searchClient: { fullText: mocks.fullText },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: mocks.toastError }),
}));
vi.mock(
  '../../../../../src/renderer/src/hooks/ui/useConfirmationModal',
  () => ({
    useConfirmationModal: () => ({ confirm: mocks.confirm }),
  })
);
vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: {
    subscribe: (_type: string, cb: typeof mocks.changeListener) => {
      mocks.changeListener = cb;
      return () => {
        mocks.changeListener = null;
      };
    },
  },
}));

import { ContactRelationshipsCard } from '../../../../../src/renderer/src/components/ContactDetail/relationships/ContactRelationshipsCard';
import { RECORD_REFRESH_DEBOUNCE_MS } from '../../../../../src/renderer/src/hooks/domain/useRecordChangeRefresh';

const A = 'contact-a';

const reportsToBen = {
  relationId: 'r-ab',
  relationType: 'reports_to',
  side: 'from',
  otherContactId: 'contact-b',
  otherContactName: 'Ben Ortiz',
  isCurrent: true,
  createdAt: '2026-03-01T09:00:00.000Z',
  validTo: null,
};
const knowsCleoEnded = {
  relationId: 'r-ca',
  relationType: 'knows',
  side: 'to',
  otherContactId: 'contact-c',
  otherContactName: 'Cleo Diaz',
  isCurrent: false,
  createdAt: '2026-02-01T09:00:00.000Z',
  validTo: '2026-06-30',
};
const managedByAna = {
  ...reportsToBen,
  side: 'to',
  otherContactId: A,
  otherContactName: 'Ana Ruiz',
};

function renderCard(contactId = A, contactName = 'Ana Ruiz') {
  return render(
    <MemoryRouter>
      <ContactRelationshipsCard
        contactId={contactId}
        contactName={contactName}
      />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.changeListener = null;
  mocks.listForContact.mockResolvedValue({
    success: true,
    data: [reportsToBen, knowsCleoEnded],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ContactRelationshipsCard (Story 95.2)', () => {
  it('words each row from this contact’s side and links the other contact', async () => {
    renderCard();

    const row = await screen.findByTestId('relationship-row-r-ab');
    expect(row).toHaveTextContent('reports to Ben Ortiz');
    expect(
      within(row).getByRole('link', { name: 'Ben Ortiz' })
    ).toHaveAttribute('href', '/contacts/contact-b');
    expect(row).toHaveTextContent(/Added Mar 1, 2026/);
    expect(mocks.listForContact).toHaveBeenCalledWith({ contactId: A });
  });

  it('words the same relation from the other side on B', async () => {
    mocks.listForContact.mockResolvedValue({
      success: true,
      data: [managedByAna],
    });
    renderCard('contact-b', 'Ben Ortiz');

    expect(
      await screen.findByTestId('relationship-row-r-ab')
    ).toHaveTextContent('manages Ana Ruiz');
  });

  it('keeps ended relations in a collapsed Past group with their end date', async () => {
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');

    const toggle = screen.getByRole('button', { name: /Past \(1\)/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('relationship-row-r-ca')).toBeNull();

    fireEvent.click(toggle);

    const past = await screen.findByTestId('relationship-row-r-ca');
    expect(past).toHaveTextContent('knows Cleo Diaz');
    expect(past).toHaveTextContent(/Ended Jun 30, 2026/);
    // Past rows can be deleted but not ended again.
    expect(within(past).queryByRole('button', { name: /^End/ })).toBeNull();
    expect(
      within(past).getByRole('button', {
        name: 'Delete relationship: knows Cleo Diaz',
      })
    ).toBeInTheDocument();
  });

  it('shows the empty state with Add when there are no relations', async () => {
    mocks.listForContact.mockResolvedValue({ success: true, data: [] });
    renderCard();

    expect(await screen.findByText('No relationships yet')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add relationship' })
    ).toBeInTheDocument();
  });

  it('ends a relation without asking for confirmation', async () => {
    mocks.end.mockResolvedValue({ success: true, data: {} });
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'End relationship: reports to Ben Ortiz',
      })
    );

    await waitFor(() => expect(mocks.end).toHaveBeenCalledWith({ id: 'r-ab' }));
    expect(mocks.confirm).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.listForContact).toHaveBeenCalledTimes(2));
  });

  it('moves focus to Add after a successful End or Delete', async () => {
    mocks.end.mockResolvedValue({ success: true, data: {} });
    mocks.remove.mockResolvedValue({ success: true });
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');
    const add = screen.getByRole('button', { name: 'Add relationship' });

    const end = screen.getByRole('button', {
      name: 'End relationship: reports to Ben Ortiz',
    });
    end.focus();
    fireEvent.click(end);
    await waitFor(() => expect(add).toHaveFocus());

    screen
      .getByRole('button', {
        name: 'Delete relationship: reports to Ben Ortiz',
      })
      .focus();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete relationship: reports to Ben Ortiz',
      })
    );
    await act(async () => {
      await mocks.confirm.mock.calls[0][0].onConfirm();
    });
    await waitFor(() => expect(add).toHaveFocus());
  });

  it('refetches after a failed End, so a row changed elsewhere goes away', async () => {
    mocks.end.mockResolvedValue({ success: false, error: 'not found' });
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'End relationship: reports to Ben Ortiz',
      })
    );

    await waitFor(() => expect(mocks.listForContact).toHaveBeenCalledTimes(2));
  });

  it('toasts the translated message when ending fails', async () => {
    mocks.end.mockResolvedValue({
      success: false,
      error: 'Relation r-ab not found',
    });
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'End relationship: reports to Ben Ortiz',
      })
    );

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Could not end the relationship'
      )
    );
  });

  it('toasts the translated message when deleting fails', async () => {
    mocks.remove.mockResolvedValue({
      success: false,
      error: 'Relation r-ab not found',
    });
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete relationship: reports to Ben Ortiz',
      })
    );
    await act(async () => {
      await mocks.confirm.mock.calls[0][0].onConfirm();
    });

    expect(mocks.toastError).toHaveBeenCalledWith(
      'Could not delete the relationship'
    );
  });

  it('shows "No current relationships" above Past when only ended ones exist', async () => {
    mocks.listForContact.mockResolvedValue({
      success: true,
      data: [knowsCleoEnded],
    });
    renderCard();

    expect(
      await screen.findByText('No current relationships')
    ).toBeInTheDocument();
    expect(screen.queryByText('No relationships yet')).toBeNull();
    expect(
      screen.getByRole('button', { name: /Past \(1\)/ })
    ).toBeInTheDocument();
  });

  it('gives a Past row its own delete confirmation', async () => {
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');
    fireEvent.click(screen.getByRole('button', { name: /Past \(1\)/ }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Delete relationship: knows Cleo Diaz',
      })
    );

    const { message } = mocks.confirm.mock.calls[0][0];
    expect(message).toBe(
      '"knows Cleo Diaz" will be removed from both profiles, including its history under Past.'
    );
    expect(message).not.toMatch(/end it instead/);
  });

  it('deletes only after the confirmation is accepted', async () => {
    mocks.remove.mockResolvedValue({ success: true });
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete relationship: reports to Ben Ortiz',
      })
    );

    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.remove).not.toHaveBeenCalled(); // cancel → nothing changes
    const options = mocks.confirm.mock.calls[0][0];
    expect(options.title).toBe('Delete this relationship?');
    expect(options.variant).toBe('danger');

    await act(async () => {
      await options.onConfirm();
    });
    expect(mocks.remove).toHaveBeenCalledWith({ id: 'r-ab' });
  });

  it('refetches on a kg:change that touches this contact, not on others', async () => {
    renderCard();
    await screen.findByTestId('relationship-row-r-ab');
    vi.useFakeTimers();

    act(() => {
      mocks.changeListener?.([
        { entityId: 'someone-else', operation: 'updated' },
      ]);
      vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS + 10);
    });
    expect(mocks.listForContact).toHaveBeenCalledTimes(1);

    act(() => {
      mocks.changeListener?.([
        {
          entityId: 'contact-b',
          entityIds: ['contact-b', A],
          operation: 'updated',
        },
      ]);
      vi.advanceTimersByTime(RECORD_REFRESH_DEBOUNCE_MS + 10);
    });
    expect(mocks.listForContact).toHaveBeenCalledTimes(2);
  });

  describe('Add dialog', () => {
    async function openDialog() {
      renderCard();
      await screen.findByTestId('relationship-row-r-ab');
      fireEvent.click(screen.getByRole('button', { name: 'Add relationship' }));
      return screen.findByRole('dialog');
    }

    async function pickBen(dialog: HTMLElement) {
      mocks.fullText.mockResolvedValue({
        success: true,
        data: [
          { id: A, type: 'Contact', name: 'Ana Ruiz' },
          { id: 'contact-b', type: 'Contact', name: 'Ben Ortiz' },
          { id: 'acme', type: 'Company', name: 'Acme' },
        ],
      });
      fireEvent.change(within(dialog).getByLabelText('Contact'), {
        target: { value: 'Be' },
      });
      fireEvent.click(
        await within(dialog).findByRole('button', { name: 'Ben Ortiz' })
      );
    }

    function chooseType(dialog: HTMLElement, label: string) {
      const trigger = within(dialog).getByRole('combobox', {
        name: 'Relationship type',
      });
      fireEvent.keyDown(trigger, { key: 'Enter' });
      fireEvent.click(screen.getByRole('option', { name: label }));
    }

    it('has a description and labelled picker and type select', async () => {
      const dialog = await openDialog();
      expect(dialog).toHaveAccessibleDescription(
        'Choose a contact and how Ana Ruiz is related to them.'
      );
      expect(within(dialog).getByLabelText('Contact')).toBeInTheDocument();
      expect(
        within(dialog).getByRole('combobox', { name: 'Relationship type' })
      ).toBeInTheDocument();
    });

    it('searches contacts only, excludes this contact, and needs two characters', async () => {
      const dialog = await openDialog();
      mocks.fullText.mockResolvedValue({
        success: true,
        data: [
          { id: A, type: 'Contact', name: 'Ana Ruiz' },
          { id: 'contact-d', type: 'Contact', name: 'Dana Ng' },
          { id: 'acme', type: 'Company', name: 'Acme' },
        ],
      });
      const input = within(dialog).getByLabelText('Contact');

      fireEvent.change(input, { target: { value: 'a' } });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(mocks.fullText).not.toHaveBeenCalled();

      fireEvent.change(input, { target: { value: 'an' } });
      const results = await within(dialog).findByRole('list', {
        name: 'Matching contacts',
      });
      expect(mocks.fullText).toHaveBeenCalledWith({
        query: 'an',
        entityTypes: ['Contact'],
      });
      expect(
        within(results)
          .getAllByRole('button')
          .map((b) => b.textContent)
      ).toEqual(['Dana Ng']);
    });

    it('saves through create with this contact as from', async () => {
      mocks.create.mockResolvedValue({ success: true, data: { id: 'r-new' } });
      const dialog = await openDialog();
      await pickBen(dialog);
      chooseType(dialog, 'mentored by');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

      await waitFor(() =>
        expect(mocks.create).toHaveBeenCalledWith({
          fromEntityId: A,
          toEntityId: 'contact-b',
          relationType: 'mentored_by',
        })
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('keeps the dialog open and words a duplicate from the structured refusal', async () => {
      mocks.create.mockResolvedValue({
        success: false,
        error:
          'Ana Ruiz and Ben Ortiz are already recorded: Ben Ortiz manages Ana Ruiz',
        code: 'DUPLICATE_RELATION',
        details: {
          fromEntityId: 'contact-b',
          fromName: 'Ben Ortiz',
          toEntityId: A,
          toName: 'Ana Ruiz',
          relationType: 'manages',
          isEnded: false,
        },
      });
      const dialog = await openDialog();
      await pickBen(dialog);
      chooseType(dialog, 'reports to');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

      const alert = await within(dialog).findByRole('alert');
      expect(alert).toHaveTextContent(
        'Already recorded: Ben Ortiz manages Ana Ruiz.'
      );
      expect(alert).not.toHaveTextContent('Past');
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(mocks.toastError).not.toHaveBeenCalled();
    });

    it('adds the Past guidance when the duplicate has ended', async () => {
      mocks.create.mockResolvedValue({
        success: false,
        error: 'english text',
        code: 'DUPLICATE_RELATION',
        details: {
          fromEntityId: 'contact-b',
          fromName: 'Ben Ortiz',
          toEntityId: A,
          toName: 'Ana Ruiz',
          relationType: 'knows',
          isEnded: true,
        },
      });
      const dialog = await openDialog();
      await pickBen(dialog);
      chooseType(dialog, 'knows');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Already recorded: Ben Ortiz knows Ana Ruiz. It has ended and is listed under Past; delete it there to add it again.'
      );
    });

    it.each([
      ['another validator refusal', { error: 'knows links two people' }],
      ['raw SQLite text', { error: 'SQLITE_BUSY: database is locked' }],
      [
        'malformed duplicate details',
        {
          error: 'english text',
          code: 'DUPLICATE_RELATION',
          details: { relationType: 'not_a_type' },
        },
      ],
    ])(
      'shows the translated save error for %s, never the service text',
      async (_label, failure) => {
        mocks.create.mockResolvedValue({ success: false, ...failure });
        const dialog = await openDialog();
        await pickBen(dialog);
        chooseType(dialog, 'knows');

        fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

        const alert = await within(dialog).findByRole('alert');
        expect(alert).toHaveTextContent('Could not add the relationship');
        expect(alert).not.toHaveTextContent(failure.error);
      }
    );

    it('words an unnamed contact in a duplicate as unnamed', async () => {
      mocks.create.mockResolvedValue({
        success: false,
        error: 'english text',
        code: 'DUPLICATE_RELATION',
        details: {
          fromEntityId: 'contact-b',
          fromName: null,
          toEntityId: A,
          toName: 'Ana Ruiz',
          relationType: 'knows',
          isEnded: false,
        },
      });
      const dialog = await openDialog();
      await pickBen(dialog);
      chooseType(dialog, 'knows');

      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Already recorded: Unnamed contact knows Ana Ruiz.'
      );
    });

    it('moves focus to the type select after a pick and to the search after Change', async () => {
      const dialog = await openDialog();
      await pickBen(dialog);

      await waitFor(() =>
        expect(
          within(dialog).getByRole('combobox', { name: 'Relationship type' })
        ).toHaveFocus()
      );

      fireEvent.click(
        within(dialog).getByRole('button', {
          name: 'Change contact (now Ben Ortiz)',
        })
      );

      await waitFor(() =>
        expect(within(dialog).getByLabelText('Contact')).toHaveFocus()
      );
    });
  });
});
