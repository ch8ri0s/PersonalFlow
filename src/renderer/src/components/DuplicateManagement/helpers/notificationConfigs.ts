// SPDX-License-Identifier: EUPL-1.2
/**
 * Notification Configurations
 *
 * Default configuration objects for different types of notifications.
 * These provide consistent IDs and durations across the application.
 */

export interface NotificationConfig {
  id: string;
  duration?: number;
}

/**
 * Notification configuration for merge success
 */
export const MERGE_SUCCESS_CONFIG: NotificationConfig = {
  id: 'merge-success',
  duration: 5000,
};

/**
 * Notification configuration for undo success
 */
export const UNDO_SUCCESS_CONFIG: NotificationConfig = {
  id: 'undo-success',
  duration: 5000,
};

/**
 * Notification configuration for merge warning
 */
export const MERGE_WARNING_CONFIG: NotificationConfig = {
  id: 'merge-warning',
  duration: 6000,
};

/**
 * Notification configuration for merge info
 */
export const MERGE_INFO_CONFIG: NotificationConfig = {
  id: 'merge-info',
  duration: 4000,
};

/**
 * Notification configuration for merge loading
 */
export const MERGE_LOADING_CONFIG: NotificationConfig = {
  id: 'merge-loading',
};

/**
 * Notification configuration for dismiss success
 */
export const DISMISS_SUCCESS_CONFIG: NotificationConfig = {
  id: 'dismiss-success',
  duration: 4000,
};

/**
 * Notification configuration for dismiss error
 */
export const DISMISS_ERROR_CONFIG: NotificationConfig = {
  id: 'dismiss-error',
  duration: 6000,
};

/**
 * Get merge error configuration based on operation type
 */
export const getMergeErrorConfig = (operation: string): NotificationConfig => {
  return {
    id: `merge-error-${operation}`,
    duration: 8000,
  };
};
