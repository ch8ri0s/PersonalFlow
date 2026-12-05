// SPDX-License-Identifier: EUPL-1.2
/**
 * Frontend Logger Service
 * Captures client-side logs and forwards them to the backend
 * Includes rate limiting to prevent log flooding and CSP violation reporting
 */
/// <reference path="../src/types/window.d.ts" />
import { LogLevel } from '../../types/logger';
import {
  sanitizeLogMessage,
  hashString,
} from '../../utils/security/inputSanitization';

interface FrontendLogOptions {
  level?: LogLevel;
  forwardToBackend?: boolean;
  maxQueueSize?: number;
  batchInterval?: number; // in milliseconds
  consoleOutput?: boolean; // whether to output logs to console
  enableRateLimiting?: boolean; // enable rate limiting for error logs
  maxLogsPerMinute?: number; // max logs per minute per level
  maxRepeatedErrors?: number; // max repeated identical errors
}

interface LogEntry {
  level: LogLevel;
  message: string;
  data?: Record<string, unknown>;
  timestamp: string;
  context?: string;
  userId?: string;
  sessionId?: string;
}

interface RateLimitEntry {
  count: number;
  firstSeen: number;
  lastSeen: number;
}

interface LogRateTracker {
  [level: string]: {
    count: number;
    resetTime: number;
  };
}

// Logger API interface

interface _LoggerAPI {
  log: (
    level: string,
    message: string,
    data?: Record<string, unknown>
  ) => Promise<unknown>;
}

/**
 * Serialize a primitive value for IPC transfer
 */
function serializePrimitive(data: unknown): unknown {
  if (typeof data === 'function') return '[Function]';
  if (typeof data === 'symbol') return data.toString();
  if (typeof data === 'bigint') return data.toString();
  return data;
}

/**
 * Serialize special object types for IPC transfer
 */
function serializeSpecialObject(data: object): unknown | null {
  if (data instanceof Error) {
    return { name: data.name, message: data.message, stack: data.stack };
  }
  if (data instanceof Date) return data.toISOString();
  if (data instanceof RegExp) return data.toString();
  if (typeof Node !== 'undefined' && data instanceof Node) return '[DOM Node]';
  return null; // Not a special object
}

/**
 * Safely serialize data for IPC transfer
 * Handles circular references and non-serializable objects
 */
function safeSerialize(data: unknown): unknown {
  if (data === null || data === undefined) return data;

  // Handle primitive types
  if (typeof data !== 'object') {
    return serializePrimitive(data);
  }

  // Handle special object types
  const specialResult = serializeSpecialObject(data);
  if (specialResult !== null) return specialResult;

  // Handle arrays
  if (Array.isArray(data)) {
    return data.map((item) => safeSerialize(item));
  }

  // Handle plain objects
  const seen = new WeakSet();
  return safeSerializeObject(data as Record<string, unknown>, seen);
}

/**
 * Serialize a single value in an object for IPC transfer
 * @returns serialized value
 */
/* eslint-disable security/detect-object-injection */
function serializeValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return serializePrimitive(value);

  const specialResult = serializeSpecialObject(value);
  if (specialResult !== null) return specialResult;

  if (Array.isArray(value)) {
    return value.map((item) => safeSerialize(item));
  }

  if (seen.has(value as object)) {
    return { _circular: true };
  }

  return safeSerializeObject(value as Record<string, unknown>, seen);
}

function safeSerializeObject(
  obj: Record<string, unknown>,
  seen: WeakSet<object>
): Record<string, unknown> {
  // Check for circular reference
  if (seen.has(obj)) {
    return { _circular: true };
  }
  seen.add(obj);

  const result: Record<string, unknown> = {};

  for (const key of Object.keys(obj)) {
    try {
      result[key] = serializeValue(obj[key], seen);
    } catch {
      result[key] = '[Unserializable]';
    }
  }

  return result;
}
/* eslint-enable security/detect-object-injection */

export class FrontendLogger {
  private static instance: FrontendLogger;
  private options: FrontendLogOptions;
  private logQueue: LogEntry[] = [];

  private batchTimer: NodeJS.Timeout | null = null;
  private readonly sessionId: string;
  private userId: string | null = null;
  private rateLimitTracker: LogRateTracker = {};
  private readonly errorHashTracker: Map<string, RateLimitEntry> = new Map();
  private readonly cspViolationsReported: Set<string> = new Set();

  // Default options
  private readonly defaultOptions: FrontendLogOptions = {
    level: 'info',
    forwardToBackend: true,
    maxQueueSize: 100,
    batchInterval: 10000, // 10 seconds
    consoleOutput: true,
    enableRateLimiting: true,
    maxLogsPerMinute: 100,
    maxRepeatedErrors: 5,
  };

