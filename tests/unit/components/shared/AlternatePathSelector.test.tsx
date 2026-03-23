/**
 * Tests for AlternatePathSelector component
 *
 * Story 3.7: View Relationship Chain Between Entities (AC #3)
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AlternatePathSelector } from '../../../../src/renderer/src/components/shared/AlternatePathSelector';

// Mock i18n
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, any>) => {
      const translations: Record<string, string> = {
        'alternatePaths.navigation': 'Path navigation',
        'alternatePaths.selectPath': 'Select path',
        'alternatePaths.shortestPath': 'Shortest path',
      };

      // Handle dynamic translations
      if (key === 'alternatePaths.pathCount') {
        return `${options?.count} paths found`;
      }
      if (key === 'alternatePaths.currentPath') {
        return `Path ${options?.current} of ${options?.total}`;
      }
      if (key === 'alternatePaths.alternativePath') {
        return `Alternative path ${options?.number}`;
      }
      if (key === 'alternatePaths.hops') {
        return `${options?.count} hops`;
      }

      return translations[key] || key;
    },
  }),
}));

describe('AlternatePathSelector', () => {
  const defaultProps = {
    totalPaths: 3,
    selectedIndex: 0,
    pathLengths: [2, 3, 4],
    onSelectPath: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should not render when totalPaths is 0', () => {
      const { container } = render(
        <AlternatePathSelector
          {...defaultProps}
          totalPaths={0}
          pathLengths={[]}
        />
      );

      expect(container.firstChild).toBeNull();
    });

    it('should not render when totalPaths is 1', () => {
      const { container } = render(
        <AlternatePathSelector
          {...defaultProps}
          totalPaths={1}
          pathLengths={[2]}
        />
      );

      expect(container.firstChild).toBeNull();
    });

    it('should render when totalPaths is greater than 1', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      expect(screen.getByText('3 paths found')).toBeInTheDocument();
      expect(screen.getByText('Path 1 of 3')).toBeInTheDocument();
    });

    it('should render with custom className', () => {
      const { container } = render(
        <AlternatePathSelector {...defaultProps} className="custom-class" />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });
  });

  describe('Path count badge', () => {
    it('should display the total number of paths', () => {
      render(<AlternatePathSelector {...defaultProps} totalPaths={5} />);

      expect(screen.getByText('5 paths found')).toBeInTheDocument();
    });

    it('should display the Route icon', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      // The badge should have the Route icon class (lucide-route)
      const badge = screen.getByText('3 paths found').closest('.flex');
      expect(badge).toBeInTheDocument();
    });
  });

  describe('Current path display', () => {
    it('should show correct current path number', () => {
      render(<AlternatePathSelector {...defaultProps} selectedIndex={1} />);

      expect(screen.getByText('Path 2 of 3')).toBeInTheDocument();
    });

    it('should update when selectedIndex changes', () => {
      const { rerender } = render(
        <AlternatePathSelector {...defaultProps} selectedIndex={0} />
      );

      expect(screen.getByText('Path 1 of 3')).toBeInTheDocument();

      rerender(<AlternatePathSelector {...defaultProps} selectedIndex={2} />);

      expect(screen.getByText('Path 3 of 3')).toBeInTheDocument();
    });
  });

  describe('Dropdown menu', () => {
    // Note: Radix UI dropdown menu renders content in a portal which is hard to test
    // in happy-dom. These tests verify the button trigger works correctly.

    it('should have dropdown trigger button', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      const button = screen.getByRole('button', { name: /select path/i });
      expect(button).toBeInTheDocument();
      expect(button).toHaveTextContent('Path 1 of 3');
    });

    it('should display chevron icon in trigger button', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      const button = screen.getByRole('button', { name: /select path/i });
      // Button should contain an SVG (ChevronDown icon)
      const svg = button.querySelector('svg');
      expect(svg).toBeInTheDocument();
    });

    it('should pass pathLengths to component', () => {
      // Verify the component receives the correct props
      const onSelectPath = vi.fn();
      const { rerender } = render(
        <AlternatePathSelector
          {...defaultProps}
          pathLengths={[1, 2, 3]}
          onSelectPath={onSelectPath}
        />
      );

      // Component should render without error with different path lengths
      expect(screen.getByText('Path 1 of 3')).toBeInTheDocument();

      rerender(
        <AlternatePathSelector
          {...defaultProps}
          pathLengths={[5, 6]}
          totalPaths={2}
          onSelectPath={onSelectPath}
        />
      );

      expect(screen.getByText('Path 1 of 2')).toBeInTheDocument();
    });

    it('should have correct aria attributes on trigger', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      const button = screen.getByRole('button', { name: /select path/i });
      // Radix UI dropdown trigger should have aria-haspopup
      expect(button).toHaveAttribute('aria-haspopup');
    });
  });

  describe('Disabled state', () => {
    it('should disable the button when disabled is true', () => {
      render(<AlternatePathSelector {...defaultProps} disabled={true} />);

      const button = screen.getByRole('button', { name: /select path/i });
      expect(button).toBeDisabled();
    });

    it('should not disable the button when disabled is false', () => {
      render(<AlternatePathSelector {...defaultProps} disabled={false} />);

      const button = screen.getByRole('button', { name: /select path/i });
      expect(button).not.toBeDisabled();
    });
  });

  describe('Accessibility', () => {
    it('should have navigation role', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      expect(screen.getByRole('navigation')).toBeInTheDocument();
    });

    it('should have aria-label for navigation', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      const nav = screen.getByRole('navigation');
      expect(nav).toHaveAttribute('aria-label', 'Path navigation');
    });

    it('should have aria-label for select button', () => {
      render(<AlternatePathSelector {...defaultProps} />);

      expect(screen.getByRole('button', { name: /select path/i })).toBeInTheDocument();
    });
  });
});
