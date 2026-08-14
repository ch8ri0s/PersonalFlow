import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useContactsLogic } from '../../../src/renderer/src/pages/contacts/useContactsLogic';

// Wrapper component for hooks that use router
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <MemoryRouter>{children}</MemoryRouter>
);

// Mock Zustand store
vi.mock('../../../src/renderer/src/stores/uiStore', () => {
  const mockSetPaginationFor = vi.fn();
  return {
    useUIStore: (selector: any) => {
      const state = {
        paginationState: {
          contacts: { pageIndex: 0, pageSize: 20, sort: null },
          companies: { pageIndex: 0, pageSize: 20, sort: null },
        },
        setPaginationFor: mockSetPaginationFor,
      };
      return selector(state);
    },
  };
});

// Mock dependencies
vi.mock('../../../src/renderer/src/hooks/domain/useUnifiedData', () => ({
  useContacts: vi.fn(),
  useUnifiedData: vi.fn(),
  useUnifiedMutation: vi.fn(),
  useCompanies: vi.fn(() => ({
    data: [],
    loading: false,
    error: null,
    refetch: vi.fn(),
  })),
  useContact: vi.fn(),
  useCompany: vi.fn(() => ({
    data: null,
    loading: false,
    error: null,
    refetch: vi.fn(),
  })),
}));

vi.mock('../../../src/renderer/src/hooks/app/useAnalytics', () => ({
  useAnalytics: vi.fn(() => ({
    trackEvent: vi.fn(),
    trackFeatureUsage: vi.fn(),
  })),
}));

vi.mock('../../../src/renderer/src/pages/contacts/useContactsCRUD', () => ({
  useContactsCRUD: vi.fn(),
}));

vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.kg
global.window = {
  kg: {
    invoke: vi.fn(),
  },
  electron: {
    invoke: vi.fn(),
    platform: 'darwin',
  },
} as any;

import {
  useContacts,
  useCompany,
} from '../../../src/renderer/src/hooks/domain/useUnifiedData';
import { useContactsCRUD } from '../../../src/renderer/src/pages/contacts/useContactsCRUD';

