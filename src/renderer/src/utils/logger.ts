// SPDX-License-Identifier: EUPL-1.2
/**
 * Frontend logging utility that integrates with the backend logger
 * Provides similar API to the backend logger but forwards logs to the main process
 */
import { frontendLogger } from '../../services/FrontendLogger';

// LogLevel types: 'debug' | 'info' | 'warn' | 'error'
type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LoggerOptions {
  level: LogLevel;
  timestamp: boolean;
  console: boolean;
  sendToMain: boolean;
}

// Determine if we're in development mode
const isDevelopment =
  process.env.NODE_ENV === 'development' ||
  (typeof window !== 'undefined' && window.location.hostname === 'localhost');

/**
 * Logger wrapper that provides compatibility with the simpler logger API
 * while leveraging the more powerful FrontendLogger implementation
 */
class RendererLogger {
  constructor() {
    // Configure the frontend logger with appropriate settings
    frontendLogger.setOptions({
      level: isDevelopment ? 'debug' : 'info',
      consoleOutput: true,
      forwardToBackend: true,
    });
  }

  /**
   * Format log message with timestamp (for legacy compatibility)
   */
  formatLogMessage(
    level: string,
    message: string,
    data: Record<string, any> = {}
  ): string {
    const timestamp = `[${new Date().toISOString()}] `;
    const dataStr =
      data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
    return `${timestamp}${level.toUpperCase()}: ${message}${
      dataStr ? ' ' + dataStr : ''
    }`;
  }

  /**
   * Log info message
   */
  info(message: string, data: Record<string, any> = {}): void {
    frontendLogger.info(message, data);
  }

  /**
   * Log warning message
   */
  warn(message: string, data: Record<string, any> = {}): void {
    frontendLogger.warn(message, data);
  }

  /**
   * Log error message
   */
  error(message: string | Error, data: Record<string, any> = {}): void {
    frontendLogger.error(message, data);
  }

  /**
   * Log debug message
   */
  debug(message: string, data: Record<string, any> = {}): void {
    frontendLogger.debug(message, data);
  }

  /**
   * Set logger options
   */
  setOptions(options: Partial<LoggerOptions>): void {
    // Map simple options to FrontendLogger options
    const mappedOptions = {
      level: options.level,
      consoleOutput: options.console,
      forwardToBackend: options.sendToMain,
    };

    frontendLogger.setOptions(mappedOptions);
  }

  /**
   * Get current logger options
   */
  getOptions(): LoggerOptions {
    // Return default options since we can't access private properties
    // This maintains API compatibility but uses sensible defaults
    return {
      level: isDevelopment ? 'debug' : 'info',
      timestamp: true,
      console: true,
      sendToMain: true,
    };
  }
}

// Export singleton instance
export const logger = new RendererLogger();

// Also export as default for ESM compatibility
export default logger;
