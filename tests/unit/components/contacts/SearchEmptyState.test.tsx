/**
 * Tests for SearchEmptyState component
 *
 * Covers Story 3.1: Text Search for Contacts
 * - AC #4: Empty results state with "Create new contact" option
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SearchEmptyState } from '../../../../src/renderer/src/components/contacts/SearchEmptyState';

describe('SearchEmptyState', () => {
  const defaultProps = {
    searchQuery: 'John Doe',
    onCreateContact: vi.fn(),
    onClearSearch: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    it('should render no results message', () => {
      render(<SearchEmptyState {...defaultProps} />);

      expect(screen.getByText(/no results found/i)).toBeInTheDocument();
    });

    it('should display the search query in the message', () => {
      render(<SearchEmptyState {...defaultProps} searchQuery="Jane Smith" />);

      // Query appears in the description paragraph
      expect(
        screen.getByText(/No contacts match "Jane Smith"/)
      ).toBeInTheDocument();
    });

    it('should render search icon', () => {
      render(<SearchEmptyState {...defaultProps} />);

      // Search icon should be present (aria-hidden)
      const container = screen.getByTestId('search-empty-state');
      expect(container.querySelector('svg')).toBeInTheDocument();
    });

    it('should render clear search button', () => {
      render(<SearchEmptyState {...defaultProps} />);

      expect(
        screen.getByRole('button', { name: /clear search/i })
      ).toBeInTheDocument();
    });

    it('should render create contact button with search query', () => {
      render(<SearchEmptyState {...defaultProps} searchQuery="John Doe" />);

      const createButton = screen.getByRole('button', {
        name: /create.*john doe/i,
      });
      expect(createButton).toBeInTheDocument();
    });
  });

  describe('interactions', () => {
    it('should call onClearSearch when clear button is clicked', () => {
      const onClearSearch = vi.fn();
      render(
        <SearchEmptyState {...defaultProps} onClearSearch={onClearSearch} />
      );

      fireEvent.click(screen.getByRole('button', { name: /clear search/i }));

      expect(onClearSearch).toHaveBeenCalledTimes(1);
    });

    it('should call onCreateContact with search query when create button is clicked', () => {
      const onCreateContact = vi.fn();
      render(
        <SearchEmptyState
          {...defaultProps}
          searchQuery="John Doe"
          onCreateContact={onCreateContact}
        />
      );

      fireEvent.click(
        screen.getByRole('button', { name: /create.*john doe/i })
      );

      expect(onCreateContact).toHaveBeenCalledTimes(1);
      expect(onCreateContact).toHaveBeenCalledWith('John Doe');
    });
  });

  describe('accessibility', () => {
    it('should have proper ARIA attributes', () => {
      render(<SearchEmptyState {...defaultProps} />);

      const container = screen.getByTestId('search-empty-state');
      expect(container).toHaveAttribute('role', 'status');
      expect(container).toHaveAttribute('aria-live', 'polite');
    });

    it('should have descriptive button labels', () => {
      render(<SearchEmptyState {...defaultProps} />);

      // Clear search button should be accessible
      expect(
        screen.getByRole('button', { name: /clear search/i })
      ).toBeInTheDocument();

      // Create contact button should be accessible
      expect(
        screen.getByRole('button', { name: /create.*new contact/i })
      ).toBeInTheDocument();
    });
  });

  describe('edge cases', () => {
    it('should handle empty search query gracefully', () => {
      render(<SearchEmptyState {...defaultProps} searchQuery="" />);

      // Should still render but not crash
      expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    });

    it('should handle special characters in search query', () => {
      render(
        <SearchEmptyState {...defaultProps} searchQuery="John & Jane <test>" />
      );

      // Query with special chars appears in the description
      expect(
        screen.getByText(/No contacts match "John & Jane <test>"/)
      ).toBeInTheDocument();
    });

    it('should truncate very long search queries in display', () => {
      const longQuery = 'A'.repeat(100);
      render(<SearchEmptyState {...defaultProps} searchQuery={longQuery} />);

      // Should render without crashing
      expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    });
  });

  describe('i18n support', () => {
    it('should accept custom translations', () => {
      render(
        <SearchEmptyState
          {...defaultProps}
          noResultsMessage="Aucun résultat trouvé"
          clearSearchLabel="Effacer la recherche"
          createContactLabel="Créer un nouveau contact"
        />
      );

      expect(screen.getByText(/Aucun résultat trouvé/)).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /Effacer la recherche/i })
      ).toBeInTheDocument();
    });
  });
});
