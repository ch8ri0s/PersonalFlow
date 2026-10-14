// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * GraphModeCanvas hands the graph its Sigma failure fallback (Story 86.7):
 * Graph mode's load error with Back to Classic, in place of the Classic
 * `/network` page's plain message. `KnowledgeGraphView` is a stub that
 * renders the fallback it receives, standing in for a Sigma that failed to
 * initialise (the real chain is pinned in `KnowledgeGraphView.sigma.test`).
 *
 * It also hands the graph `onEscapeOverlays` (Story 86.10): the graph's one
 * Escape handler closes the search overlay alone through it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

/** The `onEscapeOverlays` the graph received on its latest render. */
const { graphProps } = vi.hoisted(() => ({
  graphProps: { onEscapeOverlays: undefined as undefined | (() => boolean) },
}));

vi.mock('../../components/RelationshipGraph/KnowledgeGraphView', () => ({
  KnowledgeGraphView: ({
    canvasErrorFallback,
    onEscapeOverlays,
  }: {
    canvasErrorFallback?: React.ReactNode;
    onEscapeOverlays?: () => boolean;
  }) => {
    graphProps.onEscapeOverlays = onEscapeOverlays;
    return <div data-testid="sigma-failed">{canvasErrorFallback}</div>;
  },
}));

// The overlays are lazy; Escape routing is all this file checks.
vi.mock('../overlays/GraphSearchOverlay', () => ({
  default: () => <div data-testid="graph-search-overlay" />,
}));
vi.mock('../overlays/NodeDetailOverlay', () => ({
  default: () => <div data-testid="node-detail-overlay" />,
}));

import { GraphModeCanvas } from '../GraphModeCanvas';
import { useUIStore } from '../../stores/uiStore';
import { initialGraphMode } from '../../stores/ui/graphSlice';
import { spyOnNavigateClassic } from '../../../../../tests/unit/renderer/components/helpers/shellStore';

describe('GraphModeCanvas — Sigma fails to initialise (Story 86.7)', () => {
  let navigateClassic: ReturnType<typeof spyOnNavigateClassic>;

  beforeEach(() => {
    useUIStore.setState({ viewMode: 'graph', graphMode: initialGraphMode });
    navigateClassic = spyOnNavigateClassic();
  });

  it('shows Graph mode’s load error over the canvas, and Back to Classic calls navigateClassic()', () => {
    render(<GraphModeCanvas />);

    const panel = screen.getByTestId('graph-load-error');
    expect(screen.getByTestId('graph-mode-canvas')).toContainElement(panel);
    expect(panel).toHaveTextContent('The graph could not be loaded.');
    expect(panel).toHaveClass('absolute', 'inset-0');

    fireEvent.click(screen.getByRole('button', { name: 'Back to Classic' }));

    expect(navigateClassic).toHaveBeenCalledTimes(1);
    expect(navigateClassic).toHaveBeenCalledWith();
  });
});

describe('GraphModeCanvas — graph Escape (Story 86.10)', () => {
  beforeEach(() => {
    useUIStore.setState({ viewMode: 'graph', graphMode: initialGraphMode });
    graphProps.onEscapeOverlays = undefined;
  });

  it('onEscapeOverlays closes the open search overlay alone and reports it', () => {
    act(() => {
      useUIStore.getState().openGraphSearch();
      useUIStore.getState().openNodeDetail('node-1');
    });
    render(<GraphModeCanvas />);

    let closed = false;
    act(() => {
      closed = graphProps.onEscapeOverlays?.() ?? false;
    });

    expect(closed).toBe(true);
    const { graphMode } = useUIStore.getState();
    expect(graphMode.searchOverlayOpen).toBe(false);
    // Node detail closes with the focus and isolation, inside the graph.
    expect(graphMode.nodeDetailOpen).toBe(true);
  });

  it('onEscapeOverlays reports false when the search overlay is closed', () => {
    act(() => {
      useUIStore.getState().openNodeDetail('node-1');
    });
    render(<GraphModeCanvas />);

    expect(graphProps.onEscapeOverlays?.()).toBe(false);
    expect(useUIStore.getState().graphMode.nodeDetailOpen).toBe(true);
  });
});
