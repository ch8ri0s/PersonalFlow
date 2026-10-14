// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import type { ColumnVisibilityState } from '@tanstack/react-table';
import { logger } from '../../utils/logger';

interface ColumnPersistenceOptions {
  key: string;
  defaultVisibility?: ColumnVisibilityState;
}

interface PersistedTableSettings {
  columnVisibility: ColumnVisibilityState;
  columnOrder: string[];
  columnSizing: Record<string, number>;
}

const STORAGE_PREFIX = 'personalflow-table-';

export function useColumnPersistence({
  key,
  defaultVisibility = {},
}: ColumnPersistenceOptions) {
  const storageKey = `${STORAGE_PREFIX}${key}`;

  // Load persisted settings
  const loadSettings = useCallback((): Partial<PersistedTableSettings> => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch (error) {
      logger.warn(
        `Failed to load table settings for ${key}:`,
        error instanceof Error ? error : { error }
      );
    }
    return {};
  }, [storageKey, key]);

  // Save complete settings
  const saveCompleteSettings = useCallback(
    (settings: PersistedTableSettings) => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(settings));
      } catch (error) {
        logger.warn(
          `Failed to save table settings for ${key}:`,
          error instanceof Error ? error : { error }
        );
      }
    },
    [storageKey, key]
  );

  const savedSettings = loadSettings();

  // Column visibility state
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>(
      savedSettings.columnVisibility || defaultVisibility
    );

  // Column sizing state
  const [columnSizing, setColumnSizing] = useState<Record<string, number>>(
    savedSettings.columnSizing || {}
  );

  // Column order state
  const [columnOrder, setColumnOrder] = useState<string[]>(
    savedSettings.columnOrder || []
  );

  // Save all settings whenever any state changes
  useEffect(() => {
    saveCompleteSettings({
      columnVisibility,
      columnSizing,
      columnOrder,
    });
  }, [columnVisibility, columnSizing, columnOrder, saveCompleteSettings]);

  // Reset to defaults
  const resetSettings = useCallback(() => {
    setColumnVisibility(defaultVisibility);
    setColumnSizing({});
    setColumnOrder([]);
    try {
      localStorage.removeItem(storageKey);
    } catch (error) {
      logger.warn(
        `Failed to reset table settings for ${key}:`,
        error instanceof Error ? error : { error }
      );
    }
  }, [defaultVisibility, storageKey, key]);

  // Get all current settings
  const getAllSettings = useCallback((): PersistedTableSettings => {
    return {
      columnVisibility,
      columnSizing,
      columnOrder,
    };
  }, [columnVisibility, columnSizing, columnOrder]);

  return {
    columnVisibility,
    setColumnVisibility,
    columnSizing,
    setColumnSizing,
    columnOrder,
    setColumnOrder,
    resetSettings,
    getAllSettings,
  };
}
