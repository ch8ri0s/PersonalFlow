// SPDX-License-Identifier: EUPL-1.2
/**
 * ResetErrorBoundary — the shell's error boundary with a reset key
 * (Stories 86.3, 86.7; AD-110), shared by the content slot (`SlotBoundary`)
 * and the rail (`RailBoundary`).
 *
 * - Once its children throw, it shows `fallback` and logs the error through
 *   the safe-context helper (no raw message or stack).
 * - A new `resetKey` clears the error before the next render of its
 *   children, so an error that render throws is kept (no second render to
 *   clear it).
 * - It has no `key` of its own: children that did not fail are never
 *   remounted, it only resets its own state.
 */
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { logger } from '../utils/logger';
import { getSafeErrorContext } from '../../../utils/security';

interface ResetErrorBoundaryProps {
  children: ReactNode;
  /** A change clears an error. */
  resetKey: string;
  /** Shown in place of the children after an error. */
  fallback: ReactNode;
  /** The log line for a caught error. */
  logMessage: string;
}

interface ResetErrorBoundaryState {
  /** Tracked apart from the error value: `throw null` still counts. */
  hasError: boolean;
  /** The `resetKey` the current state belongs to. */
  resetKey: string;
}

export class ResetErrorBoundary extends Component<
  ResetErrorBoundaryProps,
  ResetErrorBoundaryState
> {
  state: ResetErrorBoundaryState = {
    hasError: false,
    resetKey: this.props.resetKey,
  };

  static getDerivedStateFromError(): Partial<ResetErrorBoundaryState> {
    return { hasError: true };
  }

  static getDerivedStateFromProps(
    props: ResetErrorBoundaryProps,
    state: ResetErrorBoundaryState
  ): Partial<ResetErrorBoundaryState> | null {
    if (props.resetKey === state.resetKey) return null;
    return { hasError: false, resetKey: props.resetKey };
  }

  componentDidCatch(error: unknown, errorInfo: ErrorInfo): void {
    logger.error(
      this.props.logMessage,
      getSafeErrorContext(error as Error, {
        componentStack: errorInfo.componentStack ?? undefined,
      })
    );
  }

  render(): ReactNode {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export default ResetErrorBoundary;
