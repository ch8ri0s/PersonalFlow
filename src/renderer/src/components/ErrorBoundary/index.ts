// SPDX-License-Identifier: EUPL-1.2
/**
 * Error Boundary Components
 * Comprehensive error handling system for React applications
 */

export { ErrorBoundary } from './ErrorBoundary';
export type { ErrorBoundaryProps, ErrorBoundaryState } from './ErrorBoundary';

export { RouteErrorBoundary } from './RouteErrorBoundary';
export type {
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState,
} from './RouteErrorBoundary';

export { ComponentErrorBoundary } from './ComponentErrorBoundary';
export type {
  ComponentErrorBoundaryProps,
  ComponentErrorBoundaryState,
} from './ComponentErrorBoundary';

export { AsyncErrorBoundary } from './AsyncErrorBoundary';
export type {
  AsyncErrorBoundaryProps,
  AsyncErrorBoundaryState,
} from './AsyncErrorBoundary';

// Re-export default for convenience
export { ErrorBoundary as default } from './ErrorBoundary';
