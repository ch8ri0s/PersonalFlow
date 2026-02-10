/**
 * SavedPathsList Component Tests
 *
 * Story 3.9: Save Relationship Paths
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Use vi.hoisted to define mocks before hoisting
const { mockT } = vi.hoisted(() => ({
  mockT: (key: string, params?: Record<string, unknown>) => {
    if (params) {
      let result = key;
      Object.entries(params).forEach(([k, v]) => {
        result = result.replace(`{{${k}}}`, String(v));
      });
      return result;
    }
    return key;
  },
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
  }),
}));

// Mock dateFormatters
vi.mock(
  '../../../../src/renderer/src/utils/dateFormatters',
  () => ({
    formatRelativeTime: (date: string) => `${date} (relative)`,
  })
);

import { SavedPathsList } from '../../../../src/renderer/src/components/Bookmarks/SavedPathsList';
import type { SavedPathSummary } from '../../../../src/renderer/src/types/domain/savedPath';

const mockPaths: SavedPathSummary[] = [
  {
    id: 'path-1',
    name: 'Path to CEO',
    pathLength: 2,
    startEntityName: 'John Doe',
    startEntityType: 'Contact',
    endEntityName: 'Jane Smith',
    endEntityType: 'Contact',
    savedAt: '2024-01-15T10:00:00Z',
    isValid: true,
  },
  {
    id: 'path-2',
    pathLength: 3,
    startEntityName: 'Alice Johnson',
    startEntityType: 'Contact',
    endEntityName: 'Acme Corp',
    endEntityType: 'Company',
    savedAt: '2024-01-14T10:00:00Z',
    isValid: true,
  },
  {
    id: 'path-3',
    pathLength: 1,
    startEntityName: 'Bob Williams',
    startEntityType: 'Contact',
    endEntityName: 'Tech Inc',
    endEntityType: 'Company',
    savedAt: '2024-01-13T10:00:00Z',
    isValid: false,
  },
];

describe('SavedPathsList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render all paths', () => {
      render(<SavedPathsList paths={mockPaths} />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Alice Johnson')).toBeInTheDocument();
      expect(screen.getByText('Bob Williams')).toBeInTheDocument();
    });

    it('should render path count in header', () => {
      render(<SavedPathsList paths={mockPaths} />);

      expect(screen.getByText('savedPaths.count')).toBeInTheDocument();
    });

    it('should have correct test id', () => {
      render(<SavedPathsList paths={mockPaths} data-testid="my-list" />);

      expect(screen.getByTestId('my-list')).toBeInTheDocument();
    });

    it('should have list role and aria-label', () => {
      render(<SavedPathsList paths={mockPaths} />);

      const list = screen.getByRole('list');
      expect(list).toHaveAttribute('aria-label', 'savedPaths.listLabel');
    });
  });

  describe('Empty State', () => {
    it('should show empty state when no paths', () => {
      render(<SavedPathsList paths={[]} />);

      expect(screen.getByText('savedPaths.emptyTitle')).toBeInTheDocument();
      expect(
        screen.getByText('savedPaths.emptyDescription')
      ).toBeInTheDocument();
    });

    it('should show empty state when filter removes all paths', () => {
      const validPaths = mockPaths.filter((p) => p.isValid);
      render(<SavedPathsList paths={validPaths} showBrokenOnly={true} />);

      expect(screen.getByText('savedPaths.emptyTitle')).toBeInTheDocument();
    });
  });

  describe('Loading State', () => {
    it('should show loading state', () => {
      render(<SavedPathsList paths={[]} isLoading={true} />);

      expect(screen.getByText('savedPaths.loading')).toBeInTheDocument();
    });

    it('should not show paths when loading', () => {
      render(<SavedPathsList paths={mockPaths} isLoading={true} />);

      expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
    });
  });

  describe('Error State', () => {
    it('should show error message', () => {
      render(<SavedPathsList paths={[]} error="Something went wrong" />);

      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    });

    it('should not show paths when error', () => {
      render(
        <SavedPathsList paths={mockPaths} error="Something went wrong" />
      );

      expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
    });
  });

  describe('Filtering', () => {
    it('should filter to show only broken paths when showBrokenOnly is true', () => {
      render(<SavedPathsList paths={mockPaths} showBrokenOnly={true} />);

      expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
      expect(screen.queryByText('Alice Johnson')).not.toBeInTheDocument();
      expect(screen.getByText('Bob Williams')).toBeInTheDocument();
    });

    it('should show filter indicator when showBrokenOnly', () => {
      render(<SavedPathsList paths={mockPaths} showBrokenOnly={true} />);

      expect(
        screen.getByText('savedPaths.showingBrokenOnly')
      ).toBeInTheDocument();
    });
  });

  describe('Interactions', () => {
    it('should call onViewPath when path clicked', async () => {
      const onViewPath = vi.fn();
      const user = userEvent.setup();

      render(<SavedPathsList paths={mockPaths} onViewPath={onViewPath} />);

      const pathItem = screen.getByTestId('saved-path-path-1');
      await user.click(pathItem);

      expect(onViewPath).toHaveBeenCalledWith('path-1');
    });

    it('should call onDeletePath when delete clicked', async () => {
      const onDeletePath = vi.fn();
      const user = userEvent.setup();

      render(<SavedPathsList paths={mockPaths} onDeletePath={onDeletePath} />);

      const deleteButtons = screen.getAllByRole('button', {
        name: 'savedPaths.delete',
      });
      await user.click(deleteButtons[0]);

      expect(onDeletePath).toHaveBeenCalledWith('path-1');
    });

    it('should show deleting state for specific path', () => {
      render(
        <SavedPathsList
          paths={mockPaths}
          onDeletePath={vi.fn()}
          deletingPathId="path-2"
        />
      );

      const deleteButtons = screen.getAllByRole('button', {
        name: 'savedPaths.delete',
      });

      // First delete button should not be disabled
      expect(deleteButtons[0]).not.toBeDisabled();
      // Second delete button should be disabled (it's the one being deleted)
      expect(deleteButtons[1]).toBeDisabled();
    });
  });

  describe('Broken Path Display', () => {
    it('should show broken indicator on invalid paths', () => {
      render(<SavedPathsList paths={mockPaths} />);

      expect(screen.getByText('savedPaths.broken')).toBeInTheDocument();
    });
  });
});
