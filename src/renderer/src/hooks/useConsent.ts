// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsent - Hook for managing per-integration consent state
 * Story 6-4: Manage Consent Per Integration
 *
 * Fetches consent states from backend and provides grant/revoke functions.
 * `privacyClient` already camelCases IPC payloads (`transformToCamelCase: true`),
 * so this hook consumes `IntegrationConsent` directly (Story 62.5 AC1).
 */
import { useState, useEffect, useCallback } from 'react';
import { privacyClient } from '../ipc/clients';

export type IntegrationType = 'gmail' | 'mac_contacts' | 'linkedin' | 'outlook';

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
   * read the marker and treats the placeholder as not granted (Epic 62 retro
   * item 24 scope).
   */
  unreadable?: boolean;
}

export interface UseConsentReturn {
  consents: IntegrationConsent[];
  isLoading: boolean;
  error: string | null;
  grantConsent: (
    integrationType: IntegrationType,
    scopes?: string[]
  ) => Promise<void>;
  revokeConsent: (integrationType: IntegrationType) => Promise<void>;
  hasConsent: (integrationType: IntegrationType) => boolean;
  refresh: () => Promise<void>;
}

export function useConsent(): UseConsentReturn {
  const [consents, setConsents] = useState<IntegrationConsent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchConsents = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await privacyClient.getConsents();
      if (result?.success && result.data) {
        // Default `source` when absent — same as the deleted transformConsent
        // path — so older payloads never leave `source` undefined on the row.
        setConsents(
          (result.data as IntegrationConsent[]).map((row) => ({
            ...row,
            source: row.source ?? 'user_granted',
          }))
        );
      } else {
        setConsents([]);
        setError(result?.error || 'Failed to load consent states');
      }
    } catch (err) {
      setConsents([]);
      setError(
        err instanceof Error ? err.message : 'Failed to load consent states'
      );
    } finally {
      setIsLoading(false);
    }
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
    grantConsent,
    revokeConsent,
    hasConsent: hasConsentFn,
    refresh: fetchConsents,
  };
}
