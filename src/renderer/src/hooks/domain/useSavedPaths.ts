// SPDX-License-Identifier: EUPL-1.2
/**
 * useSavedPaths Hook - Manage saved relationship paths
 *
 * Story 3.9: Save Relationship Paths
 *
 * Provides functionality to:
 * - Save a relationship path as a bookmark
 * - Retrieve saved paths
 * - Delete saved paths
 * - Validate saved paths
 * - Update saved path metadata
 */

import { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { bookmarkDirectClient } from '../../ipc/clients';
import { useToast } from '../app/useToast';

import type { SavedPathSummary, SavedPath } from '../../types/domain/savedPath';

/**
 * Saved path summary from the API (alias for SavedPathSummary)
 */
type SavedPathResult = SavedPathSummary;

/**
 * Full saved path from API (alias for SavedPath)
 * Prefixed with _ to indicate intentional non-usage in this hook.
 * This type is re-exported for consumers who need the full detail type.
 */
type _SavedPathDetail = SavedPath;

// Re-export the detail type for consumers who need it
export type { _SavedPathDetail as SavedPathDetail };

/**
 * Options for saving a path
 */
interface SavePathOptions {
  name?: string;
  notes?: string;
}

/**
 * Hook return type
 */
interface UseSavedPathsReturn {
  /** List of saved paths */
  savedPaths: SavedPathResult[];
  /** Loading state */
  isLoading: boolean;
  /** Error message */
  error: string | null;
  /** Save a path as bookmark */
  savePath: (
    path: string[],
    options?: SavePathOptions
  ) => Promise<SavedPathResult | null>;
  /** Delete a saved path */
  deletePath: (pathId: string) => Promise<boolean>;
  /** Validate a saved path */
  validatePath: (pathId: string) => Promise<boolean>;
  /** Update a saved path */
  updatePath: (
    pathId: string,
    updates: { name?: string; notes?: string }
  ) => Promise<SavedPathResult | null>;
  /** Check if a path is already saved */
  isPathSaved: (path: string[]) => boolean;
  /** Refresh the list of saved paths */
  refresh: () => Promise<void>;
  /** Saving state (for save button) */
  isSaving: boolean;
}

/**
 * Hook for managing saved relationship paths
 */
export function useSavedPaths(): UseSavedPathsReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const [savedPaths, setSavedPaths] = useState<SavedPathResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track path arrays for isPathSaved check (key: path.join('-'), value: pathId)
  const [savedPathKeys, setSavedPathKeys] = useState<Set<string>>(new Set());

  /**
   * Fetch all saved paths
   */
  const fetchSavedPaths = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await bookmarkDirectClient.getPaths();
      if (result.success && result.data) {
        setSavedPaths(result.data);
      } else {
        setError(result.error || t('savedPaths.errors.fetchFailed'));
      }
    } catch (_err) {
      setError(t('savedPaths.errors.fetchFailed'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  /**
   * Save a path as bookmark
   */
  const savePath = useCallback(
    async (
      path: string[],
      options?: SavePathOptions
    ): Promise<SavedPathResult | null> => {
      if (path.length < 2) {
        toast.error(t('savedPaths.errors.pathTooShort'));
        return null;
      }

      setIsSaving(true);
      try {
        const result = await bookmarkDirectClient.savePath({
          path,
          name: options?.name,
          notes: options?.notes,
        });

        if (result.success && result.data) {
          // Convert detail to summary for list display
          const detail = result.data;
          const summary: SavedPathResult = {
            id: detail.id,
            name: detail.name,
            pathLength: detail.pathLength,
            startEntityName: detail.startEntity.name,
            startEntityType: detail.startEntity.type,
            endEntityName: detail.endEntity.name,
            endEntityType: detail.endEntity.type,
            savedAt: detail.savedAt,
            isValid: detail.isValid,
          };

          setSavedPaths((prev) => [summary, ...prev]);
          // Track the path key for isPathSaved check
          setSavedPathKeys((prev) => new Set([...prev, path.join('-')]));
          toast.success(t('savedPaths.saved'));
          return summary;
        } else {
          toast.error(result.error || t('savedPaths.errors.saveFailed'));
          return null;
        }
      } catch (_err) {
        toast.error(t('savedPaths.errors.saveFailed'));
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [t, toast]
  );

  /**
   * Delete a saved path
   */
  const deletePath = useCallback(
    async (pathId: string): Promise<boolean> => {
      try {
        const result = await bookmarkDirectClient.deletePath({ pathId });

        if (result.success) {
          setSavedPaths((prev) => prev.filter((p) => p.id !== pathId));
          toast.success(t('savedPaths.deleted'));
          return true;
        } else {
          toast.error(result.error || t('savedPaths.errors.deleteFailed'));
          return false;
        }
      } catch (_err) {
        toast.error(t('savedPaths.errors.deleteFailed'));
        return false;
      }
    },
    [t, toast]
  );

  /**
   * Validate a saved path (check if entities still exist)
   */
  const validatePath = useCallback(async (pathId: string): Promise<boolean> => {
    try {
      const result = await bookmarkDirectClient.validatePath({ pathId });
      return result.success && result.data?.isValid === true;
    } catch {
      return false;
    }
  }, []);

  /**
   * Update a saved path
   */
  const updatePath = useCallback(
    async (
      pathId: string,
      updates: { name?: string; notes?: string }
    ): Promise<SavedPathResult | null> => {
      try {
        const result = await bookmarkDirectClient.updatePath({
          pathId,
          ...updates,
        });

        if (result.success && result.data) {
          // Convert detail to summary
          const detail = result.data;
          const summary: SavedPathResult = {
            id: detail.id,
            name: detail.name,
            pathLength: detail.pathLength,
            startEntityName: detail.startEntity.name,
            startEntityType: detail.startEntity.type,
            endEntityName: detail.endEntity.name,
            endEntityType: detail.endEntity.type,
            savedAt: detail.savedAt,
            isValid: detail.isValid,
          };

          setSavedPaths((prev) =>
            prev.map((p) => (p.id === pathId ? summary : p))
          );
          toast.success(t('savedPaths.updated'));
          return summary;
        } else {
          toast.error(result.error || t('savedPaths.errors.updateFailed'));
          return null;
        }
      } catch (_err) {
        toast.error(t('savedPaths.errors.updateFailed'));
        return null;
      }
    },
    [t, toast]
  );

  /**
   * Check if a path is already saved
   *
   * Uses savedPathKeys set which tracks paths saved in this session.
   * Note: Paths saved in previous sessions won't be detected until getPath
   * is called for each saved path. For now, this provides session-level tracking.
   */
  const isPathSaved = useCallback(
    (path: string[]): boolean => {
      if (path.length < 2) return false;
      return savedPathKeys.has(path.join('-'));
    },
    [savedPathKeys]
  );

  // Load saved paths on mount
  useEffect(() => {
    void fetchSavedPaths();
  }, [fetchSavedPaths]);

  return {
    savedPaths,
    isLoading,
    error,
    savePath,
    deletePath,
    validatePath,
    updatePath,
    isPathSaved,
    refresh: fetchSavedPaths,
    isSaving,
  };
}

export default useSavedPaths;
