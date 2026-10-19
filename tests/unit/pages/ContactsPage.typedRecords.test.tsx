// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — ContactsPage wiring for typed records: the toolbar renders, the
 * custom-field columns reach the table, and an applied filter swaps the
 * table to the matching contacts with server pagination off (in-memory
 * rows, like text search).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

const tableProps = vi.hoisted(() => ({ last: null as any }));
const recordsState = vi.hoisted(() => ({ value: null as any }));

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
    contacts: [{ id: 'p1' }, { id: 'p2' }],
    loading: false,
    error: null,
    submitting: false,
    localError: null,
    companyFilter: null,
    companyFilterName: null,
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
    searchQuery: '',
    searchResults: [],
    isSearching: false,
    hasSearched: false,
    clearSearch: vi.fn(),
    totalContacts: 40,
    pagination: { pageIndex: 0, pageSize: 20 },
    setPagination: vi.fn(),
  }),
}));

import { ContactsPage } from '../../../src/renderer/src/pages/contacts';

const records = (filterActive: boolean) => ({
  attributes: [],
  filterActive,
  filtered: {
    contacts: filterActive ? [{ id: 'c9' }] : [],
    total: 1,
    loading: false,
    error: null,
  },
});

describe('ContactsPage typed-records wiring', () => {
  beforeEach(() => {
    tableProps.last = null;
  });

  it('shows the toolbar and passes custom-field columns with server pagination', () => {
    recordsState.value = records(false);
    render(<ContactsPage />);
    expect(screen.getByTestId('typed-records-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('table')).toHaveTextContent('p1,p2');
    expect(tableProps.last.extraColumns).toEqual([{ id: 'attr:tier' }]);
    expect(tableProps.last.totalContacts).toBe(40);
  });

  it('swaps to the matching contacts and drops server pagination while filtered', () => {
    recordsState.value = records(true);
    render(<ContactsPage />);
    expect(screen.getByTestId('table')).toHaveTextContent('c9');
    expect(tableProps.last.totalContacts).toBeUndefined();
    expect(tableProps.last.onServerPaginationChange).toBeUndefined();
  });
});
