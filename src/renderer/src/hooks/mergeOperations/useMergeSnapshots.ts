// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { mergeDirectClient } from '../../ipc/clients';
import { extractErrorMessage } from './utils';
import type { ContactSnapshot, CreateSnapshotParams } from './types';

export interface UseMergeSnapshotsReturn {
  snapshots: ContactSnapshot[];
  isLoading: boolean;
  error: string | null;
  createSnapshot: (
    params: CreateSnapshotParams
  ) => Promise<ContactSnapshot | null>;
  getSnapshots: (entityId: string) => Promise<void>;
  restoreFromSnapshot: (snapshotId: string) => Promise<any | null>;
  clearError: () => void;
}

export const useMergeSnapshots = (): UseMergeSnapshotsReturn => {
  const [snapshots, setSnapshots] = useState<ContactSnapshot[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createSnapshot = useCallback(
    async (params: CreateSnapshotParams): Promise<ContactSnapshot | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response: any = await mergeDirectClient.createSnapshot({
          entityId: params.entityId,
          metadata: params.metadata,
        });

        if (response.success && response.data) {
          logger.info('Snapshot created:', {
            snapshotId: response.data.id,
            entityId: params.entityId,
          });
          return response.data;
        }

        const errorMsg = response.error || 'Failed to create snapshot';
        setError(errorMsg);
        logger.error('Failed to create snapshot:', { error: errorMsg });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error creating snapshot:', { error: err });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const getSnapshots = useCallback(async (entityId: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const response: any = await mergeDirectClient.getSnapshots(entityId);

      if (response.success && response.data) {
        const snapshotData = Array.isArray(response.data)
          ? response.data
          : response.data.snapshots || [];
        setSnapshots(snapshotData);
        logger.info('Fetched snapshots:', {
          entityId,
          count: snapshotData.length,
        });
      } else {
        const errorMsg = response.error || 'Failed to fetch snapshots';
        setError(errorMsg);
        logger.error('Failed to fetch snapshots:', {
          error: errorMsg,
          entityId,
        });
      }
    } catch (err) {
      const errorMsg = extractErrorMessage(err);
      setError(errorMsg);
      logger.error('Error fetching snapshots:', { error: err, entityId });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const restoreFromSnapshot = useCallback(
    async (snapshotId: string): Promise<any | null> => {
      setIsLoading(true);
      setError(null);

      try {
        const response: any =
          await mergeDirectClient.restoreFromSnapshot(snapshotId);

        if (response.success && response.data) {
          logger.info('Restored from snapshot:', {
            snapshotId,
            restoredEntityId: response.data.id,
          });
          return response.data;
        }

        const errorMsg = response.error || 'Failed to restore from snapshot';
        setError(errorMsg);
        logger.error('Failed to restore from snapshot:', {
          error: errorMsg,
          snapshotId,
        });
        return null;
      } catch (err) {
        const errorMsg = extractErrorMessage(err);
        setError(errorMsg);
        logger.error('Error restoring from snapshot:', {
          error: err,
          snapshotId,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    snapshots,
    isLoading,
    error,
    createSnapshot,
    getSnapshots,
    restoreFromSnapshot,
    clearError,
  };
};
