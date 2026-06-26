// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared type definitions for the Opik observability integration.
 *
 * Extracted verbatim from OpikService to keep the service module within the
 * max-lines budget. The public-facing types are re-exported from the
 * OpikService module so existing importers stay untouched.
 */

export interface OpikTrace {
  id: string;
  name: string;
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  startTime: Date;
  endTime?: Date;
  error?: string;
  tags?: string[];
}

export interface OpikSpan {
  id: string;
  traceId: string;
  name: string;
  startTime: Date;
  endTime?: Date;
  metadata?: Record<string, any>;
}

/**
 * Opik API trace payload format
 * Based on Opik REST API specification
 */
export interface OpikApiTracePayload {
  id: string;
  project_name?: string;
  name: string;
  start_time: string; // ISO timestamp
  end_time?: string; // ISO timestamp
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  tags?: string[];
  error_info?: string;
}

/**
 * Opik API error response
 */
export interface OpikApiError {
  error: string;
  message?: string;
  status?: number;
}

/**
 * Configuration for tracking LLM calls
 */
export interface LLMCallConfig {
  operation: string;
  provider: string;
  model: string;
  input: any;
  output: any;
  metadata?: Record<string, any>;
}
