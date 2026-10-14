// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import type {
  ColumnVisibilityState,
  SortingState,
} from '@tanstack/react-table';
import {
  loadSettings,
  saveSettings as saveToLocalStorage,
  loadBackendSettings,
  updateBackendPageSize,
  TableSettings,
} from '../helpers';

interface UseTableSettingsProps {
  persistentKey?: string;
  defaultPageSize: number;
  onSettingsChange?: (settings: TableSettings) => void;
  /** When true, skip backend page size load/sync (used in server-side pagination mode where Zustand owns pageSize) */
  skipPageSizeSync?: boolean;
}

export const useTableSettings = ({
  persistentKey,
  defaultPageSize,
  onSettingsChange,
  skipPageSizeSync = false,
}: UseTableSettingsProps) => {
  const savedSettings = loadSettings(persistentKey);

  const [sorting, setSorting] = useState<SortingState>(
    savedSettings.sorting || []
  );
  const [columnVisibility, setColumnVisibility] =
    useState<ColumnVisibilityState>(savedSettings.columnVisibility || {});
  const [currentPageSize, setCurrentPageSize] = useState(
    savedSettings.pageSize || defaultPageSize
  );
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);

  const saveSettings = useCallback(
    (settings: Partial<TableSettings>) => {
      saveToLocalStorage(persistentKey, settings, onSettingsChange);
    },
    [persistentKey, onSettingsChange]
  );

  // Load backend settings on mount (skip when Zustand owns pageSize in server-side mode)
  useEffect(() => {
    if (skipPageSizeSync) {
      setIsLoadingSettings(false);
      return;
    }
    const loadBackendSettingsAsync = async () => {
      const backendPageSize = await loadBackendSettings(defaultPageSize);
      setCurrentPageSize(backendPageSize);

      if (persistentKey) {
        const localSettings = loadSettings(persistentKey);
        if (localSettings.pageSize !== backendPageSize) {
          saveSettings({ pageSize: backendPageSize });
        }
      }
      setIsLoadingSettings(false);
    };

    loadBackendSettingsAsync();
  }, [defaultPageSize, persistentKey, saveSettings, skipPageSizeSync]);

  // Save sorting changes
  useEffect(() => {
    if (!isLoadingSettings) {
      saveSettings({ sorting });
    }
  }, [sorting, isLoadingSettings, saveSettings]);

  // Save column visibility changes
  useEffect(() => {
    if (!isLoadingSettings) {
      saveSettings({ columnVisibility });
    }
  }, [columnVisibility, isLoadingSettings, saveSettings]);

  // Sync page size changes (skip when Zustand owns pageSize in server-side mode)
  useEffect(() => {
    if (isLoadingSettings || skipPageSizeSync) return;

    saveSettings({ pageSize: currentPageSize });
    updateBackendPageSize(currentPageSize);
  }, [currentPageSize, isLoadingSettings, saveSettings, skipPageSizeSync]);

  return {
    sorting,
    setSorting,
    columnVisibility,
    setColumnVisibility,
    currentPageSize,
    setCurrentPageSize,
    isLoadingSettings,
    savedSettings,
  };
};
