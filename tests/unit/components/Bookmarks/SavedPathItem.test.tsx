/**
 * SavedPathItem Component Tests
 *
 * Story 3.9: Save Relationship Paths
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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
vi.mock('../../../../src/renderer/src/utils/dateFormatters', () => ({
  formatRelativeTime: (date: string) => `${date} (relative)`,
}));

import { SavedPathItem } from '../../../../src/renderer/src/components/Bookmarks/SavedPathItem';
import type { SavedPathSummary } from '../../../../src/renderer/src/types/domain/savedPath';

const mockPath: SavedPathSummary = {
  id: 'path-1',
  name: 'Path to CEO',
  pathLength: 2,
  startEntityName: 'John Doe',
  startEntityType: 'Contact',
  endEntityName: 'Jane Smith',
  endEntityType: 'Contact',
  savedAt: '2024-01-15T10:00:00Z',
  isValid: true,
};

const mockBrokenPath: SavedPathSummary = {
  ...mockPath,
  id: 'path-2',
  isValid: false,
};

describe('SavedPathItem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render start and end entity names', () => {
      render(<SavedPathItem path={mockPath} />);

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should render entity types', () => {
      render(<SavedPathItem path={mockPath} />);

      expect(screen.getAllByText('Contact')).toHaveLength(2);
    });

    it('should render path length', () => {
      render(<SavedPathItem path={mockPath} />);

      expect(screen.getByText('savedPaths.hops')).toBeInTheDocument();
    });

    it('should render path name when set', () => {
      render(<SavedPathItem path={mockPath} />);

      expect(screen.getByText('Path to CEO')).toBeInTheDocument();
    });

    it('should not render name badge when not set', () => {
      const pathWithoutName = { ...mockPath, name: undefined };
      render(<SavedPathItem path={pathWithoutName} />);

      expect(screen.queryByText('Path to CEO')).not.toBeInTheDocument();
    });

    it('should render relative time', () => {
      render(<SavedPathItem path={mockPath} />);

      expect(
        screen.getByText('2024-01-15T10:00:00Z (relative)')
      ).toBeInTheDocument();
    });
  });

  describe('Broken Path Indicator', () => {
    it('should show broken indicator for invalid paths', () => {
      render(<SavedPathItem path={mockBrokenPath} />);

      expect(screen.getByText('savedPaths.broken')).toBeInTheDocument();
    });

    it('should not show broken indicator for valid paths', () => {
      render(<SavedPathItem path={mockPath} />);

      expect(screen.queryByText('savedPaths.broken')).not.toBeInTheDocument();
    });

    it('should have destructive background for broken paths', () => {
      render(<SavedPathItem path={mockBrokenPath} />);

      const listItem = screen.getByRole('listitem');
      expect(listItem).toHaveClass('bg-destructive/5');
    });
  });

  describe('Interactions', () => {
    it('should call onView when clicked', async () => {
      const onView = vi.fn();
      const user = userEvent.setup();

      render(<SavedPathItem path={mockPath} onView={onView} />);

      const item = screen.getByTestId('saved-path-path-1');
      await user.click(item);

      expect(onView).toHaveBeenCalledWith('path-1');
    });

    it('should call onView when Enter key pressed', () => {
      const onView = vi.fn();

      render(<SavedPathItem path={mockPath} onView={onView} />);

      const item = screen.getByTestId('saved-path-path-1');
      fireEvent.keyDown(item, { key: 'Enter' });

      expect(onView).toHaveBeenCalledWith('path-1');
    });

    it('should call onView when Space key pressed', () => {
      const onView = vi.fn();

      render(<SavedPathItem path={mockPath} onView={onView} />);

      const item = screen.getByTestId('saved-path-path-1');
      fireEvent.keyDown(item, { key: ' ' });

      expect(onView).toHaveBeenCalledWith('path-1');
    });

    it('leaves Enter and Space on the delete button to the button', () => {
      const onView = vi.fn();

      render(
        <SavedPathItem path={mockPath} onView={onView} onDelete={vi.fn()} />
      );

      const deleteButton = screen.getByRole('button', {
        name: 'savedPaths.delete',
      });
      // The row must neither open the path nor cancel the button's own
      // activation.
      expect(fireEvent.keyDown(deleteButton, { key: 'Enter' })).toBe(true);
      expect(fireEvent.keyDown(deleteButton, { key: ' ' })).toBe(true);
      expect(onView).not.toHaveBeenCalled();
    });

    it('should call onDelete when delete button clicked', async () => {
      const onDelete = vi.fn();
      const user = userEvent.setup();

      render(<SavedPathItem path={mockPath} onDelete={onDelete} />);

      const deleteBtn = screen.getByRole('button', {
        name: 'savedPaths.delete',
      });
      await user.click(deleteBtn);

      expect(onDelete).toHaveBeenCalledWith('path-1');
    });

    it('should not propagate click when delete button clicked', async () => {
      const onView = vi.fn();
      const onDelete = vi.fn();
      const user = userEvent.setup();

      render(
        <SavedPathItem path={mockPath} onView={onView} onDelete={onDelete} />
      );

      const deleteBtn = screen.getByRole('button', {
        name: 'savedPaths.delete',
      });
      await user.click(deleteBtn);

      expect(onDelete).toHaveBeenCalledWith('path-1');
      expect(onView).not.toHaveBeenCalled();
    });
  });

  describe('Accessibility', () => {
    it('should have role button when onView is provided', () => {
      render(<SavedPathItem path={mockPath} onView={vi.fn()} />);

      expect(screen.getByRole('button')).toBeInTheDocument();
    });

    it('should be keyboard focusable when clickable', () => {
      render(<SavedPathItem path={mockPath} onView={vi.fn()} />);

      const item = screen.getByTestId('saved-path-path-1');
      expect(item).toHaveAttribute('tabIndex', '0');
    });

    it('should have aria-label with path info', () => {
      render(<SavedPathItem path={mockPath} />);

      const item = screen.getByTestId('saved-path-path-1');
      expect(item).toHaveAttribute('aria-label', 'savedPaths.itemLabel');
    });
  });

  describe('Loading State', () => {
    it('should disable delete button when isDeleting', async () => {
      render(
        <SavedPathItem path={mockPath} onDelete={vi.fn()} isDeleting={true} />
      );

      const deleteBtn = screen.getByRole('button', {
        name: 'savedPaths.delete',
      });
      expect(deleteBtn).toBeDisabled();
    });
  });
});
