// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEditableField } from '../useEditableField';

describe('useEditableField', () => {
  const createDefaultOptions = (
    overrides?: Partial<Parameters<typeof useEditableField>[0]>
  ) => ({
    initialValue: 'Initial Value',
    onSave: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('initial state', () => {
    it('should initialize with the provided value', () => {
      const options = createDefaultOptions({ initialValue: 'Test Value' });
      const { result } = renderHook(() => useEditableField(options));

      expect(result.current.value).toBe('Test Value');
      expect(result.current.isEditing).toBe(false);
      expect(result.current.isSubmitting).toBe(false);
      expect(result.current.error).toBeNull();
    });

    it('should handle empty initial value', () => {
      const options = createDefaultOptions({ initialValue: '' });
      const { result } = renderHook(() => useEditableField(options));

      expect(result.current.value).toBe('');
    });

    it('should handle undefined initial value', () => {
      const options = createDefaultOptions({
        initialValue: undefined as unknown as string,
      });
      const { result } = renderHook(() => useEditableField(options));

      expect(result.current.value).toBe('');
    });
  });

  describe('edit mode', () => {
    it('should enter edit mode when startEditing is called', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
      });

      expect(result.current.isEditing).toBe(true);
    });

    it('should exit edit mode when stopEditing is called', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
      });
      expect(result.current.isEditing).toBe(true);

      act(() => {
        result.current.stopEditing();
      });
      expect(result.current.isEditing).toBe(false);
    });

    it('should clear error when starting edit', () => {
      const options = createDefaultOptions({
        allowEmpty: false,
      });
      const { result } = renderHook(() => useEditableField(options));

      // Trigger validation error
      act(() => {
        result.current.startEditing();
      });
      act(() => {
        result.current.setValue('');
      });
      act(() => {
        result.current.save();
      });

      // Error should be set
      expect(result.current.error).toBe('Value cannot be empty');

      // Start editing should clear error
      act(() => {
        result.current.startEditing();
      });
      expect(result.current.error).toBeNull();
    });
  });

  describe('value changes', () => {
    it('should update value when handleChange is called', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      expect(result.current.value).toBe('New Value');
    });

    it('should clear error when value changes', () => {
      const options = createDefaultOptions({ allowEmpty: false });
      const { result } = renderHook(() => useEditableField(options));

      // Trigger validation error
      act(() => {
        result.current.startEditing();
        result.current.setValue('');
      });
      act(() => {
        result.current.save();
      });
      expect(result.current.error).toBe('Value cannot be empty');

      // Change value should clear error
      act(() => {
        result.current.handleChange({
          target: { value: 'A' },
        } as React.ChangeEvent<HTMLInputElement>);
      });
      expect(result.current.error).toBeNull();
    });

    it('should sync value when initialValue prop changes', () => {
      const options = createDefaultOptions({ initialValue: 'Initial' });
      const { result, rerender } = renderHook(
        (props) => useEditableField(props),
        { initialProps: options }
      );

      expect(result.current.value).toBe('Initial');

      rerender({ ...options, initialValue: 'Updated' });

      expect(result.current.value).toBe('Updated');
    });
  });

  describe('saving', () => {
    it('should call onSave with current value', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const options = createDefaultOptions({ onSave });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(onSave).toHaveBeenCalledWith('New Value');
    });

    it('should set isSubmitting to true during save', async () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onSave = vi.fn().mockReturnValue(savePromise);
      const options = createDefaultOptions({ onSave });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      // Start save but don't await
      act(() => {
        result.current.save();
      });

      expect(result.current.isSubmitting).toBe(true);

      // Resolve the promise
      await act(async () => {
        resolvePromise!();
        await savePromise;
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should exit edit mode after successful save', async () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
      });
      expect(result.current.isEditing).toBe(true);

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.isEditing).toBe(false);
    });

    it('should handle save error', async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Network error'));
      const options = createDefaultOptions({
        onSave,
        initialValue: 'Original',
      });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.value).toBe('Original'); // Reverted
      expect(result.current.isEditing).toBe(true); // Stay in edit mode
    });

    it('should show generic error for non-Error rejections', async () => {
      const onSave = vi.fn().mockRejectedValue('Something went wrong');
      const options = createDefaultOptions({ onSave });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBe('Failed to save');
    });
  });

  describe('validation', () => {
    it('should show error when empty and allowEmpty is false', async () => {
      const onSave = vi.fn();
      const options = createDefaultOptions({ onSave, allowEmpty: false });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: '' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBe('Value cannot be empty');
      expect(onSave).not.toHaveBeenCalled();
    });

    it('should allow empty when allowEmpty is true', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const options = createDefaultOptions({ onSave, allowEmpty: true });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: '' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBeNull();
      expect(onSave).toHaveBeenCalledWith('');
    });

    it('should run custom validation', async () => {
      const onSave = vi.fn();
      const validate = vi.fn().mockReturnValue('Custom error');
      const options = createDefaultOptions({ onSave, validate });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'Invalid' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBe('Custom error');
      expect(onSave).not.toHaveBeenCalled();
      expect(validate).toHaveBeenCalledWith('Invalid');
    });

    it('should allow save when custom validation passes', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const validate = vi.fn().mockReturnValue(null);
      const options = createDefaultOptions({ onSave, validate });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'Valid' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        await result.current.save();
      });

      expect(result.current.error).toBeNull();
      expect(onSave).toHaveBeenCalledWith('Valid');
    });
  });

  describe('keyboard handling', () => {
    it('should save on Enter key when value changed', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const options = createDefaultOptions({ onSave, initialValue: 'Initial' });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      await act(async () => {
        result.current.handleKeyDown({
          key: 'Enter',
          shiftKey: false,
          preventDefault: vi.fn(),
          target: { tagName: 'INPUT' },
        } as unknown as React.KeyboardEvent);
      });

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('New Value');
      });
    });

    it('should exit edit mode on Enter when value unchanged', async () => {
      const onSave = vi.fn();
      const options = createDefaultOptions({ onSave, initialValue: 'Same' });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
      });
      expect(result.current.isEditing).toBe(true);

      act(() => {
        result.current.handleKeyDown({
          key: 'Enter',
          shiftKey: false,
          preventDefault: vi.fn(),
          target: { tagName: 'INPUT' },
        } as unknown as React.KeyboardEvent);
      });

      expect(result.current.isEditing).toBe(false);
      expect(onSave).not.toHaveBeenCalled();
    });

    it('should cancel edit on Escape and restore value', () => {
      const onCancel = vi.fn();
      const options = createDefaultOptions({
        onCancel,
        initialValue: 'Original',
      });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'Changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });
      expect(result.current.value).toBe('Changed');

      act(() => {
        result.current.handleKeyDown({
          key: 'Escape',
        } as React.KeyboardEvent);
      });

      expect(result.current.isEditing).toBe(false);
      expect(result.current.value).toBe('Original');
      expect(onCancel).toHaveBeenCalled();
    });

    it('should not save on Enter in textarea (allow multiline)', async () => {
      const onSave = vi.fn();
      const options = createDefaultOptions({ onSave, initialValue: 'Initial' });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLTextAreaElement>);
      });

      act(() => {
        result.current.handleKeyDown({
          key: 'Enter',
          shiftKey: false,
          preventDefault: vi.fn(),
          target: { tagName: 'TEXTAREA' },
        } as unknown as React.KeyboardEvent);
      });

      expect(onSave).not.toHaveBeenCalled();
      expect(result.current.isEditing).toBe(true);
    });
  });

  describe('blur handling', () => {
    it('should save on blur when value changed', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const options = createDefaultOptions({ onSave, initialValue: 'Initial' });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.handleBlur();
      });

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('New Value');
      });
    });

    it('should not save on blur when value unchanged', () => {
      const onSave = vi.fn();
      const options = createDefaultOptions({ onSave, initialValue: 'Same' });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
      });

      act(() => {
        result.current.handleBlur();
      });

      expect(onSave).not.toHaveBeenCalled();
    });

    it('should not save on blur when submitting', () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onSave = vi.fn().mockReturnValue(savePromise);
      const options = createDefaultOptions({ onSave, initialValue: 'Initial' });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'New Value' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      // Start save
      act(() => {
        result.current.save();
      });

      // Try blur while submitting
      act(() => {
        result.current.handleBlur();
      });

      // onSave should only be called once (from save(), not from blur)
      expect(onSave).toHaveBeenCalledTimes(1);

      // Cleanup
      act(() => {
        resolvePromise!();
      });
    });

    it('should exit edit mode on blur', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
      });
      expect(result.current.isEditing).toBe(true);

      act(() => {
        result.current.handleBlur();
      });

      expect(result.current.isEditing).toBe(false);
    });
  });

  describe('cancelEdit', () => {
    it('should restore original value and exit edit mode', () => {
      const onCancel = vi.fn();
      const options = createDefaultOptions({
        onCancel,
        initialValue: 'Original',
      });
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.startEditing();
        result.current.handleChange({
          target: { value: 'Changed' },
        } as React.ChangeEvent<HTMLInputElement>);
      });

      act(() => {
        result.current.cancelEdit();
      });

      expect(result.current.value).toBe('Original');
      expect(result.current.isEditing).toBe(false);
      expect(result.current.error).toBeNull();
      expect(onCancel).toHaveBeenCalled();
    });
  });

  describe('setValue', () => {
    it('should set value programmatically', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useEditableField(options));

      act(() => {
        result.current.setValue('Programmatic Value');
      });

      expect(result.current.value).toBe('Programmatic Value');
    });
  });
});
