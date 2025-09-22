/**
 * Opik Service Types and Configuration
 *
 * This module contains all type definitions and configuration interfaces
 * used by the Opik monitoring service.
 */

// Type definitions for when Opik is installed
export interface OpikConfig {
  apiKey: string;
  baseUrl: string;
}

export interface OpikClient {
  trace(data: any): Promise<string>;
  updateTrace(traceId: string, data: any): Promise<void>;
  createDataset(data: any): Promise<{ id: string }>;
  logFeedbackScore(traceId: string, score: any): Promise<void>;
  getOrCreateProject(data: any): Promise<any>;
  flush(): Promise<void>;
}

export interface OpikTrace {
  id: string;
  name: string;
  input: any;
  output: any;
  startTime: Date;
  endTime?: Date;
  metadata?: Record<string, any>;
  tags?: string[];
  feedbackScores?: Array<{
    name: string;
    value: number;
    reason?: string;
  }>;
}

export interface OpikConfiguration {
  enabled: boolean;
  apiKey?: string;
  endpoint?: string;
  projectName?: string;
  workspace?: string;
  // Circuit breaker configuration
  circuitBreaker?: {
    enabled: boolean;
    failureThreshold: number;
    recoveryTimeoutMs: number;
    monitorWindowMs: number;
  };
  // Batch configuration
  batchSize?: number;
  flushIntervalMs?: number;
  retryAttempts?: number;
  timeoutMs?: number;
}

// Circuit breaker states
export enum CircuitBreakerState {
  CLOSED = 'CLOSED',    // Normal operation
  OPEN = 'OPEN',        // Blocking calls
  HALF_OPEN = 'HALF_OPEN' // Testing recovery
}

// Default configuration values
export const DEFAULT_OPIK_CONFIG: Partial<OpikConfiguration> = {
  enabled: false,
  endpoint: 'https://cloud.comet.com/opik/api',
  projectName: 'PersonalFlow CRM',
  workspace: 'default',
  circuitBreaker: {
    enabled: true,
    failureThreshold: 5,
    recoveryTimeoutMs: 60000, // 1 minute
    monitorWindowMs: 300000, // 5 minutes
  },
  batchSize: 10,
  flushIntervalMs: 30000, // 30 seconds
  retryAttempts: 3,
  timeoutMs: 10000, // 10 seconds
};

// Error types
export class OpikError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'OpikError';
  }
}

export class OpikCircuitBreakerError extends OpikError {
  constructor(message: string = 'Circuit breaker is open') {
    super(message, 'CIRCUIT_BREAKER_OPEN');
    this.name = 'OpikCircuitBreakerError';
  }
}

export class OpikClientError extends OpikError {
  constructor(message: string, cause?: Error) {
    super(message, 'CLIENT_ERROR', cause);
    this.name = 'OpikClientError';
  }
}

// Trace status types
export enum TraceStatus {
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR',
  TIMEOUT = 'TIMEOUT'
}

export interface TraceMetrics {
  totalTraces: number;
  successfulTraces: number;
  failedTraces: number;
  averageResponseTime: number;
  circuitBreakerTrips: number;
}