import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
// Jest globals are automatically available
import SettingsSelect from '../../../../../src/renderer/src/components/settings/components/SettingsSelect';

const mockOptions = [
  { value: 'option1', label: 'Option 1' },
  { value: 'option2', label: 'Option 2' },
  { value: 'option3', label: 'Option 3' },
];

describe('SettingsSelect', () => {
  it('renders with initial value correctly', () => {
    render(
      <SettingsSelect
        value="option2"
        onValueChange={() => {}}
        options={mockOptions}
        data-testid="test-select"
      />
    );

    // Should display the label for the current value
    expect(screen.getByText('Option 2')).toBeInTheDocument();
  });

  it('renders placeholder when no value matches', () => {
    render(
      <SettingsSelect
        value="nonexistent"
        onValueChange={() => {}}
        options={mockOptions}
        placeholder="Choose option"
        data-testid="test-select"
      />
    );

    expect(screen.getByText('Choose option')).toBeInTheDocument();
  });

  it('calls onValueChange when option is selected', async () => {
    const mockOnValueChange = jest.fn();
    
    render(
      <SettingsSelect
        value="option1"
        onValueChange={mockOnValueChange}
        options={mockOptions}
        data-testid="test-select"
      />
    );

    // Click the trigger to open dropdown
    const trigger = screen.getByTestId('test-select');
    fireEvent.click(trigger);

    // Wait for dropdown to be visible and click an option
    const option2 = await screen.findByText('Option 2');
    fireEvent.click(option2);

    expect(mockOnValueChange).toHaveBeenCalledWith('option2');
  });

  it('applies custom className', () => {
    render(
      <SettingsSelect
        value="option1"
        onValueChange={() => {}}
        options={mockOptions}
        className="custom-width"
        data-testid="test-select"
      />
    );

    const trigger = screen.getByTestId('test-select');
    expect(trigger).toHaveClass('custom-width');
  });

  it('renders all options in dropdown', async () => {
    render(
      <SettingsSelect
        value="option1"
        onValueChange={() => {}}
        options={mockOptions}
        data-testid="test-select"
      />
    );

    // Open dropdown
    const trigger = screen.getByTestId('test-select');
    fireEvent.click(trigger);

    // Check all options are present using getAllBy to handle duplicates
    const option1Elements = screen.getAllByText('Option 1');
    const option2Elements = screen.getAllByText('Option 2');
    const option3Elements = screen.getAllByText('Option 3');
    
    expect(option1Elements.length).toBeGreaterThan(0);
    expect(option2Elements.length).toBeGreaterThan(0);
    expect(option3Elements.length).toBeGreaterThan(0);
  });

  it('uses default width when no className provided', () => {
    render(
      <SettingsSelect
        value="option1"
        onValueChange={() => {}}
        options={mockOptions}
        data-testid="test-select"
      />
    );

    const trigger = screen.getByTestId('test-select');
    expect(trigger).toHaveClass('w-32'); // default className
  });
});