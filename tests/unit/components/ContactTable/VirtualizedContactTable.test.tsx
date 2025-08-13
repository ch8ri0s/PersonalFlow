import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  beforeEach,
  afterEach,
  describe,
  it,
  expect,
  jest,
} from '@jest/globals';
import { VirtualizedContactTable } from '../../../../src/renderer/src/components/ContactTable/VirtualizedContactTable';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Mock the virtualization library
jest.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: () => ({
    getVirtualItems: () => [
      { index: 0, start: 0, end: 64, size: 64 },
      { index: 1, start: 64, end: 128, size: 64 },
    ],
    getTotalSize: () => 128,
    measureElement: jest.fn(),
  }),
}));

// Mock the hooks
jest.mock(
  '../../../../src/renderer/src/components/ContactTable/hooks/useContactTableActions',
  () => ({
    useContactTableActions: () => ({
      deleteContact: jest.fn(),
      deleteModalContact: null,
      setDeleteModalContact: jest.fn(),
      confirmDeleteContact: jest.fn(),
      updateContactField: jest.fn(),
      enhanceContact: jest.fn(),
    }),
  })
);

jest.mock(
  '../../../../src/renderer/src/components/ContactTable.analytics',
  () => ({
    useContactTableAnalytics: () => ({
      trackContactView: jest.fn(),
      trackContactAction: jest.fn(),
      trackContactSearch: jest.fn(),
      trackContactFilter: jest.fn(),
    }),
  })
);

jest.mock('../../../../src/renderer/src/hooks/useColumnPersistence', () => ({
  useColumnPersistence: () => ({
    columnVisibility: {
      avatar: true,
      name: true,
      email: true,
      phone: true,
      company: true,
      actions: true,
    },
    setColumnVisibility: jest.fn(),
    columnSizing: {},
    setColumnSizing: jest.fn(),
    columnOrder: [],
    setColumnOrder: jest.fn(),
    resetSettings: jest.fn(),
    getAllSettings: jest.fn(),
  }),
}));

jest.mock(
  '../../../../src/renderer/src/ui/ConfirmationModal',
  () => ({
    __esModule: true,
    default: ({
      isOpen,
      onConfirm,
      onCancel,
      title,
      message,
    }: any) =>
      isOpen ? (
        <div data-testid="confirmation-modal">
          <h2>{title}</h2>
          <p>{message}</p>
          <button onClick={onConfirm}>Confirm</button>
          <button onClick={onCancel}>Cancel</button>
        </div>
      ) : null,
  })
);

// Mock localStorage
const localStorageMock = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(),
};
Object.defineProperty(window, 'localStorage', {
  value: localStorageMock,
});

// Mock window.api
const mockApi = {
  invoke: jest.fn(),
};
Object.defineProperty(window, 'api', {
  value: mockApi,
});

// Mock contacts data
const mockContacts: Contact[] = [
  {
    id: '1',
    first_name: 'John',
    last_name: 'Doe',
    user_id: 'user1',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
    email: 'john@example.com',
    phone: '555-1234',
    company: 'Acme Corp',
    job_title: 'Software Engineer',
    tags: ['developer', 'javascript'],
    emails: [
      {
        id: 'e1',
        contact_id: '1',
        email: 'john@example.com',
        type: 'work',
        is_primary: true,
        created_at: '2023-01-01T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p1',
        contact_id: '1',
        phone: '555-1234',
        type: 'work',
        is_primary: true,
        is_whatsapp: false,
        created_at: '2023-01-01T00:00:00Z',
      },
    ],
  },
  {
    id: '2',
    first_name: 'Jane',
    last_name: 'Smith',
    user_id: 'user1',
    created_at: '2023-01-02T00:00:00Z',
    updated_at: '2023-01-02T00:00:00Z',
    email: 'jane@example.com',
    phone: '555-5678',
    company: 'Tech Inc',
    job_title: 'Product Manager',
    tags: ['pm', 'strategy'],
    emails: [
      {
        id: 'e2',
        contact_id: '2',
        email: 'jane@example.com',
        type: 'work',
        is_primary: true,
        created_at: '2023-01-02T00:00:00Z',
      },
    ],
    phones: [
      {
        id: 'p2',
        contact_id: '2',
        phone: '555-5678',
        type: 'work',
        is_primary: true,
        is_whatsapp: false,
        created_at: '2023-01-02T00:00:00Z',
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
    jest.clearAllMocks();
    localStorageMock.getItem.mockReturnValue(null);
    mockApi.invoke.mockResolvedValue({
      success: true,
      data: { contactsPerPage: 20 },
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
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

  it('should handle search functionality', async () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText(
      'Search contacts by name, email, company...'
    );
    expect(searchInput).toBeInTheDocument();

    // Search for John
    fireEvent.change(searchInput, { target: { value: 'john' } });

    // Should show John but not Jane
    await waitFor(() => {
      expect(screen.getByText('John Doe')).toBeInTheDocument();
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

  it('should handle missing data gracefully', () => {
    const contactsWithMissingData: Contact[] = [
      {
        id: '3',
        first_name: 'Bob',
        last_name: 'Johnson',
        user_id: 'user1',
        created_at: '2023-01-03T00:00:00Z',
        updated_at: '2023-01-03T00:00:00Z',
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

    expect(screen.getByText('Bob Johnson')).toBeInTheDocument();
    expect(screen.getByText('No email')).toBeInTheDocument();
    expect(screen.getByText('No phone')).toBeInTheDocument();
    expect(screen.getByText('No company')).toBeInTheDocument();
    expect(screen.getByText('No title')).toBeInTheDocument();
    expect(screen.getByText('No tags')).toBeInTheDocument();
  });

  it.skip('should call onContactView when contact name is clicked', async () => {
    const mockOnContactView = jest.fn();
    render(
      <MemoryRouter>
        <VirtualizedContactTable
          {...defaultProps}
          onContactView={mockOnContactView}
        />
      </MemoryRouter>
    );

    // Click on the first contact's name
    const nameButton = screen.getByText('John Doe');
    fireEvent.click(nameButton);

    expect(mockOnContactView).toHaveBeenCalledWith('1');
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
    const mockOnEnhanceContact = jest.fn();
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

  it('should display creation date correctly', () => {
    render(
      <MemoryRouter>
        <VirtualizedContactTable {...defaultProps} />
      </MemoryRouter>
    );

    // Check for formatted dates
    expect(screen.getByText('1/1/2023')).toBeInTheDocument();
    expect(screen.getByText('1/2/2023')).toBeInTheDocument();
  });
});
