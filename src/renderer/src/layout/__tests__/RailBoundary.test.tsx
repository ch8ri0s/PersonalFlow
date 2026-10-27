// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * RailBoundary (Story 86.7, AD-110): the view mode's rail — the Classic one,
 * or the Graph one through `React.lazy` — inside Suspense with an empty
 * placeholder filling the sidebar frame (which alone sets the width, Story
 * 87.3), plus an error boundary whose
 * fallback shows `shell.railLoadError` with Retry (remounts the rail content,
 * with a fresh lazy Graph rail, so a failed chunk is imported again) and, in
 * Graph mode, Back to Classic (`navigateClassic()`). Collapsed, only the
 * named icon buttons show. A view-mode change clears the error.
 *
 * The rails come from a stand-in registry; the real uiStore and the real test
 * i18n resources run.
 */
import React, { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';

import { RailBoundary } from '../RailBoundary';
import type { RailLoader, RailRegistry } from '../railRegistry';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';
import {
  resetShellState,
  spyOnNavigateClassic,
} from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const rail = { failing: false, mounts: 0 };

/**
 * Rail content that throws while `rail.failing` is set — on its first render,
 * or once its own "break" button is pressed (local state a remount resets).
 */
const RailContent: React.FC = () => {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    rail.mounts += 1;
  }, []);
  if (rail.failing) throw new Error('rail exploded');
  if (broken) throw new Error('rail broke');
  return (
    <nav data-testid="rail-content">
      <button
        type="button"
        data-testid="rail-break"
        onClick={() => setBroken(true)}
      >
        break
      </button>
    </nav>
  );
};

/** The Graph rail's loader: resolves to `RailContent` unless a test says otherwise. */
const loadGraphRail = vi.fn<RailLoader>();
const resolveGraphRail = () =>
  loadGraphRail.mockImplementation(async () => ({ default: RailContent }));

const registry: RailRegistry = { classic: RailContent, graph: loadGraphRail };

const renderRail = () => render(<RailBoundary registry={registry} />);

