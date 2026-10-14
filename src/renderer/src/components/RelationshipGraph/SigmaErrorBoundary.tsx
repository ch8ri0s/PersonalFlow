// SPDX-License-Identifier: EUPL-1.2
/**
 * Error boundary around the Sigma WebGL canvas.
 *
 * A WebGL crash inside Sigma would otherwise take the whole graph route down,
 * so this catches it and renders a plain message instead. A host can bring
 * its own `fallback` (Graph mode shows its load-error panel with Back to
 * Classic, Story 86.7); the Classic `/network` page keeps the message. Split
 * out of `SigmaGraphCanvas` to keep that file under the 500-line limit
 * enforced by `npm run check:components`.
 */
import React, { Component } from 'react';
import type { ReactNode } from 'react';

import { useTranslation } from '../../hooks';
import { logger } from '../../utils/logger';

const SigmaErrorFallback: React.FC = () => {
  const { tGraphMode } = useTranslation();
  return (
    <div className="flex items-center justify-center w-full h-full text-muted-foreground">
      <p>{tGraphMode('error.loadFailed')}</p>
    </div>
  );
};

interface SigmaErrorBoundaryProps {
  children: ReactNode;
  /** Rendered instead of the default message when the canvas crashes. */
  fallback?: ReactNode;
}

export class SigmaErrorBoundary extends Component<
  SigmaErrorBoundaryProps,
  { hasError: boolean }
> {
  constructor(props: SigmaErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    logger.error('SigmaGraphCanvas error boundary caught error', {
      error: error.message,
    });
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? <SigmaErrorFallback />;
    }
    return this.props.children;
  }
}
