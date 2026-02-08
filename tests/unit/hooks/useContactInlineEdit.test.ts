/**
 * useContactInlineEdit Hook Tests
 * Tests for the contact inline editing hook with optimistic updates and undo
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useContactInlineEdit } from '../../../src/renderer/src/hooks/contacts/useContactInlineEdit';
import type { Contact } from '../../../src/renderer/src/types/contacts';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
};

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('useContactInlineEdit', () => {
  const createMockContact = (overrides: Partial<Contact> = {}): Contact => ({
    id: 'contact-123',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    bio: 'Original bio',
    location: 'San Francisco',
    ...overrides,
  });

  let mockSetContact: ReturnType<typeof vi.fn>;
  let mockEntityUpdate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSetContact = vi.fn((updater) => {
      if (typeof updater === 'function') {
        return updater;
      }
      return updater;
    });
    mockEntityUpdate = vi.fn().mockResolvedValue({ success: true });

    // Setup window.kg mock
    window.kg = {
      entity: {
        update: mockEntityUpdate,
      },
    } as unknown as typeof window.kg;
  });

  describe('initialization', () => {
    it('should return updateField, undo, canUndo, getLastChange, and clearUndoStack', () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      expect(result.current.updateField).toBeDefined();
      expect(result.current.undo).toBeDefined();
      expect(result.current.canUndo).toBeDefined();
      expect(result.current.getLastChange).toBeDefined();
      expect(result.current.clearUndoStack).toBeDefined();
    });

    it('should start with empty undo stack', () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      expect(result.current.canUndo()).toBe(false);
      expect(result.current.getLastChange()).toBeNull();
    });
  });

  describe('updateField', () => {
    it('should update contact field optimistically', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      // Verify setContact was called with optimistic update
      expect(mockSetContact).toHaveBeenCalled();
      const updateFn = mockSetContact.mock.calls[0][0];
      const updated = updateFn(contact);
      expect(updated.bio).toBe('New bio');
    });

    it('should call backend with snake_case field name', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('firstName', 'Jane');
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { first_name: 'Jane' },
      });
    });

    it('should show success toast on save', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(mockToast.success).toHaveBeenCalledWith('Saved', {
        duration: 2000,
        description: 'Press ⌘Z to undo',
      });
    });

    it('should push change to undo stack', async () => {
      const contact = createMockContact({ bio: 'Old bio' });
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);
      const lastChange = result.current.getLastChange();
      expect(lastChange).toMatchObject({
        fieldName: 'bio',
        oldValue: 'Old bio',
        newValue: 'New bio',
        contactId: 'contact-123',
      });
    });

    it('should skip update if value unchanged', async () => {
      const contact = createMockContact({ bio: 'Same bio' });
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'Same bio');
      });

      expect(mockEntityUpdate).not.toHaveBeenCalled();
      expect(mockSetContact).not.toHaveBeenCalled();
    });

    it('should rollback on backend failure', async () => {
      mockEntityUpdate.mockResolvedValueOnce({
        success: false,
        error: 'Backend error',
      });

      const contact = createMockContact({ bio: 'Original' });
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'New bio');
        })
      ).rejects.toThrow('Backend error');

      // Verify rollback was called (second setContact call)
      expect(mockSetContact).toHaveBeenCalledTimes(2);
    });

    it('should throw error when no contact loaded', async () => {
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact: null,
          setContact: mockSetContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'New bio');
        })
      ).rejects.toThrow('No contact loaded');
    });

    it('should validate required fields', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('firstName', '');
        })
      ).rejects.toThrow('firstName is required');
    });

    it('should validate email format', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('email', 'invalid-email');
        })
      ).rejects.toThrow('Invalid email format');
    });

    it('should call onSaveSuccess callback on success', async () => {
      const onSaveSuccess = vi.fn();
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
          onSaveSuccess,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(onSaveSuccess).toHaveBeenCalledWith('bio', 'New bio');
    });

    it('should call onSaveError callback on failure', async () => {
      mockEntityUpdate.mockRejectedValueOnce(new Error('Network error'));

      const onSaveError = vi.fn();
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
          onSaveError,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'New bio');
        })
      ).rejects.toThrow();

      expect(onSaveError).toHaveBeenCalled();
    });
  });

  describe('XSS sanitization', () => {
    it('should strip script tags from values', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          'Hello <script>alert("xss")</script> World'
        );
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'Hello  World' },
      });
    });

    it('should strip event handlers from values', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          'Hello <img src="x" onerror="alert(1)"> World'
        );
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'Hello <img src="x"> World' },
      });
    });

    it('should strip javascript: protocol URLs', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          '<a href="javascript:alert(1)">Click</a>'
        );
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: '<a href="alert(1)">Click</a>' },
      });
    });

    it('should not modify safe values', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'Hello World! This is safe.');
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'Hello World! This is safe.' },
      });
    });

    it('should strip data:image/svg+xml URLs', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          '<img src="data:image/svg+xml,<svg onload=alert(1)>">'
        );
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: '<img src=",<svg onload=alert(1)>">' },
      });
    });

    it('should strip vbscript: protocol URLs', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          '<a href="vbscript:alert(1)">Click</a>'
        );
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: '<a href="alert(1)">Click</a>' },
      });
    });

    it('should strip CSS expression()', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField(
          'bio',
          '<div style="width: expression(alert(1))">test</div>'
        );
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: '<div style="width: alert(1))">test</div>' },
      });
    });
  });

  describe('undo', () => {
    it('should restore previous value on undo', async () => {
      const contact = createMockContact({ bio: 'Original bio' });
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      // Make a change
      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      // Clear mock to check undo calls
      mockSetContact.mockClear();
      mockEntityUpdate.mockClear();

      // Undo the change
      let undoSuccess: boolean;
      await act(async () => {
        undoSuccess = await result.current.undo();
      });

      expect(undoSuccess!).toBe(true);

      // Verify setContact was called with old value
      const updateFn = mockSetContact.mock.calls[0][0];
      const updated = updateFn(contact);
      expect(updated.bio).toBe('Original bio');

      // Verify backend was called with old value
      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'Original bio' },
      });
    });

    it('should show info toast on undo', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      mockToast.info.mockClear();

      await act(async () => {
        await result.current.undo();
      });

      expect(mockToast.info).toHaveBeenCalledWith('Undone', { duration: 2000 });
    });

    it('should return false when nothing to undo', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      let undoSuccess: boolean;
      await act(async () => {
        undoSuccess = await result.current.undo();
      });

      expect(undoSuccess!).toBe(false);
    });

    it('should clear undo stack after navigation to different contact', async () => {
      const contact1 = createMockContact({ id: 'contact-1' });
      const contact2 = createMockContact({ id: 'contact-2' });

      const { result, rerender } = renderHook(
        ({ contact }) =>
          useContactInlineEdit({
            contact,
            setContact: mockSetContact,
          }),
        { initialProps: { contact: contact1 } }
      );

      // Make a change
      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);

      // Navigate to different contact
      rerender({ contact: contact2 });

      // Try to undo - should fail because contact ID changed
      let undoSuccess: boolean;
      await act(async () => {
        undoSuccess = await result.current.undo();
      });

      expect(undoSuccess!).toBe(false);
    });

    it('should rollback undo on backend failure', async () => {
      const contact = createMockContact({ bio: 'Original' });
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      // Make a change
      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      // Make undo fail
      mockEntityUpdate.mockResolvedValueOnce({
        success: false,
        error: 'Undo failed',
      });

      mockSetContact.mockClear();

      await act(async () => {
        await result.current.undo();
      });

      // Should have rolled back to new value (2 setContact calls: undo + rollback)
      expect(mockSetContact).toHaveBeenCalledTimes(2);

      // Verify item is back on stack
      expect(result.current.canUndo()).toBe(true);

      // Verify error toast shown
      expect(mockToast.error).toHaveBeenCalledWith('Undo failed', {
        description: 'Undo failed',
      });
    });
  });

  describe('undo stack management', () => {
    it('should limit undo stack to 10 entries', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      // Make 12 changes
      for (let i = 0; i < 12; i++) {
        await act(async () => {
          await result.current.updateField('bio', `Bio ${i}`);
        });
      }

      // Should only have 10 in stack
      let undoCount = 0;
      while (result.current.canUndo()) {
        await act(async () => {
          await result.current.undo();
        });
        undoCount++;
        if (undoCount > 15) break; // Safety limit
      }

      expect(undoCount).toBe(10);
    });

    it('should clear undo stack when clearUndoStack is called', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);

      act(() => {
        result.current.clearUndoStack();
      });

      expect(result.current.canUndo()).toBe(false);
    });

    it('should expire undo entries after 30 seconds', async () => {
      vi.useFakeTimers();

      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);

      // Advance time by 31 seconds
      vi.advanceTimersByTime(31000);

      expect(result.current.canUndo()).toBe(false);

      vi.useRealTimers();
    });
  });

  describe('camelCase to snake_case transformation', () => {
    it('should convert camelCase to snake_case for backend', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('jobTitle', 'Engineer');
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { job_title: 'Engineer' },
      });
    });

    it('should handle single word fields', async () => {
      const contact = createMockContact();
      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact: mockSetContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'New bio' },
      });
    });
  });
});
