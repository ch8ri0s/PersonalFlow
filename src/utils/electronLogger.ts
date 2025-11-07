/**
 * electron-log based logger implementation following Electron best practices
 * Maintains backward compatibility with existing Logger interface
 */
import log from 'electron-log';
import { Logger, LogOptions } from '../types/logger';
import { app } from 'electron';
import * as path from 'path';

// Configure electron-log
function configureElectronLog(): void {
  const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'dev';

  // Set log level based on environment
  log.transports.file.level = 'debug';
  log.transports.console.level = isDev ? 'debug' : 'info';

  // Configure file transport
  if (isDev) {
    // Development: use .logs folder in project root
    log.transports.file.resolvePathFn = () => {
      const logDir = path.join(process.cwd(), '.logs');
      return path.join(logDir, 'main.log');
    };
  } else {
    // Production: use app support directory (electron-log default)
    // This will be: ~/Library/Logs/PersonalFlow CRM/main.log on macOS
    if (app && app.isReady()) {
      log.transports.file.resolvePathFn = () => {
        return path.join(app.getPath('logs'), 'main.log');
      };
    }
  }

  // Configure log rotation: 10MB max size
  log.transports.file.maxSize = 10 * 1024 * 1024; // 10MB

  // Format log messages with timestamp
  log.transports.file.format = '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}';
  log.transports.console.format = '[{y}-{m}-{d} {h}:{i}:{s}.{ms}] [{level}] {text}';

  // Catch errors at startup using errorHandler (replaces deprecated catchErrors)
  log.errorHandler.startCatching({
    showDialog: false,
    onError: (error) => {
      log.error('Uncaught error:', error);
    }
  });

  // Log unhandled promise rejections
  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled Promise Rejection:', reason);
  });
}

// Initialize configuration
configureElectronLog();

/**
 * Wrapper class implementing the Logger interface using electron-log
 */
class ElectronLoggerWrapper implements Logger {
  private options: LogOptions;

  constructor() {
    this.options = {
      timestamp: true,
      level: 'info',
      console: true,
      file: {
        enabled: true,
        rotationInterval: 'daily',
        maxSize: 10,
      },
    };
  }

  private formatData(data?: Record<string, any>): string {
    if (!data || Object.keys(data).length === 0) {
      return '';
    }
    return ' ' + JSON.stringify(data);
  }

  // Synchronous methods
  info(message: string, data: Record<string, any> = {}): void {
    log.info(message + this.formatData(data));
  }

  warn(message: string, data: Record<string, any> = {}): void {
    log.warn(message + this.formatData(data));
  }

  error(message: string | Error, data: Record<string, any> = {}): void {
    if (message instanceof Error) {
      log.error(message.message + this.formatData(data));
      if (message.stack) {
        log.error('Stack:', message.stack);
      }
    } else {
      log.error(message + this.formatData(data));
    }

    // Track error in analytics if available (async, don't block logging)
    this.trackErrorAnalytics(message, data).catch((analyticsError) => {
      log.debug('Analytics error tracking failed:', analyticsError.message);
    });
  }

  debug(message: string, data: Record<string, any> = {}): void {
    if (
      this.options.level !== 'debug' &&
      process.env.NODE_ENV === 'production'
    ) {
      return;
    }
    log.debug(message + this.formatData(data));
  }

  // Asynchronous methods (electron-log is already async-safe)
  async infoAsync(
    message: string,
    data: Record<string, any> = {}
  ): Promise<void> {
    this.info(message, data);
  }

  async warnAsync(
    message: string,
    data: Record<string, any> = {}
  ): Promise<void> {
    this.warn(message, data);
  }

  async errorAsync(
    message: string | Error,
    data: Record<string, any> = {}
  ): Promise<void> {
    this.error(message, data);
  }

  async debugAsync(
    message: string,
    data: Record<string, any> = {}
  ): Promise<void> {
    this.debug(message, data);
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

      if (!services || !services.analyticsService) {
        return;
      }

      const error = message instanceof Error ? message : new Error(message);

      await services.analyticsService.trackError(error, {
        service: data.service || 'unknown',
        action: data.action || 'unknown',
        ...data
      });
    } catch {
      // Silently ignore - analytics should never break logging
    }
  }

  // Configuration methods
  /* eslint-disable-next-line complexity -- Configuration method naturally has many conditional branches */
  setOptions(options: LogOptions): void {
    this.options = {
      ...this.options,
      ...options,
      file: {
        ...this.options.file,
        ...options.file,
        enabled: options.file?.enabled ?? this.options.file?.enabled ?? true,
      },
    };

    // Update electron-log configuration
    if (options.level) {
      log.transports.file.level = options.level;
      log.transports.console.level = options.level;
    }

    if (options.console !== undefined) {
      log.transports.console.level = options.console ? 'debug' : false;
    }

    if (options.file?.enabled !== undefined) {
      log.transports.file.level = options.file.enabled ? 'debug' : false;
    }
  }

  getOptions(): LogOptions {
    return { ...this.options };
  }

  /**
   * Get the current log directory path
   */
  getLogDirectory(): string {
    const isDev = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'dev';

    if (isDev) {
      return path.join(process.cwd(), '.logs');
    } else if (app && app.isReady()) {
      return app.getPath('logs');
    } else {
      // Fallback
      return path.join(process.cwd(), '.logs');
    }
  }

  /**
   * Get the current active log file path
   */
  getCurrentLogFile(): string | null {
    try {
      const logDir = this.getLogDirectory();
      return path.join(logDir, 'main.log');
    } catch {
      return null;
    }
  }
}

// Export singleton instance
export const logger = new ElectronLoggerWrapper();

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

// Export electron-log instance directly for advanced usage
export const electronLog = log;
