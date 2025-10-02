import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useContactDetailLogic } from '../../../src/renderer/src/pages/contact-detail/useContactDetailLogic';

// Mock dependencies
vi.mock('react-router-dom', () => ({
  useNavigate: vi.fn(() => vi.fn()),
}));

vi.mock('react-hot-toast', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../src/renderer/src/hooks/useUnifiedData', () => ({
  useContact: vi.fn(),
  useContacts: vi.fn(),
  useUnifiedMutation: vi.fn(),
}));

vi.mock(
  '../../../src/renderer/src/services/LinkedInEnhancementService',
  () => ({
    LinkedInEnhancementService: vi.fn(() => ({
      enhance: vi.fn(),
    })),
  })
);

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

import { useNavigate } from 'react-router-dom';
import {
  useContact,
  useContacts,
  useUnifiedMutation,
} from '../../../src/renderer/src/hooks/useUnifiedData';
import { toast } from 'react-hot-toast';

describe('useContactDetailLogic', () => {
  const mockContact = {
    id: 'contact-1',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const mockAllContacts = [
    mockContact,
    {
      id: 'contact-2',
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];

  const mockNavigate = vi.fn();
  const mockMutate = vi.fn().mockResolvedValue({ success: true });

  beforeEach(() => {
    vi.clearAllMocks();

    (useNavigate as any).mockReturnValue(mockNavigate);

    (useContact as any).mockReturnValue({
      data: mockContact,
      loading: false,
      error: null,
      refetch: vi.fn(),
    });

    (useContacts as any).mockReturnValue({
      data: mockAllContacts,
    });

    (useUnifiedMutation as any).mockReturnValue({
      mutate: mockMutate,
    });

    global.window.electron.invoke = vi.fn().mockResolvedValue({
      success: true,
      data: [],
    });
  });

  it('should initialize with correct default state', () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    expect(result.current.contact).toEqual(mockContact);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.activeTab).toBe('details');
    expect(result.current.isEditModalOpen).toBe(false);
    expect(result.current.isLinkedInModalOpen).toBe(false);
    expect(result.current.showInlineEnhancement).toBe(false);
  });

  it('should set active tab correctly', () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    act(() => {
      result.current.setActiveTab('notes');
    });

    expect(result.current.activeTab).toBe('notes');
  });

  it('should open and close edit modal', () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    act(() => {
      result.current.setIsEditModalOpen(true);
    });

    expect(result.current.isEditModalOpen).toBe(true);

    act(() => {
      result.current.setIsEditModalOpen(false);
    });

    expect(result.current.isEditModalOpen).toBe(false);
  });

  it('should update contact successfully', async () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    const updates = { firstName: 'John Updated' };

    await act(async () => {
      await result.current.handleUpdateContact(updates);
    });

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith({
        type: 'contact:update',
        payload: { id: mockContact.id, ...updates },
      });
      expect(toast.success).toHaveBeenCalledWith(
        'Contact updated successfully'
      );
    });
  });

  it('should handle update error gracefully', async () => {
    mockMutate.mockRejectedValueOnce(new Error('Update failed'));

    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await act(async () => {
      await result.current.handleUpdateContact({ firstName: 'Test' });
    });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed to update contact');
    });
  });

  it('should delete contact and navigate away', async () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await act(async () => {
      await result.current.handleDeleteContact();
    });

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith({
        type: 'contact:delete',
        payload: { id: mockContact.id },
      });
      expect(toast.success).toHaveBeenCalledWith(
        'Contact deleted successfully'
      );
      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
    });
  });

  it('should load notes when contact changes', async () => {
    const mockNotes = [
      {
        id: 'note-1',
        content: 'Test note',
        timestamp: new Date().toISOString(),
      },
    ];

    global.window.electron.invoke = vi.fn().mockResolvedValue({
      success: true,
      data: mockNotes,
    });

    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await waitFor(() => {
      expect(global.window.electron.invoke).toHaveBeenCalledWith(
        'contact:getNotes',
        {
          contactId: mockContact.id,
        }
      );
    });
  });

  it('should add note successfully', async () => {
    global.window.electron.invoke = vi
      .fn()
      .mockResolvedValue({ success: true });

    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    const newNote = { content: 'New note', type: 'general' };

    await act(async () => {
      await result.current.handleAddNote(newNote);
    });

    await waitFor(() => {
      expect(global.window.electron.invoke).toHaveBeenCalledWith(
        'contact:addNote',
        expect.objectContaining({
          contactId: mockContact.id,
          content: 'New note',
        })
      );
      expect(toast.success).toHaveBeenCalledWith('Note added successfully');
    });
  });

  it('should delete note successfully', async () => {
    global.window.electron.invoke = vi
      .fn()
      .mockResolvedValue({ success: true });

    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await act(async () => {
      await result.current.handleDeleteNote('note-1');
    });

    await waitFor(() => {
      expect(global.window.electron.invoke).toHaveBeenCalledWith(
        'contact:deleteNote',
        {
          noteId: 'note-1',
        }
      );
      expect(toast.success).toHaveBeenCalledWith('Note deleted successfully');
    });
  });

  it('should navigate to previous contact', async () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    // Wait for contact index to be set
    await waitFor(() => {
      expect(result.current.currentContactIndex).toBe(0);
    });

    // Can't navigate to previous from first contact
    act(() => {
      result.current.handleNavigateContact('prev');
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('should navigate to next contact', async () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await waitFor(() => {
      expect(result.current.currentContactIndex).toBe(0);
    });

    act(() => {
      result.current.handleNavigateContact('next');
    });

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-2');
    });
  });

  it('should open delete modal with correct state', async () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await waitFor(() => {
      expect(result.current.contact).toBeDefined();
    });

    act(() => {
      result.current.openDeleteModal();
    });

    expect(result.current.deleteModal.isOpen).toBe(true);
    expect(result.current.deleteModal.contact).toEqual(mockContact);
    expect(result.current.deleteModal.contactName).toBe('John Doe');
  });

  it('should close delete modal', () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    act(() => {
      result.current.openDeleteModal();
    });

    expect(result.current.deleteModal.isOpen).toBe(true);

    act(() => {
      result.current.closeDeleteModal();
    });

    expect(result.current.deleteModal.isOpen).toBe(false);
  });

  it('should confirm delete through modal', async () => {
    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    await act(async () => {
      await result.current.confirmDelete();
    });

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith({
        type: 'contact:delete',
        payload: { id: mockContact.id },
      });
    });
  });

  it('should handle loading state correctly', () => {
    (useContact as any).mockReturnValue({
      data: null,
      loading: true,
      error: null,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    expect(result.current.isLoading).toBe(true);
  });

  it('should handle error state correctly', () => {
    const mockError = new Error('Failed to load contact');
    (useContact as any).mockReturnValue({
      data: null,
      loading: false,
      error: mockError,
      refetch: vi.fn(),
    });

    const { result } = renderHook(() => useContactDetailLogic('contact-1'));

    expect(result.current.error).toBe(mockError);
  });
});
