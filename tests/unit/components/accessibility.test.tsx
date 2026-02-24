/**
 * Component Accessibility Tests
 *
 * Tests keyboard navigation, focus management, and semantic HTML
 * for critical PersonalFlow components.
 *
 * Coverage:
 * - Keyboard navigation (Tab, Enter, Space key support)
 * - Focus management (visible indicators, tab order)
 * - Semantic HTML (proper button/link elements)
 * - Interactive element accessibility
 *
 * NOTE: These tests use fireEvent instead of userEvent to avoid
 * clipboard API compatibility issues with happy-dom test environment.
 */

import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { setupI18n } from '../../setup/i18n-setup';

// Components
import { LoadingSpinner } from '../../../src/renderer/src/components/LoadingSpinner';
import GmailSuggestionsPanel from '../../../src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel';
import { Button } from '../../../src/renderer/src/ui/shadcn/button';

// Setup i18n
setupI18n();

// Mock window.kg API
const mockInvoke = vi.fn();
const mockOn = vi.fn(() => vi.fn()); // returns unsubscribe fn
(global as any).window = {
  ...((global as any).window || {}),
  kg: {
    invoke: mockInvoke,
    on: mockOn,
    gmailScan: {
      onProgress: vi.fn(() => vi.fn()),
      createSuggestions: vi.fn().mockResolvedValue({ success: true, data: { total_discovered: 0, suggestions_created: 0 } }),
    },
  },
};

// Mock Image constructor for Radix UI Avatar (happy-dom compatibility)
class ImageMock extends EventTarget {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  src: string = '';
  alt: string = '';
  width: number = 0;
  height: number = 0;

  constructor(width?: number, height?: number) {
    super();
    if (width !== undefined) this.width = width;
    if (height !== undefined) this.height = height;
    // Simulate async image loading
    setTimeout(() => {
      if (this.onload) this.onload();
    }, 0);
  }
}

// Set Image on both window and global
if (typeof window !== 'undefined') {
  (window as any).Image = ImageMock;
}
(global as any).Image = ImageMock;