describe('useContactsLogic', () => {
  const mockContacts = [
    {
      id: '1',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    {
      id: '2',
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane@example.com',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();

    (useContacts as any).mockReturnValue({
      data: mockContacts,
      loading: false,
      error: null,
      refetch: vi.fn(),
    });

    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      localError: null,
      handleCreateContact: vi.fn().mockResolvedValue({ success: true }),
      handleUpdateContact: vi.fn().mockResolvedValue({ success: true }),
      handleDeleteContact: vi.fn().mockResolvedValue({ success: true }),
    });
  });

  it('should initialize with correct default state', () => {
    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    expect(result.current.contacts).toEqual(mockContacts);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe(null);
    expect(result.current.showAddModal).toBe(false);
    expect(result.current.showEditModal).toBe(false);
    expect(result.current.editingContact).toBe(null);
    expect(result.current.companyFilter).toBe(null);
    expect(result.current.companyFilterName).toBe(null);
  });

  it('should open add modal when handleAddContact is called', () => {
    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    act(() => {
      result.current.handleAddContact();
    });

    expect(result.current.showAddModal).toBe(true);
    expect(result.current.showEditModal).toBe(false);
  });

  it('should open edit modal with contact when handleEditContact is called', () => {
    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    act(() => {
      result.current.handleEditContact(mockContacts[0]);
    });

    expect(result.current.showEditModal).toBe(true);
    expect(result.current.editingContact).toEqual(mockContacts[0]);
    expect(result.current.showAddModal).toBe(false);
  });

  it('should close all modals when handleCloseModals is called', () => {
    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    // Open add modal first
    act(() => {
      result.current.handleAddContact();
    });

    expect(result.current.showAddModal).toBe(true);

    // Close modals
    act(() => {
      result.current.handleCloseModals();
    });

    expect(result.current.showAddModal).toBe(false);
    expect(result.current.showEditModal).toBe(false);
    expect(result.current.editingContact).toBe(null);
  });

  it('should create contact and close modal on success', async () => {
    const mockHandleCreateContact = vi
      .fn()
      .mockResolvedValue({ success: true });
    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      localError: null,
      handleCreateContact: mockHandleCreateContact,
      handleUpdateContact: vi.fn(),
      handleDeleteContact: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    const newContactData = {
      first_name: 'Bob',
      last_name: 'Johnson',
      email: 'bob@example.com',
    };

    act(() => {
      result.current.handleAddContact();
    });

    await act(async () => {
      await result.current.handleCreateContact(newContactData);
    });

    expect(mockHandleCreateContact).toHaveBeenCalledWith(newContactData);
  });

  it('should update contact and close modal on success', async () => {
    const mockHandleUpdateContact = vi
      .fn()
      .mockResolvedValue({ success: true });
    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      localError: null,
      handleCreateContact: vi.fn(),
      handleUpdateContact: mockHandleUpdateContact,
      handleDeleteContact: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    const updates = {
      first_name: 'John Updated',
    };

    act(() => {
      result.current.handleEditContact(mockContacts[0]);
    });

    await act(async () => {
      await result.current.handleUpdateContact(mockContacts[0].id, updates);
    });

    expect(mockHandleUpdateContact).toHaveBeenCalledWith(
      mockContacts[0].id,
      updates
    );
  });

  it('should delete contact when handleDeleteContact is called', async () => {
    const mockHandleDeleteContact = vi
      .fn()
      .mockResolvedValue({ success: true });
    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      localError: null,
      handleCreateContact: vi.fn(),
      handleUpdateContact: vi.fn(),
      handleDeleteContact: mockHandleDeleteContact,
    });

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    await act(async () => {
      await result.current.handleDeleteContact(mockContacts[0].id);
    });

    expect(mockHandleDeleteContact).toHaveBeenCalledWith(mockContacts[0].id);
  });

  it('should open export dialog when handleExport is called', async () => {
    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    expect(result.current.showExportDialog).toBe(false);

    act(() => {
      result.current.handleExport();
    });

    expect(result.current.showExportDialog).toBe(true);
  });

  it('should handle import functionality', async () => {
    const mockInvoke = vi.fn().mockResolvedValue({
      success: true,
      data: { imported: 5 },
    });
    global.window.kg.invoke = mockInvoke;

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    const mockFile = new File(['contact data'], 'contacts.csv', {
      type: 'text/csv',
    });

    await act(async () => {
      await result.current.handleImport(mockFile);
    });

    expect(mockInvoke).toHaveBeenCalledWith(
      'contact:import',
      expect.objectContaining({
        data: 'contact data',
        format: 'csv',
      })
    );
  });

  it('should propagate loading state from useContacts', () => {
    (useContacts as any).mockReturnValue({
      data: [],
      loading: true,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    expect(result.current.loading).toBe(true);
  });

  it('should propagate error state from useContacts', () => {
    const mockError = new Error('Failed to load contacts');
    (useContacts as any).mockReturnValue({
      data: [],
      loading: false,
      error: mockError,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    expect(result.current.error).toBe(mockError);
  });

  it('should propagate submitting state from useContactsCRUD', () => {
    (useContactsCRUD as any).mockReturnValue({
      submitting: true,
      localError: null,
      handleCreateContact: vi.fn(),
      handleUpdateContact: vi.fn(),
      handleDeleteContact: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic(), { wrapper });

    expect(result.current.submitting).toBe(true);
  });

  describe('company filter', () => {
    it('should initialize with no company filter', () => {
      const { result } = renderHook(() => useContactsLogic(), { wrapper });

      expect(result.current.companyFilter).toBe(null);
      expect(result.current.companyFilterName).toBe(null);
    });

    it('should provide handleCompanyFilterChange function', () => {
      const { result } = renderHook(() => useContactsLogic(), { wrapper });

      expect(typeof result.current.handleCompanyFilterChange).toBe('function');
    });

    it('should pass company filter to useContacts for server-side filtering', () => {
      const filteredContacts = [
        {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
          companyId: 'company-1',
          company: 'Acme Corp',
        },
      ];

      (useContacts as any).mockReturnValue({
        data: filteredContacts,
        loading: false,
        error: null,
        refetch: vi.fn(),
      });

      // Create wrapper with URL that has company filter
      const wrapperWithFilter = ({
        children,
      }: {
        children: React.ReactNode;
      }) => (
        <MemoryRouter initialEntries={['/?company=company-1']}>
          {children}
        </MemoryRouter>
      );

      const { result } = renderHook(() => useContactsLogic(), {
        wrapper: wrapperWithFilter,
      });

      expect(result.current.companyFilter).toBe('company-1');
      // useContacts is called with company_id filter for server-side filtering
      expect(useContacts).toHaveBeenCalledWith(
        { company_id: 'company-1' },
        undefined,
        expect.objectContaining({ limit: 20, offset: 0, sort: undefined })
      );
      // Contacts returned from backend are passed through as-is
      expect(result.current.contacts.length).toBe(1);
      expect(result.current.contacts[0].id).toBe('1');
    });

    it('should call useCompany with the filter id for a targeted single-entity lookup (not useCompanies)', () => {
      const wrapperWithFilter = ({
        children,
      }: {
        children: React.ReactNode;
      }) => (
        <MemoryRouter initialEntries={['/?company=company-42']}>
          {children}
        </MemoryRouter>
      );

      renderHook(() => useContactsLogic(), { wrapper: wrapperWithFilter });

      expect(useCompany).toHaveBeenCalledWith('company-42');
    });

    it('should call useCompany with an empty id when no company filter is set', () => {
      renderHook(() => useContactsLogic(), { wrapper });

      expect(useCompany).toHaveBeenCalledWith('');
    });

    it('builds verification_stale filters from ?stale=1 in the URL (Story 55.3)', () => {
      const wrapperWithStale = ({
        children,
      }: {
        children: React.ReactNode;
      }) => (
        <MemoryRouter initialEntries={['/?stale=1']}>{children}</MemoryRouter>
      );

      const { result } = renderHook(() => useContactsLogic(), {
        wrapper: wrapperWithStale,
      });

      expect(result.current.verificationStale).toBe(true);
      // The dashboard tile deep-links to ?stale=1 — the built backend filters
      // MUST carry verification_stale: true or the list silently shows all.
      expect(useContacts).toHaveBeenCalledWith(
        { verification_stale: true },
        undefined,
        expect.objectContaining({ limit: 20, offset: 0 })
      );
    });

    it('combines the staleness filter with the company filter', () => {
      const wrapperWithBoth = ({
        children,
      }: {
        children: React.ReactNode;
      }) => (
        <MemoryRouter initialEntries={['/?company=company-1&stale=1']}>
          {children}
        </MemoryRouter>
      );

      renderHook(() => useContactsLogic(), { wrapper: wrapperWithBoth });

      expect(useContacts).toHaveBeenCalledWith(
        { company_id: 'company-1', verification_stale: true },
        undefined,
        expect.anything()
      );
    });

    it('passes NO filters (undefined) when neither stale nor company is in the URL', () => {
      const { result } = renderHook(() => useContactsLogic(), { wrapper });

      expect(result.current.verificationStale).toBe(false);
      expect(useContacts).toHaveBeenCalledWith(
        undefined,
        undefined,
        expect.anything()
      );
    });

    it('should resolve companyFilterName from the targeted useCompany lookup', () => {
      (useCompany as any).mockReturnValue({
        data: { id: 'company-42', name: 'Acme Corp' },
        loading: false,
        error: null,
        refetch: vi.fn(),
      });

      const wrapperWithFilter = ({
        children,
      }: {
        children: React.ReactNode;
      }) => (
        <MemoryRouter initialEntries={['/?company=company-42']}>
          {children}
        </MemoryRouter>
      );

      const { result } = renderHook(() => useContactsLogic(), {
        wrapper: wrapperWithFilter,
      });

      expect(result.current.companyFilterName).toBe('Acme Corp');
    });
  });
});
