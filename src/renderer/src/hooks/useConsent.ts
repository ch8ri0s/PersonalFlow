// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsent - Hook for managing per-integration consent state
 * Story 6-4: Manage Consent Per Integration
 *
 * Fetches consent states from backend and provides grant/revoke functions.
 * `privacyClient` already camelCases IPC payloads (`transformToCamelCase: true`),
 * so this hook consumes `IntegrationConsent` directly (Story 62.5 AC1).
 *
 * `fetchConsents` is sequenced: only its latest call commits rows, `error` and
 * `isLoading`, so an older read's response or failure never overwrites a
 * newer one, and no read commits after unmount (Epic 62 retro finding 7a).
 * `grantConsent` / `revokeConsent` still set `error` directly when the write
 * itself fails; that is outside the sequencing. `loadError` carries only the
 * list-read failure, so a write failure is never mistaken for an unreadable
 * list (DW-225).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { privacyClient } from '../ipc/clients';
import { logger } from '../utils/logger';

/**
 * Mirrors the IPC enum. `agent_host` (Story 71.3) is an Assistant Host: its
 * grant / revoke need a `hostId`, so the panel goes through
 * `privacyClient` with one, never through this hook's methods.
 */
export type IntegrationType =
  'gmail' | 'mac_contacts' | 'linkedin' | 'outlook' | 'agent_host';

/**
 * Provenance of a consent record (Story 62.1). `grandfathered` means the
 * startup backfill inferred it from an already-connected integration — the app
 * never claims the user clicked Allow when they did not.
 */
export type ConsentSource = 'user_granted' | 'grandfathered';

export interface IntegrationConsent {
  integrationType: IntegrationType;
  granted: boolean;
  scopes: string[];
  grantedAt: string | null;
  revokedAt: string | null;
  source: ConsentSource;
  /**
   * Set by the main process on a placeholder row whose stored record could
   * not be read (Epic 62 retro item 23). Its `granted: false` is not a
   * decision: the status cards (via `isUnreadableConsentRow` in
   * `consentBlocked.ts`) and the Settings consent row map it to
   * `CONSENT_UNAVAILABLE` / "Could not verify". `hasConsent` below does not
   * read the marker and treats the placeholder as not granted. It has no
   * production caller: the connect disclosure gate reads
   * `privacyClient.hasConsent` fresh (`useConsentGatedConnect.ts`).
   */
  unreadable?: boolean;
}

export interface UseConsentReturn {
  consents: IntegrationConsent[];
  isLoading: boolean;
  /** Last failure of either a list read or a grant/revoke write. */
  error: string | null;
  /**
   * Failure of the latest list read only (DW-225). A grant/revoke write
   * failure never sets it, so a caller can show "could not verify" for an
   * unreadable list without flipping rows on a failed write.
   */
  loadError: string | null;
  grantConsent: (
    integrationType: IntegrationType,
    scopes?: string[]
  ) => Promise<void>;
  revokeConsent: (integrationType: IntegrationType) => Promise<void>;
  hasConsent: (integrationType: IntegrationType) => boolean;
  refresh: () => Promise<void>;
}

/**
 * Stable code for a failed consent-list read (DW-253). Never shown: the row
 * reads "could not verify" when `loadError` is set. The raw cause is logged.
 */
export const CONSENT_LOAD_FAILED = 'CONSENT_LOAD_FAILED';

/** One consent-list read: the rows, or `[]` with `CONSENT_LOAD_FAILED`. */
export interface ConsentRowsRead {
  consents: IntegrationConsent[];
  error: typeof CONSENT_LOAD_FAILED | null;
}

/**
 * Read and normalise the consent list. Never throws: a failed, rejected or
 * malformed read resolves `[]` with the `CONSENT_LOAD_FAILED` code, so a caller
 * can tell an unreadable store from an empty one. The backend or exception
 * text is logged, never returned. Shared by `useConsent` and
 * `useConsentStatusSnapshot`, which each sequence their own commits.
 */
export async function readConsentRows(): Promise<ConsentRowsRead> {
  try {
    const result = await privacyClient.getConsents();
    if (result?.success && Array.isArray(result.data)) {
      // Default `source` when absent — same as the deleted transformConsent
      // path — so older payloads never leave `source` undefined on the row.
      const rows = result.data as IntegrationConsent[];
      return {
        consents: rows.map((row) => ({
          ...row,
          source: row.source ?? 'user_granted',
        })),
        error: null,
      };
    }
    logger.warn('Failed to load consent states', {
      error: result?.error ?? 'malformed consent list response',
      code: result?.code,
    });
    return { consents: [], error: CONSENT_LOAD_FAILED };
  } catch (err) {
    logger.warn('Failed to load consent states', {
      error: err instanceof Error ? err.message : String(err),
    });
    return { consents: [], error: CONSENT_LOAD_FAILED };
  }
}

export function useConsent(): UseConsentReturn {
  const [consents, setConsents] = useState<IntegrationConsent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  const fetchConsents = useCallback(async () => {
    // The mount read can overlap the re-read that grantConsent/revokeConsent
    // (or a refresh) start after a write: only the latest read may commit,
    // including the `isLoading` reset.
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    const read = await readConsentRows();
    if (requestId !== requestIdRef.current) return;
    setConsents(read.consents);
    setError(read.error);
    setLoadError(read.error);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    fetchConsents();
  }, [fetchConsents]);

  const grantConsent = useCallback(
    async (integrationType: IntegrationType, scopes?: string[]) => {
      try {
        const result = await privacyClient.grantConsent({
          integrationType,
          scopes,
        });
        if (result?.success) {
          await fetchConsents();
        } else {
          throw new Error(result?.error || 'Failed to grant consent');
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to grant consent'
        );
        throw err;
      }
    },
    [fetchConsents]
  );

  const revokeConsent = useCallback(
    async (integrationType: IntegrationType) => {
      try {
        const result = await privacyClient.revokeConsent({
          integrationType,
        });
        if (result?.success) {
          await fetchConsents();
        } else {
          throw new Error(result?.error || 'Failed to revoke consent');
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to revoke consent'
        );
        throw err;
      }
    },
    [fetchConsents]
  );

  const hasConsentFn = useCallback(
    (integrationType: IntegrationType): boolean => {
      const consent = consents.find(
        (c) => c.integrationType === integrationType
      );
      return consent?.granted === true;
    },
    [consents]
  );

  return {
    consents,
    isLoading,
    error,
    loadError,
    grantConsent,
    revokeConsent,
    hasConsent: hasConsentFn,
    refresh: fetchConsents,
  };
}
