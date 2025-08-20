/* eslint-disable no-console */
/**
 * Enhanced logging utility for the application with async support and file logging
 */
import { Logger, LogLevel, LogOptions, LogFileOptions } from '../types/logger';
import { app } from 'electron';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
// (removed self-import to avoid recursion)

const appendFileAsync = promisify(fs.appendFile);
const mkdirAsync = promisify(fs.mkdir);

// Default options
const defaultOptions: LogOptions = {
  timestamp: true,
  level: 'info',
  console: true,
  file: {
    enabled: true,
    rotationInterval: 'daily',
    maxSize: 10, // 10MB
  },
};

class AppLogger implements Logger {
  private options: LogOptions;
  private logDir: string;
  private currentLogFile: string | null = null;
  private writeQueue: Promise<any> = Promise.resolve();

  constructor() {
    this.options = { ...defaultOptions };

    // In development, use .logs folder for easier log access
    const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'dev';
    
    try {
      if (isDev) {
        // Use .logs folder in project root for development
        this.logDir = path.join(process.cwd(), '.logs');
      } else if (app && app.isReady()) {
        // Production: use app support directory
        this.logDir = path.join(app.getPath('userData'), 'logs');
      } else if (app) {
        // If app exists but not ready, wait for it to be ready
        this.logDir = isDev ? path.join(process.cwd(), '.logs') : path.join(app.getPath('userData'), 'logs');
        app.whenReady().then(() => {
          // Ensure directory is set up once app is ready
          this.logDir = isDev ? path.join(process.cwd(), '.logs') : path.join(app.getPath('userData'), 'logs');
        });
      } else {
        // Fallback for renderer process or when app is not available
        if (isDev) {
          this.logDir = path.join(process.cwd(), '.logs');
        } else {
          // Try to get userData path from process env or use app support location
          const userDataPath = process.env.APPDATA || process.env.HOME || process.env.USERPROFILE;
          if (userDataPath) {
            const appName = 'PersonalFlow CRM';
            this.logDir = path.join(userDataPath, appName, 'logs');
          } else {
            this.logDir = path.join(process.cwd(), '.logs');
          }
        }
      }
    } catch (error) {
      // Fallback based on environment
      console.warn('Failed to get userData path, using fallback location:', error);
      if (isDev) {
        this.logDir = path.join(process.cwd(), '.logs');
      } else {
        const userDataPath = process.env.APPDATA || process.env.HOME || process.env.USERPROFILE;
        if (userDataPath) {
          const appName = 'PersonalFlow CRM';
          this.logDir = path.join(userDataPath, appName, 'logs');
        } else {
          this.logDir = path.join(process.cwd(), '.logs');
        }
      }
    }
  }

  // Helper to format timestamp
  private getTimestamp(): string {
    return new Date().toISOString();
  }

  // Helper to create log message
  private formatLogMessage(
    level: LogLevel,
    message: string,
    data?: Record<string, any>
  ): string {
    const timestamp = this.options.timestamp ? `[${this.getTimestamp()}] ` : '';
    const dataStr =
      data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
    return `${timestamp}${level.toUpperCase()}: ${message}${
      dataStr ? ' ' + dataStr : ''
    }`;
  }

  // Ensure log directory exists
  private async ensureLogDirectory(): Promise<void> {
    if (!fs.existsSync(this.logDir)) {
      await mkdirAsync(this.logDir, { recursive: true });
    }
  }

  // Get current log file path based on rotation settings
  private getLogFilePath(): string {
    const fileOptions = this.options.file as LogFileOptions;
    const date = new Date();

    let datePart = '';
    if (fileOptions.rotationInterval === 'daily') {
      datePart = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(date.getDate()).padStart(2, '0')}-${String(date.getHours()).padStart(2, '0')}h`;
    } else if (fileOptions.rotationInterval === 'weekly') {
      const firstDayOfWeek = new Date(
        date.setDate(date.getDate() - date.getDay())
      );
      datePart = `${firstDayOfWeek.getFullYear()}-W${Math.ceil(
        (firstDayOfWeek.getDate() + 1 + firstDayOfWeek.getDay()) / 7
      )}-${String(date.getHours()).padStart(2, '0')}h`;
    } else if (fileOptions.rotationInterval === 'monthly') {
      datePart = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(date.getHours()).padStart(2, '0')}h`;
    }

