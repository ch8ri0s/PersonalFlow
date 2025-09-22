/**
 * Opik Service Module Exports
 *
 * This module exports all the decomposed Opik service components
 * for easy importing and backward compatibility.
 */

// Type definitions and configuration
export * from './types';

// Core modules
export { OpikCircuitBreaker, type CircuitBreakerStatus } from './CircuitBreaker';
export { OpikClientManager, type ClientManagerStatus } from './OpikClientManager';
export {
  OpikTraceManager,
  type CreateTraceParams,
  type UpdateTraceParams,
  type LogFeedbackParams,
  type PendingTrace
} from './TraceManager';

// Re-export commonly used types for convenience
export type {
  OpikTrace,
  OpikConfiguration,
  OpikClient,
  OpikConfig,
  TraceMetrics,
  TraceStatus,
  CircuitBreakerState
} from './types';