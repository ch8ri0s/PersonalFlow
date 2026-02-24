// SPDX-License-Identifier: EUPL-1.2
/**
 * Logger implementation using electron-log (industry standard)
 * This file now serves as a compatibility layer to the new electronLogger
 *
 * Migration: All logging now uses electron-log for better reliability and features
 */
import {
  logger as electronLogger,
  logError as electronLogError,
  logWarning as electronLogWarning,
  logDebug as electronLogDebug,
} from './electronLogger';

// Re-export the electron-log based logger as the default logger
export const logger = electronLogger;

/**
 * Utility functions for safe error logging
 * Re-exported from electronLogger for backward compatibility
 */
export const logError = electronLogError;
export const logWarning = electronLogWarning;
export const logDebug = electronLogDebug;
