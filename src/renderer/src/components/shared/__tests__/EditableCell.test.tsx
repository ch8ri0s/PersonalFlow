// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditableCell, EditableCellProps } from '../EditableCell';

// Test entity type
interface TestEntity {
  id: string;
  name: string;
  email: string;
}

describe('EditableCell', () => {
  const createTestEntity = (overrides?: Partial<TestEntity>): TestEntity => ({
    id: 'test-id-1',
    name: 'Test Name',
    email: 'test@example.com',
    ...overrides,
  });

  const createDefaultProps = (
    overrides?: Partial<EditableCellProps<TestEntity>>
  ): EditableCellProps<TestEntity> => ({
    value: 'Initial Value',
    row: { index: 0, original: createTestEntity() },
    column: { id: 'name' },
    updateData: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('display mode', () => {
    it('should render the value in display mode', () => {
      const props = createDefaultProps({ value: 'Display Text' });
      render(<EditableCell {...props} />);

      expect(screen.getByText('Display Text')).toBeInTheDocument();
    });

    it('should render placeholder when value is empty', () => {
      const props = createDefaultProps({ value: '', placeholder: 'No value' });
      render(<EditableCell {...props} />);

      expect(screen.getByText('No value')).toBeInTheDocument();
    });

    it('should render default placeholder (-) when value is empty and no placeholder provided', () => {
      const props = createDefaultProps({ value: '' });
      render(<EditableCell {...props} />);

      expect(screen.getByText('-')).toBeInTheDocument();
    });

    it('should apply custom displayClassName', () => {
      const props = createDefaultProps({
        value: 'Test',
        displayClassName: 'custom-display-class',
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      const displayElement = screen.getByTestId('editable-cell');
      expect(displayElement).toHaveClass('custom-display-class');
    });
  });

  describe('entering edit mode', () => {
    it('should enter edit mode on double-click', async () => {
      const props = createDefaultProps({
        value: 'Test Value',
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      const displayElement = screen.getByTestId('editable-cell');
      fireEvent.doubleClick(displayElement);

      const input = screen.getByTestId('editable-cell');
      expect(input.tagName).toBe('INPUT');
      expect(input).toHaveValue('Test Value');
    });

    it('should auto-focus input when entering edit mode', async () => {
      const props = createDefaultProps({
        value: 'Test',
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));

      await waitFor(() => {
        expect(screen.getByTestId('editable-cell')).toHaveFocus();
      });
    });
  });

  describe('editing', () => {
    it('should update value as user types', async () => {
      const user = userEvent.setup();
      const props = createDefaultProps({
        value: 'Initial',
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));

      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');

      expect(input).toHaveValue('New Value');
    });

    it('should apply custom inputClassName', async () => {
      const props = createDefaultProps({
        value: 'Test',
        inputClassName: 'custom-input-class',
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));

      const input = screen.getByTestId('editable-cell');
      expect(input).toHaveClass('custom-input-class');
    });
  });

  describe('saving changes', () => {
    it('should save on Enter key when value changed', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));

      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(updateData).toHaveBeenCalledWith(
          'test-id-1',
          'name',
          'New Value'
        );
      });
    });

    it('should exit edit mode without saving on Enter when value unchanged', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      await user.keyboard('{Enter}');

      expect(updateData).not.toHaveBeenCalled();
      // Should exit edit mode - check for display element
      expect(screen.getByText('Initial')).toBeInTheDocument();
    });

    it('should save on blur when value changed', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));

      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      fireEvent.blur(input);

      await waitFor(() => {
        expect(updateData).toHaveBeenCalledWith(
          'test-id-1',
          'name',
          'New Value'
        );
      });
    });

    it('should not save on blur when value unchanged', async () => {
      const updateData = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      fireEvent.blur(screen.getByTestId('editable-cell'));

      expect(updateData).not.toHaveBeenCalled();
    });
  });

  describe('canceling edit', () => {
    it('should cancel edit and restore value on Escape', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn();
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));

      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Escape}');

      expect(updateData).not.toHaveBeenCalled();
      // Should exit edit mode and show original value
      expect(screen.getByText('Initial')).toBeInTheDocument();
    });

    it('should clear error on Escape', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockRejectedValue(new Error('Save failed'));
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(screen.getByText('Save failed')).toBeInTheDocument();
      });

      await user.keyboard('{Escape}');

      expect(screen.queryByText('Save failed')).not.toBeInTheDocument();
    });
  });

  describe('validation', () => {
    it('should show error when empty value and allowEmpty is false', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn();
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        allowEmpty: false,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.keyboard('{Enter}');

      expect(screen.getByText('Value cannot be empty')).toBeInTheDocument();
      expect(updateData).not.toHaveBeenCalled();
    });

    it('should allow empty value when allowEmpty is true', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockResolvedValue(undefined);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        allowEmpty: true,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(updateData).toHaveBeenCalledWith('test-id-1', 'name', '');
      });
    });

    it('should run custom validation and show error', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn();
      const validate = vi.fn().mockReturnValue('Custom validation error');
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        validate,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'Invalid');
      await user.keyboard('{Enter}');

      expect(screen.getByText('Custom validation error')).toBeInTheDocument();
      expect(updateData).not.toHaveBeenCalled();
      expect(validate).toHaveBeenCalledWith('Invalid');
    });

    it('should allow save when custom validation passes', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockResolvedValue(undefined);
      const validate = vi.fn().mockReturnValue(null);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        validate,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'Valid Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(updateData).toHaveBeenCalledWith(
          'test-id-1',
          'name',
          'Valid Value'
        );
      });
    });

    it('should clear validation error when typing', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn();
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        allowEmpty: false,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.keyboard('{Enter}');

      expect(screen.getByText('Value cannot be empty')).toBeInTheDocument();

      await user.type(input, 'A');

      expect(
        screen.queryByText('Value cannot be empty')
      ).not.toBeInTheDocument();
    });
  });

  describe('error handling', () => {
    it('should show error message when save fails', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockRejectedValue(new Error('Network error'));
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(screen.getByText('Network error')).toBeInTheDocument();
      });
    });

    it('should show generic error message when error is not an Error instance', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockRejectedValue('Something went wrong');
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(screen.getByText('Failed to save')).toBeInTheDocument();
      });
    });

    it('should restore original value and stay in edit mode after save failure', async () => {
      const user = userEvent.setup();
      const updateData = vi.fn().mockRejectedValue(new Error('Save failed'));
      const props = createDefaultProps({
        value: 'Original',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        const inputAfterError = screen.getByTestId(
          'editable-cell'
        ) as HTMLInputElement;
        expect(inputAfterError.tagName).toBe('INPUT');
        expect(inputAfterError).toHaveValue('Original');
      });
    });
  });

  describe('loading state', () => {
    it('should show loading spinner during save', async () => {
      const user = userEvent.setup();
      // Create a promise that we can control
      let resolveUpdate: () => void;
      const updatePromise = new Promise<void>((resolve) => {
        resolveUpdate = resolve;
      });
      const updateData = vi.fn().mockReturnValue(updatePromise);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      // Should show loading spinner
      expect(screen.getByTestId('editable-cell')).toBeDisabled();

      // Resolve the promise
      resolveUpdate!();

      await waitFor(() => {
        expect(screen.queryByTestId('editable-cell')).not.toBeDisabled?.();
      });
    });

    it('should disable input during save', async () => {
      const user = userEvent.setup();
      let resolveUpdate: () => void;
      const updatePromise = new Promise<void>((resolve) => {
        resolveUpdate = resolve;
      });
      const updateData = vi.fn().mockReturnValue(updatePromise);
      const props = createDefaultProps({
        value: 'Initial',
        updateData,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Value');
      await user.keyboard('{Enter}');

      expect(screen.getByTestId('editable-cell')).toBeDisabled();

      resolveUpdate!();

      await waitFor(() => {
        // After save completes, should exit edit mode
        expect(screen.getByText('New Value')).toBeInTheDocument();
      });
    });
  });

  describe('value synchronization', () => {
    it('should update internal value when initialValue prop changes', () => {
      const props = createDefaultProps({
        value: 'Initial',
        'data-testid': 'editable-cell',
      });
      const { rerender } = render(<EditableCell {...props} />);

      expect(screen.getByText('Initial')).toBeInTheDocument();

      rerender(
        <EditableCell
          {...createDefaultProps({
            value: 'Updated',
            'data-testid': 'editable-cell',
          })}
        />
      );

      expect(screen.getByText('Updated')).toBeInTheDocument();
    });

    it('should handle null/undefined initial value', () => {
      const props = createDefaultProps({
        value: undefined as unknown as string,
        'data-testid': 'editable-cell',
      });
      render(<EditableCell {...props} />);

      expect(screen.getByText('-')).toBeInTheDocument();
    });
  });

  describe('generic type support', () => {
    interface CustomEntity {
      id: string;
      customField: string;
    }

    it('should work with custom entity types', async () => {
      const user = userEvent.setup();
      const customEntity: CustomEntity = {
        id: 'custom-1',
        customField: 'Custom Value',
      };

      const updateData = vi.fn().mockResolvedValue(undefined);
      const props: EditableCellProps<CustomEntity> = {
        value: 'Test',
        row: { index: 0, original: customEntity },
        column: { id: 'customField' },
        updateData,
        'data-testid': 'editable-cell',
      };

      render(<EditableCell {...props} />);

      fireEvent.doubleClick(screen.getByTestId('editable-cell'));
      const input = screen.getByTestId('editable-cell') as HTMLInputElement;
      await user.clear(input);
      await user.type(input, 'New Custom Value');
      await user.keyboard('{Enter}');

      await waitFor(() => {
        expect(updateData).toHaveBeenCalledWith(
          'custom-1',
          'customField',
          'New Custom Value'
        );
      });
    });
  });
});
