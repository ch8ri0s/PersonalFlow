// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — renderer hooks over `kg:strength:*`.
 *
 * `useRelationshipStrength` backs the ContactDetail header chip (one contact,
 * with a manual recompute). `useStrengthMap` backs the contacts-table Strength
 * column (one batch read per visible page).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { strengthClient } from '../../ipc/clients';
import type { RelationshipStrength } from '../../ipc/operations/strengthOperations';

export interface UseRelationshipStrengthReturn {
  /** Stored score, or null when none has been computed yet. */
  strength: RelationshipStrength | null;
  isLoading: boolean;
  error: string | null;
  /** Recompute now (main process) and show the fresh score. */
  recompute: () => Promise<void>;
}

export function useRelationshipStrength(
  contactId: string | undefined
): UseRelationshipStrengthReturn {
  const [strength, setStrength] = useState<RelationshipStrength | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(contactId));
  const [error, setError] = useState<string | null>(null);
  // Latest-wins: a response for a previous contact must never overwrite state.
  const requestRef = useRef(0);

  useEffect(() => {
    const request = ++requestRef.current;
    if (!contactId) {
      setStrength(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    void strengthClient
      .get({ contactId })
      .then((result) => {
        if (request !== requestRef.current) return;
        if (result.success) {
          setStrength(result.data ?? null);
        } else {
          setStrength(null);
          setError(result.error ?? 'Failed to load relationship strength');
        }
      })
      .finally(() => {
        if (request === requestRef.current) setIsLoading(false);
      });
  }, [contactId]);

  const recompute = useCallback(async () => {
    if (!contactId) return;
    const request = ++requestRef.current;
    const result = await strengthClient.recompute({ contactId });
    if (request !== requestRef.current) return;
    if (result.success && result.data) {
      setStrength(result.data);
      setError(null);
    } else {
      setError(result.error ?? 'Failed to recompute relationship strength');
    }
  }, [contactId]);

  return useMemo(
    () => ({ strength, isLoading, error, recompute }),
    [strength, isLoading, error, recompute]
  );
}

const EMPTY: ReadonlyMap<string, RelationshipStrength> = new Map();

/** Scores for the given contact ids, keyed by id. Empty until loaded. */
export function useStrengthMap(
  contactIds: readonly string[]
): ReadonlyMap<string, RelationshipStrength> {
  const [map, setMap] =
    useState<ReadonlyMap<string, RelationshipStrength>>(EMPTY);
  // A new array with the same ids must not refetch.
  const key = contactIds.join('|');

  useEffect(() => {
    if (key === '') {
      setMap(EMPTY);
      return;
    }
    let cancelled = false;
    strengthClient
      .list({ contactIds: key.split('|') })
      .then((result) => {
        if (cancelled) return;
        const next = new Map<string, RelationshipStrength>();
        // Trust nothing about the payload shape: a bad page shows no scores,
        // never the previous page's.
        if (result.success && Array.isArray(result.data)) {
          for (const row of result.data) next.set(row.contactId, row);
        }
        setMap(next);
      })
      .catch(() => {
        if (!cancelled) setMap(EMPTY);
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return map;
}
