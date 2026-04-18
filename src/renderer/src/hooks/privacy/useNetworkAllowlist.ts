// SPDX-License-Identifier: EUPL-1.2
/**
 * useNetworkAllowlist - Hook for fetching network allowlist data
 * Story 6-11: No Third-Party Data Transmission
 *
 * Fetches the list of allowed outbound domains from the backend.
 * Backend uses snake_case; frontend uses camelCase.
 */
import { useState, useEffect, useCallback } from 'react';
import { privacyClient } from '../../ipc/clients';

/** Frontend (camelCase) representation of an allowed domain */
export interface AllowedDomainFrontend {
  domain: string;
  purpose: string;
  purposeKey: string;
  category: 'integration' | 'update' | 'local';
  requiresConsent: boolean;
}

/** Transform backend snake_case domain to frontend camelCase */
function transformDomain(data: {
  domain: string;
  purpose: string;
  purpose_key: string;
  category: 'integration' | 'update' | 'local';
  requires_consent: boolean;
}): AllowedDomainFrontend {
  return {
    domain: data.domain,
    purpose: data.purpose,
    purposeKey: data.purpose_key,
    category: data.category,
    requiresConsent: data.requires_consent,
  };
}

export function useNetworkAllowlist() {
  const [domains, setDomains] = useState<AllowedDomainFrontend[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAllowlist = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await privacyClient.getNetworkAllowlist();
      if (result?.success && result.data) {
        setDomains((result.data as any[]).map(transformDomain));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load network allowlist'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllowlist();
  }, [fetchAllowlist]);

  return {
    domains,
    loading,
    error,
    refresh: fetchAllowlist,
  };
}

export default useNetworkAllowlist;
