import { useState, useEffect, useCallback } from 'react';
import { settingsClient } from '../ipc/clients';

export interface NotesStorageInfo {
  notesPath: string;
}

export interface UseNotesStorageReturn {
  notesInfo: NotesStorageInfo | null;
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  clearActionError: () => void;
  changePath: () => Promise<void>;
  showInFolder: () => Promise<void>;
  copyPath: () => Promise<boolean>;
}

export function useNotesStorage(): UseNotesStorageReturn {
  const [notesInfo, setNotesInfo] = useState<NotesStorageInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchNotesPath = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await settingsClient['get-notes-path']();
      if (result?.success && result.data) {
        setNotesInfo({ notesPath: result.data.notes_path });
      } else {
        setError(result?.error || 'Failed to get notes path');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotesPath();
  }, [fetchNotesPath]);

  const changePath = useCallback(async () => {
    setActionError(null);
    try {
      const result = await settingsClient['change-notes-path']();
      if (result?.success && result.data) {
        setNotesInfo({ notesPath: result.data.notes_path });
      } else if (
        result?.error &&
        result.error !== 'Selection cancelled by user'
      ) {
        setActionError(result.error);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to change notes path'
      );
    }
  }, []);

  const showInFolder = useCallback(async () => {
    setActionError(null);
    try {
      const result = await settingsClient['show-notes-folder']();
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
    if (!notesInfo?.notesPath) return false;
    try {
      await navigator.clipboard.writeText(notesInfo.notesPath);
      return true;
    } catch {
      return false;
    }
  }, [notesInfo?.notesPath]);

  return {
    notesInfo,
    isLoading,
    error,
    actionError,
    clearActionError: useCallback(() => setActionError(null), []),
    changePath,
    showInFolder,
    copyPath,
  };
}
