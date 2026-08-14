import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Use vi.hoisted to define mocks before hoisting
const { mockLogger, mockT, mockToastApi } = vi.hoisted(() => ({
  mockLogger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
  // Stable t function reference to prevent infinite re-renders
  mockT: (key: string) => key,
  mockToastApi: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
    promise: vi.fn(),
    custom: vi.fn(),
    successWithUndo: vi.fn(),
  },
}));

// Mock react-i18next - must return stable t reference
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
  }),
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: mockLogger,
}));

// Mock useToast with local mock to avoid cross-test contamination
vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToastApi,
}));

import { useCompanyDetail } from '../../../src/renderer/src/hooks/domain/useCompanyDetail';

describe('useCompanyDetail', () => {
  let mockEntityGet: ReturnType<typeof vi.fn>;
  let mockRelationTraverse: ReturnType<typeof vi.fn>;
  let mockInvoke: ReturnType<typeof vi.fn>;

  // Test data factories
  const createMockCompany = (overrides = {}) => ({
    id: 'company-1',
    type: 'Company',
    name: 'Acme Corp',
    domain: 'acme.com',
    industry: 'Technology',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    ...overrides,
  });

  const createMockContact = (overrides = {}) => ({
    id: 'contact-1',
    firstName: 'John',
    lastName: 'Doe',
    displayName: 'John Doe',
    email: 'john@acme.com',
    employment: {
      isCurrent: true,
      title: 'Engineer',
    },
    ...overrides,
  });

  const createMockNote = (overrides = {}) => ({
    id: 'note-1',
    type: 'Note',
    content: 'Test note content',
    created_at: '2024-01-01T00:00:00Z',
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup window.kg mocks
    mockEntityGet = vi.fn();
    mockRelationTraverse = vi.fn();
    mockInvoke = vi.fn();

    if (!window.kg) {
      (window as any).kg = {};
    }
    (window as any).kg.entity = {
      get: mockEntityGet,
    };
    (window as any).kg.relation = {
      traverse: mockRelationTraverse,
    };
    (window as any).kg.invoke = mockInvoke;

    // Default mock implementations
    mockEntityGet.mockResolvedValue({
      success: true,
      data: createMockCompany(),
    });

    // Mock company:getContacts IPC call
    mockInvoke.mockImplementation((channel: string, params: any) => {
      if (channel === 'company:getContacts') {
        return Promise.resolve({
          success: true,
          data: {
            contacts: [],
            totalCurrent: 0,
            totalFormer: 0,
          },
        });
      }
      return Promise.resolve({ success: true, data: null });
    });

    mockRelationTraverse.mockResolvedValue({
      success: true,
      data: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should expose all required properties and methods', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      expect(result.current).toHaveProperty('company');
      expect(result.current).toHaveProperty('contacts');
      expect(result.current).toHaveProperty('notes');
      expect(result.current).toHaveProperty('isLoading');
      expect(result.current).toHaveProperty('isLoadingNotes');
      expect(result.current).toHaveProperty('error');
      expect(result.current).toHaveProperty('refetch');
      expect(result.current).toHaveProperty('refetchNotes');
      expect(result.current).toHaveProperty('handleEdit');
      expect(result.current).toHaveProperty('handleDelete');
      expect(result.current).toHaveProperty('handleAddContact');
    });

    it('should initialize with loading state', () => {
      // Don't resolve the promise immediately
      mockEntityGet.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      expect(result.current.isLoading).toBe(true);
      expect(result.current.company).toBeNull();
      expect(result.current.contacts).toEqual([]);
      expect(result.current.notes).toEqual([]);
    });

    it('should set error when companyId is undefined', async () => {
      const { result } = renderHook(() => useCompanyDetail(undefined));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.error).not.toBeNull();
        expect(result.current.error?.message).toBe('No company ID provided');
      });
    });
  });

  describe('loading company data', () => {
    it('should fetch company data on mount', async () => {
      renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(mockEntityGet).toHaveBeenCalledWith({ id: 'company-1' });
      });
    });

    it('should set company data on successful fetch', async () => {
      const mockCompany = createMockCompany();
      mockEntityGet.mockResolvedValue({
        success: true,
        data: mockCompany,
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      // entityDirectClient transforms response keys to camelCase
      await waitFor(() => {
        expect(result.current.company).toMatchObject({
          id: mockCompany.id,
          type: mockCompany.type,
          name: mockCompany.name,
          domain: mockCompany.domain,
          industry: mockCompany.industry,
        });
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('should set error when company fetch fails', async () => {
      mockEntityGet.mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('should set error when company data is null', async () => {
      mockEntityGet.mockResolvedValue({
        success: true,
        data: null,
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
        expect(result.current.error?.message).toBe('companies.notFound');
      });
    });

    it('should handle exception during fetch', async () => {
      mockEntityGet.mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.error?.message).toBe('Network error');
        expect(result.current.isLoading).toBe(false);
      });
    });

    it('should show toast error on fetch failure', async () => {
      mockEntityGet.mockRejectedValue(new Error('Network error'));

      renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(mockToastApi.error).toHaveBeenCalledWith('Network error');
      });
    });

    it('should log error on fetch failure', async () => {
      mockEntityGet.mockRejectedValue(new Error('Network error'));

      renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(mockLogger.error).toHaveBeenCalledWith(
          'Error loading company data',
          expect.objectContaining({
            companyId: 'company-1',
            error: 'Network error',
          })
        );
      });
    });
  });

  describe('loading contacts', () => {
    it('should fetch contacts using relation traverse', async () => {
      mockEntityGet.mockResolvedValue({
        success: true,
        data: createMockCompany(),
      });

      renderHook(() => useCompanyDetail('company-1'));

      // companyClient transforms params to snake_case
      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('company:getContacts', {
          company_id: 'company-1',
          include_former: true,
        });
      });
    });

    it('should set contacts on successful fetch', async () => {
      const mockContacts = [
        createMockContact({ id: 'contact-1' }),
        createMockContact({
          id: 'contact-2',
          firstName: 'Jane',
          displayName: 'Jane Doe',
        }),
      ];

      // Mock company:getContacts to return contacts
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'company:getContacts') {
          return Promise.resolve({
            success: true,
            data: {
              contacts: mockContacts,
              totalCurrent: 2,
              totalFormer: 0,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.contacts).toEqual(mockContacts);
        expect(result.current.totalCurrent).toBe(2);
        expect(result.current.totalFormer).toBe(0);
      });
    });

    it('should set empty contacts on getContacts failure', async () => {
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'company:getContacts') {
          return Promise.resolve({
            success: false,
            error: 'Fetch failed',
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.contacts).toEqual([]);
      });
    });

    it('should log warning on contacts fetch failure', async () => {
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'company:getContacts') {
          return Promise.resolve({
            success: false,
            error: 'Fetch failed',
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(mockLogger.warn).toHaveBeenCalledWith(
          'Failed to load contacts for company',
          expect.objectContaining({
            companyId: 'company-1',
          })
        );
      });
    });

    it('should separate current and former contacts', async () => {
      const mockContacts = [
        createMockContact({
          id: 'contact-1',
          employment: { isCurrent: true, title: 'Engineer' },
        }),
        createMockContact({
          id: 'contact-2',
          firstName: 'Jane',
          employment: { isCurrent: false, title: 'Manager' },
        }),
      ];

      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'company:getContacts') {
          return Promise.resolve({
            success: true,
            data: {
              contacts: mockContacts,
              totalCurrent: 1,
              totalFormer: 1,
            },
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.currentContacts).toHaveLength(1);
        expect(result.current.formerContacts).toHaveLength(1);
        expect(result.current.currentContacts[0].id).toBe('contact-1');
        expect(result.current.formerContacts[0].id).toBe('contact-2');
      });
    });
  });

  describe('loading notes', () => {
    // Notes are fetched via the dedicated contact:getNotes handler and
    // projected through mapNoteEntityToNote — NOT via kg:relation:traverse
    // (the retired path that rendered "Untitled / Invalid Date"). See the
    // colocated src/renderer/src/hooks/domain/__tests__/useCompanyDetail
    // notes suite for the full mapping contract.
    const mockGetNotes = (noteEntities: unknown[] | { fail: true }) => {
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'company:getContacts') {
          return Promise.resolve({
            success: true,
            data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
          });
        }
        if (channel === 'contact:getNotes') {
          if (!Array.isArray(noteEntities)) {
            return Promise.resolve({ success: false, error: 'Failed' });
          }
          return Promise.resolve({ success: true, data: noteEntities });
        }
        return Promise.resolve({ success: true, data: null });
      });
    };

    it('should fetch notes via contact:getNotes', async () => {
      mockGetNotes([]);
      renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        // contactClient transforms request keys to snake_case
        expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
          contact_id: 'company-1',
        });
      });
    });

    it('should set mapped notes on successful fetch', async () => {
      mockGetNotes([
        {
          id: 'note-1',
          type: 'Note',
          properties: { title: 'First', content: 'Test note content' },
          createdAt: '2024-01-01T00:00:00Z',
        },
        {
          id: 'note-2',
          type: 'Note',
          properties: { title: 'Second', content: 'Another note' },
          createdAt: '2024-01-02T00:00:00Z',
        },
      ]);

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.notes).toHaveLength(2);
        expect(result.current.notes[0].id).toBe('note-1');
        expect(result.current.notes[0].title).toBe('First');
        expect(result.current.notes[1].id).toBe('note-2');
        expect(result.current.notes[1].content).toBe('Another note');
      });
    });

    it('should set isLoadingNotes during notes fetch', async () => {
      let resolveNotes: ((value: any) => void) | undefined;
      mockInvoke.mockImplementation((channel: string) => {
        if (channel === 'company:getContacts') {
          return Promise.resolve({
            success: true,
            data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
          });
        }
        if (channel === 'contact:getNotes') {
          return new Promise((resolve) => {
            resolveNotes = resolve;
          });
        }
        return Promise.resolve({ success: true, data: null });
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoadingNotes).toBe(true);
      });

      resolveNotes!({ success: true, data: [] });

      await waitFor(() => {
        expect(result.current.isLoadingNotes).toBe(false);
      });
    });

    it('should set empty notes on notes fetch failure', async () => {
      mockGetNotes({ fail: true });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoadingNotes).toBe(false);
      });
      expect(result.current.notes).toEqual([]);
    });

    it('should not fetch notes when companyId is undefined', async () => {
      renderHook(() => useCompanyDetail(undefined));

      // Give time for any async calls
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockInvoke).not.toHaveBeenCalledWith(
        'contact:getNotes',
        expect.anything()
      );
    });
  });

  describe('refetch', () => {
    it('should reload company data when refetch is called', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      // Clear and call refetch
      vi.clearAllMocks();

      await act(async () => {
        result.current.refetch();
      });

      await waitFor(() => {
        expect(mockEntityGet).toHaveBeenCalledWith({ id: 'company-1' });
      });
    });

    it('should reload contacts when refetch is called', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      vi.clearAllMocks();

      await act(async () => {
        result.current.refetch();
      });

      // companyClient transforms params to snake_case
      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('company:getContacts', {
          company_id: 'company-1',
          include_former: true,
        });
      });
    });
  });

  describe('refetchNotes', () => {
    it('should reload notes when refetchNotes is called', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      vi.clearAllMocks();

      await act(async () => {
        result.current.refetchNotes();
      });

      await waitFor(() => {
        expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
          contact_id: 'company-1',
        });
      });
    });

    it('should not reload company data when refetchNotes is called', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      vi.clearAllMocks();

      await act(async () => {
        result.current.refetchNotes();
      });

      // Wait a bit for any potential calls
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(mockEntityGet).not.toHaveBeenCalled();
    });
  });

  describe('handleEdit', () => {
    it('should show toast message when called', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      act(() => {
        result.current.handleEdit();
      });

      expect(mockToastApi.success).toHaveBeenCalledWith(
        'companies.editFunctionalityComingSoon'
      );
    });
  });

  describe('handleDelete', () => {
    it('should delete company and show success toast', async () => {
      // Setup entity.delete mock
      (window as any).kg.entity.delete = vi
        .fn()
        .mockResolvedValue({ success: true });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.handleDelete();
      });

      expect((window as any).kg.entity.delete).toHaveBeenCalledWith({
        id: 'company-1',
      });
      expect(mockToastApi.success).toHaveBeenCalledWith(
        'companies.companyDeleted'
      );
    });

    it('should show error toast on delete failure', async () => {
      (window as any).kg.entity.delete = vi.fn().mockResolvedValue({
        success: false,
        error: 'Delete failed',
      });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      await act(async () => {
        await result.current.handleDelete();
      });

      expect(mockToastApi.error).toHaveBeenCalledWith('Delete failed');
    });

    it('should return a promise', async () => {
      (window as any).kg.entity.delete = vi
        .fn()
        .mockResolvedValue({ success: true });

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      const returnValue = result.current.handleDelete();
      expect(returnValue).toBeInstanceOf(Promise);
    });
  });

  describe('handleAddContact', () => {
    it('should set showAddContactModal to true when called', async () => {
      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.showAddContactModal).toBe(false);

      act(() => {
        result.current.handleAddContact();
      });

      expect(result.current.showAddContactModal).toBe(true);
    });
  });

  describe('dependency changes', () => {
    it('should refetch when companyId changes', async () => {
      const { result, rerender } = renderHook(
        ({ id }) => useCompanyDetail(id),
        { initialProps: { id: 'company-1' } }
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      vi.clearAllMocks();

      rerender({ id: 'company-2' });

      await waitFor(() => {
        expect(mockEntityGet).toHaveBeenCalledWith({ id: 'company-2' });
      });
    });

    it('should update company data when companyId changes', async () => {
      const company1 = createMockCompany({
        id: 'company-1',
        name: 'Company 1',
      });
      const company2 = createMockCompany({
        id: 'company-2',
        name: 'Company 2',
      });

      mockEntityGet
        .mockResolvedValueOnce({ success: true, data: company1 })
        .mockResolvedValue({ success: true, data: company2 });

      const { result, rerender } = renderHook(
        ({ id }) => useCompanyDetail(id),
        { initialProps: { id: 'company-1' } }
      );

      await waitFor(() => {
        expect(result.current.company?.name).toBe('Company 1');
      });

      rerender({ id: 'company-2' });

      await waitFor(() => {
        expect(result.current.company?.name).toBe('Company 2');
      });
    });
  });

  describe('edge cases', () => {
    it('should handle non-Error thrown objects', async () => {
      mockEntityGet.mockRejectedValue('String error');

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.error?.message).toBe('String error');
      });
    });

    it('should handle null thrown objects', async () => {
      mockEntityGet.mockRejectedValue(null);

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      // entityDirectClient proxy catches null and returns 'An unknown error occurred'
      await waitFor(() => {
        expect(result.current.error?.message).toBe('An unknown error occurred');
      });
    });

    it('should clear error on successful refetch after failure', async () => {
      mockEntityGet.mockRejectedValueOnce(new Error('First failure'));

      const { result } = renderHook(() => useCompanyDetail('company-1'));

      await waitFor(() => {
        expect(result.current.error).not.toBeNull();
      });

      // Setup success for next call
      mockEntityGet.mockResolvedValue({
        success: true,
        data: createMockCompany(),
      });

      await act(async () => {
        result.current.refetch();
      });

      await waitFor(() => {
        expect(result.current.error).toBeNull();
        expect(result.current.company).not.toBeNull();
      });
    });
  });
});
