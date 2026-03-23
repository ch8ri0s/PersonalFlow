import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CompanyFilters from '../../../../src/renderer/src/components/Company/CompanyFilters';

// Mock hasPointerCapture for Radix UI Select component
Object.defineProperty(Element.prototype, 'hasPointerCapture', {
  value: vi.fn(() => false),
  writable: true,
});

describe('CompanyFilters', () => {
  const mockProps = {
    searchTerm: '',
    selectedIndustry: 'all',
    industries: ['Technology', 'Healthcare', 'Finance'],
    onSearchChange: vi.fn(),
    onIndustryChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders search input with placeholder', () => {
    render(<CompanyFilters {...mockProps} />);

    const searchInput = screen.getByPlaceholderText('Search companies...');
    expect(searchInput).toBeInTheDocument();
  });

  it('renders industry select with default value', () => {
    render(<CompanyFilters {...mockProps} />);

    expect(screen.getByText('All Industries')).toBeInTheDocument();
  });

  it('calls onSearchChange when typing in search input', async () => {
    const user = userEvent.setup();
    render(<CompanyFilters {...mockProps} />);

    const searchInput = screen.getByPlaceholderText('Search companies...');
    await user.type(searchInput, 'Acme');

    expect(mockProps.onSearchChange).toHaveBeenCalledWith('A');
    expect(mockProps.onSearchChange).toHaveBeenCalledWith('c');
    expect(mockProps.onSearchChange).toHaveBeenCalledWith('m');
    expect(mockProps.onSearchChange).toHaveBeenCalledWith('e');
  });

  it('displays current search term in input', () => {
    render(<CompanyFilters {...mockProps} searchTerm="Test Company" />);

    expect(screen.getByDisplayValue('Test Company')).toBeInTheDocument();
  });

  it('renders industry options including "All Industries"', async () => {
    render(<CompanyFilters {...mockProps} />);

    // The select should show the default value
    expect(screen.getByText('All Industries')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('calls onIndustryChange when selecting industry', async () => {
    const user = userEvent.setup();
    render(<CompanyFilters {...mockProps} />);

    // Open the select dropdown
    const selectTrigger = screen.getByRole('combobox');
    await user.click(selectTrigger);

    // Wait for dropdown to appear
    await screen.findByText('Technology');

    // Select an industry
    await user.click(screen.getByText('Technology'));

    expect(mockProps.onIndustryChange).toHaveBeenCalledWith('Technology');
  });

  it('displays selected industry', () => {
    render(<CompanyFilters {...mockProps} selectedIndustry="Technology" />);

    expect(screen.getByText('Technology')).toBeInTheDocument();
  });

  it('handles empty industries list', () => {
    render(<CompanyFilters {...mockProps} industries={[]} />);

    // Should still render "All Industries" option
    expect(screen.getByText('All Industries')).toBeInTheDocument();
  });

  it('clears search input when search term is empty', () => {
    const { rerender } = render(<CompanyFilters {...mockProps} searchTerm="test" />);

    expect(screen.getByDisplayValue('test')).toBeInTheDocument();

    rerender(<CompanyFilters {...mockProps} searchTerm="" />);

    expect(screen.getByPlaceholderText('Search companies...')).toHaveValue('');
  });
});