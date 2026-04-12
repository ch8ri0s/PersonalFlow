// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { settingsClient } from '../ipc/clients';

export interface DatabaseInfo {
  databasePath: string;
  fileSizeBytes: number;
  lastModified: string;
}

export interface UseDataStorageReturn {
  databaseInfo: DatabaseInfo | null;
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  clearActionError: () => void;
  refresh: () => Promise<void>;
  showInFolder: () => Promise<void>;
  copyPath: () => Promise<boolean>;
}

function formatCamelCase(data: {
  database_path: string;
  file_size_bytes: number;
  last_modified: string;
}): DatabaseInfo {
  return {
    databasePath: data.database_path,
    fileSizeBytes: data.file_size_bytes,
    lastModified: data.last_modified,
  };
}

export function useDataStorage(): UseDataStorageReturn {
  const [databaseInfo, setDatabaseInfo] = useState<DatabaseInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchDatabaseInfo = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await settingsClient['get-database-info']();
      if (result?.success && result.data) {
        setDatabaseInfo(formatCamelCase(result.data));
      } else {
        setError(result?.error || 'Failed to get database info');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDatabaseInfo();
  }, [fetchDatabaseInfo]);

  const showInFolder = useCallback(async () => {
    setActionError(null);
    try {
      const result = await settingsClient['show-database-folder']();
      if (result && !result.success) {
        setActionError(result.error || 'Failed to open folder');
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to open folder'
      );
    }
  }, []);

  const copyPath = useCallback(async (): Promise<boolean> => {
    if (!databaseInfo?.databasePath) return false;
    try {
      await navigator.clipboard.writeText(databaseInfo.databasePath);
      return true;
    } catch {
      return false;
    }
  }, [databaseInfo?.databasePath]);

  return {
    databaseInfo,
    isLoading,
    error,
    actionError,
    clearActionError: useCallback(() => setActionError(null), []),
    refresh: fetchDatabaseInfo,
    showInFolder,
    copyPath,
  };
}
