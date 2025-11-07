/**
 * Frontend Logger Service
 * Captures client-side logs and forwards them to the backend
 * Includes rate limiting to prevent log flooding and CSP violation reporting
 */
/// <reference path="../src/types/window.d.ts" />
import { LogLevel } from '../../types/logger';
import { sanitizeLogMessage, hashString } from '../../utils/security';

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
  data?: Record<string, any>;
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
// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface _LoggerAPI {
  log: (
    level: string,
    message: string,
    data?: Record<string, any>
  ) => Promise<any>;
}

export class FrontendLogger {
  private static instance: FrontendLogger;
  private options: FrontendLogOptions;
  private logQueue: LogEntry[] = [];
  // eslint-disable-next-line no-undef
  private batchTimer: NodeJS.Timeout | null = null;
  private sessionId: string;
  private userId: string | null = null;
  private rateLimitTracker: LogRateTracker = {};
  private errorHashTracker: Map<string, RateLimitEntry> = new Map();
  private cspViolationsReported: Set<string> = new Set();

  // Default options
  private defaultOptions: FrontendLogOptions = {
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
        this.flushLogsToBackend();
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
        resetTime: now + oneMinute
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
          lastSeen: now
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
      entriesToDelete.forEach(hash => this.errorHashTracker.delete(hash));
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
        columnNumber: e.columnNumber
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
          await window.kg.system('log', { level: log.level, message: log.message, data: {
            ...log.data,
            sessionId: log.sessionId,
            userId: log.userId,
            context: log.context,
            timestamp: log.timestamp,
          }});
        }
      }
    } catch (error) {
      // Log the error in a safe way
      this.logToConsole('error', 'Failed to send logs to backend', error);
      // Put logs back in queue
      this.logQueue = [...logs, ...this.logQueue];
    }
  }

  /**
   * Safely log to console if enabled
   */
  private logToConsole(level: LogLevel, message: string, data?: any): void {
    if (this.options.consoleOutput) {
      // eslint-disable-next-line no-console, security/detect-object-injection
      const consoleMethod = console[level] || console.log;
      consoleMethod(message, data);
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

      const logEntry = this.createLogEntry('error', sanitizedMessage, errorData);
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
