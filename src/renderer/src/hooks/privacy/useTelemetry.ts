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

/** Transform backend snake_case status to frontend camelCase */
function transformStatus(data: {
  enabled: boolean;
  opted_in_at: string | null;
  opted_out_at: string | null;
  provider_configured?: boolean;
}): TelemetryStatus {
  return {
    enabled: data.enabled,
    optedInAt: data.opted_in_at,
    optedOutAt: data.opted_out_at,
    providerConfigured: data.provider_configured ?? false,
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

      if (!window.kg) return;

      const result = await window.kg.invoke('kg:privacy:getTelemetryStatus');
      if (result?.success && result.data) {
        setStatus(transformStatus(result.data));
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
      if (!window.kg) return;

      const result = await window.kg.invoke(
        'kg:privacy:getTelemetryDataDescription'
      );
      if (result?.success && result.data) {
        setDataDescription(result.data);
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

        if (!window.kg) return;

        const result = await window.kg.invoke(
          'kg:privacy:setTelemetryEnabled',
          { enabled }
        );
        if (result?.success && result.data) {
          setStatus(transformStatus(result.data));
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
