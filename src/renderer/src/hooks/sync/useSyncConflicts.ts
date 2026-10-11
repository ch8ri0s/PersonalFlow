// SPDX-License-Identifier: EUPL-1.2
/**
 * useSyncConflicts -- Review Inbox data hook for Story 53.2's sync-conflict
 * card. Fetches open `sync_conflicts` rows and applies per-field
 * resolutions through the `kg:sync:conflict:*` IPC surface.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { syncConflictClient } from '../../ipc/clients';
import type {
  SyncConflictFieldChoice,
  SyncConflictRecord,
} from '../../ipc/operations/syncConflictOperations';
import { useToast } from '../app/useToast';

export interface UseSyncConflictsReturn {
  conflicts: SyncConflictRecord[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  resolvingId: string | null;
  resolve: (
    conflictId: string,
    perFieldChoices: Record<string, SyncConflictFieldChoice>
  ) => Promise<boolean>;
}

export function useSyncConflicts(): UseSyncConflictsReturn {
  const { t } = useTranslation();
  const toast = useToast();
  const [conflicts, setConflicts] = useState<SyncConflictRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const fetchConflicts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await syncConflictClient.listOpen();
      if (result.success && result.data) {
        setConflicts(result.data);
      } else {
        setError(result.error ?? t('syncConflicts.loadError'));
      }
    } catch {
      setError(t('syncConflicts.loadError'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchConflicts();
  }, [fetchConflicts]);

  const resolve = useCallback(
    async (
      conflictId: string,
      perFieldChoices: Record<string, SyncConflictFieldChoice>
    ): Promise<boolean> => {
      setResolvingId(conflictId);
      try {
        const result = await syncConflictClient.resolve({
          conflictId,
          perFieldChoices,
        });
        if (!result.success || !result.data) {
          toast.error(result.error ?? t('syncConflicts.resolveError'));
          return false;
        }
        if (result.data.outcome === 'already_resolved') {
          toast.info(t('syncConflicts.alreadyResolved'));
        } else {
          toast.success(t('syncConflicts.resolveSuccess'));
        }
        setConflicts((prev) => prev.filter((c) => c.id !== conflictId));
        return true;
      } catch {
        toast.error(t('syncConflicts.resolveError'));
        return false;
      } finally {
        setResolvingId(null);
      }
    },
    [t, toast]
  );

  return {
    conflicts,
    isLoading,
    error,
    refresh: fetchConflicts,
    resolvingId,
    resolve,
  };
}
