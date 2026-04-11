// SPDX-License-Identifier: EUPL-1.2
/**
 * useTelemetry - Hook for managing telemetry opt-in/out
 * Story 6-10: No Telemetry by Default
 *
 * Fetches telemetry status from backend and provides toggle action.
 * Backend uses snake_case; frontend uses camelCase.
 */
import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { privacyClient } from '../../ipc/clients';

/** Frontend telemetry status (camelCase) */
export interface TelemetryStatus {
  enabled: boolean;
  optedInAt: string | null;
  optedOutAt: string | null;
  providerConfigured: boolean;
}

/** Data description category (camelCase) */
export interface TelemetryDataCategory {
  name: string;
  description: string;
  examples: string[];
}

/** Data description (camelCase) */
export interface TelemetryDataDescription {
  categories: TelemetryDataCategory[];
  notice: string;
}

/** Transform backend status to frontend camelCase.
 *  Handles both snake_case (raw) and camelCase (after IPC client transform). */
function transformStatus(data: Record<string, any>): TelemetryStatus {
  return {
    enabled: data.enabled,
    optedInAt: data.optedInAt ?? data.opted_in_at ?? null,
    optedOutAt: data.optedOutAt ?? data.opted_out_at ?? null,
    providerConfigured:
      data.providerConfigured ?? data.provider_configured ?? false,
  };
}

export function useTelemetry() {
  const [status, setStatus] = useState<TelemetryStatus>({
    enabled: false,
    optedInAt: null,
    optedOutAt: null,
    providerConfigured: false,
  });
  const [dataDescription, setDataDescription] =
    useState<TelemetryDataDescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await privacyClient.getTelemetryStatus();
      if (result?.success && result.data) {
        setStatus(transformStatus(result.data as any));
      }
    } catch (err) {
      logger.error('Failed to load telemetry status', { error: err });
      setError('telemetry_load_failed');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDataDescription = useCallback(async () => {
    try {
      const result = await privacyClient.getTelemetryDataDescription();
      if (result?.success && result.data) {
        setDataDescription(result.data as TelemetryDataDescription);
      }
    } catch (err) {
      logger.debug('Failed to fetch telemetry data description', {
        error: err,
      });
    }
  }, []);

  const setTelemetryEnabled = useCallback(
    async (enabled: boolean) => {
      try {
        setError(null);

        const result = await privacyClient.setTelemetryEnabled({ enabled });
        if (result?.success && result.data) {
          setStatus(transformStatus(result.data as any));
        } else {
          throw new Error(result?.error || 'telemetry_update_failed');
        }
      } catch (err) {
        logger.error('Failed to update telemetry setting', { error: err });
        setError('telemetry_update_failed');
        // Re-fetch to ensure state is in sync
        await fetchStatus();
      }
    },
    [fetchStatus]
  );

  useEffect(() => {
    fetchStatus();
    fetchDataDescription();
  }, [fetchStatus, fetchDataDescription]);

  return {
    status,
    dataDescription,
    loading,
    error,
    setTelemetryEnabled,
    refresh: fetchStatus,
  };
}

export default useTelemetry;
