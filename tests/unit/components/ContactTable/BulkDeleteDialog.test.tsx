/**
 * BulkDeleteDialog Component Tests
 * Story 1.13: Bulk Operations on Contacts
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BulkDeleteDialog } from '../../../../src/renderer/src/components/ContactTable/BulkDeleteDialog';

// Mock the translation hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tContacts: (key: string, params?: Record<string, unknown>) => {
      const count = params?.count ?? 5;
      if (key === 'bulkActions.deleteConfirmTitle') {
        return `Delete ${count} contacts?`;
      }
      if (key === 'bulkActions.deleteConfirmDescription') {
        return `This will permanently delete ${count} contacts and all their associated data.`;
      }
      if (key === 'bulkActions.deleting') {
        return 'Deleting...';
      }
      if (key === 'bulkActions.deleteConfirm') {
        return `Delete ${count} contacts`;
      }
      return key;
    },
    tCommon: (key: string) => {
      if (key === 'cancel') return 'Cancel';
      return key;
    },
  }),
}));

describe('BulkDeleteDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    count: 5,
    onConfirm: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders dialog when open is true', () => {
      render(<BulkDeleteDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-delete-dialog')).toBeInTheDocument();
    });

    it('does not render dialog when open is false', () => {
      render(<BulkDeleteDialog {...defaultProps} open={false} />);
      expect(
        screen.queryByTestId('bulk-delete-dialog')
      ).not.toBeInTheDocument();
    });

    it('displays the correct title with count', () => {
      render(<BulkDeleteDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-delete-title')).toHaveTextContent(
        'Delete 5 contacts?'
      );
    });

    it('displays the warning description', () => {
      render(<BulkDeleteDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-delete-description')).toBeInTheDocument();
    });

    it('renders cancel and confirm buttons', () => {
      render(<BulkDeleteDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-delete-cancel')).toBeInTheDocument();
      expect(screen.getByTestId('bulk-delete-confirm')).toBeInTheDocument();
    });
  });

  describe('Interactions', () => {
    it('calls onConfirm when confirm button is clicked', () => {
      render(<BulkDeleteDialog {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-delete-confirm'));
      expect(defaultProps.onConfirm).toHaveBeenCalledTimes(1);
    });

    it('calls onOpenChange with false when cancel button is clicked', () => {
      render(<BulkDeleteDialog {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-delete-cancel'));
      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Loading State', () => {
    it('disables cancel button when isDeleting is true', () => {
      render(<BulkDeleteDialog {...defaultProps} isDeleting={true} />);
      expect(screen.getByTestId('bulk-delete-cancel')).toBeDisabled();
    });

    it('disables confirm button when isDeleting is true', () => {
      render(<BulkDeleteDialog {...defaultProps} isDeleting={true} />);
      expect(screen.getByTestId('bulk-delete-confirm')).toBeDisabled();
    });

    it('shows loading spinner when isDeleting is true', () => {
      render(<BulkDeleteDialog {...defaultProps} isDeleting={true} />);
      expect(screen.getByTestId('bulk-delete-confirm')).toHaveTextContent(
        'Deleting...'
      );
    });
  });

  describe('Different Counts', () => {
    it('displays title element', () => {
      render(<BulkDeleteDialog {...defaultProps} count={1} />);
      expect(screen.getByTestId('bulk-delete-title')).toBeInTheDocument();
    });

    it('displays description element', () => {
      render(<BulkDeleteDialog {...defaultProps} count={100} />);
      expect(screen.getByTestId('bulk-delete-description')).toBeInTheDocument();
    });
  });
});
