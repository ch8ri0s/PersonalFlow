/**
 * Navigation Badge Tests
 *
 * Tests that the sidebar shows a badge count for pending duplicates.
 * Verifies:
 * - Badge appears when duplicates exist
 * - Badge hidden when count is 0
 * - Badge shows 99+ for large counts
 * - Badge has proper accessibility attributes
 *
 * @vitest-environment happy-dom
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import {
  ExpandedNavItem,
  CollapsedNavItem,
} from '../../../../src/renderer/src/components/sidebar/components';
import type { NavItem } from '../../../../src/renderer/src/components/sidebar/components';

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const createNavItem = (badge?: number): NavItem => ({
  path: '/duplicates',
  label: 'Duplicates',
  icon: <span data-testid="icon">icon</span>,
  badge,
});

describe('Navigation Badge', () => {
  const mockTNavigation = vi.fn((key: string, options?: { count: number }) => {
    if (key === 'badge.pending') return `${options?.count} pending`;
    if (key === 'badge.pendingDuplicates')
      return `${options?.count} pending duplicates`;
    return key;
  });

  describe('ExpandedNavItem', () => {
    const renderExpanded = (badge?: number) =>
      render(
        <MemoryRouter>
          <ExpandedNavItem
            item={createNavItem(badge)}
            activeNavRoute="/dashboard"
            fallbackPrefix="test"
            tNavigation={mockTNavigation}
          />
        </MemoryRouter>
      );

    it('should show badge when count > 0', () => {
      renderExpanded(5);
      const badge = screen.getByTestId('test-nav-badge-duplicates');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent('5');
    });

    it('should not show badge when count is 0', () => {
      renderExpanded(0);
      expect(
        screen.queryByTestId('test-nav-badge-duplicates')
      ).not.toBeInTheDocument();
    });

    it('should not show badge when count is undefined', () => {
      renderExpanded(undefined);
      expect(
        screen.queryByTestId('test-nav-badge-duplicates')
      ).not.toBeInTheDocument();
    });

    it('should show 99+ for counts over 99', () => {
      renderExpanded(150);
      const badge = screen.getByTestId('test-nav-badge-duplicates');
      expect(badge).toHaveTextContent('99+');
    });

    it('should have aria-label for accessibility', () => {
      renderExpanded(5);
      const badge = screen.getByTestId('test-nav-badge-duplicates');
      expect(badge).toHaveAttribute('aria-label', '5 pending');
    });
  });

  describe('CollapsedNavItem', () => {
    const renderCollapsed = (badge?: number) =>
      render(
        <MemoryRouter>
          <CollapsedNavItem
            item={createNavItem(badge)}
            activeNavRoute="/dashboard"
            fallbackPrefix="test"
            tNavigation={mockTNavigation}
          />
        </MemoryRouter>
      );

    it('should show badge when count > 0', () => {
      renderCollapsed(3);
      const badge = screen.getByTestId('test-nav-badge-duplicates');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveTextContent('3');
    });

    it('should not show badge when count is 0', () => {
      renderCollapsed(0);
      expect(
        screen.queryByTestId('test-nav-badge-duplicates')
      ).not.toBeInTheDocument();
    });

    it('should show 99+ for counts over 99', () => {
      renderCollapsed(200);
      const badge = screen.getByTestId('test-nav-badge-duplicates');
      expect(badge).toHaveTextContent('99+');
    });

    it('should have aria-label for accessibility', () => {
      renderCollapsed(10);
      const badge = screen.getByTestId('test-nav-badge-duplicates');
      expect(badge).toHaveAttribute('aria-label', '10 pending');
    });
  });
});
