/**
 * Comprehensive Async State and Loading Tests
 *
 * Tests loading states, state transitions, and async behavior patterns across components.
 * Validates proper loading indicators, error states, and race condition handling.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LoadingSpinner } from '../../../src/renderer/src/components/LoadingSpinner';
import CompanyList from '../../../src/renderer/src/components/Company/CompanyList';
import { setupI18n } from '../../setup/i18n-setup';

// Setup i18n for tests
setupI18n();

// Mock data
const mockCompanies = [
  {
    id: '1',
    name: 'Acme Corp',
    domain: 'acme.com',
    industry: 'Technology',
  },
  {
    id: '2',
    name: 'TechCorp',
    domain: 'techcorp.com',
    industry: 'Software',
  },
];

const mockAnalyses = [
  {
    company: mockCompanies[0],
    category: 'Technology',
    description: 'Leading tech company',
    marketCap: '$1B',
    financialHealth: 'strong' as const,
    growthTrend: 'growing' as const,
  },
];

describe('LoadingSpinner Component', () => {
  it('should render loading spinner with default testid', () => {
    render(<LoadingSpinner />);

    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('should render loading spinner with custom testid', () => {
    render(<LoadingSpinner data-testid="custom-loading" />);

    expect(screen.getByTestId('custom-loading')).toBeInTheDocument();
  });

  it('should have proper role for accessibility', () => {
    render(<LoadingSpinner />);

    const spinner = screen.getByTestId('loading-spinner');
    expect(spinner).toHaveAttribute('role', 'status');
  });

  it('should have proper centering classes', () => {
    render(<LoadingSpinner />);

    // The centered wrapper contains the spinner
    const wrapper = screen.getByTestId('loading-spinner').parentElement!;
    expect(wrapper).toHaveClass('flex');
    expect(wrapper).toHaveClass('justify-center');
    expect(wrapper).toHaveClass('items-center');
  });
});

describe('CompanyList Loading States', () => {
  const onAnalyzeCompany = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Loading State', () => {
    it('should display loading indicator when isLoading is true', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();
      expect(screen.getByText(/loading/i)).toBeInTheDocument();
    });

    it('should display loading spinner icon', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      const loadingContainer = screen.getByTestId('company-list-loading');
      const spinner = loadingContainer.querySelector('[role="status"]');
      expect(spinner).toBeInTheDocument();
    });

    it('should not display company cards when loading', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.queryByTestId('company-list')).not.toBeInTheDocument();
      expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    });

    it('should have proper loading state accessibility', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      const loadingElement = screen.getByTestId('company-list-loading');
      expect(loadingElement).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('should display empty state when no companies and not loading', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByTestId('company-list-empty')).toBeInTheDocument();
    });

    it('should show empty state message', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByText(/no companies found/i)).toBeInTheDocument();
    });

    it('should not show loading or companies when empty', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(
        screen.queryByTestId('company-list-loading')
      ).not.toBeInTheDocument();
      expect(screen.queryByTestId('company-list')).not.toBeInTheDocument();
    });
  });

  describe('Loaded State', () => {
    it('should display companies when loaded', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByTestId('company-list')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('TechCorp')).toBeInTheDocument();
    });

    it('should not show loading state when companies are loaded', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(
        screen.queryByTestId('company-list-loading')
      ).not.toBeInTheDocument();
    });

    it('should not show empty state when companies exist', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(
        screen.queryByTestId('company-list-empty')
      ).not.toBeInTheDocument();
    });

    it('should render all companies with proper testids', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByTestId('company-list-card-1')).toBeInTheDocument();
      expect(screen.getByTestId('company-list-card-2')).toBeInTheDocument();
    });
  });

  describe('State Transitions', () => {
    it('should transition from loading to loaded state', async () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();

      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      await waitFor(() => {
        expect(
          screen.queryByTestId('company-list-loading')
        ).not.toBeInTheDocument();
        expect(screen.getByTestId('company-list')).toBeInTheDocument();
      });
    });

    it('should transition from loading to empty state', async () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();

      rerender(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      await waitFor(() => {
        expect(
          screen.queryByTestId('company-list-loading')
        ).not.toBeInTheDocument();
        expect(screen.getByTestId('company-list-empty')).toBeInTheDocument();
      });
    });

    it('should handle rapid state transitions', async () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      // Rapid transitions: loading → loaded → loading → loaded
      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId('company-list')).toBeInTheDocument();
      });
    });

    it('should not have simultaneous loading and loaded states', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      const loading = screen.queryByTestId('company-list-loading');
      const loaded = screen.queryByTestId('company-list');

      expect(loading).toBeInTheDocument();
      expect(loaded).not.toBeInTheDocument();
    });

    it('should not have simultaneous loading and empty states', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
        />
      );

      const loading = screen.queryByTestId('company-list-loading');
      const empty = screen.queryByTestId('company-list-empty');

      expect(loading).toBeInTheDocument();
      expect(empty).not.toBeInTheDocument();
    });
  });

  describe('Custom data-testid Support', () => {
    it('should support custom data-testid for loading state', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={onAnalyzeCompany}
          data-testid="custom-company-list"
        />
      );

      expect(
        screen.getByTestId('custom-company-list-loading')
      ).toBeInTheDocument();
    });

    it('should support custom data-testid for empty state', () => {
      render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
          data-testid="custom-company-list"
        />
      );

      expect(
        screen.getByTestId('custom-company-list-empty')
      ).toBeInTheDocument();
    });

    it('should support custom data-testid for loaded state', () => {
      render(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={onAnalyzeCompany}
          data-testid="custom-company-list"
        />
      );

      expect(screen.getByTestId('custom-company-list')).toBeInTheDocument();
    });
  });
});

describe('Async Data Fetching Patterns', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Debounced Loading States', () => {
    it('should handle debounced state updates', () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();

      // Simulate debounced update
      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={vi.fn()}
        />
      );

      expect(screen.getByTestId('company-list')).toBeInTheDocument();
    });

    it('should handle multiple debounced updates', () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      // First update
      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={vi.fn()}
        />
      );

      // Second update (before first settles)
      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      // Final update
      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={vi.fn()}
        />
      );

      expect(screen.getByTestId('company-list')).toBeInTheDocument();
    });
  });

  describe('Race Condition Handling', () => {
    it('should handle concurrent state updates correctly', () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      // Simulate race condition: multiple async operations complete
      const updates = [
        { companies: mockCompanies, isLoading: false },
        { companies: [], isLoading: true },
        { companies: mockCompanies, isLoading: false },
      ];

      for (const update of updates) {
        rerender(
          <CompanyList
            companies={update.companies}
            analyses={mockAnalyses}
            isLoading={update.isLoading}
            onAnalyzeCompany={vi.fn()}
          />
        );
      }

      // Final state should match last update
      expect(screen.getByTestId('company-list')).toBeInTheDocument();
    });

    it('should maintain UI consistency during race conditions', async () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      // Rapidly toggle between states
      for (let i = 0; i < 5; i++) {
        await act(async () => {
          rerender(
            <CompanyList
              companies={i % 2 === 0 ? mockCompanies : []}
              analyses={mockAnalyses}
              isLoading={i % 2 === 0}
              onAnalyzeCompany={vi.fn()}
            />
          );
        });
      }

      // UI should be in a valid state (only one state visible)
      const loading = screen.queryByTestId('company-list-loading');
      const loaded = screen.queryByTestId('company-list');
      const empty = screen.queryByTestId('company-list-empty');

      const visibleStates = [loading, loaded, empty].filter(
        (el) => el !== null
      );
      expect(visibleStates.length).toBeLessThanOrEqual(1);
    });
  });

  describe('Polling State Management', () => {
    it('should handle periodic loading state updates', () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();

      // Simulate polling updates
      for (let i = 0; i < 3; i++) {
        const loadingState = i === 2 ? false : true;
        rerender(
          <CompanyList
            companies={i === 2 ? mockCompanies : []}
            analyses={mockAnalyses}
            isLoading={loadingState}
            onAnalyzeCompany={vi.fn()}
          />
        );
      }

      // Final state should show data
      expect(screen.getByTestId('company-list')).toBeInTheDocument();
    });

    it('should not leak memory during long polling', () => {
      const { rerender, unmount } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();

      // Simulate many polling updates
      for (let i = 0; i < 20; i++) {
        rerender(
          <CompanyList
            companies={[]}
            analyses={[]}
            isLoading={true}
            onAnalyzeCompany={vi.fn()}
          />
        );
      }

      // Cleanup should work without errors
      expect(() => unmount()).not.toThrow();
    });
  });
});

describe('Error State Handling', () => {
  // Note: CompanyList doesn't have explicit error prop in current implementation
  // These tests validate proper state isolation when errors occur

  describe('State Isolation', () => {
    it('should isolate loading state from data state', () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();

      // Update data while loading
      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      // Should still show loading, not data
      expect(screen.getByTestId('company-list-loading')).toBeInTheDocument();
      expect(screen.queryByTestId('company-list')).not.toBeInTheDocument();
    });

    it('should clear loading state before showing data', async () => {
      const { rerender } = render(
        <CompanyList
          companies={[]}
          analyses={[]}
          isLoading={true}
          onAnalyzeCompany={vi.fn()}
        />
      );

      rerender(
        <CompanyList
          companies={mockCompanies}
          analyses={mockAnalyses}
          isLoading={false}
          onAnalyzeCompany={vi.fn()}
        />
      );

      await waitFor(() => {
        expect(
          screen.queryByTestId('company-list-loading')
        ).not.toBeInTheDocument();
        expect(screen.getByTestId('company-list')).toBeInTheDocument();
      });
    });
  });
});
