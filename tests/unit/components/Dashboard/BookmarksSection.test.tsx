/**
 * BookmarksSection Component Tests
 *
 * Story 3.9: Save Relationship Paths - Task 6
 *
 * Tests for the Dashboard bookmarks section that displays saved relationship paths.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Use vi.hoisted to define mocks before hoisting
const { mockT, mockNavigate } = vi.hoisted(() => ({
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
  mockNavigate: vi.fn(),
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
  }),
}));

// Mock react-router-dom
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

// Mock dateFormatters
vi.mock(
  '../../../../src/renderer/src/utils/dateFormatters',
  () => ({
    formatRelativeTime: (date: string) => `${date} (relative)`,
  })
);

// Mock useSavedPaths hook
const mockSavedPaths = vi.fn();
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useSavedPaths',
  () => ({
    useSavedPaths: () => mockSavedPaths(),
    default: () => mockSavedPaths(),
  })
);

import { BookmarksSection } from '../../../../src/renderer/src/components/Dashboard/BookmarksSection';

const mockPaths = [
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
    pathLength: 1,
    startEntityName: 'Bob Williams',
    startEntityType: 'Contact',
    endEntityName: 'Tech Inc',
    endEntityType: 'Company',
    savedAt: '2024-01-14T10:00:00Z',
    isValid: false,
  },
];

describe('BookmarksSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSavedPaths.mockReturnValue({
      savedPaths: [],
      isLoading: false,
      error: null,
      deletePath: vi.fn(),
      validatePath: vi.fn(),
      refresh: vi.fn(),
    });
  });

  describe('Rendering', () => {
    it('should render section title', () => {
      render(<BookmarksSection />);

      expect(screen.getByText('savedPaths.sectionTitle')).toBeInTheDocument();
    });

    it('should render saved paths list when paths exist', () => {
      mockSavedPaths.mockReturnValue({
        savedPaths: mockPaths,
        isLoading: false,
        error: null,
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });

      render(<BookmarksSection />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should show empty state when no paths', () => {
      render(<BookmarksSection />);

      expect(screen.getByText('savedPaths.emptyTitle')).toBeInTheDocument();
    });

    it('should have correct test id', () => {
      render(<BookmarksSection data-testid="my-bookmarks" />);

      expect(screen.getByTestId('my-bookmarks')).toBeInTheDocument();
    });
  });

  describe('Loading State', () => {
    it('should show loading skeleton when loading', () => {
      mockSavedPaths.mockReturnValue({
        savedPaths: [],
        isLoading: true,
        error: null,
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });

      render(<BookmarksSection />);

      expect(screen.getByTestId('bookmarks-loading')).toBeInTheDocument();
    });
  });

  describe('Error State', () => {
    it('should show error message when error occurs', () => {
      mockSavedPaths.mockReturnValue({
        savedPaths: [],
        isLoading: false,
        error: 'Failed to load bookmarks',
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });

      render(<BookmarksSection />);

      expect(screen.getByText('Failed to load bookmarks')).toBeInTheDocument();
    });
  });

  describe('Interactions', () => {
    it('should navigate to network page when path clicked', async () => {
      mockSavedPaths.mockReturnValue({
        savedPaths: mockPaths,
        isLoading: false,
        error: null,
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });
      const user = userEvent.setup();

      render(<BookmarksSection />);

      const pathItem = screen.getByTestId('saved-path-path-1');
      await user.click(pathItem);

      expect(mockNavigate).toHaveBeenCalledWith('/network', {
        state: { pathId: 'path-1' },
      });
    });

    it('should call deletePath when delete clicked', async () => {
      const mockDeletePath = vi.fn().mockResolvedValue(true);
      mockSavedPaths.mockReturnValue({
        savedPaths: mockPaths,
        isLoading: false,
        error: null,
        deletePath: mockDeletePath,
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });
      const user = userEvent.setup();

      render(<BookmarksSection />);

      const deleteButtons = screen.getAllByRole('button', {
        name: 'savedPaths.delete',
      });
      await user.click(deleteButtons[0]);

      expect(mockDeletePath).toHaveBeenCalledWith('path-1');
    });
  });

  describe('Broken Paths', () => {
    it('should show broken indicator on invalid paths', () => {
      mockSavedPaths.mockReturnValue({
        savedPaths: mockPaths,
        isLoading: false,
        error: null,
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });

      render(<BookmarksSection />);

      expect(screen.getByText('savedPaths.broken')).toBeInTheDocument();
    });
  });

  describe('Limit', () => {
    it('should limit displayed paths when limit prop is set', () => {
      const manyPaths = Array.from({ length: 10 }, (_, i) => ({
        id: `path-${i}`,
        pathLength: 1,
        startEntityName: `Contact ${i}`,
        startEntityType: 'Contact',
        endEntityName: `Company ${i}`,
        endEntityType: 'Company',
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      }));

      mockSavedPaths.mockReturnValue({
        savedPaths: manyPaths,
        isLoading: false,
        error: null,
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });

      render(<BookmarksSection limit={5} />);

      // Should only show 5 paths
      const pathItems = screen.getAllByTestId(/^saved-path-/);
      expect(pathItems).toHaveLength(5);
    });

    it('should show "View All" link when there are more paths than limit', () => {
      const manyPaths = Array.from({ length: 10 }, (_, i) => ({
        id: `path-${i}`,
        pathLength: 1,
        startEntityName: `Contact ${i}`,
        startEntityType: 'Contact',
        endEntityName: `Company ${i}`,
        endEntityType: 'Company',
        savedAt: '2024-01-15T10:00:00Z',
        isValid: true,
      }));

      mockSavedPaths.mockReturnValue({
        savedPaths: manyPaths,
        isLoading: false,
        error: null,
        deletePath: vi.fn(),
        validatePath: vi.fn(),
        refresh: vi.fn(),
      });

      render(<BookmarksSection limit={5} />);

      expect(screen.getByText('savedPaths.viewAll')).toBeInTheDocument();
    });
  });
});