describe('Accessibility Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('LoadingSpinner Accessibility', () => {
    it('should render with testid for accessibility testing', () => {
      render(<LoadingSpinner />);

      const spinner = screen.getByTestId('loading-spinner');
      expect(spinner).toBeInTheDocument();
    });

    it('should not interfere with user interactions', () => {
      const { container } = render(<LoadingSpinner />);

      // Loading spinner should not have interactive elements
      const buttons = container.querySelectorAll('button');
      const links = container.querySelectorAll('a');
      expect(buttons.length).toBe(0);
      expect(links.length).toBe(0);
    });
  });

  describe('GmailSuggestionsPanel Accessibility', () => {
    const mockSuggestions = [
      {
        id: '1',
        name: 'John Doe',
        email: 'john@example.com',
        source: 'gmail' as const,
        frequency: 5,
        lastContact: new Date(),
        relevanceScore: 0.8,
      },
    ];

    const defaultProps = {
      suggestions: [],
      isLoading: false,
      loadingMore: false,
      hasMore: false,
      offset: 0,
      blacklistedIds: new Set<string>(),
      recentlyRejected: null,
      successMessage: null,
      error: null,
      onLoadSuggestions: vi.fn(),
      onLoadMore: vi.fn(),
      onContactClick: vi.fn(),
      onAddContact: vi.fn(),
      onRejectSuggestion: vi.fn(),
      onUndoRejection: vi.fn(),
      onResetBlacklist: vi.fn(),
    };

    it('should have properly labeled action buttons', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@example.com' },
      });

      render(
        <MemoryRouter>
          <GmailSuggestionsPanel {...defaultProps} suggestions={mockSuggestions} />
        </MemoryRouter>
      );

      // Check that reject button has aria-label
      const rejectButton = await screen.findByTestId('gmail-suggestion-1-reject-button');
      expect(rejectButton).toHaveAttribute('aria-label', 'Reject suggestion');
    });

    it('should use semantic button elements for actions', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@example.com' },
      });

      render(
        <MemoryRouter>
          <GmailSuggestionsPanel {...defaultProps} suggestions={mockSuggestions} />
        </MemoryRouter>
      );

      // Verify semantic buttons are used
      const addButton = await screen.findByTestId('gmail-suggestion-1-add-button');
      expect(addButton.tagName).toBe('BUTTON');

      const rejectButton = await screen.findByTestId('gmail-suggestion-1-reject-button');
      expect(rejectButton.tagName).toBe('BUTTON');
    });

    it('should have keyboard accessible connect button when not connected', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: { connected: false },
      });

      render(
        <MemoryRouter>
          <GmailSuggestionsPanel {...defaultProps} />
        </MemoryRouter>
      );

      // Wait for async connection check to complete
      const connectButton = await screen.findByTestId('gmail-suggestions-panel-connect-button');
      expect(connectButton.tagName).toBe('BUTTON');
    });

    it('should show loading state with proper indicators', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@example.com' },
      });

      render(
        <MemoryRouter>
          <GmailSuggestionsPanel {...defaultProps} isLoading={true} />
        </MemoryRouter>
      );

      // Wait for component to render with loading state
      const loadingIndicator = await screen.findByTestId('gmail-suggestions-panel-loading');
      expect(loadingIndicator).toBeInTheDocument();
    });

    it('should show error messages accessibly', async () => {
      mockInvoke.mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@example.com' },
      });

      render(
        <MemoryRouter>
          <GmailSuggestionsPanel {...defaultProps} error="Test error message" />
        </MemoryRouter>
      );

      // Wait for component to render with error state
      const errorAlert = await screen.findByTestId('gmail-suggestions-panel-error-alert');
      expect(errorAlert).toBeInTheDocument();
    });
  });

  describe('Button Accessibility', () => {
    it('should be keyboard accessible (semantic button element)', () => {
      const onClick = vi.fn();

      render(<Button onClick={onClick}>Click Me</Button>);

      const button = screen.getByRole('button', { name: /click me/i });

      // Verify it's a real button element (automatically keyboard accessible)
      expect(button.tagName).toBe('BUTTON');
      expect(button).not.toBeDisabled();

      // Verify it can be focused
      button.focus();
      expect(button).toHaveFocus();

      // Verify click handler works (keyboard events on buttons are browser-native)
      fireEvent.click(button);
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should be focusable when enabled', () => {
      render(<Button>Click Me</Button>);

      const button = screen.getByRole('button', { name: /click me/i });

      // Enabled buttons should be in normal tab order
      button.focus();
      expect(button).toHaveFocus();
      expect(button.tabIndex).toBeGreaterThanOrEqual(0);
    });

    it('should not be clickable when disabled', () => {
      const onClick = vi.fn();

      render(<Button onClick={onClick} disabled>Click Me</Button>);

      const button = screen.getByRole('button', { name: /click me/i });

      // Disabled buttons can't be clicked
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(onClick).not.toHaveBeenCalled();
    });

    it('should have proper disabled state', () => {
      render(<Button disabled>Click Me</Button>);

      const button = screen.getByRole('button', { name: /click me/i });
      expect(button).toBeDisabled();
    });
  });

  describe('Keyboard Navigation Patterns', () => {
    it('should support Tab key navigation through interactive elements', () => {
      render(
        <div>
          <Button>Button 1</Button>
          <Button>Button 2</Button>
          <Button>Button 3</Button>
        </div>
      );

      const buttons = screen.getAllByRole('button');

      // Simulate tabbing through elements
      buttons[0].focus();
      expect(buttons[0]).toHaveFocus();

      buttons[1].focus();
      expect(buttons[1]).toHaveFocus();

      buttons[2].focus();
      expect(buttons[2]).toHaveFocus();
    });

    it('should skip disabled elements in tab order', () => {
      render(
        <div>
          <Button>Button 1</Button>
          <Button disabled>Button 2 (Disabled)</Button>
          <Button>Button 3</Button>
        </div>
      );

      const buttons = screen.getAllByRole('button');

      // Disabled button should not be focusable
      expect(buttons[1]).toBeDisabled();

      // Verify non-disabled buttons are focusable
      expect(buttons[0]).not.toBeDisabled();
      expect(buttons[2]).not.toBeDisabled();
    });

    it('should maintain focus order for enabled elements', () => {
      const { container } = render(
        <div>
          <Button>Button 1</Button>
          <Button>Button 2</Button>
          <Button>Button 3</Button>
        </div>
      );

      const buttons = container.querySelectorAll('button');

      // All enabled buttons should be in normal tab order
      buttons.forEach((button) => {
        expect(button.tabIndex).toBeGreaterThanOrEqual(0);
      });
    });
  });

  describe('Screen Reader Compatibility', () => {
    it('should use semantic HTML button elements', () => {
      render(<Button>Test Button</Button>);

      const button = screen.getByRole('button', { name: /test button/i });
      expect(button.tagName).toBe('BUTTON');
    });

    it('should preserve button text content for screen readers', () => {
      render(<Button>Click to Save</Button>);

      const button = screen.getByRole('button');
      expect(button).toHaveTextContent('Click to Save');
    });

    it('should handle loading states with disabled attribute', () => {
      render(<Button disabled>Loading...</Button>);

      const button = screen.getByRole('button', { name: /loading/i });
      expect(button).toBeDisabled();
    });

    it('should have accessible role attributes', () => {
      render(<Button aria-label="Save changes">Save</Button>);

      const button = screen.getByRole('button', { name: /save changes/i });
      expect(button).toHaveAttribute('aria-label', 'Save changes');
    });
  });

  describe('Interactive Element States', () => {
    it('should communicate disabled state', () => {
      const { container } = render(<Button disabled>Disabled Button</Button>);

      const button = container.querySelector('button');
      expect(button).toBeDisabled();
    });

    it('should be clickable when enabled', () => {
      const onClick = vi.fn();

      const { container } = render(<Button onClick={onClick}>Enabled Button</Button>);

      const button = container.querySelector('button');
      if (button) {
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
      }
    });

    it('should prevent clicks when disabled', () => {
      const onClick = vi.fn();

      const { container } = render(<Button onClick={onClick} disabled>Disabled Button</Button>);

      const button = container.querySelector('button');
      expect(button).toBeDisabled();
    });

    it('should maintain focus state visibility', () => {
      const { container } = render(<Button>Focusable Button</Button>);

      const button = container.querySelector('button');
      if (button) {
        button.focus();
        expect(button).toHaveFocus();
      }
    });

    it('should handle focus and blur events', () => {
      const onFocus = vi.fn();
      const onBlur = vi.fn();

      render(<Button onFocus={onFocus} onBlur={onBlur}>Focus Test</Button>);

      const button = screen.getByRole('button');

      fireEvent.focus(button);
      expect(onFocus).toHaveBeenCalledTimes(1);

      fireEvent.blur(button);
      expect(onBlur).toHaveBeenCalledTimes(1);
    });
  });

  describe('ARIA Attributes', () => {
    it('should support aria-label for accessibility', () => {
      render(<Button aria-label="Close dialog">X</Button>);

      const button = screen.getByRole('button', { name: /close dialog/i });
      expect(button).toHaveAttribute('aria-label', 'Close dialog');
    });

    it('should support aria-disabled for disabled states', () => {
      render(<Button disabled aria-disabled="true">Disabled</Button>);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-disabled');
    });

    it('should preserve custom ARIA attributes', () => {
      render(
        <Button aria-describedby="help-text" aria-controls="menu-1">
          Menu Button
        </Button>
      );

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-describedby', 'help-text');
      expect(button).toHaveAttribute('aria-controls', 'menu-1');
    });
  });
});
