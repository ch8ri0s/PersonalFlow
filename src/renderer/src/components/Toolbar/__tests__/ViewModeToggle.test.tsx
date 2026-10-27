// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewModeToggle } from '../ViewModeToggle';
import type { ViewMode } from '../../../stores/uiStore';

// Mock the hooks barrel to provide tViewMode
vi.mock('../../../hooks', () => ({
  useTranslation: () => ({
    tViewMode: (key: string) => key,
  }),
}));

describe('ViewModeToggle', () => {
  const defaultProps = {
    viewMode: 'classic' as ViewMode,
    onViewModeChange: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  describe('rendering', () => {
    it('should render both Classic and Graph options', () => {
      render(<ViewModeToggle {...defaultProps} />);

      expect(screen.getByText('classic')).toBeInTheDocument();
      expect(screen.getByText('graph')).toBeInTheDocument();
    });

    it('should render the toggle container with data-testid', () => {
      render(<ViewModeToggle {...defaultProps} />);

      expect(screen.getByTestId('view-mode-toggle')).toBeInTheDocument();
    });

    it('should render Classic and Graph buttons with data-testid', () => {
      render(<ViewModeToggle {...defaultProps} />);

      expect(screen.getByTestId('view-mode-classic')).toBeInTheDocument();
      expect(screen.getByTestId('view-mode-graph')).toBeInTheDocument();
    });
  });

  // ---------------------------------------------------------------------------
  // Active mode highlighting
  // ---------------------------------------------------------------------------

  describe('active mode highlighting', () => {
    it('should mark Classic as checked when viewMode is classic', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const classicBtn = screen.getByTestId('view-mode-classic');
      const graphBtn = screen.getByTestId('view-mode-graph');

      expect(classicBtn).toHaveAttribute('aria-checked', 'true');
      expect(graphBtn).toHaveAttribute('aria-checked', 'false');
    });

    it('should mark Graph as checked when viewMode is graph', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="graph" />);

      const classicBtn = screen.getByTestId('view-mode-classic');
      const graphBtn = screen.getByTestId('view-mode-graph');

      expect(classicBtn).toHaveAttribute('aria-checked', 'false');
      expect(graphBtn).toHaveAttribute('aria-checked', 'true');
    });

    it('should apply text-foreground class to the active mode button', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const classicBtn = screen.getByTestId('view-mode-classic');
      expect(classicBtn.className).toContain('text-foreground');
      expect(classicBtn.className).not.toContain('text-muted-foreground');
    });

    it('should apply text-muted-foreground class to the inactive mode button', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const graphBtn = screen.getByTestId('view-mode-graph');
      expect(graphBtn.className).toContain('text-muted-foreground');
    });

    it('should colour the track and highlight with the shell toggle tokens', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const container = screen.getByTestId('view-mode-toggle');
      const highlight = container.querySelector(
        '[aria-hidden="true"]'
      ) as HTMLElement;
      expect(container.className).toContain('bg-shell-toggle-track');
      expect(container.className).not.toContain('dark:bg-');
      expect(highlight.className).toContain('bg-shell-toggle-thumb');
      expect(highlight.className).not.toContain('dark:bg-');
    });

    it('should position the sliding highlight at translateX(0) for classic mode', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const container = screen.getByTestId('view-mode-toggle');
      const highlight = container.querySelector(
        '[aria-hidden="true"]'
      ) as HTMLElement;
      expect(highlight.style.transform).toBe('translateX(0)');
    });

    it('should position the sliding highlight at translateX(100%) for graph mode', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="graph" />);

      const container = screen.getByTestId('view-mode-toggle');
      const highlight = container.querySelector(
        '[aria-hidden="true"]'
      ) as HTMLElement;
      expect(highlight.style.transform).toBe('translateX(100%)');
    });
  });

  // ---------------------------------------------------------------------------
  // User interaction
  // ---------------------------------------------------------------------------

  describe('user interaction', () => {
    it('should fire onViewModeChange with graph when Graph button is clicked', () => {
      const onViewModeChange = vi.fn();
      render(
        <ViewModeToggle
          viewMode="classic"
          onViewModeChange={onViewModeChange}
        />
      );

      fireEvent.click(screen.getByTestId('view-mode-graph'));

      expect(onViewModeChange).toHaveBeenCalledTimes(1);
      expect(onViewModeChange).toHaveBeenCalledWith('graph');
    });

    it('should fire onViewModeChange with classic when Classic button is clicked', () => {
      const onViewModeChange = vi.fn();
      render(
        <ViewModeToggle viewMode="graph" onViewModeChange={onViewModeChange} />
      );

      fireEvent.click(screen.getByTestId('view-mode-classic'));

      expect(onViewModeChange).toHaveBeenCalledTimes(1);
      expect(onViewModeChange).toHaveBeenCalledWith('classic');
    });

    it('should fire onViewModeChange when clicking the already-active mode', () => {
      const onViewModeChange = vi.fn();
      render(
        <ViewModeToggle
          viewMode="classic"
          onViewModeChange={onViewModeChange}
        />
      );

      fireEvent.click(screen.getByTestId('view-mode-classic'));

      expect(onViewModeChange).toHaveBeenCalledTimes(1);
      expect(onViewModeChange).toHaveBeenCalledWith('classic');
    });
  });

  // ---------------------------------------------------------------------------
  // Accessibility (ARIA)
  // ---------------------------------------------------------------------------

  describe('accessibility', () => {
    it('should have role="radiogroup" on the container', () => {
      render(<ViewModeToggle {...defaultProps} />);

      const container = screen.getByRole('radiogroup');
      expect(container).toBeInTheDocument();
    });

    it('should have aria-label on the radiogroup container', () => {
      render(<ViewModeToggle {...defaultProps} />);

      const container = screen.getByRole('radiogroup');
      expect(container).toHaveAttribute('aria-label', 'toggleLabel');
    });

    it('should have role="radio" on both buttons', () => {
      render(<ViewModeToggle {...defaultProps} />);

      const radios = screen.getAllByRole('radio');
      expect(radios).toHaveLength(2);
    });

    it('should have aria-checked reflecting the current viewMode', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="graph" />);

      const radios = screen.getAllByRole('radio');
      const classicRadio = radios.find(
        (r) => r.getAttribute('data-testid') === 'view-mode-classic'
      );
      const graphRadio = radios.find(
        (r) => r.getAttribute('data-testid') === 'view-mode-graph'
      );

      expect(classicRadio).toHaveAttribute('aria-checked', 'false');
      expect(graphRadio).toHaveAttribute('aria-checked', 'true');
    });

    it('should have accessible labels on both buttons via aria-label', () => {
      render(<ViewModeToggle {...defaultProps} />);

      const classicBtn = screen.getByTestId('view-mode-classic');
      const graphBtn = screen.getByTestId('view-mode-graph');

      expect(classicBtn).toHaveAttribute('aria-label', 'switchToClassic');
      expect(graphBtn).toHaveAttribute('aria-label', 'switchToGraph');
    });

    it('should mark decorative icons as aria-hidden', () => {
      render(<ViewModeToggle {...defaultProps} />);

      const container = screen.getByTestId('view-mode-toggle');
      const hiddenElements = container.querySelectorAll('[aria-hidden="true"]');
      // Sliding highlight + 2 icon SVGs = 3 aria-hidden elements
      expect(hiddenElements.length).toBeGreaterThanOrEqual(3);
    });
  });
});
