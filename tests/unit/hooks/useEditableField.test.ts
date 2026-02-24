/**
 * useEditableField Hook Tests
 * Tests for the shared editable field hook extracted from EditableCell
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEditableField } from '../../../src/renderer/src/hooks/shared/useEditableField';

describe('useEditableField', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize with the provided initial value', () => {
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test value',
          onSave: vi.fn(),
        })
      );

      expect(result.current.value).toBe('test value');
      expect(result.current.isEditing).toBe(false);
      expect(result.current.isSubmitting).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should handle empty initial value', () => {
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: '',
          onSave: vi.fn(),
        })
      );

      expect(result.current.value).toBe('');
    });

    it('should sync value when initialValue prop changes', () => {
      const { result, rerender } = renderHook(
        ({ initialValue }) =>
          useEditableField({
            initialValue,
            onSave: vi.fn(),
          }),
        { initialProps: { initialValue: 'initial' } }
      );

      expect(result.current.value).toBe('initial');

      rerender({ initialValue: 'updated' });

      expect(result.current.value).toBe('updated');
    });
  });

  describe('editing state', () => {
    it('should start editing when startEditing is called', () => {
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave: vi.fn(),
        })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(result.current.isEditing).toBe(true);
    });

    it('should clear error when starting edit', () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Failed'));
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
        })
      );

      // Trigger an error first
      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.save();
      });

      // Start editing again - should clear error
      act(() => {
        result.current.startEditing();
      });

      expect(result.current.error).toBeNull();
    });

    it('should stop editing when stopEditing is called', () => {
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave: vi.fn(),
        })
      );

      act(() => {
        result.current.startEditing();
      });

      expect(result.current.isEditing).toBe(true);

      act(() => {
        result.current.stopEditing();
      });

      expect(result.current.isEditing).toBe(false);
    });
  });

  describe('value changes', () => {
    it('should update value on handleChange', () => {
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave: vi.fn(),
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'new value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.value).toBe('new value');
    });

    it('should clear error on value change', () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Failed'));
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
          allowEmpty: false,
        })
      );

      // Trigger validation error
      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: '' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.save();
      });

      // Change value - should clear error
      act(() => {
        result.current.handleChange({
          target: { value: 'valid' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.error).toBeNull();
    });

    it('should allow programmatic value setting with setValue', () => {
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave: vi.fn(),
        })
      );

      act(() => {
        result.current.setValue('programmatic value');
      });

      expect(result.current.value).toBe('programmatic value');
    });
  });

  describe('saving', () => {
    it('should call onSave with current value', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'updated' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(onSave).toHaveBeenCalledWith('updated');
    });

    it('should set isSubmitting during save', async () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onSave = vi.fn().mockReturnValue(savePromise);

      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.save();
      });

      expect(result.current.isSubmitting).toBe(true);

      await act(async () => {
        resolvePromise!();
        await savePromise;
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should exit edit mode after successful save', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'updated' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.isEditing).toBe(false);
    });

    it('should set error and revert value on save failure', async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Network error'));
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'original',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.value).toBe('original');
      expect(result.current.isEditing).toBe(true);
    });

    it('should handle non-Error rejection', async () => {
      const onSave = vi.fn().mockRejectedValue('String error');
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBe('Failed to save');
    });
  });

  describe('validation', () => {
    it('should prevent save when value is empty and allowEmpty is false', async () => {
      const onSave = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
          allowEmpty: false,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: '' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(onSave).not.toHaveBeenCalled();
      expect(result.current.error).toBe('Value cannot be empty');
    });

    it('should allow empty value when allowEmpty is true', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
          allowEmpty: true,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: '' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(onSave).toHaveBeenCalledWith('');
    });

    it('should run custom validation and block save on error', async () => {
      const onSave = vi.fn();
      const validate = vi.fn().mockReturnValue('Custom validation error');

      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
          validate,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'invalid' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(validate).toHaveBeenCalledWith('invalid');
      expect(onSave).not.toHaveBeenCalled();
      expect(result.current.error).toBe('Custom validation error');
    });

    it('should allow save when custom validation returns null', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const validate = vi.fn().mockReturnValue(null);

      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
          validate,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'valid' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(onSave).toHaveBeenCalledWith('valid');
    });
  });

  describe('keyboard handling', () => {
    it('should save on Enter key for input', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'updated' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        result.current.handleKeyDown({
          key: 'Enter',
          shiftKey: false,
          target: { tagName: 'INPUT' },
          preventDefault: vi.fn(),
        } as unknown as React.KeyboardEvent);
      });

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('updated');
      });
    });

    it('should not save on Enter key for textarea', () => {
      const onSave = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleKeyDown({
          key: 'Enter',
          shiftKey: false,
          target: { tagName: 'TEXTAREA' },
          preventDefault: vi.fn(),
        } as unknown as React.KeyboardEvent);
      });

      expect(onSave).not.toHaveBeenCalled();
    });

    it('should cancel and restore value on Escape key', () => {
      const onCancel = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'original',
          onSave: vi.fn(),
          onCancel,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.value).toBe('changed');

      act(() => {
        result.current.handleKeyDown({
          key: 'Escape',
          preventDefault: vi.fn(),
        } as unknown as React.KeyboardEvent);
      });

      expect(result.current.value).toBe('original');
      expect(result.current.isEditing).toBe(false);
      expect(onCancel).toHaveBeenCalled();
    });

    it('should exit edit mode without save when value unchanged on Enter', async () => {
      const onSave = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'same',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      // Don't change the value

      act(() => {
        result.current.handleKeyDown({
          key: 'Enter',
          shiftKey: false,
          target: { tagName: 'INPUT' },
          preventDefault: vi.fn(),
        } as unknown as React.KeyboardEvent);
      });

      expect(onSave).not.toHaveBeenCalled();
      expect(result.current.isEditing).toBe(false);
    });
  });

  describe('blur handling', () => {
    it('should save on blur when value changed', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'updated' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.handleBlur();
      });

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('updated');
      });
    });

    it('should not save on blur when value unchanged', () => {
      const onSave = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'same',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      // Don't change value

      act(() => {
        result.current.handleBlur();
      });

      expect(onSave).not.toHaveBeenCalled();
    });

    it('should not save on blur when submitting', async () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onSave = vi.fn().mockReturnValue(savePromise);

      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'initial',
          onSave,
        })
      );

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      // Start saving
      act(() => {
        result.current.save();
      });

      expect(result.current.isSubmitting).toBe(true);

      // Blur during save - should be ignored
      act(() => {
        result.current.handleBlur();
      });

      // onSave should only be called once (from save(), not from blur)
      expect(onSave).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolvePromise!();
        await savePromise;
      });
    });

    it('should not save on blur when not editing', () => {
      const onSave = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'test',
          onSave,
        })
      );

      // Don't start editing

      act(() => {
        result.current.handleBlur();
      });

      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('cancelEdit', () => {
    it('should restore original value and exit edit mode', () => {
      const onCancel = vi.fn();
      const { result } = renderHook(() =>
        useEditableField({
          initialValue: 'original',
          onSave: vi.fn(),
          onCancel,
        })
      );

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleChange({
          target: { value: 'changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.cancelEdit();
      });

      expect(result.current.value).toBe('original');
      expect(result.current.isEditing).toBe(false);
      expect(result.current.error).toBeNull();
      expect(onCancel).toHaveBeenCalled();
    });
  });
});
