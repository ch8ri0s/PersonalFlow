// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * GraphModeCanvas hands the graph its Sigma failure fallback (Story 86.7):
 * Graph mode's load error with Back to Classic, in place of the Classic
 * `/network` page's plain message. `KnowledgeGraphView` is a stub that
 * renders the fallback it receives, standing in for a Sigma that failed to
 * initialise (the real chain is pinned in `KnowledgeGraphView.sigma.test`).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('../../components/RelationshipGraph/KnowledgeGraphView', () => ({
  KnowledgeGraphView: ({
    canvasErrorFallback,
  }: {
    canvasErrorFallback?: React.ReactNode;
  }) => <div data-testid="sigma-failed">{canvasErrorFallback}</div>,
}));

// The node detail overlay is lazy; the load-error fallback is all this file
// checks.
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