describe('RailBoundary', () => {
  let navigateClassic: ReturnType<typeof spyOnNavigateClassic>;

  beforeEach(() => {
    rail.failing = false;
    rail.mounts = 0;
    loadGraphRail.mockReset();
    resolveGraphRail();
    resetShellState();
    navigateClassic = spyOnNavigateClassic();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(logger.error).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('renders the Classic rail in Classic mode, without loading the Graph one', () => {
    renderRail();

    expect(screen.getByTestId('rail-content')).toBeInTheDocument();
    expect(screen.queryByTestId('shell-rail-error')).not.toBeInTheDocument();
    expect(loadGraphRail).not.toHaveBeenCalled();
  });

  it('renders the Graph rail through its loader in Graph mode, loaded once across mode switches', async () => {
    useUIStore.setState({ viewMode: 'graph' });
    renderRail();

    expect(await screen.findByTestId('rail-content')).toBeInTheDocument();

    act(() => useUIStore.setState({ viewMode: 'classic' }));
    act(() => useUIStore.setState({ viewMode: 'graph' }));
    expect(await screen.findByTestId('rail-content')).toBeInTheDocument();
    expect(loadGraphRail).toHaveBeenCalledTimes(1);
  });

  describe('loading', () => {
    beforeEach(() => {
      loadGraphRail.mockImplementation(() => new Promise(() => undefined));
      useUIStore.setState({ viewMode: 'graph' });
    });

    it('fills the sidebar frame with an empty placeholder', () => {
      renderRail();

      const placeholder = screen.getByTestId('shell-rail-loading');
      expect(placeholder).toHaveClass('w-full', 'h-full');
      expect(placeholder).toHaveAttribute('aria-hidden', 'true');
      expect(placeholder).toBeEmptyDOMElement();
    });

    it('sets no width of its own on the rail either: the frame owns it (Story 87.3)', () => {
      useUIStore.setState({ sidebarMode: 'rail' });
      renderRail();

      const placeholder = screen.getByTestId('shell-rail-loading');
      expect(placeholder).toHaveClass('w-full', 'h-full');
      expect(placeholder.className).not.toMatch(/\bw-(16|64)\b|bg-|rounded/);
    });
  });

  describe('a rail that throws', () => {
    it('shows the load error with Retry, logs it, and offers no Back to Classic in Classic mode', () => {
      rail.failing = true;
      renderRail();

      const fallback = screen.getByRole('alert');
      expect(fallback).toHaveAttribute('data-testid', 'shell-rail-error');
      expect(fallback).toHaveClass('w-full', 'h-full');
      expect(fallback.className).not.toMatch(
        /\bw-(16|64)\b|bg-sidebar|rounded/
      );
      expect(fallback).toHaveTextContent('The navigation could not be loaded.');
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
      expect(
        screen.queryByTestId('shell-rail-back-to-classic')
      ).not.toBeInTheDocument();
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'Shell rail error',
        expect.objectContaining({ errorType: 'Error' })
      );
    });

    it('Retry recovers a rail that failed on mount once the cause is gone', () => {
      rail.failing = true;
      renderRail();

      rail.failing = false;
      fireEvent.click(screen.getByTestId('shell-rail-retry'));

      expect(screen.getByTestId('rail-content')).toBeInTheDocument();
      expect(screen.queryByTestId('shell-rail-error')).not.toBeInTheDocument();
    });

    it('Retry remounts the rail content: a fresh instance, its state reset', () => {
      renderRail();
      expect(rail.mounts).toBe(1);

      fireEvent.click(screen.getByTestId('rail-break'));
      expect(screen.getByTestId('shell-rail-error')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('shell-rail-retry'));

      expect(screen.getByTestId('rail-content')).toBeInTheDocument();
      expect(rail.mounts).toBe(2);
    });

    it('Retry shows the fallback again while the cause remains', () => {
      rail.failing = true;
      renderRail();

      fireEvent.click(screen.getByTestId('shell-rail-retry'));

      expect(screen.getByTestId('shell-rail-error')).toBeInTheDocument();
      expect(vi.mocked(logger.error)).toHaveBeenCalledTimes(2);
    });

    it('in Graph mode also offers Back to Classic, which calls navigateClassic() with no path', async () => {
      useUIStore.setState({ viewMode: 'graph' });
      rail.failing = true;
      renderRail();

      fireEvent.click(
        await screen.findByRole('button', { name: 'Back to Classic' })
      );

      expect(navigateClassic).toHaveBeenCalledTimes(1);
      expect(navigateClassic).toHaveBeenCalledWith();
    });

    it('shows a hover-expanded state verbatim, with labels (Story 87.6)', () => {
      useUIStore.setState({
        sidebarMode: 'rail',
        hoverExpanded: true,
        viewportNarrow: false,
      });
      rail.failing = true;
      renderRail();

      const fallback = screen.getByTestId('shell-rail-error');
      expect(fallback).toHaveAttribute('data-state', 'hover-expanded');
      expect(screen.getByTestId('shell-rail-retry')).toHaveTextContent('Retry');
      useUIStore.setState({ hoverExpanded: false });
    });

    it('collapsed, shows only the named icon buttons', async () => {
      useUIStore.setState({ viewMode: 'graph', sidebarMode: 'rail' });
      rail.failing = true;
      renderRail();

      const fallback = await screen.findByTestId('shell-rail-error');
      // The frame sets the width; the fallback fills it.
      expect(fallback).toHaveClass('w-full', 'h-full');
      expect(fallback).toHaveAttribute('data-state', 'rail');
      const retry = screen.getByTestId('shell-rail-retry');
      const back = screen.getByTestId('shell-rail-back-to-classic');
      expect(retry).toHaveAttribute('aria-label', 'Retry');
      expect(back).toHaveAttribute('aria-label', 'Back to Classic');
      // Icon-only: no visible label text inside the buttons.
      expect(retry).toHaveTextContent('');
      expect(back).toHaveTextContent('');
      // The message is for screen readers only.
      expect(
        screen.getByText('The navigation could not be loaded.')
      ).toHaveClass('sr-only');
    });

    it('clears the error when the view mode changes', async () => {
      rail.failing = true;
      renderRail();
      expect(screen.getByTestId('shell-rail-error')).toBeInTheDocument();

      rail.failing = false;
      act(() => useUIStore.setState({ viewMode: 'graph' }));

      expect(await screen.findByTestId('rail-content')).toBeInTheDocument();
    });
  });

  describe('a Graph rail chunk that fails to load', () => {
    it('shows the load error, and Retry imports again and recovers once the chunk loads', async () => {
      loadGraphRail.mockRejectedValueOnce(
        new Error('Failed to fetch dynamically imported module')
      );
      useUIStore.setState({ viewMode: 'graph' });
      renderRail();

      expect(await screen.findByTestId('shell-rail-error')).toBeInTheDocument();
      expect(loadGraphRail).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByTestId('shell-rail-retry'));

      expect(await screen.findByTestId('rail-content')).toBeInTheDocument();
      expect(screen.queryByTestId('shell-rail-error')).not.toBeInTheDocument();
      expect(loadGraphRail).toHaveBeenCalledTimes(2);
    });
  });
});
