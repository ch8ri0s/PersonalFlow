import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import SettingsSearch from '../../../../../src/renderer/src/components/settings/components/SettingsSearch';

describe('SettingsSearch', () => {
  it('renders search input with placeholder', () => {
    render(
      <SettingsSearch
        value=""
        onValueChange={() => {}}
        placeholder="Search settings..."
      />
    );

    expect(screen.getByPlaceholderText('Search settings...')).toBeInTheDocument();
  });

  it('displays current search value', () => {
    render(
      <SettingsSearch
        value="theme"
        onValueChange={() => {}}
        placeholder="Search settings..."
      />
    );

    const input = screen.getByDisplayValue('theme');
    expect(input).toBeInTheDocument();
  });

  it('calls onValueChange when user types', () => {
    const mockOnValueChange = vi.fn();
    
    render(
      <SettingsSearch
        value=""
        onValueChange={mockOnValueChange}
        placeholder="Search settings..."
      />
    );

    const input = screen.getByPlaceholderText('Search settings...');
    fireEvent.change(input, { target: { value: 'language' } });

    expect(mockOnValueChange).toHaveBeenCalledWith('language');
  });

  it('shows search icon', () => {
    render(
      <SettingsSearch
        value=""
        onValueChange={() => {}}
        placeholder="Search settings..."
      />
    );

    expect(screen.getByTestId('search-icon')).toBeInTheDocument();
  });

  it('shows clear button when search has value', () => {
    render(
      <SettingsSearch
        value="test search"
        onValueChange={() => {}}
        placeholder="Search settings..."
      />
    );

    expect(screen.getByTestId('clear-search')).toBeInTheDocument();
  });

  it('does not show clear button when search is empty', () => {
    render(
      <SettingsSearch
        value=""
        onValueChange={() => {}}
        placeholder="Search settings..."
      />
    );

    expect(screen.queryByTestId('clear-search')).not.toBeInTheDocument();
  });

  it('clears search when clear button is clicked', () => {
    const mockOnValueChange = vi.fn();
    
    render(
      <SettingsSearch
        value="test search"
        onValueChange={mockOnValueChange}
        placeholder="Search settings..."
      />
    );

    const clearButton = screen.getByTestId('clear-search');
    fireEvent.click(clearButton);

    expect(mockOnValueChange).toHaveBeenCalledWith('');
  });

  it('applies custom className', () => {
    render(
      <SettingsSearch
        value=""
        onValueChange={() => {}}
        placeholder="Search settings..."
        className="custom-search"
      />
    );

    const container = screen.getByTestId('settings-search');
    expect(container).toHaveClass('custom-search');
  });

  it('has proper accessibility attributes', () => {
    render(
      <SettingsSearch
        value=""
        onValueChange={() => {}}
        placeholder="Search settings..."
      />
    );

    const input = screen.getByRole('searchbox');
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('type', 'search');
  });
});