// SPDX-License-Identifier: EUPL-1.2
/**
 * TypeScript definitions for logger-related types
 */

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';

export interface LogFileOptions {
  enabled: boolean;
  path?: string;
  rotationInterval?: 'daily' | 'weekly' | 'monthly';
  maxSize?: number; // in MB
}

export interface LogOptions {
  timestamp?: boolean;
  level?: LogLevel;
  file?: LogFileOptions;
  console?: boolean;
}

export interface Logger {
  // Synchronous methods
  info(message: string, data?: Record<string, any>): void;
  warn(message: string, data?: Record<string, any>): void;
  error(message: string | Error, data?: Record<string, any>): void;
  debug(message: string, data?: Record<string, any>): void;

  // Asynchronous methods
  infoAsync(message: string, data?: Record<string, any>): Promise<void>;
  warnAsync(message: string, data?: Record<string, any>): Promise<void>;
  errorAsync(
    message: string | Error,
    data?: Record<string, any>
  ): Promise<void>;
  debugAsync(message: string, data?: Record<string, any>): Promise<void>;

  // Configuration
  setOptions(options: LogOptions): void;
  getOptions(): LogOptions;

  // Directory information
  getLogDirectory(): string;
  getCurrentLogFile(): string | null;
}
