// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useState } from 'react';
import { contactClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';

/**
 * Tags offered by the bulk add/remove-tags dialogs. Fetched each time one of
 * them opens (`enabled`), so the list reflects tags created since the last
 * opening. A failed fetch keeps the previous list and never blocks the UI.
 */
export function useBulkAvailableTags(enabled: boolean): string[] {
  const [availableTags, setAvailableTags] = useState<string[]>([]);

  useEffect(() => {
    if (!enabled) return;
    contactClient
      .getAvailableTags({ limit: 50 })
      .then((result: { success: boolean; data?: { tags: string[] } }) => {
        if (result?.success && result.data?.tags) {
          setAvailableTags(result.data.tags);
        }
      })
      .catch((err) => {
        logger.warn('Failed to fetch available tags for bulk operations', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
  }, [enabled]);

  return availableTags;
}
