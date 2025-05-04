/**
 * Frontend logging utility that integrates with the backend logger
 * Provides similar API to the backend logger but forwards logs to the main process
 */
import { frontendLogger } from '../../services/FrontendLogger';

// LogLevel types: 'debug' | 'info' | 'warn' | 'error'

// Determine if we're in development mode
const isDevelopment =
  process.env.NODE_ENV === 'development' ||
  window.location.hostname === 'localhost';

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
  formatLogMessage(level, message, data) {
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
  info(message, data = {}) {
    frontendLogger.info(message, data);
  }

  /**
   * Log warning message
   */
  warn(message, data = {}) {
    frontendLogger.warn(message, data);
  }

  /**
   * Log error message
   */
  error(message, data = {}) {
    frontendLogger.error(message, data);
  }

  /**
   * Log debug message
   */
  debug(message, data = {}) {
    frontendLogger.debug(message, data);
  }

  /**
   * Set logger options
   */
  setOptions(options) {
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
  getOptions() {
    // This is a simplified version since the actual options are in the FrontendLogger
    return {
      level: frontendLogger.options?.level || 'info',
      timestamp: true,
      console: frontendLogger.options?.consoleOutput || true,
      sendToMain: frontendLogger.options?.forwardToBackend || true,
    };
  }
}

// Export singleton instance
export const logger = new RendererLogger();

// Also export as default for ESM compatibility
export default logger;
