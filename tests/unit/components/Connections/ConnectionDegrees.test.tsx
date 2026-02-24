/**
 * ConnectionDegrees Component Tests
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * Tests for:
 * - Task 6.1: Degree counting display
 * - Loading states
 * - Click interactions
 * - Accessibility
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConnectionDegrees } from '../../../../src/renderer/src/components/Connections/ConnectionDegrees';
import type { ConnectionDegreeStats } from '../../../../src/renderer/src/hooks/domain/useConnectionDegrees';

describe('ConnectionDegrees', () => {
  const mockStats: ConnectionDegreeStats = {
    degree1: 5,
    degree2: 12,
    degree3: 30,
  };

  describe('Rendering Stats', () => {
    it('should display all degree counts', () => {
      render(<ConnectionDegrees stats={mockStats} />);

      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.getByText('12')).toBeInTheDocument();
      expect(screen.getByText('30')).toBeInTheDocument();
    });

    it('should display degree labels', () => {
      render(<ConnectionDegrees stats={mockStats} />);

      expect(screen.getByText('Direct')).toBeInTheDocument();
      expect(screen.getByText('2nd Degree')).toBeInTheDocument();
      expect(screen.getByText('3rd Degree')).toBeInTheDocument();
    });

    it('should return null when stats is null', () => {
      const { container } = render(<ConnectionDegrees stats={null} />);
      expect(container.firstChild).toBeNull();
    });
  });

  describe('Loading State', () => {
    it('should show skeletons when loading', () => {
      const { container } = render(
        <ConnectionDegrees stats={null} isLoading={true} />
      );

      // Should render 3 skeleton badges
      const skeletons = container.querySelectorAll('.rounded-full');
      expect(skeletons.length).toBe(3);
    });

    it('should not show stats when loading', () => {
      render(<ConnectionDegrees stats={mockStats} isLoading={true} />);

      expect(screen.queryByText('5')).not.toBeInTheDocument();
    });
  });

  describe('Click Interactions', () => {
    it('should call onDegreeClick when 2nd degree badge is clicked', () => {
      const handleDegreeClick = vi.fn();

      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={handleDegreeClick} />
      );

      fireEvent.click(screen.getByText('2nd Degree').closest('[role="button"]')!);

      expect(handleDegreeClick).toHaveBeenCalledWith(2);
    });

    it('should call onDegreeClick when 3rd degree badge is clicked', () => {
      const handleDegreeClick = vi.fn();

      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={handleDegreeClick} />
      );

      fireEvent.click(screen.getByText('3rd Degree').closest('[role="button"]')!);

      expect(handleDegreeClick).toHaveBeenCalledWith(3);
    });

    it('should not make 1st degree badge clickable', () => {
      const handleDegreeClick = vi.fn();

      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={handleDegreeClick} />
      );

      const directBadge = screen.getByText('Direct').parentElement;
      expect(directBadge?.closest('[role="button"]')).toBeNull();
    });

    it('should not make badges clickable when count is 0', () => {
      const zeroStats: ConnectionDegreeStats = {
        degree1: 5,
        degree2: 0,
        degree3: 0,
      };

      render(<ConnectionDegrees stats={zeroStats} onDegreeClick={vi.fn()} />);

      const secondDegreeBadge = screen.getByText('2nd Degree').parentElement;
      const thirdDegreeBadge = screen.getByText('3rd Degree').parentElement;

      expect(secondDegreeBadge?.closest('[role="button"]')).toBeNull();
      expect(thirdDegreeBadge?.closest('[role="button"]')).toBeNull();
    });
  });

  describe('Expanded State', () => {
    it('should visually indicate when 2nd degree is expanded', () => {
      render(
        <ConnectionDegrees
          stats={mockStats}
          expandedDegree={2}
          onDegreeClick={vi.fn()}
        />
      );

      const badge = screen.getByText('2nd Degree').closest('[role="button"]');
      expect(badge).toHaveClass('bg-accent');
    });

    it('should visually indicate when 3rd degree is expanded', () => {
      render(
        <ConnectionDegrees
          stats={mockStats}
          expandedDegree={3}
          onDegreeClick={vi.fn()}
        />
      );

      const badge = screen.getByText('3rd Degree').closest('[role="button"]');
      expect(badge).toHaveClass('bg-accent');
    });

    it('should show chevron down when not expanded', () => {
      const { container } = render(
        <ConnectionDegrees
          stats={mockStats}
          expandedDegree={null}
          onDegreeClick={vi.fn()}
        />
      );

      // ChevronDown should be present (h-4 w-4 class)
      const chevrons = container.querySelectorAll('.h-4.w-4');
      expect(chevrons.length).toBeGreaterThan(0);
    });

    it('should show chevron up when expanded', () => {
      const { container } = render(
        <ConnectionDegrees
          stats={mockStats}
          expandedDegree={2}
          onDegreeClick={vi.fn()}
        />
      );

      // The expanded badge should have ChevronUp
      const expandedBadge = screen.getByText('2nd Degree').closest('[role="button"]');
      const chevron = expandedBadge?.querySelector('svg.h-4.w-4');
      expect(chevron).toBeInTheDocument();
    });
  });

  describe('Keyboard Navigation', () => {
    it('should handle Enter key on 2nd degree badge', () => {
      const handleDegreeClick = vi.fn();

      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={handleDegreeClick} />
      );

      const badge = screen.getByText('2nd Degree').closest('[role="button"]')!;
      fireEvent.keyDown(badge, { key: 'Enter' });

      expect(handleDegreeClick).toHaveBeenCalledWith(2);
    });

    it('should handle Space key on 3rd degree badge', () => {
      const handleDegreeClick = vi.fn();

      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={handleDegreeClick} />
      );

      const badge = screen.getByText('3rd Degree').closest('[role="button"]')!;
      fireEvent.keyDown(badge, { key: ' ' });

      expect(handleDegreeClick).toHaveBeenCalledWith(3);
    });

    it('should have proper tabIndex on clickable badges', () => {
      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={vi.fn()} />
      );

      const secondBadge = screen.getByText('2nd Degree').closest('[role="button"]');
      const thirdBadge = screen.getByText('3rd Degree').closest('[role="button"]');

      expect(secondBadge).toHaveAttribute('tabIndex', '0');
      expect(thirdBadge).toHaveAttribute('tabIndex', '0');
    });
  });

  describe('Accessibility', () => {
    it('should have aria-label on badges', () => {
      render(
        <ConnectionDegrees stats={mockStats} onDegreeClick={vi.fn()} />
      );

      const secondBadge = screen.getByText('2nd Degree').closest('[role="button"]');
      expect(secondBadge).toHaveAttribute('aria-label', '12 2nd Degree');
    });

    it('should have aria-expanded on clickable badges', () => {
      render(
        <ConnectionDegrees
          stats={mockStats}
          expandedDegree={2}
          onDegreeClick={vi.fn()}
        />
      );

      const secondBadge = screen.getByText('2nd Degree').closest('[role="button"]');
      const thirdBadge = screen.getByText('3rd Degree').closest('[role="button"]');

      expect(secondBadge).toHaveAttribute('aria-expanded', 'true');
      expect(thirdBadge).toHaveAttribute('aria-expanded', 'false');
    });

    it('should have group role with label', () => {
      render(<ConnectionDegrees stats={mockStats} />);

      const group = screen.getByRole('group');
      expect(group).toHaveAttribute('aria-label', 'Connection degrees');
    });
  });

  describe('Custom className', () => {
    it('should apply custom className', () => {
      const { container } = render(
        <ConnectionDegrees stats={mockStats} className="custom-class" />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });
  });
});
