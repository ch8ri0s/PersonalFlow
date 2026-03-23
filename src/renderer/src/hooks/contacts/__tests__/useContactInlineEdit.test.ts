// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContactInlineEdit } from '../useContactInlineEdit';
import type { Contact } from '../../../types/contacts';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};

vi.mock('../../app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock window.kg.entity.update
const mockEntityUpdate = vi.fn();

// Store original window
const originalWindow = global.window;

beforeEach(() => {
  vi.clearAllMocks();

  // Setup window.kg mock - extend existing window
  Object.defineProperty(global, 'window', {
    value: {
      ...originalWindow,
      kg: {
        entity: {
          update: mockEntityUpdate,
        },
      },
    },
    writable: true,
  });

  mockEntityUpdate.mockResolvedValue({ success: true, data: {} });
});

afterEach(() => {
  // Restore original window
  Object.defineProperty(global, 'window', {
    value: originalWindow,
    writable: true,
  });
});

describe('useContactInlineEdit', () => {
  const createMockContact = (overrides?: Partial<Contact>): Contact =>
    ({
      id: 'contact-123',
      firstName: 'John',
      lastName: 'Doe',
      bio: 'Software engineer',
      email: 'john@example.com',
      ...overrides,
    }) as Contact;

  describe('updateField', () => {
    it('should update field with optimistic update', async () => {
      const contact = createMockContact();
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio value');
      });

      // Optimistic update should be called
      expect(setContact).toHaveBeenCalled();

      // Backend should be called with snake_case
      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'New bio value' },
      });

      // Toast should show success
      expect(mockToast.success).toHaveBeenCalledWith('Saved', {
        duration: 2000,
        description: 'Press ⌘Z to undo',
      });
    });

    it('should transform camelCase to snake_case for backend', async () => {
      const contact = createMockContact();
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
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

    it('should rollback on save failure', async () => {
      const contact = createMockContact({ bio: 'Original bio' });
      const setContact = vi.fn();
      mockEntityUpdate.mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'New bio');
        })
      ).rejects.toThrow('Network error');

      // Should be called twice: once for optimistic update, once for rollback
      expect(setContact).toHaveBeenCalledTimes(2);
    });

    it('should skip update if value unchanged', async () => {
      const contact = createMockContact({ bio: 'Same value' });
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'Same value');
      });

      expect(setContact).not.toHaveBeenCalled();
      expect(mockEntityUpdate).not.toHaveBeenCalled();
    });

    it('should throw if no contact loaded', async () => {
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact: null,
          setContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('bio', 'value');
        })
      ).rejects.toThrow('No contact loaded');
    });

    it('should validate required fields', async () => {
      const contact = createMockContact();
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      await expect(
        act(async () => {
          await result.current.updateField('firstName', '');
        })
      ).rejects.toThrow('firstName is required');

      expect(mockEntityUpdate).not.toHaveBeenCalled();
    });

    it('should call onSaveSuccess callback', async () => {
      const contact = createMockContact();
      const setContact = vi.fn();
      const onSaveSuccess = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
          onSaveSuccess,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(onSaveSuccess).toHaveBeenCalledWith('bio', 'New bio');
    });

    it('should call onSaveError callback on failure', async () => {
      const contact = createMockContact();
      const setContact = vi.fn();
      const onSaveError = vi.fn();
      mockEntityUpdate.mockResolvedValue({
        success: false,
        error: 'Save failed',
      });

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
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

  describe('undo functionality', () => {
    it('should track changes for undo', async () => {
      const contact = createMockContact({ bio: 'Original' });
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      expect(result.current.canUndo()).toBe(false);

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);
      expect(result.current.getLastChange()).toMatchObject({
        fieldName: 'bio',
        oldValue: 'Original',
        newValue: 'New bio',
        entityId: 'contact-123',
      });
    });

    it('should undo the last change', async () => {
      const contact = createMockContact({ bio: 'Original' });
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      mockEntityUpdate.mockClear();

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(true);
      });

      // Should update UI and call backend
      expect(setContact).toHaveBeenCalled();
      expect(mockEntityUpdate).toHaveBeenCalledWith({
        id: 'contact-123',
        updates: { bio: 'Original' },
      });
      expect(mockToast.info).toHaveBeenCalledWith('Undone', { duration: 2000 });
    });

    it('should return false if no changes to undo', async () => {
      const contact = createMockContact();
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(false);
      });
    });

    it('should clear undo stack when clearUndoStack is called', async () => {
      const contact = createMockContact({ bio: 'Original' });
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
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

    it('should clear undo stack if contact changed', async () => {
      const contact = createMockContact({ bio: 'Original' });
      const setContact = vi.fn();

      const { result, rerender } = renderHook(
        (props) => useContactInlineEdit(props),
        {
          initialProps: {
            contact,
            setContact,
          },
        }
      );

      await act(async () => {
        await result.current.updateField('bio', 'New bio');
      });

      expect(result.current.canUndo()).toBe(true);

      // Change to different contact
      const newContact = createMockContact({ id: 'different-id' });
      rerender({ contact: newContact, setContact });

      await act(async () => {
        const success = await result.current.undo();
        expect(success).toBe(false);
      });
    });
  });

  describe('undo stack limits', () => {
    it('should limit undo stack to 10 entries', async () => {
      const contact = createMockContact({ bio: 'Original' });
      const setContact = vi.fn();

      const { result } = renderHook(() =>
        useContactInlineEdit({
          contact,
          setContact,
        })
      );

      // Make 12 changes
      for (let i = 0; i < 12; i++) {
        await act(async () => {
          await result.current.updateField('bio', `Value ${i}`);
        });
      }

      // Should only be able to undo 10 times
      let undoCount = 0;
      while (result.current.canUndo()) {
        await act(async () => {
          const success = await result.current.undo();
          if (success) undoCount++;
        });
      }

      expect(undoCount).toBeLessThanOrEqual(10);
    });
  });
});
