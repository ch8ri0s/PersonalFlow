/**
 * Frontend Logger Service
 * Captures client-side logs and forwards them to the backend
 */
/// <reference path="../src/types/window.d.ts" />
import { LogLevel } from '../../types/logger';

interface FrontendLogOptions {
  level?: LogLevel;
  forwardToBackend?: boolean;
  maxQueueSize?: number;
  batchInterval?: number; // in milliseconds
  consoleOutput?: boolean; // whether to output logs to console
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

  // Default options
  private defaultOptions: FrontendLogOptions = {
    level: 'info',
    forwardToBackend: true,
    maxQueueSize: 100,
    batchInterval: 10000, // 10 seconds
    consoleOutput: true,
  };

  private constructor() {
    this.options = { ...this.defaultOptions };
    this.sessionId = this.generateSessionId();
    this.startBatchTimer();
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
    if (this.shouldLog('debug')) {
      this.logToConsole('debug', message, data);
      const logEntry = this.createLogEntry('debug', message, data);
      this.queueLog(logEntry);
    }
  }

  /**
   * Log info message
   */
  public info(message: string, data?: Record<string, any>): void {
    if (this.shouldLog('info')) {
      this.logToConsole('info', message, data);
      const logEntry = this.createLogEntry('info', message, data);
      this.queueLog(logEntry);
    }
  }

  /**
   * Log warning message
   */
  public warn(message: string, data?: Record<string, any>): void {
    if (this.shouldLog('warn')) {
      this.logToConsole('warn', message, data);
      const logEntry = this.createLogEntry('warn', message, data);
      this.queueLog(logEntry);
    }
  }

  /**
   * Log error message
   */
  public error(message: string | Error, data?: Record<string, any>): void {
    if (this.shouldLog('error')) {
      const errorMessage = message instanceof Error ? message.message : message;
      const errorData =
        message instanceof Error ? { ...data, stack: message.stack } : data;

      this.logToConsole('error', errorMessage, errorData);

      const logEntry = this.createLogEntry('error', errorMessage, errorData);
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
