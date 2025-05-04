/**
 * Enhanced logging utility for the application with async support and file logging
 */
import { Logger, LogLevel, LogOptions, LogFileOptions } from '../types/logger';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { promisify } from 'util';

const appendFileAsync = promisify(fs.appendFile);
const mkdirAsync = promisify(fs.mkdir);

// Default options
const defaultOptions: LogOptions = {
  timestamp: true,
  level: 'info',
  console: true,
  file: {
    enabled: false,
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

    try {
      // Set log directory to app's user data path if in Electron environment
      this.logDir = app?.getPath
        ? path.join(app.getPath('userData'), 'logs')
        : path.join(process.cwd(), 'logs');
    } catch (e) {
      // Fallback if not in Electron environment
      this.logDir = path.join(process.cwd(), 'logs');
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
      )}-${String(date.getDate()).padStart(2, '0')}`;
    } else if (fileOptions.rotationInterval === 'weekly') {
      const firstDayOfWeek = new Date(
        date.setDate(date.getDate() - date.getDay())
      );
      datePart = `${firstDayOfWeek.getFullYear()}-W${Math.ceil(
        (firstDayOfWeek.getDate() + 1 + firstDayOfWeek.getDay()) / 7
      )}`;
    } else if (fileOptions.rotationInterval === 'monthly') {
      datePart = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
        2,
        '0'
      )}`;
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
      console.log(logMessage);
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
      console.log(logMessage);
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
      },
    };
  }

  getOptions(): LogOptions {
    return { ...this.options };
  }
}

// Export singleton instance
export const logger = new AppLogger();
