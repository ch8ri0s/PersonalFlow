/**
 * BulkAddTagsDialog Component Tests
 * Story 1.13: Bulk Operations on Contacts
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BulkAddTagsDialog } from '../../../../src/renderer/src/components/ContactTable/BulkAddTagsDialog';

// Mock the translation hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tContacts: (key: string, params?: Record<string, unknown>) => {
      if (key === 'bulkActions.updateTagsTitle') {
        return 'Update Tags';
      }
      if (key === 'bulkActions.updateTagsDescription') {
        return `Update tags for ${params?.count || 5} selected contacts.`;
      }
      if (key === 'bulkActions.tagOperation') {
        return 'Operation';
      }
      if (key === 'bulkActions.tagOperationAdd') {
        return 'Add tags';
      }
      if (key === 'bulkActions.tagOperationRemove') {
        return 'Remove tags';
      }
      if (key === 'bulkActions.tagOperationSet') {
        return 'Replace all';
      }
      if (key === 'bulkActions.enterTags') {
        return 'Enter tags';
      }
      if (key === 'bulkActions.tagPlaceholder') {
        return 'Type a tag name...';
      }
      if (key === 'bulkActions.selectedTags') {
        return 'Selected tags';
      }
      if (key === 'bulkActions.suggestions') {
        return 'Suggestions';
      }
      if (key === 'bulkActions.updating') {
        return 'Updating...';
      }
      if (key === 'bulkActions.applyTags') {
        return 'Apply Tags';
      }
      return key;
    },
    tCommon: (key: string) => {
      if (key === 'cancel') return 'Cancel';
      return key;
    },
  }),
}));

describe('BulkAddTagsDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    count: 5,
    onConfirm: vi.fn(),
    availableTags: ['VIP', 'Lead', 'Customer', 'Partner'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders dialog when open is true', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-add-tags-dialog')).toBeInTheDocument();
    });

    it('does not render dialog when open is false', () => {
      render(<BulkAddTagsDialog {...defaultProps} open={false} />);
      expect(
        screen.queryByTestId('bulk-add-tags-dialog')
      ).not.toBeInTheDocument();
    });

    it('displays title', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByText('Update Tags')).toBeInTheDocument();
    });

    it('displays operation selector', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('tag-operation-selector')).toBeInTheDocument();
    });

    it('renders all operation options', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByText('Add tags')).toBeInTheDocument();
      expect(screen.getByText('Remove tags')).toBeInTheDocument();
      expect(screen.getByText('Replace all')).toBeInTheDocument();
    });

    it('renders tag input', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('tag-input')).toBeInTheDocument();
    });

    it('renders add tag button', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('add-tag-button')).toBeInTheDocument();
    });

    it('renders cancel and confirm buttons', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-tags-cancel')).toBeInTheDocument();
      expect(screen.getByTestId('bulk-tags-confirm')).toBeInTheDocument();
    });

    it('renders tag suggestions', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('tag-suggestions')).toBeInTheDocument();
    });
  });

  describe('Tag Input', () => {
    it('adds tag when add button is clicked', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      const input = screen.getByTestId('tag-input');
      await user.type(input, 'NewTag');
      await user.click(screen.getByTestId('add-tag-button'));

      expect(screen.getByTestId('selected-tags')).toHaveTextContent('NewTag');
    });

    it('adds tag when Enter is pressed', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      const input = screen.getByTestId('tag-input');
      await user.type(input, 'NewTag{Enter}');

      expect(screen.getByTestId('selected-tags')).toHaveTextContent('NewTag');
    });

    it('clears input after adding tag', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      const input = screen.getByTestId('tag-input');
      await user.type(input, 'NewTag{Enter}');

      expect(input).toHaveValue('');
    });

    it('does not add duplicate tags', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      const input = screen.getByTestId('tag-input');
      await user.type(input, 'NewTag{Enter}');
      await user.type(input, 'NewTag{Enter}');

      const selectedTags = screen.getByTestId('selected-tags');
      // Count occurrences - should only be one
      expect(selectedTags.textContent?.match(/NewTag/g)?.length).toBe(1);
    });

    it('disables add button when input is empty', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('add-tag-button')).toBeDisabled();
    });
  });

  describe('Tag Removal', () => {
    it('removes tag when clicked', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      // Add a tag first
      const input = screen.getByTestId('tag-input');
      await user.type(input, 'TestTag{Enter}');
      expect(screen.getByTestId('selected-tags')).toHaveTextContent('TestTag');

      // Remove it by clicking on the badge element containing TestTag
      const tagText = screen.getByText('TestTag');
      await user.click(tagText);

      // After clicking, the tag should be removed
      expect(screen.queryByText('TestTag')).not.toBeInTheDocument();
    });
  });

  describe('Suggestions', () => {
    it('adds tag from suggestions when clicked', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      // Click on a suggestion
      const vipSuggestion = screen.getByText('VIP');
      await user.click(vipSuggestion);

      expect(screen.getByTestId('selected-tags')).toHaveTextContent('VIP');
    });

    it('removes suggestion from list when added', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      // Click on VIP suggestion
      const vipSuggestion = screen.getByText('VIP');
      await user.click(vipSuggestion);

      // VIP should not be in suggestions anymore
      const suggestions = screen.getByTestId('tag-suggestions');
      expect(suggestions).not.toHaveTextContent('VIP');
    });

    it('filters suggestions based on input', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      const input = screen.getByTestId('tag-input');
      await user.type(input, 'Lead');

      const suggestions = screen.getByTestId('tag-suggestions');
      expect(suggestions).toHaveTextContent('Lead');
      expect(suggestions).not.toHaveTextContent('VIP');
    });
  });

  describe('Confirm Action', () => {
    it('disables confirm button when no tags selected', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-tags-confirm')).toBeDisabled();
    });

    it('enables confirm button when tags are selected', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      const input = screen.getByTestId('tag-input');
      await user.type(input, 'TestTag{Enter}');

      expect(screen.getByTestId('bulk-tags-confirm')).not.toBeDisabled();
    });

    it('calls onConfirm with selected tags and operation', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      // Add some tags
      const input = screen.getByTestId('tag-input');
      await user.type(input, 'Tag1{Enter}');
      await user.type(input, 'Tag2{Enter}');

      // Click confirm
      await user.click(screen.getByTestId('bulk-tags-confirm'));

      expect(defaultProps.onConfirm).toHaveBeenCalledWith(
        ['Tag1', 'Tag2'],
        'add'
      );
    });

    it('renders remove operation option', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByText('Remove tags')).toBeInTheDocument();
    });

    it('renders set operation option', () => {
      render(<BulkAddTagsDialog {...defaultProps} />);
      expect(screen.getByText('Replace all')).toBeInTheDocument();
    });
  });

  describe('Cancel Action', () => {
    it('calls onOpenChange with false when cancel is clicked', async () => {
      const user = userEvent.setup();
      render(<BulkAddTagsDialog {...defaultProps} />);

      await user.click(screen.getByTestId('bulk-tags-cancel'));

      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Loading State', () => {
    it('disables cancel button when isUpdating is true', () => {
      render(<BulkAddTagsDialog {...defaultProps} isUpdating={true} />);
      expect(screen.getByTestId('bulk-tags-cancel')).toBeDisabled();
    });

    it('disables confirm button when isUpdating is true', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<BulkAddTagsDialog {...defaultProps} />);

      // Add a tag to enable confirm button
      const input = screen.getByTestId('tag-input');
      await user.type(input, 'TestTag{Enter}');

      // Set loading state
      rerender(<BulkAddTagsDialog {...defaultProps} isUpdating={true} />);

      expect(screen.getByTestId('bulk-tags-confirm')).toBeDisabled();
    });

    it('shows loading text when isUpdating is true', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<BulkAddTagsDialog {...defaultProps} />);

      // Add a tag
      const input = screen.getByTestId('tag-input');
      await user.type(input, 'TestTag{Enter}');

      // Set loading state
      rerender(<BulkAddTagsDialog {...defaultProps} isUpdating={true} />);

      expect(screen.getByTestId('bulk-tags-confirm')).toHaveTextContent(
        'Updating...'
      );
    });

    it('disables tag input when isUpdating is true', () => {
      render(<BulkAddTagsDialog {...defaultProps} isUpdating={true} />);
      expect(screen.getByTestId('tag-input')).toBeDisabled();
    });
  });

  describe('State Reset', () => {
    it('resets state when dialog reopens', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<BulkAddTagsDialog {...defaultProps} />);

      // Add a tag
      const input = screen.getByTestId('tag-input');
      await user.type(input, 'TestTag{Enter}');
      expect(screen.getByTestId('selected-tags')).toHaveTextContent('TestTag');

      // Close dialog
      rerender(<BulkAddTagsDialog {...defaultProps} open={false} />);

      // Reopen dialog
      rerender(<BulkAddTagsDialog {...defaultProps} open={true} />);

      // Should have no selected tags
      expect(screen.queryByTestId('selected-tags')).not.toBeInTheDocument();
    });
  });
});
