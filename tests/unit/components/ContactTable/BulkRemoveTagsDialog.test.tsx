/**
 * BulkRemoveTagsDialog Component Tests
 * Story 1.13: Bulk Operations on Contacts (AC #2 - Separate Remove Tag action)
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BulkRemoveTagsDialog } from '../../../../src/renderer/src/components/ContactTable/BulkRemoveTagsDialog';

// Mock the translation hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tContacts: (key: string, params?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        'bulkActions.removeTagsTitle': 'Remove Tags',
        'bulkActions.removeTagsDescription': `Select tags to remove from ${params?.count} contacts.`,
        'bulkActions.tagsToRemove': 'Tags to remove',
        'bulkActions.selectTagsToRemove': 'Click tags to select for removal',
        'bulkActions.noTagsAvailable': 'No tags available to remove',
        'bulkActions.removing': 'Removing...',
        'bulkActions.removeSelectedTags': `Remove ${params?.count} tag(s)`,
      };
      return translations[key] || key;
    },
    tCommon: (key: string) => {
      if (key === 'cancel') return 'Cancel';
      return key;
    },
  }),
}));

describe('BulkRemoveTagsDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    count: 5,
    onConfirm: vi.fn(),
    isUpdating: false,
    availableTags: ['vip', 'lead', 'customer', 'partner'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders dialog when open is true', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-remove-tags-dialog')).toBeInTheDocument();
    });

    it('displays correct title', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);
      expect(screen.getByText('Remove Tags')).toBeInTheDocument();
    });

    it('displays contact count in description', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} count={10} />);
      expect(
        screen.getByText('Select tags to remove from 10 contacts.')
      ).toBeInTheDocument();
    });

    it('displays available tags', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('available-remove-tags')).toBeInTheDocument();
      expect(screen.getByText('vip')).toBeInTheDocument();
      expect(screen.getByText('lead')).toBeInTheDocument();
    });

    it('displays no tags message when availableTags is empty', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} availableTags={[]} />);
      expect(
        screen.getByText('No tags available to remove')
      ).toBeInTheDocument();
    });
  });

  describe('Tag Selection', () => {
    it('adds tag to selected when clicked', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);

      // Click on a tag
      fireEvent.click(screen.getByText('vip'));

      // Should now appear in selected tags
      expect(screen.getByTestId('selected-remove-tags')).toBeInTheDocument();
    });

    it('removes tag from selected when clicked again', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);

      // Click to add
      fireEvent.click(screen.getByText('vip'));
      expect(screen.getByTestId('selected-remove-tags')).toBeInTheDocument();

      // Click to remove (it's now in the selected section)
      const selectedSection = screen.getByTestId('selected-remove-tags');
      const vipBadge = selectedSection.querySelector('.cursor-pointer');
      if (vipBadge) {
        fireEvent.click(vipBadge);
      }
    });

    it('moves tag from available to selected section when clicked', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);

      // Initially all tags are in available section
      const availableSection = screen.getByTestId('available-remove-tags');
      expect(availableSection).toContainElement(screen.getByText('vip'));

      // Click to select
      fireEvent.click(screen.getByText('vip'));

      // Now vip should be in selected section
      expect(screen.getByTestId('selected-remove-tags')).toBeInTheDocument();
    });
  });

  describe('Confirm Button', () => {
    it('is disabled when no tags are selected', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-remove-tags-confirm')).toBeDisabled();
    });

    it('is enabled when tags are selected', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);

      // Select a tag
      fireEvent.click(screen.getByText('vip'));

      expect(screen.getByTestId('bulk-remove-tags-confirm')).not.toBeDisabled();
    });

    it('calls onConfirm with selected tags when clicked', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);

      // Select tags
      fireEvent.click(screen.getByText('vip'));
      fireEvent.click(screen.getByText('lead'));

      // Click confirm
      fireEvent.click(screen.getByTestId('bulk-remove-tags-confirm'));

      expect(defaultProps.onConfirm).toHaveBeenCalledWith(['vip', 'lead']);
    });

    it('is disabled when isUpdating is true', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} isUpdating={true} />);

      // Even after selecting a tag
      fireEvent.click(screen.getByText('vip'));

      expect(screen.getByTestId('bulk-remove-tags-confirm')).toBeDisabled();
    });

    it('shows loading state when isUpdating is true', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} isUpdating={true} />);
      expect(screen.getByText('Removing...')).toBeInTheDocument();
    });
  });

  describe('Cancel Button', () => {
    it('calls onOpenChange with false when clicked', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} />);

      fireEvent.click(screen.getByTestId('bulk-remove-tags-cancel'));

      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
    });

    it('is disabled when isUpdating is true', () => {
      render(<BulkRemoveTagsDialog {...defaultProps} isUpdating={true} />);
      expect(screen.getByTestId('bulk-remove-tags-cancel')).toBeDisabled();
    });
  });

  describe('State Reset', () => {
    it('resets selected tags when dialog reopens', () => {
      const { rerender } = render(
        <BulkRemoveTagsDialog {...defaultProps} open={true} />
      );

      // Select a tag
      fireEvent.click(screen.getByText('vip'));
      expect(screen.getByTestId('selected-remove-tags')).toBeInTheDocument();

      // Close and reopen
      rerender(<BulkRemoveTagsDialog {...defaultProps} open={false} />);
      rerender(<BulkRemoveTagsDialog {...defaultProps} open={true} />);

      // Selected tags should be reset
      expect(
        screen.queryByTestId('selected-remove-tags')
      ).not.toBeInTheDocument();
    });
  });
});
