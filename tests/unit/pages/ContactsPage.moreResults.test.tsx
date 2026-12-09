// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.3 — the contacts search box shows a "more results" hint when the
 * search matched more contacts than the capped list shows, and only then.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const tableProps = vi.hoisted(() => ({ last: null as any }));
const recordsState = vi.hoisted(() => ({
  value: {
    attributes: [],
    filterActive: false,
    filtered: { contacts: [], total: 0, loading: false, error: null },
  } as any,
}));
const searchState = vi.hoisted(() => ({
  searchQuery: '',
  hasSearched: false,
  searchHasMore: false,
}));

vi.mock(
  '../../../src/renderer/src/components/ContactTable/VirtualizedContactTable',
  () => ({
    VirtualizedContactTable: (props: any) => {
      tableProps.last = props;
      return (
        <div data-testid="table">
          {props.contacts.map((c: any) => c.id).join(',')}
        </div>
      );
    },
  })
);
vi.mock(
  '../../../src/renderer/src/components/records/TypedRecordsToolbar',
  () => ({
    TypedRecordsToolbar: () => <div data-testid="typed-records-toolbar" />,
  })
);
vi.mock('../../../src/renderer/src/components/records/useTypedRecords', () => ({
  useTypedRecords: () => recordsState.value,
}));
vi.mock(
  '../../../src/renderer/src/components/records/useRecordColumns',
  () => ({
    useRecordColumns: () => [{ id: 'attr:tier' }],
  })
);
vi.mock('../../../src/renderer/src/pages/contacts/ContactModals', () => ({
  ContactModals: () => null,
}));
vi.mock('../../../src/renderer/src/pages/contacts/ContactActions', () => ({
  ContactActions: () => null,
}));
vi.mock('../../../src/renderer/src/components/CompanyFilterDropdown', () => ({
  CompanyFilterDropdown: () => null,
}));
vi.mock('../../../src/renderer/src/pages/contacts/useContactsLogic', () => ({
  useContactsLogic: () => ({
    contacts: [{ id: 'p1' }],
    loading: false,
    error: null,
    submitting: false,
    localError: null,
    companyFilter: null,
    handleCompanyFilterChange: vi.fn(),
    verificationStale: false,
    toggleVerificationStale: vi.fn(),
    handleAddContact: vi.fn(),
    handleEditContact: vi.fn(),
    handleDeleteContact: vi.fn(),
    handleExport: vi.fn(),
    showExportDialog: false,
    setShowExportDialog: vi.fn(),
    handleCreateFromSearch: vi.fn(),
    searchResults: [
      { entity: { id: 'c1', type: 'Contact', name: 'Ann', properties: {} } },
      { entity: { id: 'c2', type: 'Contact', name: 'Ben', properties: {} } },
      { entity: { id: 'co', type: 'Company', name: 'Acme', properties: {} } },
    ],
    isSearching: false,
    clearSearch: vi.fn(),
    totalContacts: 40,
    pagination: { pageIndex: 0, pageSize: 20 },
    setPagination: vi.fn(),
    ...searchState,
  }),
}));

import { ContactsPage } from '../../../src/renderer/src/pages/contacts';

describe('ContactsPage more-results hint', () => {
  beforeEach(() => {
    Object.assign(searchState, {
      searchQuery: '',
      hasSearched: false,
      searchHasMore: false,
    });
  });

  it('counts the contacts shown when the search has more results', () => {
    Object.assign(searchState, {
      searchQuery: '@gmail.com',
      hasSearched: true,
      searchHasMore: true,
    });
    render(<ContactsPage />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Only the first 2 results are shown. Type more to narrow the search.'
    );
    expect(screen.getByTestId('table')).toHaveTextContent('c1,c2');
  });

  it('shows no hint when everything fits or no search is active', () => {
    Object.assign(searchState, {
      searchQuery: 'ann',
      hasSearched: true,
      searchHasMore: false,
    });
    const { unmount } = render(<ContactsPage />);
    expect(
      screen.queryByTestId('search-more-results-hint')
    ).not.toBeInTheDocument();
    unmount();

    Object.assign(searchState, { searchQuery: '', searchHasMore: true });
    render(<ContactsPage />);
    expect(
      screen.queryByTestId('search-more-results-hint')
    ).not.toBeInTheDocument();
  });
});
