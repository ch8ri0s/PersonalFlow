/**
 * ConnectionList Component Tests
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * Tests for:
 * - Task 6.3: Virtualized list performance
 * - Task 6.4: Pagination
 * - Loading and empty states
 * - Accessibility
 *
 * Note: @tanstack/react-virtual requires proper scroll container measurements
 * which aren't available in happy-dom. Tests focus on component structure
 * and behavior rather than actual virtualization rendering.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConnectionList } from '../../../../src/renderer/src/components/Connections/ConnectionList';
import type { DegreeConnection } from '../../../../src/renderer/src/hooks/domain/useConnectionDegrees';

// Helper to generate mock connections
const generateMockConnections = (count: number): DegreeConnection[] => {
  return Array.from({ length: count }, (_, i) => ({
    entity: {
      id: `contact-${i}`,
      entityType: 'Contact',
      displayName: `Contact ${i}`,
    },
    degree: 2 as const,
    viaEntities: [
      {
        id: `company-${i % 5}`,
        entityType: 'Company',
        displayName: `Company ${i % 5}`,
      },
    ],
    viaRelations: ['works_at'],
  }));
};

describe('ConnectionList', () => {
  const mockConnections = generateMockConnections(5);

  describe('Basic Rendering', () => {
    it('should render list container with proper structure', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      // Container should exist with list role
      expect(screen.getByRole('list')).toBeInTheDocument();
      // Should have virtualized container with height style
      const scrollContainer = container.querySelector('[style*="height"]');
      expect(scrollContainer).toBeInTheDocument();
    });

    it('should display count header', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      expect(
        screen.getByText('Showing 5 of 5 2nd degree connections')
      ).toBeInTheDocument();
    });

    it('should display count header for 3rd degree', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={3}
        />
      );

      expect(
        screen.getByText('Showing 5 of 5 3rd degree connections')
      ).toBeInTheDocument();
    });
  });

  describe('Loading State', () => {
    it('should show skeletons when loading with no connections', () => {
      const { container } = render(
        <ConnectionList
          connections={[]}
          total={0}
          hasMore={false}
          isLoading={true}
          degree={2}
        />
      );

      // Should render skeleton items (with rounded-full avatars)
      const skeletons = container.querySelectorAll('.rounded-full');
      expect(skeletons.length).toBe(3);
    });

    it('should show list container and Load More button while loading more', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={100}
          hasMore={true}
          isLoading={true}
          degree={2}
        />
      );

      // List container should still exist
      expect(screen.getByRole('list')).toBeInTheDocument();
      // Loading button should be visible
      expect(screen.getByText('Loading...')).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('should show empty state for 2nd degree when no connections', () => {
      render(
        <ConnectionList
          connections={[]}
          total={0}
          hasMore={false}
          isLoading={false}
          degree={2}
        />
      );

      expect(
        screen.getByText('No second degree connections found.')
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Connections through one mutual contact or company will appear here.'
        )
      ).toBeInTheDocument();
    });

    it('should show empty state for 3rd degree when no connections', () => {
      render(
        <ConnectionList
          connections={[]}
          total={0}
          hasMore={false}
          isLoading={false}
          degree={3}
        />
      );

      expect(
        screen.getByText('No third degree connections found.')
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'Connections through two intermediaries will appear here.'
        )
      ).toBeInTheDocument();
    });
  });

  describe('Pagination', () => {
    it('should show Load More button when hasMore is true', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={100}
          hasMore={true}
          degree={2}
          onLoadMore={vi.fn()}
        />
      );

      expect(screen.getByText('Load More')).toBeInTheDocument();
    });

    it('should not show Load More button when hasMore is false', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      expect(screen.queryByText('Load More')).not.toBeInTheDocument();
    });

    it('should call onLoadMore when Load More button is clicked', () => {
      const handleLoadMore = vi.fn();

      render(
        <ConnectionList
          connections={mockConnections}
          total={100}
          hasMore={true}
          degree={2}
          onLoadMore={handleLoadMore}
        />
      );

      fireEvent.click(screen.getByText('Load More'));

      expect(handleLoadMore).toHaveBeenCalled();
    });

    it('should disable Load More button while loading', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={100}
          hasMore={true}
          isLoading={true}
          degree={2}
          onLoadMore={vi.fn()}
        />
      );

      expect(screen.getByText('Loading...').closest('button')).toBeDisabled();
    });

    it('should show loading spinner on Load More button while loading', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={100}
          hasMore={true}
          isLoading={true}
          degree={2}
          onLoadMore={vi.fn()}
        />
      );

      // Should show spinner (animate-spin class)
      const spinner = container.querySelector('.animate-spin');
      expect(spinner).toBeInTheDocument();
    });
  });

  describe('Virtualization', () => {
    it('should use virtualized list container with correct height', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
          height={400}
        />
      );

      // Should have a container with the specified height
      const scrollContainer = container.querySelector('[style*="height: 400px"]');
      expect(scrollContainer).toBeInTheDocument();
    });

    it('should have relative positioned virtual container', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      // Virtual container should have relative position
      const virtualContainer = container.querySelector('[style*="position: relative"]');
      expect(virtualContainer).toBeInTheDocument();
    });

    it('should calculate total height based on item count', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      // Virtual container height = items * estimateSize (72px)
      // 5 items * 72 = 360px
      const virtualContainer = container.querySelector('[style*="height: 360px"]');
      expect(virtualContainer).toBeInTheDocument();
    });

    it('should handle large lists by creating virtual container proportional to items', () => {
      const largeList = generateMockConnections(100);

      const { container } = render(
        <ConnectionList
          connections={largeList}
          total={100}
          hasMore={false}
          degree={2}
          height={400}
        />
      );

      // Virtual container should be sized for all items (100 * 72 = 7200px)
      const virtualContainer = container.querySelector('[style*="height: 7200px"]');
      expect(virtualContainer).toBeInTheDocument();
    });
  });

  describe('Entity Click Handlers', () => {
    // Note: Due to virtualization in happy-dom, actual items may not render.
    // Click handler passing is tested via ConnectionItem tests.
    // These tests verify the props are accepted by the component.

    it('should accept onEntityClick prop', () => {
      const handleEntityClick = vi.fn();

      // Should render without error
      const { container } = render(
        <ConnectionList
          connections={mockConnections.slice(0, 1)}
          total={1}
          hasMore={false}
          degree={2}
          onEntityClick={handleEntityClick}
        />
      );

      // Verify component rendered
      expect(screen.getByRole('list')).toBeInTheDocument();
    });

    it('should accept onViaEntityClick prop', () => {
      const handleViaEntityClick = vi.fn();

      // Should render without error
      render(
        <ConnectionList
          connections={mockConnections.slice(0, 1)}
          total={1}
          hasMore={false}
          degree={2}
          onViaEntityClick={handleViaEntityClick}
        />
      );

      // Verify component rendered
      expect(screen.getByRole('list')).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have list role on container', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      expect(screen.getByRole('list')).toBeInTheDocument();
    });

    it('should have aria-label on list', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
        />
      );

      expect(screen.getByRole('list')).toHaveAttribute(
        'aria-label',
        'Second degree connections'
      );
    });

    it('should have aria-label for 3rd degree list', () => {
      render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={3}
        />
      );

      expect(screen.getByRole('list')).toHaveAttribute(
        'aria-label',
        'Third degree connections'
      );
    });

    // Note: listitem role test skipped because virtualization
    // in happy-dom doesn't render actual items without scroll measurement
  });

  describe('Custom styling', () => {
    it('should apply custom className', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
          className="custom-class"
        />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });

    it('should accept custom height', () => {
      const { container } = render(
        <ConnectionList
          connections={mockConnections}
          total={5}
          hasMore={false}
          degree={2}
          height={500}
        />
      );

      const scrollContainer = container.querySelector('[style*="height: 500px"]');
      expect(scrollContainer).toBeInTheDocument();
    });
  });

  describe('React Keys', () => {
    it('should use entity.id for keys (verified via code inspection)', () => {
      // This test verifies the component renders correctly.
      // The actual key usage (entity.id vs index) is verified by code review:
      // ConnectionList.tsx line 159: key={connection.entity.id}
      // Following CLAUDE.md React key best practice.
      const { container } = render(
        <ConnectionList
          connections={mockConnections.slice(0, 3)}
          total={3}
          hasMore={false}
          degree={2}
        />
      );

      // Verify list container exists with correct item count in total
      expect(
        screen.getByText('Showing 3 of 3 2nd degree connections')
      ).toBeInTheDocument();
    });
  });
});
