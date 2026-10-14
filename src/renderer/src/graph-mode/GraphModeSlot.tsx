// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeSlot — what the shell's content slot renders in Graph mode
 * (Story 86.7, AD-102, AD-110).
 *
 * `ShellContent` imports this module statically, so it stays light: the
 * canvas (Sigma, graphology, `RelationshipGraph`) is reached only through
 * `React.lazy`, and loads on the first entry into Graph mode. While it loads,
 * the slot boundary's spinner fills the slot.
 *
 * The graph load boundary shows `GraphLoadError` when the canvas chunk fails
 * to load; the next Graph entry tries the import again. Any other error is
 * not a load failure: it goes on to the slot's own boundary, whose Graph-mode
 * fallback offers Go home and Back to Classic.
 */
import React, { Component, lazy, useState } from 'react';
import type {
  ComponentType,
  ErrorInfo,
  LazyExoticComponent,
  ReactNode,
} from 'react';
import { logger } from '../utils/logger';
import { getSafeErrorContext } from '../../../utils/security';
import { GraphLoadError } from './GraphLoadError';

/** The graph canvas chunk failed to load: its lazy import rejected. */
export class GraphCanvasLoadError extends Error {
  constructor(cause: unknown) {
    super('Graph canvas failed to load', { cause });
    this.name = 'GraphCanvasLoadError';
  }
}

const loadGraphModeCanvas = () =>
  import('./GraphModeCanvas').then(
    (module) => ({ default: module.GraphModeCanvas }),
    (cause: unknown) => {
      throw new GraphCanvasLoadError(cause);
    }
  );

type LazyCanvas = LazyExoticComponent<ComponentType>;

/**
 * The lazy canvas every Graph entry shares once it has loaded — a new one per
 * entry would suspend, and show the slot spinner, on every entry. A failed
 * import drops it, so the next `GraphModeSlot` mount builds a fresh one and
 * imports again: `React.lazy` keeps a rejected import for good.
 */
let sharedCanvas: LazyCanvas | null = null;

const getGraphModeCanvas = (): LazyCanvas => {
  if (sharedCanvas) return sharedCanvas;
  const canvas: LazyCanvas = lazy(() =>
    loadGraphModeCanvas().catch((error: unknown) => {
      if (sharedCanvas === canvas) sharedCanvas = null;
      throw error;
    })
  );
  sharedCanvas = canvas;
  return canvas;
};

interface GraphLoadBoundaryProps {
  children: ReactNode;
}

interface GraphLoadBoundaryState {
  /** Tracked apart from the error value: `throw null` still counts. */
  hasError: boolean;
  error: unknown;
}

/**
 * Catches a graph load failure and shows `GraphLoadError`. Anything else is
 * thrown on from its render, so the slot's boundary handles it.
 */
export class GraphLoadBoundary extends Component<
  GraphLoadBoundaryProps,
  GraphLoadBoundaryState
> {
  state: GraphLoadBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: unknown): GraphLoadBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
    // Any other error is logged by the boundary that shows it.
    if (!(error instanceof GraphCanvasLoadError)) return;
    const cause = error.cause instanceof Error ? error.cause : error;
    logger.error(
      'Graph canvas failed to load',
      getSafeErrorContext(cause, {
        componentStack: errorInfo.componentStack ?? undefined,
      })
    );
  }

  render(): ReactNode {
    const { hasError, error } = this.state;
    if (!hasError) return this.props.children;
    if (error instanceof GraphCanvasLoadError) return <GraphLoadError />;
    // Not a load failure: the slot's boundary shows it.
    throw error;
  }
}

export const GraphModeSlot: React.FC = () => {
  // Picked once per mount: a mount after a failed import gets a fresh lazy.
  const [GraphModeCanvas] = useState(getGraphModeCanvas);
  return (
    <GraphLoadBoundary>
      <GraphModeCanvas />
    </GraphLoadBoundary>
  );
};

export default GraphModeSlot;
