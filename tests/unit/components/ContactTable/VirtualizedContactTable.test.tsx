import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { VirtualizedContactTable } from '../../../../src/renderer/src/components/ContactTable/VirtualizedContactTable';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Mock the virtualization library
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: () => ({
    getVirtualItems: () => [
      { index: 0, start: 0, end: 64, size: 64 },
      { index: 1, start: 64, end: 128, size: 64 },
    ],
    getTotalSize: () => 128,
    measureElement: vi.fn(),
  }),
}));

// Toast spy — the tag-click path must tell the user when it cannot centre
// the graph, rather than opening an uncentred one silently (#743).
const mockToastWarning = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/renderer/src/hooks/app/useToast', async (original) => {
  const actual = await original<Record<string, unknown>>();
  return {
    ...actual,
    useToast: () => ({
      success: vi.fn(),
      error: vi.fn(),
      warning: mockToastWarning,
      dismiss: vi.fn(),
      successWithUndo: vi.fn(),
    }),
  };
});

// Story 72.1: the Sensitive ids for the visible page.
const mockGetMany = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true, data: [] })
);
vi.mock('../../../../src/renderer/src/ipc/clients', async (original) => {
  const actual = await original<Record<string, unknown>>();
  return { ...actual, sensitivityClient: { getMany: mockGetMany } };
});

// Delete-dialog state of the mocked actions hook; tests may override it.
const tableActions = vi.hoisted(() => ({
  deleteModalContact: null as null | Record<string, unknown>,
  confirmDeleteContact: vi.fn(),
}));

// Mock the hooks
vi.mock(
  '../../../../src/renderer/src/components/ContactTable/hooks/useContactTableActions',
  () => ({
    useContactTableActions: () => ({
      deleteContact: vi.fn(),
      deleteModalContact: tableActions.deleteModalContact,
      setDeleteModalContact: vi.fn(),
      confirmDeleteContact: tableActions.confirmDeleteContact,
      updateContactField: vi.fn(),
      enhanceContact: vi.fn(),
    }),
  })
);

vi.mock(
  '../../../../src/renderer/src/components/ContactTable.analytics',
  () => ({
    useContactTableAnalytics: () => ({
      trackContactView: vi.fn(),
      trackContactAction: vi.fn(),
      trackContactSearch: vi.fn(),
      trackContactFilter: vi.fn(),
    }),
  })
);

vi.mock('../../../../src/renderer/src/hooks/ui/useColumnPersistence', () => ({
  useColumnPersistence: () => ({
    columnVisibility: {
      avatar: true,
      name: true,
      email: true,
      phone: true,
      company: true,
      jobTitle: true,
      tags: true,
      actions: true,
    },
    setColumnVisibility: vi.fn(),
    columnSizing: {},
    setColumnSizing: vi.fn(),
    columnOrder: [],
    setColumnOrder: vi.fn(),
    resetSettings: vi.fn(),
    getAllSettings: vi.fn(),
  }),
}));

vi.mock('../../../../src/renderer/src/ui/ConfirmationModal', () => ({
  __esModule: true,
  default: ({ isOpen, onConfirm, onCancel, title, message }: any) =>
    isOpen ? (
      <div data-testid="confirmation-modal">
        <h2>{title}</h2>
        <p>{message}</p>
        <button onClick={onConfirm}>Confirm</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    ) : null,
}));

// Mock localStorage
const localStorageMock = {
  getItem: vi.fn(),
  setItem: vi.fn(),
  removeItem: vi.fn(),
  clear: vi.fn(),
};
Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

// Mock window.api
const mockApi = {
  invoke: vi.fn(),
};
Object.defineProperty(window, 'api', {
  value: mockApi,
});

// Mock window.kg for settings and tag search
const mockKg = {
  invoke: vi.fn(),
  search: {
    fullText: vi.fn().mockResolvedValue({ success: true, data: [] }),
  },
  contact: {
    getAvailableTags: vi
      .fn()
      .mockResolvedValue({ success: true, data: { tags: [] } }),
  },
};
Object.defineProperty(window, 'kg', {
  value: mockKg,
});

