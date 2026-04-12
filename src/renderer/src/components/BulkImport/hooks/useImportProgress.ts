// SPDX-License-Identifier: EUPL-1.2
/**
 * useImportProgress Hook
 * Manages progress polling for active import sessions
 */

import { useEffect, useState } from 'react';
import { bulkImportClient } from '../../../ipc/clients';

interface ImportProgress {
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  total_rows: number;
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  current_batch?: number;
  total_batches?: number;
}

export const useImportProgress = (
  sessionId: string,
  isImporting: boolean,
  onComplete: () => void
) => {
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isImporting || !sessionId) return;

    const interval = setInterval(async () => {
      try {
        const progressResult = await bulkImportClient['get-progress']({
          sessionId,
        });

        if (progressResult.success && progressResult.data) {
          const progressData = progressResult.data as ImportProgress;
          setProgress(progressData);

          // Check if completed
          if (
            progressData.status === 'completed' ||
            progressData.status === 'failed'
          ) {
            clearInterval(interval);
            try {
              onComplete();
            } catch {
              // onComplete callback errors should not crash the hook
            }
          }
        }
      } catch (err) {
        setError((err as Error).message);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isImporting, sessionId, onComplete]);

  return { progress, error };
};
