// SPDX-License-Identifier: EUPL-1.2
/**
 * Utility to wrap async operations with a timeout
 */
import { logger } from '../../utils/logger';

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operation: string = 'Operation'
): Promise<T | null> {
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error(`${operation} timed out after ${timeoutMs}ms`)),
      timeoutMs
    )
  );

  try {
    return await Promise.race([promise, timeoutPromise]);
  } catch (error) {
    if (error instanceof Error && error.message.includes('timed out')) {
      logger.warn(`[TIMEOUT] ${operation}: ${error.message}`);
      return null;
    }
    throw error;
  }
}

export function createTimeoutWrapper(defaultTimeoutMs: number = 5000) {
  return function <T>(
    promise: Promise<T>,
    operation?: string,
    customTimeoutMs?: number
  ): Promise<T | null> {
    return withTimeout(promise, customTimeoutMs || defaultTimeoutMs, operation);
  };
}
