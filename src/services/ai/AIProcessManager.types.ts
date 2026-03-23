// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Process Manager Types
 * Type definitions for AI worker process communication
 */

/**
 * Request types supported by the AI worker process
 */
export type AIRequestType = 'inference' | 'embedding' | 'health' | 'extraction';

/**
 * Request sent to AI worker process
 */
export interface AIRequest {
  id: string;
  type: AIRequestType;
  payload: unknown;
}

/**
 * Response from AI worker process
 */
export interface AIResponse {
  id: string;
  success: boolean;
  result?: unknown;
  error?: string;
}

/**
 * AI Process Manager status
 */
export interface AIProcessStatus {
  isRunning: boolean;
  isHealthy: boolean;
  restartAttempts: number;
  lastHealthCheck?: Date;
  processId?: number;
}

/**
 * AI Process Manager configuration
 */
export interface AIProcessManagerConfig {
  /** Maximum restart attempts before giving up (default: 3) */
  maxRestartAttempts?: number;
  /** Health check interval in ms (default: 10000) */
  healthCheckInterval?: number;
  /** Health check timeout in ms (default: 5000) */
  healthCheckTimeout?: number;
  /** Request timeout in ms (default: 30000) */
  requestTimeout?: number;
  /** Base delay for exponential backoff in ms (default: 1000) */
  baseRestartDelay?: number;
  /** Path to AI worker entry point */
  workerPath?: string;
}

/**
 * Pending request tracking
 */
export interface PendingRequest {
  resolve: (value: AIResponse) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
  createdAt: Date;
}

/**
 * Error thrown when AI process crashes
 */
export class AIProcessCrashedError extends Error {
  constructor(message: string = 'AI process crashed unexpectedly') {
    super(message);
    this.name = 'AIProcessCrashedError';
  }
}

/**
 * Error thrown when AI process is unavailable
 */
export class AIProcessUnavailableError extends Error {
  constructor(message: string = 'AI process is not available') {
    super(message);
    this.name = 'AIProcessUnavailableError';
  }
}

/**
 * Error thrown when request times out
 */
export class AIRequestTimeoutError extends Error {
  readonly requestId: string;
  readonly timeout: number;

  constructor(requestId: string, timeout: number) {
    super(`AI request ${requestId} timed out after ${timeout}ms`);
    this.name = 'AIRequestTimeoutError';
    this.requestId = requestId;
    this.timeout = timeout;
  }
}

/**
 * Extracted entity from AI worker
 * Uses snake_case for backend consistency
 */
export interface AIExtractedEntity {
  type: string;
  name: string;
  properties: Record<string, unknown>;
  confidence?: number;
}
