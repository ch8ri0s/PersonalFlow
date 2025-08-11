import { useState, useEffect, useCallback } from 'react';
import { VisibilityState } from '@tanstack/react-table';

interface ColumnPersistenceOptions {
  key: string;
  defaultVisibility?: VisibilityState;
}

interface PersistedTableSettings {
  columnVisibility: VisibilityState;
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
      console.warn(`Failed to load table settings for ${key}:`, error);
    }
    return {};
  }, [storageKey, key]);

  // Save settings
  const saveSettings = useCallback(
    (settings: Partial<PersistedTableSettings>) => {
      try {
        const current = loadSettings();
        const updated = { ...current, ...settings };
        localStorage.setItem(storageKey, JSON.stringify(updated));
      } catch (error) {
        console.warn(`Failed to save table settings for ${key}:`, error);
      }
    },
    [storageKey, loadSettings, key]
  );

  const savedSettings = loadSettings();

  // Column visibility state
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(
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

  // Save column visibility changes
  useEffect(() => {
    saveSettings({ columnVisibility });
  }, [columnVisibility, saveSettings]);

  // Save column sizing changes
  useEffect(() => {
    saveSettings({ columnSizing });
  }, [columnSizing, saveSettings]);

  // Save column order changes
  useEffect(() => {
    saveSettings({ columnOrder });
  }, [columnOrder, saveSettings]);

  // Reset to defaults
  const resetSettings = useCallback(() => {
    setColumnVisibility(defaultVisibility);
    setColumnSizing({});
    setColumnOrder([]);
    try {
      localStorage.removeItem(storageKey);
    } catch (error) {
      console.warn(`Failed to reset table settings for ${key}:`, error);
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
