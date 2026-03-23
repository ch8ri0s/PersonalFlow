// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InlineEditField, InlineEditFieldProps } from '../InlineEditField';

describe('InlineEditField', () => {
  const createDefaultProps = (
    overrides?: Partial<InlineEditFieldProps>
  ): InlineEditFieldProps => ({
    value: 'Initial Value',
    onSave: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('display mode', () => {
    it('should render the value in display mode', () => {
      const props = createDefaultProps({ value: 'Display Text' });
      render(<InlineEditField {...props} />);

      expect(screen.getByText('Display Text')).toBeInTheDocument();
    });

    it('should render placeholder when value is empty', () => {
      const props = createDefaultProps({
        value: '',
        placeholder: 'Add a value...',
      });
      render(<InlineEditField {...props} />);

      expect(screen.getByText('Add a value...')).toBeInTheDocument();
    });

    it('should render default placeholder when value is empty and no placeholder provided', () => {
      const props = createDefaultProps({ value: '' });
      render(<InlineEditField {...props} />);

      expect(screen.getByText('Click to edit')).toBeInTheDocument();
    });

    it('should apply custom displayClassName', () => {
      const props = createDefaultProps({
        value: 'Test',
        displayClassName: 'custom-display-class',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      const displayElement = screen.getByTestId('inline-edit');
      expect(displayElement).toHaveClass('custom-display-class');
    });

    it('should have role="button" in display mode', () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('should have tabIndex 0 when not disabled', () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      expect(screen.getByRole('button')).toHaveAttribute('tabindex', '0');
    });

    it('should have tabIndex -1 when disabled', () => {
      const props = createDefaultProps({
        value: 'Test',
        disabled: true,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      expect(screen.getByRole('button')).toHaveAttribute('tabindex', '-1');
    });
  });

  describe('entering edit mode', () => {
    it('should enter edit mode on single click', async () => {
      const props = createDefaultProps({
        value: 'Test Value',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      // Single click (not double-click like EditableCell)
      fireEvent.click(screen.getByTestId('inline-edit'));

      const input = screen.getByTestId('inline-edit');
      expect(input.tagName).toBe('INPUT');
      expect(input).toHaveValue('Test Value');
    });

    it('should enter edit mode on Enter key', async () => {
      const props = createDefaultProps({
        value: 'Test Value',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      const display = screen.getByRole('button');
      fireEvent.keyDown(display, { key: 'Enter' });

      const input = screen.getByTestId('inline-edit');
      expect(input.tagName).toBe('INPUT');
    });

    it('should enter edit mode on Space key', async () => {
      const props = createDefaultProps({
        value: 'Test Value',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      const display = screen.getByRole('button');
      fireEvent.keyDown(display, { key: ' ' });

      const input = screen.getByTestId('inline-edit');
      expect(input.tagName).toBe('INPUT');
    });

    it('should not enter edit mode when disabled', () => {
      const props = createDefaultProps({
        value: 'Test Value',
        disabled: true,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByTestId('inline-edit'));

      // Should still be in display mode (role="button")
      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('should auto-focus input when entering edit mode', async () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      await waitFor(() => {
        expect(screen.getByTestId('inline-edit')).toHaveFocus();
      });
    });

    it('should select text when entering edit mode', async () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      const input = screen.getByTestId('inline-edit') as HTMLInputElement;
      await waitFor(() => {
        expect(input.selectionStart).toBe(0);
        expect(input.selectionEnd).toBe(4);
      });
    });
  });

  describe('edit mode input', () => {
    it('should render input by default', () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      expect(screen.getByTestId('inline-edit').tagName).toBe('INPUT');
    });

    it('should render textarea when type is textarea', () => {
      const props = createDefaultProps({
        value: 'Test',
        type: 'textarea',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      expect(screen.getByTestId('inline-edit').tagName).toBe('TEXTAREA');
    });

    it('should apply custom inputClassName', () => {
      const props = createDefaultProps({
        value: 'Test',
        inputClassName: 'custom-input-class',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      expect(screen.getByTestId('inline-edit')).toHaveClass(
        'custom-input-class'
      );
    });

    it('should update value on change', async () => {
      const props = createDefaultProps({
        value: 'Initial',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');

      expect(input).toHaveValue('Updated');
    });
  });

  describe('saving', () => {
    it('should save on Enter key for input', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('Updated');
      });
    });

    it('should save on blur when value changed', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.blur(input);

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('Updated');
      });
    });

    it('should not save on blur when value unchanged', async () => {
      const onSave = vi.fn();
      const props = createDefaultProps({
        value: 'Same',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      fireEvent.blur(input);

      expect(onSave).not.toHaveBeenCalled();
    });

    it('should exit edit mode after successful save', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByRole('button')).toBeInTheDocument();
      });
    });
  });

  describe('cancelling', () => {
    it('should cancel on Escape key and restore value', async () => {
      const onCancel = vi.fn();
      const props = createDefaultProps({
        value: 'Original',
        onCancel,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Changed');
      fireEvent.keyDown(input, { key: 'Escape' });

      // Should exit edit mode
      await waitFor(() => {
        expect(screen.getByRole('button')).toBeInTheDocument();
      });
      // Value should be restored
      expect(screen.getByText('Original')).toBeInTheDocument();
      // onCancel should be called
      expect(onCancel).toHaveBeenCalled();
    });
  });

  describe('validation', () => {
    it('should show error when empty and allowEmpty is false', async () => {
      const onSave = vi.fn();
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        allowEmpty: false,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Value cannot be empty'
        );
      });
      expect(onSave).not.toHaveBeenCalled();
    });

    it('should allow empty when allowEmpty is true (default)', async () => {
      const onSave = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(onSave).toHaveBeenCalledWith('');
      });
    });

    it('should run custom validation', async () => {
      const onSave = vi.fn();
      const validate = vi.fn().mockReturnValue('Custom error');
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        validate,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Invalid');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('Custom error');
      });
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should display error from failed save', async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Network error'));
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByRole('alert')).toHaveTextContent('Network error');
      });
    });

    it('should revert value on save error', async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Failed'));
      const props = createDefaultProps({
        value: 'Original',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Changed');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByTestId('inline-edit')).toHaveValue('Original');
      });
    });

    it('should stay in edit mode after error', async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Failed'));
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        // Should still be in edit mode (input visible)
        expect(screen.getByTestId('inline-edit').tagName).toBe('INPUT');
      });
    });
  });

  describe('loading state', () => {
    it('should show loading spinner during save', async () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onSave = vi.fn().mockReturnValue(savePromise);
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      // Loading spinner should be visible
      await waitFor(() => {
        expect(document.querySelector('.animate-spin')).toBeInTheDocument();
      });

      // Resolve the save
      await resolvePromise!();

      // Loading spinner should be gone
      await waitFor(() => {
        expect(document.querySelector('.animate-spin')).not.toBeInTheDocument();
      });
    });

    it('should disable input during save', async () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onSave = vi.fn().mockReturnValue(savePromise);
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByTestId('inline-edit')).toBeDisabled();
      });

      await resolvePromise!();
    });
  });

  describe('accessibility', () => {
    it('should have aria-label in display mode', () => {
      const props = createDefaultProps({
        value: 'Test',
        'aria-label': 'Contact name',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      expect(screen.getByRole('button')).toHaveAttribute(
        'aria-label',
        'Contact name, click to edit'
      );
    });

    it('should have aria-label for disabled state', () => {
      const props = createDefaultProps({
        value: 'Test',
        'aria-label': 'Contact name',
        disabled: true,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      expect(screen.getByRole('button')).toHaveAttribute(
        'aria-label',
        'Contact name, disabled'
      );
    });

    it('should have aria-invalid when error exists', async () => {
      const onSave = vi.fn().mockRejectedValue(new Error('Failed'));
      const props = createDefaultProps({
        value: 'Initial',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const input = screen.getByTestId('inline-edit');
      await userEvent.clear(input);
      await userEvent.type(input, 'Updated');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(screen.getByTestId('inline-edit')).toHaveAttribute(
          'aria-invalid',
          'true'
        );
      });
    });

    it('should have screen reader status announcer', async () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(
          'Editing. Press Enter to save or Escape to cancel.'
        );
      });
    });
  });

  describe('textarea behavior', () => {
    it('should allow Enter key for new lines in textarea', async () => {
      const onSave = vi.fn();
      const props = createDefaultProps({
        value: 'Line 1',
        type: 'textarea',
        onSave,
        'data-testid': 'inline-edit',
      });
      render(<InlineEditField {...props} />);

      fireEvent.click(screen.getByRole('button'));
      const textarea = screen.getByTestId('inline-edit');
      fireEvent.keyDown(textarea, { key: 'Enter' });

      // Should NOT save, Enter creates new line in textarea
      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe('value sync', () => {
    it('should sync with external value changes', async () => {
      const props = createDefaultProps({
        value: 'Initial',
        'data-testid': 'inline-edit',
      });
      const { rerender } = render(<InlineEditField {...props} />);

      expect(screen.getByText('Initial')).toBeInTheDocument();

      rerender(<InlineEditField {...props} value="Updated Externally" />);

      expect(screen.getByText('Updated Externally')).toBeInTheDocument();
    });
  });
});
