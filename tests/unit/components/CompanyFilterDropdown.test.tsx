import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CompanyFilterDropdown } from '../../../src/renderer/src/components/CompanyFilterDropdown';

// Mock useTranslation
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string | object) => {
      if (typeof fallback === 'string') return fallback;
      if (typeof fallback === 'object' && 'defaultValue' in fallback)
        return (fallback as { defaultValue: string }).defaultValue;
      return key;
    },
  }),
}));

// Mock useCompanies hook
const mockCompanies = [
  { id: 'company-1', name: 'Acme Corp', industry: 'Technology' },
  { id: 'company-2', name: 'Global Inc', industry: 'Finance' },
  { id: 'company-3', name: 'Tech Startup', industry: 'Technology' },
];

const mockUseCompanies = vi.fn();

vi.mock('../../../src/renderer/src/hooks', () => ({
  useCompanies: () => mockUseCompanies(),
}));

describe('CompanyFilterDropdown', () => {
  const defaultProps = {
    value: null,
    onChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUseCompanies.mockReturnValue({
      data: mockCompanies,
      loading: false,
      error: null,
    });
  });

  describe('Rendering', () => {
    it('should render with default placeholder', () => {
      render(<CompanyFilterDropdown {...defaultProps} />);

      expect(screen.getByText('Filter by company...')).toBeInTheDocument();
    });

    it('should render with custom placeholder', () => {
      render(
        <CompanyFilterDropdown
          {...defaultProps}
          placeholder="Select a company"
        />
      );

      expect(screen.getByText('Select a company')).toBeInTheDocument();
    });

    it('should render with data-testid', () => {
      render(
        <CompanyFilterDropdown {...defaultProps} data-testid="test-filter" />
      );

      expect(screen.getByTestId('test-filter')).toBeInTheDocument();
      expect(screen.getByTestId('test-filter-trigger')).toBeInTheDocument();
    });

    it('should display selected company name when value is set', () => {
      render(<CompanyFilterDropdown {...defaultProps} value="company-1" />);

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    });

    it('should show clear button when company is selected', () => {
      render(<CompanyFilterDropdown {...defaultProps} value="company-1" />);

      expect(
        screen.getByTestId('company-filter-dropdown-clear')
      ).toBeInTheDocument();
    });

    it('should not show clear button when no company is selected', () => {
      render(<CompanyFilterDropdown {...defaultProps} />);

      expect(
        screen.queryByTestId('company-filter-dropdown-clear')
      ).not.toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have aria-label on trigger', () => {
      render(<CompanyFilterDropdown {...defaultProps} />);

      const trigger = screen.getByTestId('company-filter-dropdown-trigger');
      expect(trigger).toHaveAttribute('aria-label', 'Filter by company...');
    });

    it('should have aria-haspopup on trigger', () => {
      render(<CompanyFilterDropdown {...defaultProps} />);

      const trigger = screen.getByTestId('company-filter-dropdown-trigger');
      expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    });

    it('should have aria-expanded on trigger', () => {
      render(<CompanyFilterDropdown {...defaultProps} />);

      const trigger = screen.getByTestId('company-filter-dropdown-trigger');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('should have aria-label with company name when selected', () => {
      render(<CompanyFilterDropdown {...defaultProps} value="company-1" />);

      const trigger = screen.getByTestId('company-filter-dropdown-trigger');
      expect(trigger.getAttribute('aria-label')).toContain('Acme Corp');
    });

    it('should have role="listbox" on options container', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      const listbox = screen.getByRole('listbox');
      expect(listbox).toBeInTheDocument();
      expect(listbox).toHaveAttribute('aria-label', 'Company options');
    });
  });

  describe('Dropdown interaction', () => {
    it('should open dropdown when trigger is clicked', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      const trigger = screen.getByTestId('company-filter-dropdown-trigger');
      await user.click(trigger);

      // Check that aria-expanded changes to true indicating dropdown is open
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    });

    it('should display all companies in dropdown', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Global Inc')).toBeInTheDocument();
      expect(screen.getByText('Tech Startup')).toBeInTheDocument();
    });

    it('should filter companies based on search query', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      const searchInput = screen.getByTestId('company-filter-dropdown-search');
      await user.type(searchInput, 'Acme');

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.queryByText('Global Inc')).not.toBeInTheDocument();
      expect(screen.queryByText('Tech Startup')).not.toBeInTheDocument();
    });

    it('should show no companies message when search has no results', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      const searchInput = screen.getByTestId('company-filter-dropdown-search');
      await user.type(searchInput, 'NonExistent');

      expect(screen.getByText('No companies found')).toBeInTheDocument();
    });

    it('should call onChange when company is selected', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<CompanyFilterDropdown {...defaultProps} onChange={onChange} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));
      await user.click(
        screen.getByTestId('company-filter-dropdown-option-company-1')
      );

      expect(onChange).toHaveBeenCalledWith('company-1', 'Acme Corp');
    });

    it('should close dropdown after selection', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));
      await user.click(
        screen.getByTestId('company-filter-dropdown-option-company-1')
      );

      await waitFor(() => {
        expect(
          screen.queryByTestId('company-filter-dropdown-content')
        ).not.toBeInTheDocument();
      });
    });
  });

  describe('Clear functionality', () => {
    it('should call onChange with null when clear is clicked', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <CompanyFilterDropdown
          {...defaultProps}
          value="company-1"
          onChange={onChange}
        />
      );

      await user.click(screen.getByTestId('company-filter-dropdown-clear'));

      expect(onChange).toHaveBeenCalledWith(null);
    });
  });

  describe('Loading state', () => {
    it('should show loading message when loading', async () => {
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: true,
        error: null,
      });

      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });
  });

  describe('Error state', () => {
    it('should show error message when error occurs', async () => {
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: false,
        error: new Error('Failed to load'),
      });

      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      expect(screen.getByText('Error loading companies')).toBeInTheDocument();
    });

    it('should have destructive border when error occurs', async () => {
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: false,
        error: new Error('Failed to load'),
      });

      render(<CompanyFilterDropdown {...defaultProps} />);

      const trigger = screen.getByTestId('company-filter-dropdown-trigger');
      expect(trigger.className).toContain('border-destructive');
    });
  });

  describe('Empty state', () => {
    it('should show no companies available when empty', async () => {
      mockUseCompanies.mockReturnValue({
        data: [],
        loading: false,
        error: null,
      });

      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      expect(screen.getByText('No companies available')).toBeInTheDocument();
    });
  });

  describe('Company options', () => {
    it('should display industry for companies that have it', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      // Multiple "Technology" entries exist (Acme Corp and Tech Startup both have it)
      expect(screen.getAllByText('Technology').length).toBeGreaterThanOrEqual(
        1
      );
      expect(screen.getByText('Finance')).toBeInTheDocument();
    });

    it('should have aria-selected on selected option', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} value="company-1" />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      const selectedOption = screen.getByTestId(
        'company-filter-dropdown-option-company-1'
      );
      expect(selectedOption).toHaveAttribute('aria-selected', 'true');
    });

    it('should have aria-selected false on non-selected options', async () => {
      const user = userEvent.setup();
      render(<CompanyFilterDropdown {...defaultProps} value="company-1" />);

      await user.click(screen.getByTestId('company-filter-dropdown-trigger'));

      const nonSelectedOption = screen.getByTestId(
        'company-filter-dropdown-option-company-2'
      );
      expect(nonSelectedOption).toHaveAttribute('aria-selected', 'false');
    });
  });
});
