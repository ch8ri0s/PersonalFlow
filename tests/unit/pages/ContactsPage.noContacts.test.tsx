// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.8 — `/contacts` with nothing set up: `empty-choices` replaces the
 * table only when no contact exists at all. A search or a filter with no match
 * keeps the table (and its own "no results" message); the header stays.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const logic = vi.hoisted(() => ({ value: null as any }));
const recordsState = vi.hoisted(() => ({ filterActive: false }));

vi.mock(
  '../../../src/renderer/src/components/ContactTable/VirtualizedContactTable',
  () => ({
    VirtualizedContactTable: () => <div data-testid="table" />,
  })
);
vi.mock(
  '../../../src/renderer/src/components/records/TypedRecordsToolbar',
  () => ({
    TypedRecordsToolbar: () => null,
  })
);
vi.mock('../../../src/renderer/src/components/records/useTypedRecords', () => ({
  useTypedRecords: () => ({
    attributes: [],
    filterActive: recordsState.filterActive,
    filtered: { contacts: [], total: 0, loading: false, error: null },
  }),
}));
vi.mock(
  '../../../src/renderer/src/components/records/useRecordColumns',
  () => ({
    useRecordColumns: () => [],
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
  useContactsLogic: () => logic.value,
}));
const navigateClassic = vi.hoisted(() => vi.fn());
vi.mock(
  '../../../src/renderer/src/components/RelationshipGraph/useGraphShellNavigation',
  () => ({ useGraphShellNavigation: () => navigateClassic })
);
vi.mock('../../../src/renderer/src/utils/platform', () => ({
  isMac: () => true,
}));

import { ContactsPage } from '../../../src/renderer/src/pages/contacts';
import { isNoContactsState } from '../../../src/renderer/src/pages/contacts/noContactsState';

function makeLogic(overrides: Record<string, unknown> = {}) {
  return {
    contacts: [],
    loading: false,
    error: null,
    submitting: false,
    localError: null,
    companyFilter: null,
    handleCompanyFilterChange: vi.fn(),
    verificationStale: false,
    toggleVerificationStale: vi.fn(),
    knownPersonally: false,
    toggleKnownPersonally: vi.fn(),
    handleAddContact: vi.fn(),
    handleEditContact: vi.fn(),
    handleDeleteContact: vi.fn(),
    handleExport: vi.fn(),
    showExportDialog: false,
    setShowExportDialog: vi.fn(),
    handleCreateFromSearch: vi.fn(),
    searchQuery: '',
    setSearchQuery: vi.fn(),
    searchResults: [],
    isSearching: false,
    hasSearched: false,
    searchHasMore: false,
    clearSearch: vi.fn(),
    totalContacts: 0,
    pagination: { pageIndex: 0, pageSize: 20 },
    setPagination: vi.fn(),
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/contacts']}>
      <ContactsPage />
    </MemoryRouter>
  );
}

describe('ContactsPage — no contacts (Story 90.8)', () => {
  beforeEach(() => {
    navigateClassic.mockClear();
    recordsState.filterActive = false;
    logic.value = makeLogic();
  });

  it('shows empty-choices instead of the table, and keeps the header', () => {
    renderPage();

    expect(
      screen.getByRole('list', { name: 'No contacts yet' })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByTestId('table')).not.toBeInTheDocument();
    expect(screen.getByTestId('page-contacts-header')).toBeInTheDocument();
  });

  it('Import a file navigates to /import-contacts', async () => {
    renderPage();

    await userEvent.click(
      screen.getByRole('button', { name: 'Import a file' })
    );

    expect(navigateClassic).toHaveBeenCalledWith('/import-contacts');
  });

  it("Create a contact opens the page's add modal", async () => {
    renderPage();

    await userEvent.click(
      screen.getByRole('button', { name: 'Create a contact' })
    );

    expect(logic.value.handleAddContact).toHaveBeenCalledTimes(1);
  });

  it('a search with no match keeps the table', () => {
    logic.value = makeLogic({ searchQuery: 'zz', hasSearched: true });
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });

  it('a company filter with no rows keeps the table', () => {
    logic.value = makeLogic({ companyFilter: 'co-1' });
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });

  it('the stale filter with no rows keeps the table', () => {
    logic.value = makeLogic({ verificationStale: true });
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });

  it('the "People I know" filter with no rows keeps the table (Story 95.3)', () => {
    logic.value = makeLogic({ knownPersonally: true });
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });

  it('the "People I know" button shows its pressed state and toggles (Story 95.3)', () => {
    const toggleKnownPersonally = vi.fn();
    logic.value = makeLogic({
      contacts: [{ id: 'p1' }],
      totalContacts: 1,
      toggleKnownPersonally,
    });
    const { unmount } = renderPage();

    const button = screen.getByRole('button', { name: 'People I know' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(button);
    expect(toggleKnownPersonally).toHaveBeenCalledTimes(1);
    unmount();

    logic.value = makeLogic({
      contacts: [{ id: 'p1' }],
      totalContacts: 1,
      knownPersonally: true,
    });
    renderPage();
    expect(
      screen.getByRole('button', { name: 'People I know' })
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('a typed-records filter with no rows keeps the table', () => {
    recordsState.filterActive = true;
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });

  it('a local error with no rows keeps the table', () => {
    logic.value = makeLogic({ localError: 'x' });
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });

  it('contacts exist: the table shows', () => {
    logic.value = makeLogic({ contacts: [{ id: 'p1' }], totalContacts: 1 });
    renderPage();

    expect(screen.getByTestId('table')).toBeInTheDocument();
    expect(screen.queryByTestId('empty-choices')).not.toBeInTheDocument();
  });
});

describe('isNoContactsState', () => {
  const base = {
    loading: false,
    hasError: false,
    searchQuery: '',
    companyFilter: null,
    verificationStale: false,
    knownPersonally: false,
    recordsFilterActive: false,
    contactCount: 0,
    totalContacts: 0,
  };

  it('is true only when loaded, error-free, unfiltered and empty', () => {
    expect(isNoContactsState(base)).toBe(true);
  });

  it.each([
    ['loading', { loading: true }],
    ['an error', { hasError: true }],
    ['a search', { searchQuery: 'a' }],
    ['a company filter', { companyFilter: 'co-1' }],
    ['the stale filter', { verificationStale: true }],
    ['the "People I know" filter', { knownPersonally: true }],
    ['a typed-records filter', { recordsFilterActive: true }],
    ['contacts on the page', { contactCount: 1 }],
    ['contacts in total', { totalContacts: 3 }],
  ])('is false with %s', (_label, overrides) => {
    expect(isNoContactsState({ ...base, ...overrides })).toBe(false);
  });
});
