// SPDX-License-Identifier: EUPL-1.2
/**
 * Helper functions for VirtualizedDataTable
 * Extracted to reduce file complexity
 */

import type {
  ColumnVisibilityState,
  SortingState,
} from '@tanstack/react-table';
import { logger } from '../../utils/logger';
import { settingsClient } from '../../ipc/clients';

export interface TableSettings {
  columnVisibility: ColumnVisibilityState;
  sorting: SortingState;
  pageSize: number;
  columnSizing: Record<string, number>;
}

/** Shared page-size options used across all table pagination controls and settings */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

/** Estimated row heights per density mode for virtualizer hints */
export const ROW_HEIGHT_COMFORTABLE = 60;
export const ROW_HEIGHT_COMPACT = 44;
/** Taller row heights for tables with avatars (e.g. contacts) */
export const ROW_HEIGHT_AVATAR_COMFORTABLE = 64;
export const ROW_HEIGHT_AVATAR_COMPACT = 48;

const STORAGE_PREFIX = 'personalflow-table-settings-';

/**
 * Load persisted table settings from localStorage
 */
export const loadSettings = (key?: string): Partial<TableSettings> => {
  if (!key) return {};

  try {
    const stored = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    return stored ? JSON.parse(stored) : {};
  } catch (error) {
    logger.warn(
      'Failed to load table settings:',
      error instanceof Error ? error : { error }
    );
    return {};
  }
};

/**
 * Save table settings to localStorage
 */
export const saveSettings = (
  key: string | undefined,
  settings: Partial<TableSettings>,
  onSettingsChange?: (settings: TableSettings) => void
): void => {
  if (!key) return;

  try {
    const currentSettings = loadSettings(key);
    const newSettings = { ...currentSettings, ...settings };
    localStorage.setItem(
      `${STORAGE_PREFIX}${key}`,
      JSON.stringify(newSettings)
    );
    onSettingsChange?.(newSettings as TableSettings);
  } catch (error) {
    logger.warn(
      'Failed to save table settings:',
      error instanceof Error ? error : { error }
    );
  }
};

/**
 * Load settings from backend via IPC
 */
export const loadBackendSettings = async (
  defaultPageSize: number
): Promise<number> => {
  try {
    const response = await settingsClient.getAll();
    if (response?.success && response.data) {
      return (response.data.contactsPerPage as number) || defaultPageSize;
    }
  } catch (error) {
    logger.warn(
      'Failed to load table settings:',
      error instanceof Error ? error : { error }
    );
  }
  return defaultPageSize;
};

/**
 * Update page size in backend settings (saves both contact and company page size)
 */
export const updateBackendPageSize = async (
  pageSize: number
): Promise<void> => {
  try {
    await settingsClient.update({
      contactsPerPage: pageSize,
      companiesPerPage: pageSize,
    });
  } catch (error) {
    logger.warn(
      'Failed to sync page size to backend:',
      error instanceof Error ? error : { error }
    );
  }
};
