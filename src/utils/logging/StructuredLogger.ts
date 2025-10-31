/**
 * Structured Logger
 *
 * Enhanced logging with structured context, performance metrics,
 * and type-safe log entries using Zod schemas.
 */

/* global performance */

import { logger as electronLogger } from '../electronLogger';
import { RequestContext } from '../../types/RequestContext';
import {
  LogLevel,
  LogEntry,
  BaseLogContext,
  ServiceLogContext,
  IPCLogContext,
  DatabaseLogContext,
  ErrorLogContext,
  SecurityLogContext,
  MetricLogContext,
  PerformanceMetrics,
  LogContextBuilder,
  validateLogEntry,
} from './schemas';

/**
 * Configuration for structured logger
 */
export interface StructuredLoggerConfig {
  /** Application name */
  appName: string;
  /** Application version */
  appVersion: string;
  /** Environment (development, production, test) */
  environment: 'development' | 'production' | 'test';
  /** Minimum log level to output */
  minLevel: LogLevel;
  /** Enable performance tracking */
  enablePerformanceTracking: boolean;
  /** Enable log validation (slower but safer) */
  enableValidation: boolean;
}

/**
 * Default configuration
 */
const DEFAULT_CONFIG: StructuredLoggerConfig = {
  appName: 'PersonalFlow',
  appVersion: process.env.npm_package_version || '1.0.0',
  environment:
    (process.env.NODE_ENV as 'development' | 'production' | 'test') ||
    'development',
  minLevel: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  enablePerformanceTracking: true,
  enableValidation: process.env.NODE_ENV !== 'production',
};

/**
 * Log level priorities for filtering
 */
const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  fatal: 0,
  error: 1,
  warn: 2,
  info: 3,
  debug: 4,
  trace: 5,
};

/**
 * Structured Logger class
 */
export class StructuredLogger {
  private config: StructuredLoggerConfig;
  private performanceMarks: Map<string, number> = new Map();

