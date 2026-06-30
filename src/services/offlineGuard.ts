// SPDX-License-Identifier: EUPL-1.2
/**
 * Offline guard utility for integration services.
 * Checks network connectivity before allowing network-dependent operations.
 *
 * Story 6-8: Offline Operation
 */

import type { ServiceResult } from '../utils/ServiceResultBuilder';
import { NetworkStatusService } from './NetworkStatusService.js';
import { OfflineQueueService } from './OfflineQueueService.js';

/**
 * Check if the app is online. If offline, return an error result
 * and optionally enqueue the operation for later.
 */
export function checkConnectivityOrFail<T>(
  networkStatusService: NetworkStatusService,
  feature_name: string
): ServiceResult<T> | null {
  if (networkStatusService.isOnline()) {
    return null; // Online - proceed normally
  }

  return {
    success: false,
    error: `${feature_name} requires network connectivity. The operation will be queued and retried when you are back online.`,
    code: 503, // Service Unavailable - network offline
  };
}

/**
 * Check connectivity and enqueue the operation if offline.
 * Returns the offline error result, or null if online.
 */
export function checkConnectivityOrEnqueue<T>(options: {
  networkStatusService: NetworkStatusService;
  offlineQueueService: OfflineQueueService;
  feature_name: string;
  operation_type: string;
  payload: Record<string, unknown>;
}): ServiceResult<T> | null {
  if (options.networkStatusService.isOnline()) {
    return null; // Online - proceed normally
  }

  options.offlineQueueService.enqueue({
    type: options.operation_type,
    payload: options.payload,
  });

  return {
    success: false,
    error: `${options.feature_name} requires network connectivity. Your request has been queued and will be processed when connectivity returns.`,
    code: 503, // Service Unavailable - network offline
  };
}