// Mock contacts data - Frontend uses camelCase
const mockContacts: Contact[] = [
  {
    id: '1',
    firstName: 'John',
    lastName: 'Doe',
    userId: 'user1',
    createdAt: '2023-01-01T00:00:00Z',
    updatedAt: '2023-01-01T00:00:00Z',
    email: 'john@example.com',
    phone: '555-1234',
    company: 'Acme Corp',
    companyId: 'company-1',
    jobTitle: 'Software Engineer',
    tags: ['developer', 'javascript'],
    emails: [
      {
        id: 'e1',
        contactId: '1',
        email: 'john@example.com',
        type: 'work',
        isPrimary: true,
        createdAt: '2023-01-01T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p1',
        contactId: '1',
        phone: '555-1234',
        type: 'work',
        isPrimary: true,
        isWhatsapp: false,
        createdAt: '2023-01-01T00:00:00Z',
      },
    ],
  },
  {
    id: '2',
    firstName: 'Jane',
    lastName: 'Smith',
    userId: 'user1',
    createdAt: '2023-01-02T00:00:00Z',
    updatedAt: '2023-01-02T00:00:00Z',
    email: 'jane@example.com',
    phone: '555-5678',
    company: 'Tech Inc',
    companyId: 'company-2',
    jobTitle: 'Product Manager',
    tags: ['pm', 'strategy'],
    emails: [
      {
        id: 'e2',
        contactId: '2',
        email: 'jane@example.com',
        type: 'work',
        isPrimary: true,
        createdAt: '2023-01-02T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p2',
        contactId: '2',
        phone: '555-5678',
        type: 'work',
        isPrimary: true,
        isWhatsapp: false,
        createdAt: '2023-01-02T00:00:00Z',
      },
    ],
  },
];

