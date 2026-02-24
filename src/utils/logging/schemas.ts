// SPDX-License-Identifier: EUPL-1.2
/**
 * Structured Logging Schemas
 *
 * Zod schemas for validating and typing structured log entries.
 * Ensures consistent log format across the application.
 */

import { z } from 'zod';

/**
 * Log levels following RFC 5424 severity levels
 */
export const LogLevelSchema = z.enum([
  'fatal', // 0: System is unusable
  'error', // 1: Error conditions
  'warn', // 2: Warning conditions
  'info', // 3: Informational messages
  'debug', // 4: Debug-level messages
  'trace', // 5: Trace-level messages
]);

export type LogLevel = z.infer<typeof LogLevelSchema>;

/**
 * Base log context - present in all log entries
 */
export const BaseLogContextSchema = z.object({
  correlationId: z.string(),
  requestId: z.string(),
  userId: z.string().optional(),
  source: z.string(),
  timestamp: z.string().datetime(),
  environment: z.enum(['development', 'production', 'test']).optional(),
  version: z.string().optional(),
});

export type BaseLogContext = z.infer<typeof BaseLogContextSchema>;

/**
 * Performance metrics for operations
 */
export const PerformanceMetricsSchema = z.object({
  duration: z.number().positive(), // milliseconds
  startTime: z.number().optional(),
  endTime: z.number().optional(),
  cpuUsage: z.number().optional(), // percentage
  memoryUsage: z.number().optional(), // bytes
});

export type PerformanceMetrics = z.infer<typeof PerformanceMetricsSchema>;

/**
 * Service operation log context
 */
export const ServiceLogContextSchema = BaseLogContextSchema.extend({
  service: z.string(),
  operation: z.string(),
  entityId: z.string().optional(),
  entityType: z.string().optional(),
  performance: PerformanceMetricsSchema.optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

export type ServiceLogContext = z.infer<typeof ServiceLogContextSchema>;

/**
 * IPC handler log context
 */
export const IPCLogContextSchema = BaseLogContextSchema.extend({
  channel: z.string(),
  direction: z.enum(['request', 'response', 'error']),
  performance: PerformanceMetricsSchema.optional(),
  params: z.record(z.string(), z.any()).optional(),
  result: z.any().optional(),
});

export type IPCLogContext = z.infer<typeof IPCLogContextSchema>;

/**
 * Database operation log context
 */
export const DatabaseLogContextSchema = BaseLogContextSchema.extend({
  operation: z.enum(['query', 'insert', 'update', 'delete', 'transaction']),
  table: z.string().optional(),
  sql: z.string().optional(),
  params: z.array(z.any()).optional(),
  rowCount: z.number().optional(),
  performance: PerformanceMetricsSchema.optional(),
  cacheHit: z.boolean().optional(),
});

export type DatabaseLogContext = z.infer<typeof DatabaseLogContextSchema>;

/**
 * Error log context
 */
export const ErrorLogContextSchema = BaseLogContextSchema.extend({
  error: z.object({
    name: z.string(),
    message: z.string(),
    stack: z.string().optional(),
    code: z.string().optional(),
  }),
  service: z.string(),
  operation: z.string(),
  operationStack: z.array(z.string()).optional(),
  recovery: z
    .object({
      attempted: z.boolean(),
      successful: z.boolean().optional(),
      strategy: z.string().optional(),
    })
    .optional(),
  context: z.record(z.string(), z.any()).optional(),
});

export type ErrorLogContext = z.infer<typeof ErrorLogContextSchema>;

/**
 * Security event log context
 */
export const SecurityLogContextSchema = BaseLogContextSchema.extend({
  event: z.enum([
    'authentication_attempt',
    'authentication_success',
    'authentication_failure',
    'authorization_check',
    'authorization_denied',
    'rate_limit_exceeded',
    'token_refresh',
    'suspicious_activity',
  ]),
  ipAddress: z.string().optional(),
  userAgent: z.string().optional(),
  resource: z.string().optional(),
  action: z.string().optional(),
  allowed: z.boolean(),
  reason: z.string().optional(),
});

export type SecurityLogContext = z.infer<typeof SecurityLogContextSchema>;

/**
 * Business metric log context
 */
export const MetricLogContextSchema = BaseLogContextSchema.extend({
  metric: z.string(),
  value: z.number(),
  unit: z.string().optional(),
  tags: z.record(z.string(), z.string()).optional(),
  aggregation: z
    .enum(['sum', 'count', 'avg', 'min', 'max', 'gauge'])
    .optional(),
});

export type MetricLogContext = z.infer<typeof MetricLogContextSchema>;

/**
 * Unified log entry schema
 */
export const LogEntrySchema = z.object({
  level: LogLevelSchema,
  message: z.string(),
  context: z.union([
    BaseLogContextSchema,
    ServiceLogContextSchema,
    IPCLogContextSchema,
    DatabaseLogContextSchema,
    ErrorLogContextSchema,
    SecurityLogContextSchema,
    MetricLogContextSchema,
  ]),
  raw: z.record(z.string(), z.any()).optional(), // For backward compatibility
});

export type LogEntry = z.infer<typeof LogEntrySchema>;

/**
 * Log aggregation query filters
 */
export const LogQueryFiltersSchema = z.object({
  level: LogLevelSchema.optional(),
  startTime: z.string().datetime().optional(),
  endTime: z.string().datetime().optional(),
  correlationId: z.string().optional(),
  requestId: z.string().optional(),
  userId: z.string().optional(),
  service: z.string().optional(),
  operation: z.string().optional(),
  channel: z.string().optional(),
  limit: z.number().int().positive().default(100),
  offset: z.number().int().nonnegative().default(0),
});

export type LogQueryFilters = z.infer<typeof LogQueryFiltersSchema>;

/**
 * Validate and parse log entry
 */
export function validateLogEntry(entry: unknown): LogEntry {
  return LogEntrySchema.parse(entry);
}

/**
 * Safe log entry validation (returns null on failure)
 */
export function safeValidateLogEntry(entry: unknown): LogEntry | null {
  const result = LogEntrySchema.safeParse(entry);
  return result.success ? result.data : null;
}

/**
 * Create a typed log context builder
 */
export class LogContextBuilder {
  private context: Partial<BaseLogContext> = {};

  withCorrelationId(correlationId: string): this {
    this.context.correlationId = correlationId;
    return this;
  }

  withRequestId(requestId: string): this {
    this.context.requestId = requestId;
    return this;
  }

  withUserId(userId: string | undefined): this {
    this.context.userId = userId;
    return this;
  }

  withSource(source: string): this {
    this.context.source = source;
    return this;
  }

  withTimestamp(timestamp: string): this {
    this.context.timestamp = timestamp;
    return this;
  }

  withEnvironment(environment: 'development' | 'production' | 'test'): this {
    this.context.environment = environment;
    return this;
  }

  withVersion(version: string): this {
    this.context.version = version;
    return this;
  }

  build(): BaseLogContext {
    return BaseLogContextSchema.parse(this.context);
  }
}
