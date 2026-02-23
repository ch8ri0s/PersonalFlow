// SPDX-License-Identifier: EUPL-1.2
/**
 * useImportProgress Hook
 * Manages progress polling for active import sessions
 */

import { useEffect, useState } from 'react';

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
        const progressResult = await window.kg.invoke(
          'bulk-import:get-progress',
          {
            session_id: sessionId,
          }
        );

        if (progressResult.success && progressResult.data) {
          setProgress(progressResult.data);

          // Check if completed
          if (
            progressResult.data.status === 'completed' ||
            progressResult.data.status === 'failed'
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
