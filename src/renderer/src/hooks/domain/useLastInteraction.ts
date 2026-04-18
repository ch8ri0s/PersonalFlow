// SPDX-License-Identifier: EUPL-1.2
/**
 * useLastInteraction Hook (Story 3-4)
 *
 * Fetches and manages the last interaction date for a contact.
 * Interaction types include: Note, Meeting, Call
 *
 * Uses the contact:getDetail IPC handler with includeLastInteraction flag.
 */

import { useState, useEffect, useCallback } from 'react';
import { contactClient } from '../../ipc/clients';

/**
 * Last interaction data structure
 */
export interface LastInteraction {
  /** ISO date string of the last interaction */
  date: string | null;
  /** Type of the last interaction */
  type: 'Note' | 'Meeting' | 'Call' | null;
  /** Optional summary (title, subject, or content snippet) */
  summary?: string;
}

interface UseLastInteractionProps {
  /** Contact ID to fetch last interaction for */
  contactId?: string;
  /** Skip fetching (useful when data is already available from parent) */
  skip?: boolean;
  /** Pre-loaded data from contact:getDetail response */
  initialData?: LastInteraction | null;
}

interface UseLastInteractionReturn {
  /** Last interaction data */
  lastInteraction: LastInteraction | null;
  /** Loading state */
  isLoading: boolean;
  /** Error state */
  error: string | null;
  /** Refresh the last interaction data */
  refresh: () => Promise<void>;
}

/**
 * Hook to fetch and manage the last interaction date for a contact.
 *
 * @example
 * ```tsx
 * const { lastInteraction, isLoading } = useLastInteraction({
 *   contactId: contact.id
 * });
 *
 * if (lastInteraction?.date) {
 *   return <RelativeTime date={lastInteraction.date} />;
 * }
 * ```
 */
export const useLastInteraction = ({
  contactId,
  skip = false,
  initialData,
}: UseLastInteractionProps): UseLastInteractionReturn => {
  const [lastInteraction, setLastInteraction] =
    useState<LastInteraction | null>(initialData || null);
  const [isLoading, setIsLoading] = useState(!skip && !initialData);
  const [error, setError] = useState<string | null>(null);

  const fetchLastInteraction = useCallback(async () => {
    if (!contactId || skip) {
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await contactClient.getDetail({
        id: contactId,
        includeEmployment: false,
        includeNotes: false,
        includeLastInteraction: true,
      });

      const responseData = response.data as any;
      if (response.success && responseData?.lastInteraction) {
        setLastInteraction(responseData.lastInteraction);
      } else {
        setLastInteraction({ date: null, type: null });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to fetch last interaction';
      setError(message);
      setLastInteraction(null);
      if (process.env.NODE_ENV === 'development') {
        // eslint-disable-next-line no-console
        console.error('Failed to fetch last interaction:', err);
      }
    } finally {
      setIsLoading(false);
    }
  }, [contactId, skip]);

  // Fetch on mount or when contactId changes
  useEffect(() => {
    // Use initialData if provided (data from parent component)
    if (initialData !== undefined) {
      setLastInteraction(initialData);
      setIsLoading(false);
      return;
    }

    if (!skip) {
      fetchLastInteraction();
    }
  }, [contactId, skip, initialData, fetchLastInteraction]);

  const refresh = useCallback(async () => {
    await fetchLastInteraction();
  }, [fetchLastInteraction]);

  return {
    lastInteraction,
    isLoading,
    error,
    refresh,
  };
};
