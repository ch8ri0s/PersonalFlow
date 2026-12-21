// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * GraphModeSlot (Story 86.7, AD-110): the lazy graph canvas behind the graph
 * load boundary.
 *
 * - The canvas chunk fails to load (its import rejects): `GraphLoadError`
 *   shows `graph.loadError` with Back to Classic, which calls
 *   `navigateClassic()` with no path.
 * - The next Graph entry (a new `GraphModeSlot` mount) imports again, so it
 *   recovers once the chunk loads — `React.lazy` keeps a rejected import.
 * - Any other error is not a load failure: the boundary hands it to the
 *   boundary above (the shell's slot boundary), which shows its own fallback.
 *
 * The canvas module is mocked to fail while `canvasModule.fail` is set, so
 * its import rejects the way a missing chunk does.
 */
import React, { Component, Suspense } from 'react';
import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

const { canvasModule } = vi.hoisted(() => ({
  canvasModule: { fail: true, loads: 0 },
}));

vi.mock('../GraphModeCanvas', () => {
  canvasModule.loads += 1;
  if (canvasModule.fail) {
    throw new Error('Failed to fetch dynamically imported module');
  }
  return { GraphModeCanvas: () => <div data-testid="graph-mode-canvas" /> };
});

import {
  GraphModeSlot,
  GraphLoadBoundary,
  GraphCanvasLoadError,
} from '../GraphModeSlot';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';
import { spyOnNavigateClassic } from '../../../../../tests/unit/renderer/components/helpers/shellStore';

/** Stands in for the shell's slot boundary. */
class OuterBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? (
      <div data-testid="outer-fallback" />
    ) : (
      this.props.children
    );
  }
}

const Throws: React.FC<{ error: unknown }> = ({ error }) => {
  throw error;
};

/** The Graph slot as the shell mounts it on a Graph entry. */
const renderSlot = () =>
  render(
    <OuterBoundary>
      <button type="button" data-testid="chrome">
        chrome
      </button>
      {/* The shell's slot boundary provides this Suspense. */}
      <Suspense fallback={<div data-testid="loading" />}>
        <GraphModeSlot />
      </Suspense>
    </OuterBoundary>
  );

describe('GraphModeSlot', () => {
  let navigateClassic: ReturnType<typeof spyOnNavigateClassic>;

  beforeEach(() => {
    canvasModule.fail = true;
    useUIStore.setState({ viewMode: 'graph' });
    navigateClassic = spyOnNavigateClassic();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(logger.error).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the graph load error with Back to Classic when the canvas chunk fails to load', async () => {
    renderSlot();

    const panel = await screen.findByTestId('graph-load-error');
    expect(panel).toHaveAttribute('role', 'alert');
    expect(panel).toHaveTextContent('The graph could not be loaded.');
    expect(screen.queryByTestId('outer-fallback')).not.toBeInTheDocument();
    // The rest of the tree is untouched.
    expect(screen.getByTestId('chrome')).toBeInTheDocument();
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'Graph canvas failed to load',
      expect.objectContaining({ errorType: expect.any(String) })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to Classic' }));

    expect(navigateClassic).toHaveBeenCalledTimes(1);
    expect(navigateClassic).toHaveBeenCalledWith();
  });

  it('imports again on the next Graph entry, and shows the canvas once the chunk loads', async () => {
    const first = renderSlot();
    await screen.findByTestId('graph-load-error');
    const loadsBefore = canvasModule.loads;
    first.unmount(); // Back to Classic

    canvasModule.fail = false; // the chunk is reachable again
    renderSlot(); // the next Graph entry

    expect(await screen.findByTestId('graph-mode-canvas')).toBeInTheDocument();
    expect(screen.queryByTestId('graph-load-error')).not.toBeInTheDocument();
    expect(canvasModule.loads).toBe(loadsBefore + 1);
  });

  describe('GraphLoadBoundary', () => {
    it('shows the load error for a GraphCanvasLoadError', () => {
      render(
        <OuterBoundary>
          <GraphLoadBoundary>
            <Throws error={new GraphCanvasLoadError(new Error('chunk'))} />
          </GraphLoadBoundary>
        </OuterBoundary>
      );

      expect(screen.getByTestId('graph-load-error')).toBeInTheDocument();
      expect(screen.queryByTestId('outer-fallback')).not.toBeInTheDocument();
    });

    it('hands any other error to the boundary above, without logging it itself', () => {
      render(
        <OuterBoundary>
          <GraphLoadBoundary>
            <Throws error={new Error('overlay bug')} />
          </GraphLoadBoundary>
        </OuterBoundary>
      );

      expect(screen.getByTestId('outer-fallback')).toBeInTheDocument();
      expect(screen.queryByTestId('graph-load-error')).not.toBeInTheDocument();
      expect(vi.mocked(logger.error)).not.toHaveBeenCalled();
    });

    it('hands a falsy thrown value (throw null) on too', () => {
      render(
        <OuterBoundary>
          <GraphLoadBoundary>
            <Throws error={null} />
          </GraphLoadBoundary>
        </OuterBoundary>
      );

      expect(screen.getByTestId('outer-fallback')).toBeInTheDocument();
    });

    it('renders its children when nothing throws', () => {
      render(
        <GraphLoadBoundary>
          <div data-testid="canvas" />
        </GraphLoadBoundary>
      );

      expect(screen.getByTestId('canvas')).toBeInTheDocument();
    });
  });
});
