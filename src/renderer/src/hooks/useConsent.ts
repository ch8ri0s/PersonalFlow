// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsent - Hook for managing per-integration consent state
 * Story 6-4: Manage Consent Per Integration
 *
 * Fetches consent states from backend and provides grant/revoke functions.
 * Backend returns snake_case; this hook transforms to camelCase for frontend.
 */
import { useState, useEffect, useCallback } from 'react';
import { privacyClient } from '../ipc/clients';

export type IntegrationType = 'gmail' | 'mac_contacts' | 'linkedin';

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

/** Transform snake_case backend response to camelCase frontend */
function transformConsent(data: {
  integration_type: IntegrationType;
  granted: boolean;
  scopes: string[];
  granted_at: string | null;
  revoked_at: string | null;
  source?: ConsentSource;
}): IntegrationConsent {
  return {
    integrationType: data.integration_type,
    granted: data.granted,
    scopes: data.scopes,
    grantedAt: data.granted_at,
    revokedAt: data.revoked_at,
    source: data.source ?? 'user_granted',
  };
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
        setConsents((result.data as any[]).map(transformConsent));
      } else {
        setError(result?.error || 'Failed to load consent states');
      }
    } catch (err) {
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
