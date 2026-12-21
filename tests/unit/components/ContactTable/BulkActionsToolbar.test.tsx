/**
 * BulkActionsToolbar Component Tests
 * Story 1.13: Bulk Operations on Contacts
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BulkActionsToolbar } from '../../../../src/renderer/src/components/ContactTable/BulkActionsToolbar';

// Mock the translation hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tContacts: (key: string, params?: Record<string, unknown>) => {
      if (key === 'bulkActions.selected') {
        return `${params?.count} selected`;
      }
      if (key === 'bulkActions.toolbar') {
        return 'Bulk actions toolbar';
      }
      if (key === 'bulkActions.addTags') {
        return 'Add Tags';
      }
      if (key === 'bulkActions.removeTags') {
        return 'Remove Tags';
      }
      if (key === 'bulkActions.export') {
        return 'Export';
      }
      if (key === 'bulkActions.delete') {
        return 'Delete';
      }
      if (key === 'bulkActions.merge') {
        return 'Merge';
      }
      return key;
    },
    tCommon: (key: string) => {
      if (key === 'clear') return 'Clear';
      return key;
    },
  }),
}));

describe('BulkActionsToolbar — merge', () => {
  const baseProps = {
    onClearSelection: vi.fn(),
    onBulkDelete: vi.fn(),
    onBulkAddTags: vi.fn(),
    onBulkRemoveTags: vi.fn(),
    onBulkExport: vi.fn(),
  };

  it('shows Merge when exactly two contacts are selected and calls onMerge', () => {
    const onMerge = vi.fn();
    render(
      <BulkActionsToolbar {...baseProps} selectedCount={2} onMerge={onMerge} />
    );
    fireEvent.click(screen.getByTestId('bulk-actions-merge'));
    expect(onMerge).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bulk-actions-merge')).toHaveTextContent('Merge');
  });

  it.each([1, 3])('hides Merge when %i contacts are selected', (count) => {
    render(
      <BulkActionsToolbar
        {...baseProps}
        selectedCount={count}
        onMerge={vi.fn()}
      />
    );
    expect(screen.queryByTestId('bulk-actions-merge')).not.toBeInTheDocument();
  });

  it('hides Merge when no onMerge handler is given', () => {
    render(<BulkActionsToolbar {...baseProps} selectedCount={2} />);
    expect(screen.queryByTestId('bulk-actions-merge')).not.toBeInTheDocument();
  });

  it('disables Merge while a bulk operation runs', () => {
    render(
      <BulkActionsToolbar
        {...baseProps}
        selectedCount={2}
        onMerge={vi.fn()}
        isLoading
      />
    );
    expect(screen.getByTestId('bulk-actions-merge')).toBeDisabled();
  });
});

describe('BulkActionsToolbar', () => {
  const defaultProps = {
    selectedCount: 5,
    onClearSelection: vi.fn(),
    onBulkDelete: vi.fn(),
    onBulkAddTags: vi.fn(),
    onBulkRemoveTags: vi.fn(),
    onBulkExport: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders nothing when selectedCount is 0', () => {
      const { container } = render(
        <BulkActionsToolbar {...defaultProps} selectedCount={0} />
      );
      expect(container.firstChild).toBeNull();
    });

    it('renders toolbar when selectedCount is greater than 0', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      expect(screen.getByTestId('bulk-actions-toolbar')).toBeInTheDocument();
    });

    it('displays selected count', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      expect(screen.getByTestId('bulk-actions-count')).toHaveTextContent(
        '5 selected'
      );
    });

    it('renders all action buttons', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      expect(screen.getByTestId('bulk-actions-clear')).toBeInTheDocument();
      expect(screen.getByTestId('bulk-actions-add-tags')).toBeInTheDocument();
      expect(
        screen.getByTestId('bulk-actions-remove-tags')
      ).toBeInTheDocument();
      expect(screen.getByTestId('bulk-actions-export')).toBeInTheDocument();
      expect(screen.getByTestId('bulk-actions-delete')).toBeInTheDocument();
    });

    it('has correct aria-label for accessibility', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      expect(screen.getByRole('toolbar')).toHaveAttribute(
        'aria-label',
        'Bulk actions toolbar'
      );
    });
  });

  describe('Interactions', () => {
    it('calls onClearSelection when clear button is clicked', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-actions-clear'));
      expect(defaultProps.onClearSelection).toHaveBeenCalledTimes(1);
    });

    it('calls onBulkAddTags when add tags button is clicked', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-actions-add-tags'));
      expect(defaultProps.onBulkAddTags).toHaveBeenCalledTimes(1);
    });

    it('calls onBulkRemoveTags when remove tags button is clicked', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-actions-remove-tags'));
      expect(defaultProps.onBulkRemoveTags).toHaveBeenCalledTimes(1);
    });

    it('calls onBulkExport when export button is clicked', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-actions-export'));
      expect(defaultProps.onBulkExport).toHaveBeenCalledTimes(1);
    });

    it('calls onBulkDelete when delete button is clicked', () => {
      render(<BulkActionsToolbar {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-actions-delete'));
      expect(defaultProps.onBulkDelete).toHaveBeenCalledTimes(1);
    });
  });

  describe('Loading State', () => {
    it('disables action buttons when isLoading is true', () => {
      render(<BulkActionsToolbar {...defaultProps} isLoading={true} />);
      expect(screen.getByTestId('bulk-actions-add-tags')).toBeDisabled();
      expect(screen.getByTestId('bulk-actions-remove-tags')).toBeDisabled();
      expect(screen.getByTestId('bulk-actions-export')).toBeDisabled();
      expect(screen.getByTestId('bulk-actions-delete')).toBeDisabled();
    });

    it('disables clear button when isLoading is true', () => {
      render(<BulkActionsToolbar {...defaultProps} isLoading={true} />);
      // Clear button is also disabled during loading to prevent state changes
      expect(screen.getByTestId('bulk-actions-clear')).toBeDisabled();
    });
  });

  describe('Disabled State', () => {
    it('disables all action buttons when disabled is true', () => {
      render(<BulkActionsToolbar {...defaultProps} disabled={true} />);
      expect(screen.getByTestId('bulk-actions-add-tags')).toBeDisabled();
      expect(screen.getByTestId('bulk-actions-remove-tags')).toBeDisabled();
      expect(screen.getByTestId('bulk-actions-export')).toBeDisabled();
      expect(screen.getByTestId('bulk-actions-delete')).toBeDisabled();
    });
  });

  describe('Custom Styling', () => {
    it('applies custom className', () => {
      render(<BulkActionsToolbar {...defaultProps} className="custom-class" />);
      expect(screen.getByTestId('bulk-actions-toolbar')).toHaveClass(
        'custom-class'
      );
    });
  });

  describe('Large Selection Warning', () => {
    it('does not show large selection warning when count is below threshold', () => {
      render(<BulkActionsToolbar {...defaultProps} selectedCount={99} />);
      expect(
        screen.queryByTestId('bulk-actions-large-warning')
      ).not.toBeInTheDocument();
    });

    it('shows large selection warning when count is at threshold (100)', () => {
      render(<BulkActionsToolbar {...defaultProps} selectedCount={100} />);
      expect(
        screen.getByTestId('bulk-actions-large-warning')
      ).toBeInTheDocument();
    });

    it('shows large selection warning when count exceeds threshold', () => {
      render(<BulkActionsToolbar {...defaultProps} selectedCount={500} />);
      expect(
        screen.getByTestId('bulk-actions-large-warning')
      ).toBeInTheDocument();
    });
  });
});