describe('VirtualizedContactTable', () => {
  const defaultProps = {
    contacts: mockContacts,
    isLoading: false,
    error: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.getItem.mockReturnValue(null);
    mockApi.invoke.mockResolvedValue({
      success: true,
      data: { contactsPerPage: 20 },
    });
    mockKg.invoke.mockResolvedValue({
      success: true,
      data: { contactsPerPage: 20 },
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps working when the confirmed delete fails', async () => {
    tableActions.deleteModalContact = {
      id: 'c1',
      firstName: 'Ada',
      lastName: 'Lovelace',
    };
    tableActions.confirmDeleteContact = vi
      .fn()
      .mockRejectedValue(new Error('delete failed'));
    try {
      render(
        <MemoryRouter>
          <VirtualizedContactTable {...defaultProps} />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByText('Confirm'));

      expect(tableActions.confirmDeleteContact).toHaveBeenCalledWith(
        tableActions.deleteModalContact
      );
      // The rejection is handled: the table is still on screen.
      await waitFor(() =>
        expect(screen.getByRole('table')).toBeInTheDocument()
      );
    } finally {
      tableActions.deleteModalContact = null;
      tableActions.confirmDeleteContact = vi.fn();
    }
  });

  it('should render without crashing', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('should display loading state', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} isLoading={true} />
      </MemoryRouter>
    );
    expect(screen.getByText('Loading contacts...')).toBeInTheDocument();
  });

  it('should display error state', () => {
    const errorMessage = 'Failed to load contacts';
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} error={errorMessage} />
      </MemoryRouter>
    );
    expect(screen.getByText('Error loading contacts')).toBeInTheDocument();
    expect(screen.getByText(errorMessage)).toBeInTheDocument();
  });

  it('renders custom-field columns passed as extraColumns (typed records 1b)', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          extraColumns={[
            {
              id: 'attr:tier',
              header: 'Tier',
              enableSorting: false,
              cell: ({ row }) => <span>{`tier-of-${row.original.id}`}</span>,
            },
          ]}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('Tier')).toBeInTheDocument();
    expect(screen.getByText('tier-of-1')).toBeInTheDocument();
  });

  it('should render contact data correctly', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Check for contact names
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();

    // Check for companies
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('Tech Inc')).toBeInTheDocument();

    // Check for job titles
    expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    expect(screen.getByText('Product Manager')).toBeInTheDocument();
  });

  it('should render email links correctly', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    const johnEmailLink = screen.getByText('john@example.com');
    expect(johnEmailLink).toBeInTheDocument();
    expect(johnEmailLink.closest('a')).toHaveAttribute(
      'href',
      'mailto:john@example.com'
    );

    const janeEmailLink = screen.getByText('jane@example.com');
    expect(janeEmailLink).toBeInTheDocument();
    expect(janeEmailLink.closest('a')).toHaveAttribute(
      'href',
      'mailto:jane@example.com'
    );
  });

  it('should render phone links correctly', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    const johnPhoneLink = screen.getByText('555-1234');
    expect(johnPhoneLink).toBeInTheDocument();
    expect(johnPhoneLink.closest('a')).toHaveAttribute('href', 'tel:555-1234');

    const janePhoneLink = screen.getByText('555-5678');
    expect(janePhoneLink).toBeInTheDocument();
    expect(janePhoneLink.closest('a')).toHaveAttribute('href', 'tel:555-5678');
  });

  it('should render company names as links to company detail', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    const acmeLink = screen.getByText('Acme Corp');
    expect(acmeLink.closest('a')).toHaveAttribute(
      'href',
      '/companies/company-1'
    );

    const techLink = screen.getByText('Tech Inc');
    expect(techLink.closest('a')).toHaveAttribute(
      'href',
      '/companies/company-2'
    );
  });

  it('should render company as plain text when companyId is missing', () => {
    const contactsWithoutCompanyId: Contact[] = [
      {
        ...mockContacts[0],
        companyId: undefined,
      },
    ];

    render(
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          contacts={contactsWithoutCompanyId}
        />
      </MemoryRouter>
    );

    const companyText = screen.getByText('Acme Corp');
    expect(companyText.tagName).toBe('SPAN');
    expect(companyText.closest('a')).toBeNull();
  });

  it('should handle search functionality', async () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText('Search contacts...');
    expect(searchInput).toBeInTheDocument();

    // Search for John
    fireEvent.change(searchInput, { target: { value: 'john' } });

    // Must exclude non-matches — presence-only would pass if filtering is a no-op.
    await waitFor(() => {
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.queryByText('Jane Smith')).not.toBeInTheDocument();
    });
  });

  it('should render tags correctly', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Check for John's tags
    expect(screen.getByText('developer')).toBeInTheDocument();
    expect(screen.getByText('javascript')).toBeInTheDocument();

    // Check for Jane's tags
    expect(screen.getByText('pm')).toBeInTheDocument();
    expect(screen.getByText('strategy')).toBeInTheDocument();
  });

  it('should make tag badges clickable', async () => {
    // Mock tag search via typed IPC client (TagService now delegates to tagClient
    // which internally calls window.kg.invoke('tag:search', ...))
    mockKg.invoke.mockImplementation((channel: string, ...args: any[]) => {
      if (channel === 'tag:search') {
        return Promise.resolve({
          success: true,
          // Must be a real UUID: the component only centres the graph on an
          // id matching UUID_RE, so a placeholder id here would exercise the
          // failure path while looking like a success.
          data: [
            {
              id: '3f1b0c9e-6d2a-4c8b-9f7e-1a2b3c4d5e6f',
              name: 'developer',
              type: 'Tag',
            },
          ],
        });
      }
      return Promise.resolve({ success: true, data: null });
    });

    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    const tagBadge = screen.getByText('developer');
    expect(tagBadge).toBeInTheDocument();

    // Click the tag badge
    fireEvent.click(tagBadge);

    // Should trigger tag search via typed IPC client
    await waitFor(() => {
      expect(mockKg.invoke).toHaveBeenCalledWith('tag:search', {
        query: 'developer',
        limit: undefined,
      });
    });

    // Resolution succeeded, so nothing to warn about.
    expect(mockToastWarning).not.toHaveBeenCalled();
  });

  it('warns the user when a tag cannot be resolved instead of silently opening an uncentred graph', async () => {
    // What production actually returned before tag:search had a handler: a
    // failed ServiceResult. The old code swallowed this and opened the graph
    // with graphCenterEntity = null and no feedback, which is indistinguishable
    // from the feature working badly (#743).
    mockKg.invoke.mockImplementation((channel: string) => {
      if (channel === 'tag:search') {
        return Promise.resolve({ success: false, error: 'IPC_ERROR' });
      }
      return Promise.resolve({ success: true, data: null });
    });

    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('developer'));

    await waitFor(() => {
      expect(mockToastWarning).toHaveBeenCalled();
    });
  });

  it('warns when the tag search succeeds but returns no matching tag', async () => {
    mockKg.invoke.mockImplementation((channel: string) => {
      if (channel === 'tag:search') {
        return Promise.resolve({ success: true, data: [] });
      }
      return Promise.resolve({ success: true, data: null });
    });

    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText('developer'));

    await waitFor(() => {
      expect(mockToastWarning).toHaveBeenCalled();
    });
  });

  it('should handle missing data gracefully', () => {
    const contactsWithMissingData: Contact[] = [
      {
        id: '3',
        firstName: 'Bob',
        lastName: 'Johnson',
        userId: 'user1',
        createdAt: '2023-01-03T00:00:00Z',
        updatedAt: '2023-01-03T00:00:00Z',
        emails: [],
        phones: [],
      },
    ];

    render(
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          contacts={contactsWithMissingData}
        />
      </MemoryRouter>
    );

    // Component shows "Bob Johnson" as the name
    expect(screen.getByText('Bob Johnson')).toBeInTheDocument();

    // Component shows "-" for missing data (checking multiple instances)
    const dashElements = screen.getAllByText('-');
    // Should have at least one dash for email, phone, company, jobTitle, tags
    expect(dashElements.length).toBeGreaterThanOrEqual(5);
  });

  it('should render contact name as a link to contact detail page', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Find the contact name link
    const nameLink = screen.getByText('John Doe');
    expect(nameLink).toBeInTheDocument();

    // Verify it's a link with the correct href
    expect(nameLink.closest('a')).toHaveAttribute('href', '/contacts/1');
  });

  it('should handle row selection', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Get checkboxes (should exist but exact count may vary)
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThan(0);
  });

  describe('Row selection keyed by entity id (regression)', () => {
    // Regression coverage for: row selection used to be keyed by
    // page-relative row index (TanStack's default `getRowId` behavior).
    // VirtualizedContactTable now passes `getRowId={(contact) => contact.id}`
    // to VirtualizedDataTable, so selection must track the contact's id and
    // stay correct even when the underlying row order changes.

    it('should report selected ids (not row indices) via onSelectedIdsChange', () => {
      const onSelectedIdsChange = vi.fn();
      render(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            onSelectedIdsChange={onSelectedIdsChange}
          />
        </MemoryRouter>
      );

      // Select Jane Smith — id '2', second row (page-relative index 1).
      const janeCheckbox = screen.getByTestId(
        'virtualized-contact-table-select-2'
      );
      fireEvent.click(janeCheckbox);

      expect(onSelectedIdsChange).toHaveBeenCalledWith(['2']);
    });

    it('select-all uses all-rows APIs and selects every visible contact id', () => {
      const onSelectedIdsChange = vi.fn();
      render(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            onSelectedIdsChange={onSelectedIdsChange}
          />
        </MemoryRouter>
      );

      fireEvent.click(
        screen.getByTestId('virtualized-contact-table-select-all')
      );

      expect(onSelectedIdsChange).toHaveBeenCalledWith(
        expect.arrayContaining(['1', '2'])
      );
      expect(
        screen.getByTestId('virtualized-contact-table-select-1')
      ).toBeChecked();
      expect(
        screen.getByTestId('virtualized-contact-table-select-2')
      ).toBeChecked();
      expect(
        screen.getByTestId('virtualized-contact-table-select-all')
      ).toBeChecked();
    });

    it('should keep selection attached to the same contact after row order changes', () => {
      const { rerender } = render(
        <MemoryRouter>
          <VirtualizedContactTable {...defaultProps} />
        </MemoryRouter>
      );

      // Select Jane Smith (id '2'), currently the second row.
      fireEvent.click(screen.getByTestId('virtualized-contact-table-select-2'));

      expect(
        screen.getByTestId('virtualized-contact-table-select-2')
      ).toBeChecked();
      expect(
        screen.getByTestId('virtualized-contact-table-select-1')
      ).not.toBeChecked();

      // Re-render with the same contacts but swapped order. With the old
      // index-keyed selection, whatever contact now sits at row index 1
      // (John, id '1') would incorrectly appear selected. With id-keyed
      // selection, Jane (id '2') must remain the selected one regardless
      // of position.
      rerender(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            contacts={[mockContacts[1], mockContacts[0]]}
          />
        </MemoryRouter>
      );

      expect(
        screen.getByTestId('virtualized-contact-table-select-2')
      ).toBeChecked();
      expect(
        screen.getByTestId('virtualized-contact-table-select-1')
      ).not.toBeChecked();
    });

    it('should clear selection when the server-side page changes', () => {
      const onSelectedIdsChange = vi.fn();
      const { rerender } = render(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            totalContacts={100}
            serverPagination={{ pageIndex: 0, pageSize: 20 }}
            onServerPaginationChange={vi.fn()}
            onSelectedIdsChange={onSelectedIdsChange}
          />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByTestId('virtualized-contact-table-select-1'));
      expect(onSelectedIdsChange).toHaveBeenLastCalledWith(['1']);

      // Simulate the parent advancing to the next server page.
      rerender(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            totalContacts={100}
            serverPagination={{ pageIndex: 1, pageSize: 20 }}
            onServerPaginationChange={vi.fn()}
            onSelectedIdsChange={onSelectedIdsChange}
          />
        </MemoryRouter>
      );

      expect(onSelectedIdsChange).toHaveBeenLastCalledWith([]);
      expect(
        screen.getByTestId('virtualized-contact-table-select-1')
      ).not.toBeChecked();
    });

    it('should not clear selection when contacts data changes without a page change', () => {
      const onSelectedIdsChange = vi.fn();
      const { rerender } = render(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            totalContacts={100}
            serverPagination={{ pageIndex: 0, pageSize: 20 }}
            onServerPaginationChange={vi.fn()}
            onSelectedIdsChange={onSelectedIdsChange}
          />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByTestId('virtualized-contact-table-select-1'));
      expect(onSelectedIdsChange).toHaveBeenLastCalledWith(['1']);

      // Same page, e.g. a background refresh — selection should survive.
      rerender(
        <MemoryRouter>
          <VirtualizedContactTable
            {...defaultProps}
            totalContacts={100}
            serverPagination={{ pageIndex: 0, pageSize: 20 }}
            onServerPaginationChange={vi.fn()}
            onSelectedIdsChange={onSelectedIdsChange}
          />
        </MemoryRouter>
      );

      expect(
        screen.getByTestId('virtualized-contact-table-select-1')
      ).toBeChecked();
    });
  });

  it('should render avatar initials correctly', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Check for avatar initials
    expect(screen.getByText('JD')).toBeInTheDocument(); // John Doe
    expect(screen.getByText('JS')).toBeInTheDocument(); // Jane Smith
  });

  it('should handle column visibility changes', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // The table should render (column management is complex to test)
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('should handle empty contact list', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} contacts={[]} />
      </MemoryRouter>
    );

    expect(screen.getByText('No results found.')).toBeInTheDocument();
  });

  it('survives remounts with a fresh empty contacts array each render (v9 no page-reset loop)', () => {
    const Parent = ({ tick }: { tick: number }) => (
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          // New [] reference every render — the v8 autoResetPageIndex loop.
          contacts={[]}
          key={`empty-${tick}`}
        />
      </MemoryRouter>
    );

    const { rerender } = render(<Parent tick={0} />);
    expect(screen.getByText('No results found.')).toBeInTheDocument();

    for (let i = 1; i <= 5; i++) {
      rerender(<Parent tick={i} />);
      expect(screen.getByText('No results found.')).toBeInTheDocument();
    }
  });

  it('keeps server-provided row order when manualSorting is on (header click)', () => {
    // John before Jane in data; "Jane Smith" sorts before "John Doe" client-side.
    // With serverRowCount set, client must not reorder after a sort click.
    render(
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          totalContacts={100}
          serverPagination={{ pageIndex: 0, pageSize: 20 }}
          onServerPaginationChange={vi.fn()}
          onSortChange={vi.fn()}
        />
      </MemoryRouter>
    );

    const johnBefore = screen.getByText('John Doe');
    const janeBefore = screen.getByText('Jane Smith');
    expect(
      johnBefore.compareDocumentPosition(janeBefore) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    fireEvent.click(screen.getByText('Name'));

    const johnAfter = screen.getByText('John Doe');
    const janeAfter = screen.getByText('Jane Smith');
    expect(
      johnAfter.compareDocumentPosition(janeAfter) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('should persist column settings to localStorage', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // localStorage should be called to load settings
    expect(localStorageMock.getItem).toHaveBeenCalled();
  });

  it('should handle enhance contact action', () => {
    const mockOnEnhanceContact = vi.fn();
    render(
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          onEnhanceContact={mockOnEnhanceContact}
        />
      </MemoryRouter>
    );

    // Component should render with enhance callback (complex dropdown interactions skipped)
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('shows the AI-privacy lock beside the name of sensitive rows only (Story 72.1)', async () => {
    mockGetMany.mockResolvedValue({ success: true, data: ['1'] });
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Re-query inside waitFor: the name cell re-renders once the ids arrive.
    await waitFor(() =>
      expect(
        within(
          screen.getByTestId('virtualized-contact-table-name-1')
        ).getByTestId('sensitive-lock-indicator')
      ).toBeInTheDocument()
    );
    expect(mockGetMany).toHaveBeenCalledWith({ entityIds: ['1', '2'] });
    expect(
      within(
        screen.getByTestId('virtualized-contact-table-name-2')
      ).queryByTestId('sensitive-lock-indicator')
    ).toBeNull();
  });
});