  private constructor() {
    this.options = { ...this.defaultOptions };
    this.sessionId = this.generateSessionId();
    this.startBatchTimer();
    // Initialize CSP reporting when logger is created
    if (typeof window !== 'undefined') {
      // Defer CSP initialization to avoid blocking constructor
      setTimeout(() => this.initializeCSPReporting(), 0);
    }
  }

  /**
   * Get the singleton instance of FrontendLogger
   */
  public static getInstance(): FrontendLogger {
    if (!FrontendLogger.instance) {
      FrontendLogger.instance = new FrontendLogger();
    }
    return FrontendLogger.instance;
  }

  /**
   * Set the user ID for log context
   */
  public setUserId(userId: string | null): void {
    this.userId = userId;
  }

  /**
   * Update logger options
   */
  public setOptions(options: Partial<FrontendLogOptions>): void {
    this.options = { ...this.options, ...options };

    // Restart batch timer if interval changed
    if (options.batchInterval && this.batchTimer) {
      this.stopBatchTimer();
      this.startBatchTimer();
    }
  }

  /**
   * Start the batch timer for sending logs to backend
   */
  private startBatchTimer(): void {
    if (this.options.forwardToBackend && !this.batchTimer) {
      this.batchTimer = setInterval(() => {
        this.flushLogsToBackend().catch(() => {
          // Silently ignore - flushLogsToBackend already handles errors internally
        });
      }, this.options.batchInterval);
    }
  }

  /**
   * Stop the batch timer
   */
  private stopBatchTimer(): void {
    if (this.batchTimer) {
      clearInterval(this.batchTimer);
      this.batchTimer = null;
    }
  }

