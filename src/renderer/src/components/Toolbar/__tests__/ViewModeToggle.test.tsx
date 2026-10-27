// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewModeToggle, modeForKey, segmentClass } from '../ViewModeToggle';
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

    it('gives the checked segment the 600 label in nav-fg', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const classicBtn = screen.getByTestId('view-mode-classic');
      expect(classicBtn).toHaveClass(
        'text-shell-toggle-label-on',
        'text-shell-nav-fg'
      );
      expect(classicBtn).not.toHaveClass('text-shell-nav-fg-muted');
    });

    it('gives the unchecked segment the 500 label in nav-fg-muted', () => {
      render(<ViewModeToggle {...defaultProps} viewMode="classic" />);

      const graphBtn = screen.getByTestId('view-mode-graph');
      expect(graphBtn).toHaveClass(
        'text-shell-toggle-label',
        'text-shell-nav-fg-muted',
        'hover:text-shell-nav-fg'
      );
      expect(graphBtn).not.toHaveClass('text-shell-toggle-label-on');
    });

    it('keeps both the typography and the colour class through cn', () => {
      expect(segmentClass(true).split(' ')).toEqual(
        expect.arrayContaining([
          'text-shell-toggle-label-on',
          'text-shell-nav-fg',
        ])
      );
      expect(segmentClass(false).split(' ')).toEqual(
        expect.arrayContaining([
          'text-shell-toggle-label',
          'text-shell-nav-fg-muted',
        ])
      );
    });

    it('slides the thumb 200ms, instantly under reduced motion', () => {
      render(<ViewModeToggle {...defaultProps} />);

      const thumb = screen.getByTestId('view-mode-thumb');
      expect(thumb).toHaveClass(
        'transition-transform',
        'duration-200',
        'motion-reduce:transition-none'
      );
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

  // ---------------------------------------------------------------------------
  // Roving radiogroup (Story 87.9)
  // ---------------------------------------------------------------------------

  describe('roving radiogroup', () => {
    /** A controlled harness, so a key's selection re-renders the toggle. */
    const Harness: React.FC<{
      initial: ViewMode;
      onChange?: (mode: ViewMode) => void;
    }> = ({ initial, onChange }) => {
      const [mode, setMode] = React.useState<ViewMode>(initial);
      return (
        <ViewModeToggle
          viewMode={mode}
          onViewModeChange={(next) => {
            onChange?.(next);
            setMode(next);
          }}
        />
      );
    };

    it('is one Tab stop: the checked segment is 0, the other -1', () => {
      const { rerender } = render(
        <ViewModeToggle {...defaultProps} viewMode="classic" />
      );
      expect(screen.getByTestId('view-mode-classic')).toHaveAttribute(
        'tabindex',
        '0'
      );
      expect(screen.getByTestId('view-mode-graph')).toHaveAttribute(
        'tabindex',
        '-1'
      );

      rerender(<ViewModeToggle {...defaultProps} viewMode="graph" />);
      expect(screen.getByTestId('view-mode-classic')).toHaveAttribute(
        'tabindex',
        '-1'
      );
      expect(screen.getByTestId('view-mode-graph')).toHaveAttribute(
        'tabindex',
        '0'
      );
    });

    it.each([
      ['ArrowRight', 'classic', 'graph'],
      ['ArrowDown', 'classic', 'graph'],
      ['ArrowLeft', 'graph', 'classic'],
      ['ArrowUp', 'graph', 'classic'],
      ['Home', 'graph', 'classic'],
      ['End', 'classic', 'graph'],
    ] as const)('%s from %s selects and focuses %s', (key, from, to) => {
      const onChange = vi.fn();
      render(<Harness initial={from} onChange={onChange} />);
      const start = screen.getByTestId(`view-mode-${from}`);
      start.focus();

      const event = fireEvent.keyDown(start, { key });

      // fireEvent returns false when the event was preventDefault()-ed.
      expect(event).toBe(false);
      expect(onChange).toHaveBeenCalledWith(to);
      const target = screen.getByTestId(`view-mode-${to}`);
      expect(target).toHaveAttribute('aria-checked', 'true');
      expect(target).toHaveAttribute('tabindex', '0');
      expect(document.activeElement).toBe(target);
    });

    it('wraps: → on the last segment selects the first', () => {
      render(<Harness initial="graph" />);
      const graph = screen.getByTestId('view-mode-graph');
      graph.focus();
      fireEvent.keyDown(graph, { key: 'ArrowRight' });
      expect(document.activeElement).toBe(
        screen.getByTestId('view-mode-classic')
      );
    });

    it('Home on the first segment keeps it, without a change', () => {
      const onChange = vi.fn();
      render(<Harness initial="classic" onChange={onChange} />);
      const classic = screen.getByTestId('view-mode-classic');
      classic.focus();
      expect(fireEvent.keyDown(classic, { key: 'Home' })).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(classic);
    });

    it.each([
      [{ key: 'a' }],
      [{ key: 'Tab' }],
      [{ key: 'Enter' }],
      [{ key: 'ArrowRight', ctrlKey: true }],
      [{ key: 'ArrowRight', metaKey: true }],
      [{ key: 'ArrowRight', altKey: true }],
      [{ key: 'ArrowRight', shiftKey: true }],
      [{ key: 'End', shiftKey: true }],
    ])('ignores %o', (init) => {
      const onChange = vi.fn();
      render(<Harness initial="classic" onChange={onChange} />);
      const classic = screen.getByTestId('view-mode-classic');
      classic.focus();
      expect(fireEvent.keyDown(classic, init)).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('ignores a keydown another handler already prevented', () => {
      const onChange = vi.fn();
      render(<Harness initial="classic" onChange={onChange} />);
      const classic = screen.getByTestId('view-mode-classic');
      classic.addEventListener('keydown', (e) => e.preventDefault());
      fireEvent.keyDown(classic, { key: 'ArrowRight' });
      expect(onChange).not.toHaveBeenCalled();
    });

    it('prevents an auto-repeat keydown but selects nothing', () => {
      const onChange = vi.fn();
      render(<Harness initial="classic" onChange={onChange} />);
      const classic = screen.getByTestId('view-mode-classic');
      classic.focus();
      expect(
        fireEvent.keyDown(classic, { key: 'ArrowRight', repeat: true })
      ).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(classic);
    });

    it('moves from the focused segment, not from a viewMode that has not committed', () => {
      const onChange = vi.fn();
      // Graph mode, but Classic was clicked: leaving Graph is still deferred.
      render(<ViewModeToggle viewMode="graph" onViewModeChange={onChange} />);
      const classic = screen.getByTestId('view-mode-classic');
      classic.focus();
      fireEvent.keyDown(classic, { key: 'ArrowRight' });
      expect(onChange).toHaveBeenCalledWith('graph');
      expect(document.activeElement).toBe(
        screen.getByTestId('view-mode-graph')
      );
    });

    it('focuses the target only once a deferred mode commits', () => {
      const onChange = vi.fn();
      const { rerender } = render(
        <ViewModeToggle viewMode="graph" onViewModeChange={onChange} />
      );
      const graph = screen.getByTestId('view-mode-graph');
      graph.focus();
      fireEvent.keyDown(graph, { key: 'ArrowLeft' });
      expect(onChange).toHaveBeenCalledWith('classic');
      // Not committed yet: focus stays on the checked segment.
      expect(document.activeElement).toBe(graph);

      rerender(
        <ViewModeToggle viewMode="classic" onViewModeChange={onChange} />
      );
      const classic = screen.getByTestId('view-mode-classic');
      expect(document.activeElement).toBe(classic);
      expect(classic).toHaveAttribute('tabindex', '0');
    });

    it('uses the global focus outline, with no ring override', () => {
      expect(segmentClass(true)).not.toMatch(/outline-none|focus-visible:ring/);
      expect(segmentClass(false)).not.toMatch(
        /outline-none|focus-visible:ring/
      );
    });

    it('modeForKey maps only the roving keys', () => {
      expect(modeForKey('ArrowRight', 'classic')).toBe('graph');
      expect(modeForKey('ArrowLeft', 'classic')).toBe('graph');
      expect(modeForKey('End', 'graph')).toBe('graph');
      expect(modeForKey('Escape', 'classic')).toBeNull();
    });
  });
});