    return path.join(this.logDir, `app-${datePart}.log`);
  }

  // Write to log file
  private async writeToFile(message: string): Promise<void> {
    if (!this.options.file?.enabled) return;

    try {
      await this.ensureLogDirectory();

      // Update log file path if needed
      const logFilePath = this.getLogFilePath();
      if (this.currentLogFile !== logFilePath) {
        this.currentLogFile = logFilePath;
      }

      // Add to write queue to prevent race conditions
      this.writeQueue = this.writeQueue
        .then(() =>
          appendFileAsync(this.currentLogFile as string, message + '\n')
        )
        .catch((err) => {
          // Fall back to console if file write fails
          console.error('Error writing to log file:', err);
        });

      await this.writeQueue;
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  // Synchronous log methods
  info(message: string, data: Record<string, any> = {}): void {
    const logMessage = this.formatLogMessage('info', message, data);
    if (this.options.console) {
      console.info(logMessage);
    }
    // Trigger async write but don't wait
    this.writeToFile(logMessage);
  }

  warn(message: string, data: Record<string, any> = {}): void {
    const logMessage = this.formatLogMessage('warn', message, data);
    if (this.options.console) {
      console.warn(logMessage);
    }
    this.writeToFile(logMessage);
  }

  error(message: string | Error, data: Record<string, any> = {}): void {
    const errorMessage = message instanceof Error ? message.message : message;
    const logMessage = this.formatLogMessage('error', errorMessage, data);

    if (this.options.console) {
      console.error(logMessage);
      if (message instanceof Error && message.stack) {
        console.error(`Stack: ${message.stack}`);
      }
    }

    // Include stack trace in file log
    let fileMessage = logMessage;
    if (message instanceof Error && message.stack) {
      fileMessage += `\nStack: ${message.stack}`;
    }

    this.writeToFile(fileMessage);

    // Track error in analytics if available (async, don't block logging)
    this.trackErrorAnalytics(message, data).catch((analyticsError) => {
      // Silently ignore analytics errors to avoid infinite loops
      console.debug('Analytics error tracking failed:', analyticsError.message);
    });
  }

  /**
   * Track error in analytics service asynchronously
   */
  private async trackErrorAnalytics(
    message: string | Error, 
    data: Record<string, any> = {}
  ): Promise<void> {
    try {
      // Only track in main process (not renderer)
      if (typeof window !== 'undefined') {
        return;
      }

      // Dynamically import to avoid circular dependencies
      const { getServices } = await import('../electron/serviceManager');
      const services = getServices();
      
      if (!services.analyticsService) {
        return;
      }

      const error = message instanceof Error ? message : new Error(message);
      
      await services.analyticsService.trackError({
        error,
        context: data,
        service: data.service || 'unknown',
        action: data.action || 'unknown'
      });
    } catch (trackingError) {
      // Silently ignore - analytics should never break logging
    }
  }

  debug(message: string, data: Record<string, any> = {}): void {
    if (
      this.options.level !== 'debug' &&
      process.env.NODE_ENV === 'production'
    ) {
      return;
    }

    const logMessage = this.formatLogMessage('debug', message, data);
    if (this.options.console) {
      console.debug(logMessage);
    }
    this.writeToFile(logMessage);
  }

  // Asynchronous log methods
  async infoAsync(
    message: string,
    data: Record<string, any> = {}
  ): Promise<void> {
    const logMessage = this.formatLogMessage('info', message, data);
    if (this.options.console) {
      console.info(logMessage);
    }
    await this.writeToFile(logMessage);
  }

  async warnAsync(
    message: string,
    data: Record<string, any> = {}
  ): Promise<void> {
    const logMessage = this.formatLogMessage('warn', message, data);
    if (this.options.console) {
      console.warn(logMessage);
    }
    await this.writeToFile(logMessage);
  }

  async errorAsync(
    message: string | Error,
    data: Record<string, any> = {}
  ): Promise<void> {
    const errorMessage = message instanceof Error ? message.message : message;
    const logMessage = this.formatLogMessage('error', errorMessage, data);

    if (this.options.console) {
      console.error(logMessage);
      if (message instanceof Error && message.stack) {
        console.error(`Stack: ${message.stack}`);
      }
    }

    // Include stack trace in file log
    let fileMessage = logMessage;
    if (message instanceof Error && message.stack) {
      fileMessage += `\nStack: ${message.stack}`;
    }

    await this.writeToFile(fileMessage);
  }

  async debugAsync(
    message: string,
    data: Record<string, any> = {}
  ): Promise<void> {
    if (
      this.options.level !== 'debug' &&
      process.env.NODE_ENV === 'production'
    ) {
      return;
    }

    const logMessage = this.formatLogMessage('debug', message, data);
    if (this.options.console) {
      console.debug(logMessage);
    }
    await this.writeToFile(logMessage);
  }

  // Configuration methods
  setOptions(options: LogOptions): void {
    this.options = {
      ...this.options,
      ...options,
      file: {
        ...this.options.file,
        ...options.file,
        enabled: options.file && typeof options.file.enabled === 'boolean' ? options.file.enabled : true,
      },
    };
  }

  getOptions(): LogOptions {
    return { ...this.options };
  }

  /**
   * Get the current log directory path
   */
  getLogDirectory(): string {
    return this.logDir;
  }

  /**
   * Get the current active log file path
   */
  getCurrentLogFile(): string | null {
    return this.currentLogFile;
  }
}

// Export singleton instance
export const logger = new AppLogger();

/**
 * Utility functions for safe error logging
 */
export const logError = (message: string, error: unknown, context?: Record<string, any>): void => {
  const errorDetails = error instanceof Error 
    ? { error: error.message, stack: error.stack }
    : { error: String(error) };
  
  logger.error(message, { ...errorDetails, ...context });
};

export const logWarning = (message: string, error: unknown, context?: Record<string, any>): void => {
  const errorDetails = error instanceof Error 
    ? { error: error.message, stack: error.stack }
    : { error: String(error) };
  
  logger.warn(message, { ...errorDetails, ...context });
};

export const logDebug = (message: string, error: unknown, context?: Record<string, any>): void => {
  const errorDetails = error instanceof Error 
    ? { error: error.message, stack: error.stack }
    : { error: String(error) };
  
  logger.debug(message, { ...errorDetails, ...context });
};