  /**
   * Generate a unique session ID
   */
  private generateSessionId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substring(2);
  }

  /**
   * Check if log should be rate limited
   * Returns true if log should be allowed, false if rate limited
   */
  /* eslint-disable sonarjs/cognitive-complexity, security/detect-object-injection */
  private checkRateLimit(level: LogLevel, message: string): boolean {
    if (!this.options.enableRateLimiting) {
      return true;
    }

    const now = Date.now();
    const oneMinute = 60 * 1000;

    // Check per-level rate limit
    if (!this.rateLimitTracker[level]) {
      this.rateLimitTracker[level] = {
        count: 0,
        resetTime: now + oneMinute,
      };
    }

    const levelTracker = this.rateLimitTracker[level];

    // Reset counter if window expired
    if (now > levelTracker.resetTime) {
      levelTracker.count = 0;
      levelTracker.resetTime = now + oneMinute;
    }

    // Check if limit exceeded
    const maxLogs = this.options.maxLogsPerMinute || 100;
    if (levelTracker.count >= maxLogs) {
      // Log rate limit warning once per window
      if (levelTracker.count === maxLogs) {
        this.logToConsole(
          'warn',
          `Rate limit reached for ${level} logs (${maxLogs}/min). Throttling additional logs.`
        );
      }
      // Keep counting dropped logs so the warning above fires only once
      levelTracker.count++;
      return false;
    }

    // Increment counter
    levelTracker.count++;

    // Check for repeated identical errors
    if (level === 'error') {
      const errorHash = hashString(message);
      const errorEntry = this.errorHashTracker.get(errorHash);

      if (errorEntry) {
        const maxRepeated = this.options.maxRepeatedErrors || 5;
        if (errorEntry.count >= maxRepeated) {
          // Log throttle message once
          if (errorEntry.count === maxRepeated) {
            this.logToConsole(
              'warn',
              `Repeated error throttled: "${message.substring(0, 50)}..." (${maxRepeated}+ occurrences)`
            );
          }
          errorEntry.count++;
          errorEntry.lastSeen = now;
          return false;
        }
        errorEntry.count++;
        errorEntry.lastSeen = now;
      } else {
        this.errorHashTracker.set(errorHash, {
          count: 1,
          firstSeen: now,
          lastSeen: now,
        });
      }

      // Clean up old error hashes (older than 5 minutes)
      const fiveMinutes = 5 * 60 * 1000;
      const entriesToDelete: string[] = [];
      this.errorHashTracker.forEach((entry, hash) => {
        if (now - entry.lastSeen > fiveMinutes) {
          entriesToDelete.push(hash);
        }
      });
      entriesToDelete.forEach((hash) => this.errorHashTracker.delete(hash));
    }

    return true;
  }

  /**
   * Initialize CSP violation reporting
   */
  public initializeCSPReporting(): void {
    if (typeof document === 'undefined') {
      return;
    }

    document.addEventListener('securitypolicyviolation', (e) => {
      const violationKey = `${e.blockedURI}:${e.violatedDirective}`;

      // Deduplicate CSP violations
      if (this.cspViolationsReported.has(violationKey)) {
        return;
      }

      this.cspViolationsReported.add(violationKey);

      this.error('CSP Violation Detected', {
        blockedURI: e.blockedURI,
        violatedDirective: e.violatedDirective,
        originalPolicy: e.originalPolicy,
        disposition: e.disposition,
        documentURI: e.documentURI,
        sourceFile: e.sourceFile,
        lineNumber: e.lineNumber,
        columnNumber: e.columnNumber,
      });
    });
  }

  /**
   * Create a log entry
   */
  private createLogEntry(
    level: LogLevel,
    message: string,
    data?: Record<string, any>
  ): LogEntry {
    return {
      level,
      message,
      data,
      timestamp: new Date().toISOString(),
      context: 'frontend',
      userId: this.userId || undefined,
      sessionId: this.sessionId,
    };
  }

  /**
   * Add log entry to queue
   */
  private queueLog(entry: LogEntry): void {
    // Add to queue
    this.logQueue.push(entry);

    // Enforce max queue size
    if (
      this.options.maxQueueSize &&
      this.logQueue.length > this.options.maxQueueSize
    ) {
      this.logQueue.shift(); // Remove oldest entry
    }

    // Immediately flush if batch size gets too large
    if (this.logQueue.length >= this.options.maxQueueSize! / 2) {
      this.flushLogsToBackend();
    }
  }

  /**
   * Send logs to backend
   */
  public async flushLogsToBackend(): Promise<void> {
    if (!this.options.forwardToBackend || this.logQueue.length === 0) {
      return;
    }

    const logs = [...this.logQueue];
    this.logQueue = [];

    try {
      // Use window.kg.log for individual logs to ensure compatibility
      // with the existing IPC handler in systemHandlers
      for (const log of logs) {
        if (window.kg) {
          // Safely serialize data to avoid IPC structured clone errors
          const safeData = safeSerialize({
            ...log.data,
            sessionId: log.sessionId,
            userId: log.userId,
            context: log.context,
            timestamp: log.timestamp,
          }) as Record<string, unknown>;

          await window.kg.system('log', {
            level: log.level,
            message: log.message,
            data: safeData,
          });
        }
      }
    } catch (error) {
      // Log the error in a safe way - only to console to avoid infinite loop
      if (this.options.consoleOutput) {
        // eslint-disable-next-line no-console
        console.error('Failed to send logs to backend', error);
      }
      // Don't put logs back in queue to avoid repeated failures
    }
  }

  /**
   * Safely log to console if enabled
   */
  private logToConsole(level: LogLevel, message: string, data?: any): void {
    if (this.options.consoleOutput) {
      // eslint-disable-next-line no-console
      const consoleMethod = console[level] || console.log;
      if (data === undefined) {
        consoleMethod(message);
      } else {
        consoleMethod(message, data);
      }
    }
  }

  /**
   * Log debug message
   */
  public debug(message: string, data?: Record<string, any>): void {
    if (this.shouldLog('debug') && this.checkRateLimit('debug', message)) {
      const sanitizedMessage = sanitizeLogMessage(message);
      this.logToConsole('debug', sanitizedMessage, data);
      const logEntry = this.createLogEntry('debug', sanitizedMessage, data);
      this.queueLog(logEntry);
    }
  }

  /**
   * Log info message
   */
  public info(message: string, data?: Record<string, any>): void {
    if (this.shouldLog('info') && this.checkRateLimit('info', message)) {
      const sanitizedMessage = sanitizeLogMessage(message);
      this.logToConsole('info', sanitizedMessage, data);
      const logEntry = this.createLogEntry('info', sanitizedMessage, data);
      this.queueLog(logEntry);
    }
  }

  /**
   * Log warning message
   */
  public warn(message: string, data?: Record<string, any>): void {
    if (this.shouldLog('warn') && this.checkRateLimit('warn', message)) {
      const sanitizedMessage = sanitizeLogMessage(message);
      this.logToConsole('warn', sanitizedMessage, data);
      const logEntry = this.createLogEntry('warn', sanitizedMessage, data);
      this.queueLog(logEntry);
    }
  }

  /**
   * Log error message
   */
  public error(message: string | Error, data?: Record<string, any>): void {
    const errorMessage = message instanceof Error ? message.message : message;

    if (this.shouldLog('error') && this.checkRateLimit('error', errorMessage)) {
      const sanitizedMessage = sanitizeLogMessage(errorMessage);
      const errorData =
        message instanceof Error ? { ...data, stack: message.stack } : data;

      this.logToConsole('error', sanitizedMessage, errorData);

      const logEntry = this.createLogEntry(
        'error',
        sanitizedMessage,
        errorData
      );
      this.queueLog(logEntry);
    }
  }

  /**
   * Determine if the message should be logged based on the log level
   */
  private shouldLog(level: LogLevel): boolean {
    const logLevels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
    const configuredLevelIndex = logLevels.indexOf(
      this.options.level || 'info'
    );
    const messageLevelIndex = logLevels.indexOf(level);

    return messageLevelIndex >= configuredLevelIndex;
  }
}

// Export singleton instance
export const frontendLogger = FrontendLogger.getInstance();
