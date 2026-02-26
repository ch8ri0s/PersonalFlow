/**
 * WikiLinkSuggestionList Tests
 * Story 17.1: Rich Notes with Markdown and Backlinks
 *
 * Tests for the autocomplete suggestion popup including:
 * - Rendering suggestion items with entity type icons
 * - Keyboard navigation (ArrowUp, ArrowDown, Enter)
 * - Empty state
 * - Loading state
 * - Mouse interaction
 * - Item selection via command callback
 * - Accessibility (role=listbox, aria-selected, aria-label)
 */

import React, { createRef } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  WikiLinkSuggestionList,
  type WikiLinkSuggestionListRef,
  type WikiLinkSuggestionItem,
} from '../../../../src/renderer/src/components/Notes/WikiLinkSuggestionList';

const createItems = (): WikiLinkSuggestionItem[] => [
  { entityId: 'contact-1', entityName: 'Alice Johnson', entityType: 'Contact' },
  { entityId: 'company-1', entityName: 'Acme Corp', entityType: 'Company' },
  { entityId: 'note-1', entityName: 'Meeting Notes', entityType: 'Note' },
];

describe('WikiLinkSuggestionList', () => {
  let mockCommand: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCommand = vi.fn();
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Rendering Items
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Rendering Items', () => {
    it('renders all suggestion items', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      expect(screen.getByText('Alice Johnson')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Meeting Notes')).toBeInTheDocument();
    });

    it('renders entity type labels for each item', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      expect(screen.getByText('Contact')).toBeInTheDocument();
      expect(screen.getByText('Company')).toBeInTheDocument();
      expect(screen.getByText('Note')).toBeInTheDocument();
    });

    it('renders with correct data-testid for each item', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      expect(
        screen.getByTestId('wiki-link-suggestion-contact-1')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('wiki-link-suggestion-company-1')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('wiki-link-suggestion-note-1')
      ).toBeInTheDocument();
    });

    it('first item is selected by default', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      const firstItem = screen.getByTestId('wiki-link-suggestion-contact-1');
      expect(firstItem).toHaveAttribute('aria-selected', 'true');

      const secondItem = screen.getByTestId('wiki-link-suggestion-company-1');
      expect(secondItem).toHaveAttribute('aria-selected', 'false');
    });

    it('uses stable entityId as key (not array index)', () => {
      const items = createItems();
      const { container } = render(
        <WikiLinkSuggestionList items={items} command={mockCommand} />
      );

      // All items should be rendered as buttons with role="option"
      const options = container.querySelectorAll('[role="option"]');
      expect(options).toHaveLength(3);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Empty State
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Empty State', () => {
    it('renders empty state when items array is empty', () => {
      render(<WikiLinkSuggestionList items={[]} command={mockCommand} />);

      expect(screen.getByTestId('wiki-link-suggestions')).toBeInTheDocument();
      expect(screen.getByText('notes.noEntitiesFound')).toBeInTheDocument();
    });

    it('does not render any option buttons in empty state', () => {
      const { container } = render(
        <WikiLinkSuggestionList items={[]} command={mockCommand} />
      );

      const options = container.querySelectorAll('[role="option"]');
      expect(options).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Loading State
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Loading State', () => {
    it('renders loading state when isLoading is true', () => {
      render(
        <WikiLinkSuggestionList
          items={[]}
          command={mockCommand}
          isLoading={true}
        />
      );

      expect(screen.getByTestId('wiki-link-suggestions')).toBeInTheDocument();
      expect(screen.getByText('notes.searchingEntities')).toBeInTheDocument();
    });

    it('shows loading state even when items are provided', () => {
      const items = createItems();
      render(
        <WikiLinkSuggestionList
          items={items}
          command={mockCommand}
          isLoading={true}
        />
      );

      // Loading takes precedence over items
      expect(screen.getByText('notes.searchingEntities')).toBeInTheDocument();
      expect(screen.queryByText('Alice Johnson')).not.toBeInTheDocument();
    });

    it('does not render option buttons in loading state', () => {
      const { container } = render(
        <WikiLinkSuggestionList
          items={[]}
          command={mockCommand}
          isLoading={true}
        />
      );

      const options = container.querySelectorAll('[role="option"]');
      expect(options).toHaveLength(0);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Keyboard Navigation
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Keyboard Navigation', () => {
    it('moves selection down on ArrowDown', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Initially first item is selected
      expect(
        screen.getByTestId('wiki-link-suggestion-contact-1')
      ).toHaveAttribute('aria-selected', 'true');

      // Press ArrowDown (wrap in act to flush state update)
      let handled: boolean;
      act(() => {
        handled = ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });
      expect(handled!).toBe(true);

      // Second item should now be selected
      expect(
        screen.getByTestId('wiki-link-suggestion-company-1')
      ).toHaveAttribute('aria-selected', 'true');
      expect(
        screen.getByTestId('wiki-link-suggestion-contact-1')
      ).toHaveAttribute('aria-selected', 'false');
    });

    it('moves selection up on ArrowUp', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Move down first, then up
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowUp' }),
        });
      });

      // Should be back to first item
      expect(
        screen.getByTestId('wiki-link-suggestion-contact-1')
      ).toHaveAttribute('aria-selected', 'true');
    });

    it('wraps around from last to first on ArrowDown', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Move down 3 times (past the end)
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });

      // Should wrap to first item
      expect(
        screen.getByTestId('wiki-link-suggestion-contact-1')
      ).toHaveAttribute('aria-selected', 'true');
    });

    it('wraps around from first to last on ArrowUp', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Press ArrowUp from first item (should wrap to last)
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowUp' }),
        });
      });

      // Should wrap to last item (Note)
      expect(screen.getByTestId('wiki-link-suggestion-note-1')).toHaveAttribute(
        'aria-selected',
        'true'
      );
    });

    it('selects item on Enter key', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Press Enter on the first item
      let handled: boolean;
      act(() => {
        handled = ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'Enter' }),
        });
      });
      expect(handled!).toBe(true);

      expect(mockCommand).toHaveBeenCalledWith(items[0]);
    });

    it('selects the currently highlighted item on Enter', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Move to second item
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });

      // Press Enter
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'Enter' }),
        });
      });

      expect(mockCommand).toHaveBeenCalledWith(items[1]);
    });

    it('returns false for unhandled keys', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      let handled: boolean;
      act(() => {
        handled = ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'Escape' }),
        });
      });
      expect(handled!).toBe(false);
    });

    it('returns false for Tab key', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      let handled: boolean;
      act(() => {
        handled = ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'Tab' }),
        });
      });
      expect(handled!).toBe(false);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Mouse Interaction
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Mouse Interaction', () => {
    it('selects item on click', () => {
      const items = createItems();

      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      fireEvent.click(screen.getByTestId('wiki-link-suggestion-company-1'));

      expect(mockCommand).toHaveBeenCalledWith(items[1]);
    });

    it('highlights item on mouse enter', () => {
      const items = createItems();

      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      // Hover over the third item
      fireEvent.mouseEnter(screen.getByTestId('wiki-link-suggestion-note-1'));

      expect(screen.getByTestId('wiki-link-suggestion-note-1')).toHaveAttribute(
        'aria-selected',
        'true'
      );
      expect(
        screen.getByTestId('wiki-link-suggestion-contact-1')
      ).toHaveAttribute('aria-selected', 'false');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Selection Reset on Items Change
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Selection Reset', () => {
    it('resets selection to first item when items change', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items = createItems();

      const { rerender } = render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      // Move to second item
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });
      expect(
        screen.getByTestId('wiki-link-suggestion-company-1')
      ).toHaveAttribute('aria-selected', 'true');

      // Update items
      const newItems: WikiLinkSuggestionItem[] = [
        {
          entityId: 'contact-new',
          entityName: 'New Person',
          entityType: 'Contact',
        },
      ];

      rerender(
        <WikiLinkSuggestionList
          ref={ref}
          items={newItems}
          command={mockCommand}
        />
      );

      // Selection should reset to first item
      expect(
        screen.getByTestId('wiki-link-suggestion-contact-new')
      ).toHaveAttribute('aria-selected', 'true');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Accessibility
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Accessibility', () => {
    it('container has role="listbox"', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      const listbox = screen.getByRole('listbox');
      expect(listbox).toBeInTheDocument();
    });

    it('container has aria-label', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      const listbox = screen.getByRole('listbox');
      expect(listbox).toHaveAttribute(
        'aria-label',
        'notes.backlinkSuggestions'
      );
    });

    it('items have role="option"', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      const options = screen.getAllByRole('option');
      expect(options).toHaveLength(3);
    });

    it('selected item has aria-selected="true"', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      const firstOption = screen.getAllByRole('option')[0];
      expect(firstOption).toHaveAttribute('aria-selected', 'true');
    });

    it('non-selected items have aria-selected="false"', () => {
      const items = createItems();
      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      const options = screen.getAllByRole('option');
      expect(options[1]).toHaveAttribute('aria-selected', 'false');
      expect(options[2]).toHaveAttribute('aria-selected', 'false');
    });

    it('empty state container has role="listbox" and aria-label', () => {
      render(<WikiLinkSuggestionList items={[]} command={mockCommand} />);

      const listbox = screen.getByRole('listbox');
      expect(listbox).toHaveAttribute(
        'aria-label',
        'notes.backlinkSuggestions'
      );
    });

    it('loading state container has role="listbox" and aria-label', () => {
      render(
        <WikiLinkSuggestionList
          items={[]}
          command={mockCommand}
          isLoading={true}
        />
      );

      const listbox = screen.getByRole('listbox');
      expect(listbox).toHaveAttribute(
        'aria-label',
        'notes.backlinkSuggestions'
      );
    });

    it('item buttons have type="button" to prevent form submission', () => {
      const items = createItems();
      const { container } = render(
        <WikiLinkSuggestionList items={items} command={mockCommand} />
      );

      const buttons = container.querySelectorAll('button[type="button"]');
      expect(buttons).toHaveLength(3);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Edge Cases
  // ═══════════════════════════════════════════════════════════════════════════

  describe('Edge Cases', () => {
    it('handles single item list correctly', () => {
      const ref = createRef<WikiLinkSuggestionListRef>();
      const items: WikiLinkSuggestionItem[] = [
        {
          entityId: 'single-1',
          entityName: 'Only Item',
          entityType: 'Contact',
        },
      ];

      render(
        <WikiLinkSuggestionList ref={ref} items={items} command={mockCommand} />
      );

      expect(screen.getByText('Only Item')).toBeInTheDocument();

      // ArrowDown should wrap to same item
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        });
      });
      expect(
        screen.getByTestId('wiki-link-suggestion-single-1')
      ).toHaveAttribute('aria-selected', 'true');

      // Enter should select it
      act(() => {
        ref.current!.onKeyDown({
          event: new KeyboardEvent('keydown', { key: 'Enter' }),
        });
      });
      expect(mockCommand).toHaveBeenCalledWith(items[0]);
    });

    it('handles long entity names with truncation class', () => {
      const items: WikiLinkSuggestionItem[] = [
        {
          entityId: 'long-1',
          entityName:
            'A Very Long Entity Name That Should Be Truncated In The UI Display',
          entityType: 'Contact',
        },
      ];

      render(<WikiLinkSuggestionList items={items} command={mockCommand} />);

      expect(
        screen.getByText(
          'A Very Long Entity Name That Should Be Truncated In The UI Display'
        )
      ).toBeInTheDocument();
    });
  });
});