  constructor(config?: Partial<StructuredLoggerConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Check if log level should be output
   */

  private shouldLog(level: LogLevel): boolean {
    // Safe: level and minLevel are typed LogLevel enums
    // eslint-disable-next-line security/detect-object-injection
    const currentPriority = LOG_LEVEL_PRIORITY[level];
    const minPriority = LOG_LEVEL_PRIORITY[this.config.minLevel];
    return currentPriority <= minPriority;
  }

  /**
   * Create base context from request context
   */
  private createBaseContext(requestContext: RequestContext): BaseLogContext {
    return new LogContextBuilder()
      .withCorrelationId(
        requestContext.correlationId || requestContext.requestId
      )
      .withRequestId(requestContext.requestId)
      .withUserId(requestContext.userId)
      .withSource(requestContext.source)
      .withTimestamp(requestContext.timestamp)
      .withEnvironment(this.config.environment)
      .withVersion(this.config.appVersion)
      .build();
  }

  /**
   * Write log entry to underlying logger
   */
  private writeLog(level: LogLevel, entry: LogEntry): void {
    if (!this.shouldLog(level)) {
      return;
    }

    // Validate if enabled
    if (this.config.enableValidation) {
      try {
        validateLogEntry(entry);
      } catch (error) {
        electronLogger.warn('Invalid log entry structure', { entry, error });
        return;
      }
    }

    // Format for electron-log
    const formattedEntry = {
      message: entry.message,
      ...entry.context,
      raw: entry.raw,
    };

    // Write to appropriate level
    switch (level) {
      case 'fatal':
      case 'error':
        electronLogger.error(entry.message, formattedEntry);
        break;
      case 'warn':
        electronLogger.warn(entry.message, formattedEntry);
        break;
      case 'info':
        electronLogger.info(entry.message, formattedEntry);
        break;
      case 'debug':
      case 'trace':
        electronLogger.debug(entry.message, formattedEntry);
        break;
    }
  }

  /**
   * Log service operation
   */
  service(
    level: LogLevel,
    message: string,
    requestContext: RequestContext,
    options: {
      service: string;
      operation: string;
      entityId?: string;
      entityType?: string;
      performance?: PerformanceMetrics;
      metadata?: Record<string, any>;
    }
  ): void {
    const context: ServiceLogContext = {
      ...this.createBaseContext(requestContext),
      service: options.service,
      operation: options.operation,
      entityId: options.entityId,
      entityType: options.entityType,
      performance: options.performance,
      metadata: options.metadata,
    };

    this.writeLog(level, {
      level,
      message,
      context,
    });
  }

  /**
   * Log IPC handler operation
   */
  ipc(
    level: LogLevel,
    message: string,
    requestContext: RequestContext,
    options: {
      channel: string;
      direction: 'request' | 'response' | 'error';
      performance?: PerformanceMetrics;
      params?: Record<string, any>;
      result?: any;
    }
  ): void {
    const context: IPCLogContext = {
      ...this.createBaseContext(requestContext),
      channel: options.channel,
      direction: options.direction,
      performance: options.performance,
      params: options.params,
      result: options.result,
    };

    this.writeLog(level, {
      level,
      message,
      context,
    });
  }

  /**
   * Log database operation
   */
  database(
    level: LogLevel,
    message: string,
    requestContext: RequestContext,
    options: {
      operation: 'query' | 'insert' | 'update' | 'delete' | 'transaction';
      table?: string;
      sql?: string;
      params?: any[];
      rowCount?: number;
      performance?: PerformanceMetrics;
      cacheHit?: boolean;
    }
  ): void {
    const context: DatabaseLogContext = {
      ...this.createBaseContext(requestContext),
      operation: options.operation,
      table: options.table,
      sql: options.sql,
      params: options.params,
      rowCount: options.rowCount,
      performance: options.performance,
      cacheHit: options.cacheHit,
    };

    this.writeLog(level, {
      level,
      message,
      context,
    });
  }

  /**
   * Log error with full context
   */
  error(
    message: string,
    requestContext: RequestContext,
    options: {
      error: Error;
      service: string;
      operation: string;
      operationStack?: string[];
      recovery?: {
        attempted: boolean;
        successful?: boolean;
        strategy?: string;
      };
      context?: Record<string, any>;
    }
  ): void {
    const context: ErrorLogContext = {
      ...this.createBaseContext(requestContext),
      error: {
        name: options.error.name,
        message: options.error.message,
        stack: options.error.stack,
        code: (options.error as any).code,
      },
      service: options.service,
      operation: options.operation,
      operationStack: options.operationStack,
      recovery: options.recovery,
      context: options.context,
    };

    this.writeLog('error', {
      level: 'error',
      message,
      context,
    });
  }

  /**
   * Log security event
   */
  security(
    level: LogLevel,
    message: string,
    requestContext: RequestContext,
    options: {
      event:
        | 'authentication_attempt'
        | 'authentication_success'
        | 'authentication_failure'
        | 'authorization_check'
        | 'authorization_denied'
        | 'rate_limit_exceeded'
        | 'token_refresh'
        | 'suspicious_activity';
      ipAddress?: string;
      userAgent?: string;
      resource?: string;
      action?: string;
      allowed: boolean;
      reason?: string;
    }
  ): void {
    const context: SecurityLogContext = {
      ...this.createBaseContext(requestContext),
      event: options.event,
      ipAddress: options.ipAddress,
      userAgent: options.userAgent,
      resource: options.resource,
      action: options.action,
      allowed: options.allowed,
      reason: options.reason,
    };

    this.writeLog(level, {
      level,
      message,
      context,
    });
  }

  /**
   * Log metric value
   */
  metric(
    message: string,
    requestContext: RequestContext,
    options: {
      metric: string;
      value: number;
      unit?: string;
      tags?: Record<string, string>;
      aggregation?: 'sum' | 'count' | 'avg' | 'min' | 'max' | 'gauge';
    }
  ): void {
    const context: MetricLogContext = {
      ...this.createBaseContext(requestContext),
      metric: options.metric,
      value: options.value,
      unit: options.unit,
      tags: options.tags,
      aggregation: options.aggregation,
    };

    this.writeLog('info', {
      level: 'info',
      message,
      context,
    });
  }

  /**
   * Start performance tracking for an operation
   */
  startPerformanceTracking(operationId: string): void {
    if (!this.config.enablePerformanceTracking) return;
    this.performanceMarks.set(operationId, performance.now());
  }

  /**
   * End performance tracking and return metrics
   */
  endPerformanceTracking(operationId: string): PerformanceMetrics | undefined {
    if (!this.config.enablePerformanceTracking) return undefined;

    const startTime = this.performanceMarks.get(operationId);
    if (!startTime) return undefined;

    const endTime = performance.now();
    const duration = endTime - startTime;

    this.performanceMarks.delete(operationId);

    return {
      duration,
      startTime,
      endTime,
    };
  }

  /**
   * Clear all performance marks
   */
  clearPerformanceMarks(): void {
    this.performanceMarks.clear();
  }

  /**
   * Update configuration
   */
  updateConfig(config: Partial<StructuredLoggerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /**
   * Get current configuration
   */
  getConfig(): Readonly<StructuredLoggerConfig> {
    return { ...this.config };
  }
}

/**
 * Global structured logger instance
 */
export const structuredLogger = new StructuredLogger();

/**
 * Convenience methods for common log levels
 */
export const logService = {
  info: (
    message: string,
    context: RequestContext,
    options: Parameters<StructuredLogger['service']>[3]
  ) => structuredLogger.service('info', message, context, options),

  warn: (
    message: string,
    context: RequestContext,
    options: Parameters<StructuredLogger['service']>[3]
  ) => structuredLogger.service('warn', message, context, options),

  error: (
    message: string,
    context: RequestContext,
    options: Parameters<StructuredLogger['service']>[3]
  ) => structuredLogger.service('error', message, context, options),

  debug: (
    message: string,
    context: RequestContext,
    options: Parameters<StructuredLogger['service']>[3]
  ) => structuredLogger.service('debug', message, context, options),
};

export const logIPC = {
  request: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['ipc']>[3], 'direction'>
  ) =>
    structuredLogger.ipc('debug', message, context, {
      ...options,
      direction: 'request',
    }),

  response: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['ipc']>[3], 'direction'>
  ) =>
    structuredLogger.ipc('debug', message, context, {
      ...options,
      direction: 'response',
    }),

  error: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['ipc']>[3], 'direction'>
  ) =>
    structuredLogger.ipc('error', message, context, {
      ...options,
      direction: 'error',
    }),
};

export const logDatabase = {
  query: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['database']>[3], 'operation'>
  ) =>
    structuredLogger.database('debug', message, context, {
      ...options,
      operation: 'query',
    }),

  insert: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['database']>[3], 'operation'>
  ) =>
    structuredLogger.database('debug', message, context, {
      ...options,
      operation: 'insert',
    }),

  update: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['database']>[3], 'operation'>
  ) =>
    structuredLogger.database('debug', message, context, {
      ...options,
      operation: 'update',
    }),

  delete: (
    message: string,
    context: RequestContext,
    options: Omit<Parameters<StructuredLogger['database']>[3], 'operation'>
  ) =>
    structuredLogger.database('debug', message, context, {
      ...options,
      operation: 'delete',
    }),
};
