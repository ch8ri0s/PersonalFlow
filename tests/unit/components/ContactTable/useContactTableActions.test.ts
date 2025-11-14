import { vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContactTableActions } from '../../../../src/renderer/src/components/ContactTable/hooks/useContactTableActions';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

// Mock window.api
const mockUpdateContact = vi.fn();
const mockDeleteContact = vi.fn();
const mockEnhanceContact = vi.fn();

// @ts-ignore
global.window = {
  api: {
    updateContact: mockUpdateContact,
    deleteContact: mockDeleteContact,
    enhanceContact: mockEnhanceContact,
  },
};

const mockContact: Contact = {
  id: 'test-contact-1',
  first_name: 'John',
  last_name: 'Doe',
  user_id: 'user1',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
};

describe('useContactTableActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should initialize with empty state', () => {
    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    expect(result.current.isUpdating).toEqual({});
    expect(result.current.updateErrors).toEqual({});
    expect(result.current.deleteModalContact).toBe(null);
  });

  it('should update contact field successfully', async () => {
    mockUpdateContact.mockResolvedValue({ success: true });

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    await act(async () => {
      await result.current.updateContactField(
        'test-contact-1',
        'first_name',
        'Jane'
      );
    });

    expect(mockUpdateContact).toHaveBeenCalledWith('test-contact-1', {
      first_name: 'Jane',
    });
    expect(result.current.updateErrors).toEqual({});
  });

  it('should handle update contact field error', async () => {
    mockUpdateContact.mockResolvedValue({
      success: false,
      error: 'Update failed',
    });

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    await act(async () => {
      try {
        await result.current.updateContactField(
          'test-contact-1',
          'first_name',
          'Jane'
        );
      } catch (error) {
        // Expected error
      }
    });

    expect(result.current.updateErrors['test-contact-1-first_name']).toBe(
      'Update failed'
    );
  });

  it('should handle email field update specially', async () => {
    mockUpdateContact.mockResolvedValue({ success: true });

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    await act(async () => {
      await result.current.updateContactField(
        'test-contact-1',
        'email',
        'test@example.com'
      );
    });

    expect(mockUpdateContact).toHaveBeenCalledWith('test-contact-1', {
      emails: [
        {
          id: '',
          contact_id: 'test-contact-1',
          email: 'test@example.com',
          type: 'work',
          is_primary: true,
          created_at: expect.any(String),
        },
      ],
    });
  });

  it('should handle phone field update specially', async () => {
    mockUpdateContact.mockResolvedValue({ success: true });

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    await act(async () => {
      await result.current.updateContactField(
        'test-contact-1',
        'phone',
        '555-1234'
      );
    });

    expect(mockUpdateContact).toHaveBeenCalledWith('test-contact-1', {
      phones: [
        {
          id: '',
          contact_id: 'test-contact-1',
          phone: '555-1234',
          type: 'work',
          is_primary: true,
          is_whatsapp: false,
          created_at: expect.any(String),
        },
      ],
    });
  });

  it('should set delete modal contact', () => {
    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    act(() => {
      result.current.deleteContact(mockContact);
    });

    expect(result.current.deleteModalContact).toBe(mockContact);
  });

  it('should confirm delete contact successfully', async () => {
    mockDeleteContact.mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    // First set the contact for deletion
    act(() => {
      result.current.deleteContact(mockContact);
    });

    // Then confirm deletion
    await act(async () => {
      await result.current.confirmDeleteContact(mockContact);
    });

    expect(mockDeleteContact).toHaveBeenCalledWith('test-contact-1');
    expect(result.current.deleteModalContact).toBe(null);
  });

  it('should handle delete contact error', async () => {
    mockDeleteContact.mockRejectedValue(new Error('Delete failed'));

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    await act(async () => {
      try {
        await result.current.confirmDeleteContact(mockContact);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    });

    expect(mockDeleteContact).toHaveBeenCalledWith('test-contact-1');
  });

  it('should enhance contact', () => {
    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    act(() => {
      result.current.enhanceContact('test-contact-1');
    });

    expect(mockEnhanceContact).toHaveBeenCalledWith('test-contact-1');
  });

  it('should handle bulk delete successfully', async () => {
    mockDeleteContact.mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    const contactIds = ['contact-1', 'contact-2', 'contact-3'];

    await act(async () => {
      await result.current.deleteBulkContacts(contactIds);
    });

    expect(mockDeleteContact).toHaveBeenCalledTimes(3);
    expect(mockDeleteContact).toHaveBeenCalledWith('contact-1');
    expect(mockDeleteContact).toHaveBeenCalledWith('contact-2');
    expect(mockDeleteContact).toHaveBeenCalledWith('contact-3');
  });

  it('should handle bulk delete with partial failures', async () => {
    mockDeleteContact
      .mockResolvedValueOnce(undefined) // contact-1 succeeds
      .mockRejectedValueOnce(new Error('Delete failed')) // contact-2 fails
      .mockResolvedValueOnce(undefined); // contact-3 succeeds

    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    const contactIds = ['contact-1', 'contact-2', 'contact-3'];

    await act(async () => {
      try {
        await result.current.deleteBulkContacts(contactIds);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain(
          'Failed to delete 1 contact(s)'
        );
      }
    });

    expect(mockDeleteContact).toHaveBeenCalledTimes(3);
  });

  it('should reject empty values for update', async () => {
    const { result } = renderHook(() =>
      useContactTableActions({
        onUpdateContact: mockUpdateContact,
        onDeleteContact: mockDeleteContact,
        onEnhanceContact: mockEnhanceContact,
      })
    );

    await act(async () => {
      try {
        await result.current.updateContactField(
          'test-contact-1',
          'first_name',
          '  '
        );
      } catch (error) {
        // Expected - empty values should be rejected
      }
    });

    // Should not call the update function for empty values
    expect(mockUpdateContact).not.toHaveBeenCalled();
  });
});
