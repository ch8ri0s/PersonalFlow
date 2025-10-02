import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useContactsLogic } from '../../../src/renderer/src/pages/contacts/useContactsLogic';

// Mock dependencies
vi.mock('../../../src/renderer/src/hooks/useUnifiedData', () => ({
  useContacts: vi.fn(),
}));

vi.mock('../../../src/renderer/src/hooks/useAnalytics', () => ({
  useAnalytics: vi.fn(() => ({
    trackEvent: vi.fn(),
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

// Mock window.electron
global.window = {
  electron: {
    invoke: vi.fn(),
    platform: 'darwin',
  },
} as any;

import { useContacts } from '../../../src/renderer/src/hooks/useUnifiedData';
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
      error: null,
      createContact: vi.fn().mockResolvedValue({ success: true }),
      updateContact: vi.fn().mockResolvedValue({ success: true }),
      deleteContact: vi.fn().mockResolvedValue({ success: true }),
    });
  });

  it('should initialize with correct default state', () => {
    const { result } = renderHook(() => useContactsLogic());

    expect(result.current.contacts).toEqual(mockContacts);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe(null);
    expect(result.current.showAddModal).toBe(false);
    expect(result.current.showEditModal).toBe(false);
    expect(result.current.editingContact).toBe(null);
  });

  it('should open add modal when handleAddContact is called', () => {
    const { result } = renderHook(() => useContactsLogic());

    act(() => {
      result.current.handleAddContact();
    });

    expect(result.current.showAddModal).toBe(true);
    expect(result.current.showEditModal).toBe(false);
  });

  it('should open edit modal with contact when handleEditContact is called', () => {
    const { result } = renderHook(() => useContactsLogic());

    act(() => {
      result.current.handleEditContact(mockContacts[0]);
    });

    expect(result.current.showEditModal).toBe(true);
    expect(result.current.editingContact).toEqual(mockContacts[0]);
    expect(result.current.showAddModal).toBe(false);
  });

  it('should close all modals when handleCloseModals is called', () => {
    const { result } = renderHook(() => useContactsLogic());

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
    const mockCreateContact = vi.fn().mockResolvedValue({ success: true });
    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      error: null,
      createContact: mockCreateContact,
      updateContact: vi.fn(),
      deleteContact: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic());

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

    await waitFor(() => {
      expect(mockCreateContact).toHaveBeenCalledWith(newContactData);
      expect(result.current.showAddModal).toBe(false);
    });
  });

  it('should update contact and close modal on success', async () => {
    const mockUpdateContact = vi.fn().mockResolvedValue({ success: true });
    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      error: null,
      createContact: vi.fn(),
      updateContact: mockUpdateContact,
      deleteContact: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic());

    const updates = {
      first_name: 'John Updated',
    };

    act(() => {
      result.current.handleEditContact(mockContacts[0]);
    });

    await act(async () => {
      await result.current.handleUpdateContact(mockContacts[0].id, updates);
    });

    await waitFor(() => {
      expect(mockUpdateContact).toHaveBeenCalledWith(
        mockContacts[0].id,
        updates
      );
      expect(result.current.showEditModal).toBe(false);
    });
  });

  it('should delete contact when handleDeleteContact is called', async () => {
    const mockDeleteContact = vi.fn().mockResolvedValue({ success: true });
    (useContactsCRUD as any).mockReturnValue({
      submitting: false,
      error: null,
      createContact: vi.fn(),
      updateContact: vi.fn(),
      deleteContact: mockDeleteContact,
    });

    const { result } = renderHook(() => useContactsLogic());

    await act(async () => {
      await result.current.handleDeleteContact(mockContacts[0].id);
    });

    await waitFor(() => {
      expect(mockDeleteContact).toHaveBeenCalledWith(mockContacts[0].id);
    });
  });

  it('should handle export functionality', async () => {
    const mockInvoke = vi.fn().mockResolvedValue({ success: true });
    global.window.electron.invoke = mockInvoke;

    const { result } = renderHook(() => useContactsLogic());

    await act(async () => {
      await result.current.handleExport();
    });

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('contact:export', {});
    });
  });

  it('should handle export error gracefully', async () => {
    const mockInvoke = vi.fn().mockResolvedValue({
      success: false,
      error: 'Export failed',
    });
    global.window.electron.invoke = mockInvoke;

    const { result } = renderHook(() => useContactsLogic());

    await expect(
      act(async () => {
        await result.current.handleExport();
      })
    ).rejects.toThrow('Export failed');
  });

  it('should handle import functionality', async () => {
    const mockInvoke = vi.fn().mockResolvedValue({ success: true });
    global.window.electron.invoke = mockInvoke;

    const { result } = renderHook(() => useContactsLogic());

    const mockFile = new File(['contact data'], 'contacts.csv', {
      type: 'text/csv',
    });

    await act(async () => {
      await result.current.handleImport(mockFile);
    });

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith(
        'contact:import',
        expect.objectContaining({
          fileName: 'contacts.csv',
        })
      );
    });
  });

  it('should propagate loading state from useContacts', () => {
    (useContacts as any).mockReturnValue({
      data: [],
      loading: true,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic());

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

    const { result } = renderHook(() => useContactsLogic());

    expect(result.current.error).toBe(mockError);
  });

  it('should propagate submitting state from useContactsCRUD', () => {
    (useContactsCRUD as any).mockReturnValue({
      submitting: true,
      error: null,
      createContact: vi.fn(),
      updateContact: vi.fn(),
      deleteContact: vi.fn(),
    });

    const { result } = renderHook(() => useContactsLogic());

    expect(result.current.submitting).toBe(true);
  });
});
