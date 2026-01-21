/**
 * Tests for ContactDetail Tag Components
 * Feature: 006-contact-details-page
 *
 * Covers:
 * - TagBadge component
 * - TagsDisplay component
 * - AddTagPopover component
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagBadge } from '../../../../src/renderer/src/components/ContactDetail/components/TagBadge';
import { TagsDisplay } from '../../../../src/renderer/src/components/ContactDetail/components/TagsDisplay';
import { AddTagPopover } from '../../../../src/renderer/src/components/ContactDetail/components/AddTagPopover';

// Mock useContactTags hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useContactTags: vi.fn(() => ({
    availableTags: ['VIP', 'Lead', 'Customer', 'Partner'],
    isLoadingTags: false,
    addTags: vi.fn().mockResolvedValue(undefined),
    removeTags: vi.fn().mockResolvedValue(undefined),
    isUpdating: false,
  })),
}));

// Import the mock for manipulation in tests
import { useContactTags } from '../../../../src/renderer/src/hooks';

const mockT = (key: string) => {
  const translations: Record<string, string> = {
    'tags.addTag': 'Add Tag',
    'tags.searchOrCreate': 'Search or create tag...',
    'tags.alreadyAdded': 'Tag already added',
    'tags.noTagsAvailable': 'No tags available',
    'tags.createTag': 'Create',
    'tags.removeTag': 'Remove tag',
    'contacts.tags': 'Tags',
    'common.loading': 'Loading...',
  };
  return translations[key] || key;
};

describe('TagBadge', () => {
  describe('Rendering', () => {
    it('should render tag text', () => {
      render(<TagBadge tag="VIP" />);
      expect(screen.getByText('VIP')).toBeInTheDocument();
    });

    it('should apply custom className', () => {
      render(<TagBadge tag="VIP" className="custom-class" />);
      const badge = screen.getByText('VIP').closest('[class*="badge"]') || screen.getByText('VIP').parentElement;
      expect(badge?.className).toContain('custom-class');
    });

    it('should apply testId when provided', () => {
      render(<TagBadge tag="VIP" testId="test-tag" />);
      expect(screen.getByTestId('test-tag')).toBeInTheDocument();
    });
  });

  describe('Remove Functionality', () => {
    it('should show remove button when removable is true', () => {
      render(<TagBadge tag="VIP" removable onRemove={vi.fn()} />);
      expect(screen.getByRole('button', { name: /remove/i })).toBeInTheDocument();
    });

    it('should not show remove button when removable is false', () => {
      render(<TagBadge tag="VIP" removable={false} />);
      expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
    });

    it('should call onRemove with tag when remove button is clicked', async () => {
      const user = userEvent.setup();
      const mockOnRemove = vi.fn();

      render(<TagBadge tag="VIP" removable onRemove={mockOnRemove} />);

      await user.click(screen.getByRole('button', { name: /remove/i }));

      expect(mockOnRemove).toHaveBeenCalledWith('VIP');
    });

    it('should show loading state when isRemoving is true', () => {
      render(<TagBadge tag="VIP" removable onRemove={vi.fn()} isRemoving />);

      // Should show loader instead of X icon
      const loader = screen.getByTestId('tag-badge-loading');
      expect(loader).toBeInTheDocument();
    });

    it('should disable remove button when isRemoving is true', () => {
      render(<TagBadge tag="VIP" removable onRemove={vi.fn()} isRemoving />);

      const removeButton = screen.getByRole('button', { name: /remove/i });
      expect(removeButton).toBeDisabled();
    });
  });
});

describe('TagsDisplay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useContactTags).mockReturnValue({
      availableTags: ['VIP', 'Lead', 'Customer', 'Partner'],
      isLoadingTags: false,
      addTags: vi.fn().mockResolvedValue(undefined),
      removeTags: vi.fn().mockResolvedValue(undefined),
      isUpdating: false,
    });
  });

  describe('Rendering', () => {
    it('should render all tags', () => {
      render(
        <TagsDisplay
          contactId="contact-1"
          tags={['VIP', 'Lead']}
          t={mockT}
        />
      );

      expect(screen.getByText('VIP')).toBeInTheDocument();
      expect(screen.getByText('Lead')).toBeInTheDocument();
    });

    it('should render Tags label', () => {
      render(
        <TagsDisplay
          contactId="contact-1"
          tags={['VIP']}
          t={mockT}
        />
      );

      expect(screen.getByText('Tags')).toBeInTheDocument();
    });

    it('should render add tag button when editable', () => {
      render(
        <TagsDisplay
          contactId="contact-1"
          tags={['VIP']}
          editable
          t={mockT}
        />
      );

      expect(screen.getByTestId('add-tag-trigger')).toBeInTheDocument();
    });

    it('should not render add tag button when not editable', () => {
      render(
        <TagsDisplay
          contactId="contact-1"
          tags={['VIP']}
          editable={false}
          t={mockT}
        />
      );

      expect(screen.queryByTestId('add-tag-trigger')).not.toBeInTheDocument();
    });

    it('should return null when no tags and not editable', () => {
      const { container } = render(
        <TagsDisplay
          contactId="contact-1"
          tags={[]}
          editable={false}
          t={mockT}
        />
      );

      expect(container.firstChild).toBeNull();
    });
  });

  describe('Tag Removal', () => {
    it('should call removeTags when tag remove button is clicked', async () => {
      const user = userEvent.setup();
      const mockRemoveTags = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead'],
        isLoadingTags: false,
        addTags: vi.fn(),
        removeTags: mockRemoveTags,
        isUpdating: false,
      });

      render(
        <TagsDisplay
          contactId="contact-1"
          tags={['VIP', 'Lead']}
          editable
          t={mockT}
        />
      );

      const removeButtons = screen.getAllByRole('button', { name: /remove/i });
      await user.click(removeButtons[0]);

      await waitFor(() => {
        expect(mockRemoveTags).toHaveBeenCalledWith('contact-1', ['VIP']);
      });
    });

    it('should call onTagsChange after successful removal', async () => {
      const user = userEvent.setup();
      const mockOnTagsChange = vi.fn();
      const mockRemoveTags = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead'],
        isLoadingTags: false,
        addTags: vi.fn(),
        removeTags: mockRemoveTags,
        isUpdating: false,
      });

      render(
        <TagsDisplay
          contactId="contact-1"
          tags={['VIP', 'Lead']}
          editable
          onTagsChange={mockOnTagsChange}
          t={mockT}
        />
      );

      const removeButtons = screen.getAllByRole('button', { name: /remove/i });
      await user.click(removeButtons[0]);

      await waitFor(() => {
        expect(mockOnTagsChange).toHaveBeenCalledWith(['Lead']);
      });
    });
  });
});

describe('AddTagPopover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useContactTags).mockReturnValue({
      availableTags: ['VIP', 'Lead', 'Customer', 'Partner'],
      isLoadingTags: false,
      addTags: vi.fn().mockResolvedValue(undefined),
      removeTags: vi.fn().mockResolvedValue(undefined),
      isUpdating: false,
    });
  });

  describe('Trigger Button', () => {
    it('should render add tag trigger button', () => {
      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      expect(screen.getByTestId('add-tag-trigger')).toBeInTheDocument();
      expect(screen.getByText('Add Tag')).toBeInTheDocument();
    });
  });

  describe('Popover Content', () => {
    it('should open popover when trigger is clicked', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });
    });

    it('should show available tags in popover', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-option-VIP')).toBeInTheDocument();
        expect(screen.getByTestId('tag-option-Lead')).toBeInTheDocument();
        expect(screen.getByTestId('tag-option-Customer')).toBeInTheDocument();
        expect(screen.getByTestId('tag-option-Partner')).toBeInTheDocument();
      });
    });

    it('should filter out already added tags', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={['VIP', 'Lead']}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.queryByTestId('tag-option-VIP')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tag-option-Lead')).not.toBeInTheDocument();
        expect(screen.getByTestId('tag-option-Customer')).toBeInTheDocument();
        expect(screen.getByTestId('tag-option-Partner')).toBeInTheDocument();
      });
    });

    it('should show loading state when isLoadingTags is true', async () => {
      const user = userEvent.setup();
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: [],
        isLoadingTags: true,
        addTags: vi.fn(),
        removeTags: vi.fn(),
        isUpdating: false,
      });

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByText('Loading...')).toBeInTheDocument();
      });
    });
  });

  describe('Search and Filter', () => {
    it('should filter tags based on search input', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      await user.type(screen.getByTestId('tag-search-input'), 'VIP');

      await waitFor(() => {
        expect(screen.getByTestId('tag-option-VIP')).toBeInTheDocument();
        expect(screen.queryByTestId('tag-option-Lead')).not.toBeInTheDocument();
        expect(screen.queryByTestId('tag-option-Customer')).not.toBeInTheDocument();
      });
    });

    it('should show "Tag already added" when searching for existing tag', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={['VIP']}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      await user.type(screen.getByTestId('tag-search-input'), 'VIP');

      await waitFor(() => {
        expect(screen.getByText('Tag already added')).toBeInTheDocument();
      });
    });

    it('should clear search when X button is clicked', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      const searchInput = screen.getByTestId('tag-search-input');
      await user.type(searchInput, 'VIP');

      // Find and click clear button
      const clearButton = screen.getByRole('button', { name: '' }); // X button has no accessible name
      await user.click(clearButton);

      expect(searchInput).toHaveValue('');
    });
  });

  describe('Adding Tags', () => {
    it('should call addTags when existing tag is selected', async () => {
      const user = userEvent.setup();
      const mockAddTags = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead', 'Customer', 'Partner'],
        isLoadingTags: false,
        addTags: mockAddTags,
        removeTags: vi.fn(),
        isUpdating: false,
      });

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-option-VIP')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('tag-option-VIP'));

      await waitFor(() => {
        expect(mockAddTags).toHaveBeenCalledWith('contact-1', ['VIP']);
      });
    });

    it('should call onTagsUpdated after successful tag addition', async () => {
      const user = userEvent.setup();
      const mockOnTagsUpdated = vi.fn();
      const mockAddTags = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead', 'Customer', 'Partner'],
        isLoadingTags: false,
        addTags: mockAddTags,
        removeTags: vi.fn(),
        isUpdating: false,
      });

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={['Lead']}
          onTagsUpdated={mockOnTagsUpdated}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-option-VIP')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('tag-option-VIP'));

      await waitFor(() => {
        expect(mockOnTagsUpdated).toHaveBeenCalledWith(['Lead', 'VIP']);
      });
    });
  });

  describe('Creating New Tags', () => {
    it('should show create option when search value is new', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      await user.type(screen.getByTestId('tag-search-input'), 'NewTag');

      await waitFor(() => {
        expect(screen.getByTestId('create-new-tag')).toBeInTheDocument();
        expect(screen.getByText(/"NewTag"/)).toBeInTheDocument();
      });
    });

    it('should create new tag when create button is clicked', async () => {
      const user = userEvent.setup();
      const mockAddTags = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead'],
        isLoadingTags: false,
        addTags: mockAddTags,
        removeTags: vi.fn(),
        isUpdating: false,
      });

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      await user.type(screen.getByTestId('tag-search-input'), 'NewTag');

      await waitFor(() => {
        expect(screen.getByTestId('create-new-tag')).toBeInTheDocument();
      });

      await user.click(screen.getByTestId('create-new-tag'));

      await waitFor(() => {
        expect(mockAddTags).toHaveBeenCalledWith('contact-1', ['NewTag']);
      });
    });

    it('should create new tag when Enter is pressed', async () => {
      const user = userEvent.setup();
      const mockAddTags = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead'],
        isLoadingTags: false,
        addTags: mockAddTags,
        removeTags: vi.fn(),
        isUpdating: false,
      });

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      const searchInput = screen.getByTestId('tag-search-input');
      await user.type(searchInput, 'NewTag{Enter}');

      await waitFor(() => {
        expect(mockAddTags).toHaveBeenCalledWith('contact-1', ['NewTag']);
      });
    });

    it('should not show create option when tag already exists', async () => {
      const user = userEvent.setup();

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        expect(screen.getByTestId('tag-search-input')).toBeInTheDocument();
      });

      await user.type(screen.getByTestId('tag-search-input'), 'VIP');

      await waitFor(() => {
        expect(screen.queryByTestId('create-new-tag')).not.toBeInTheDocument();
      });
    });
  });

  describe('Updating State', () => {
    it('should disable tag buttons when isUpdating is true', async () => {
      const user = userEvent.setup();
      vi.mocked(useContactTags).mockReturnValue({
        availableTags: ['VIP', 'Lead'],
        isLoadingTags: false,
        addTags: vi.fn(),
        removeTags: vi.fn(),
        isUpdating: true,
      });

      render(
        <AddTagPopover
          contactId="contact-1"
          currentTags={[]}
          t={mockT}
        />
      );

      await user.click(screen.getByTestId('add-tag-trigger'));

      await waitFor(() => {
        const tagButton = screen.getByTestId('tag-option-VIP');
        expect(tagButton).toBeDisabled();
      });
    });
  });
});
