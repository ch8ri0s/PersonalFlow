import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmptyState } from '../../../src/renderer/src/ui/VirtualizedDataTable/components/EmptyState';

describe('EmptyState', () => {
  const defaultProps = {
    columnsLength: 5,
    hasSearchFilter: true,
    emptyMessage: 'No data available',
    onClearSearch: vi.fn(),
  };

  describe('existing functionality', () => {
    it('renders search empty state with clear button', () => {
      render(<EmptyState {...defaultProps} />);

      expect(
        screen.getByText('No results match your search.')
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /clear search/i })
      ).toBeInTheDocument();
    });

    it('renders empty message when no search filter', () => {
      render(<EmptyState {...defaultProps} hasSearchFilter={false} />);

      expect(screen.getByText('No data available')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /clear search/i })
      ).not.toBeInTheDocument();
    });

    it('calls onClearSearch when clear button clicked', () => {
      const onClearSearch = vi.fn();
      render(<EmptyState {...defaultProps} onClearSearch={onClearSearch} />);

      fireEvent.click(screen.getByRole('button', { name: /clear search/i }));
      expect(onClearSearch).toHaveBeenCalledTimes(1);
    });
  });

  describe('create-from-search functionality', () => {
    it('does NOT show create button when onCreateFromSearch is not provided', () => {
      render(<EmptyState {...defaultProps} searchTerm="John Smith" />);

      expect(
        screen.queryByRole('button', { name: /create/i })
      ).not.toBeInTheDocument();
    });

    it('does NOT show create button when searchTerm is not provided', () => {
      render(<EmptyState {...defaultProps} onCreateFromSearch={vi.fn()} />);

      expect(
        screen.queryByRole('button', { name: /create/i })
      ).not.toBeInTheDocument();
    });

    it('does NOT show create button when searchTerm is empty', () => {
      render(
        <EmptyState
          {...defaultProps}
          searchTerm=""
          onCreateFromSearch={vi.fn()}
        />
      );

      expect(
        screen.queryByRole('button', { name: /create/i })
      ).not.toBeInTheDocument();
    });

    it('shows create button when both searchTerm and onCreateFromSearch provided', () => {
      render(
        <EmptyState
          {...defaultProps}
          searchTerm="John Smith"
          onCreateFromSearch={vi.fn()}
          createFromSearchLabel="Create as new contact"
        />
      );

      expect(
        screen.getByRole('button', { name: /create as new contact/i })
      ).toBeInTheDocument();
    });

    it('displays searchTerm in create button', () => {
      render(
        <EmptyState
          {...defaultProps}
          searchTerm="John Smith"
          onCreateFromSearch={vi.fn()}
          createFromSearchLabel="Create as new contact"
        />
      );

      expect(screen.getByText(/"John Smith"/)).toBeInTheDocument();
    });

    it('calls onCreateFromSearch with searchTerm when create button clicked', () => {
      const onCreateFromSearch = vi.fn();
      render(
        <EmptyState
          {...defaultProps}
          searchTerm="John Smith"
          onCreateFromSearch={onCreateFromSearch}
          createFromSearchLabel="Create as new contact"
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /create as new contact/i })
      );
      expect(onCreateFromSearch).toHaveBeenCalledTimes(1);
      expect(onCreateFromSearch).toHaveBeenCalledWith('John Smith');
    });

    it('uses default label when createFromSearchLabel not provided', () => {
      render(
        <EmptyState
          {...defaultProps}
          searchTerm="John"
          onCreateFromSearch={vi.fn()}
        />
      );

      // Default label should be "Create as new"
      expect(
        screen.getByRole('button', { name: /create/i })
      ).toBeInTheDocument();
    });

    it('shows both clear and create buttons together', () => {
      render(
        <EmptyState
          {...defaultProps}
          searchTerm="John Smith"
          onCreateFromSearch={vi.fn()}
          createFromSearchLabel="Create as new contact"
        />
      );

      expect(
        screen.getByRole('button', { name: /clear search/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /create as new contact/i })
      ).toBeInTheDocument();
    });

    it('does NOT show create button when hasSearchFilter is false', () => {
      render(
        <EmptyState
          {...defaultProps}
          hasSearchFilter={false}
          searchTerm="John Smith"
          onCreateFromSearch={vi.fn()}
        />
      );

      // When not in search mode, create button should not appear
      expect(
        screen.queryByRole('button', { name: /create/i })
      ).not.toBeInTheDocument();
    });
  });
});
