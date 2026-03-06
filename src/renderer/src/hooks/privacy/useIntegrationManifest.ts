// SPDX-License-Identifier: EUPL-1.2
/**
 * useIntegrationManifest - Hook for fetching integration data access manifests
 * Story 6-5: View Integration Data Access Descriptions
 *
 * Fetches manifest data from backend (snake_case) and transforms to camelCase.
 */
import { useState, useEffect, useCallback } from 'react';

/** Frontend (camelCase) representation of a data access field */
export interface DataAccessFieldFrontend {
  labelKey: string;
  descriptionKey: string;
}

/** Frontend (camelCase) representation of an integration manifest */
export interface IntegrationManifestFrontend {
  integrationType: string;
  displayNameKey: string;
  summaryKey: string;
  syncDirection: string;
  syncDirectionKey: string;
  accessedData: DataAccessFieldFrontend[];
  notAccessedData: DataAccessFieldFrontend[];
  dataFlowDescriptionKey: string;
  learnMoreContentKey: string;
}

/** Transform snake_case backend manifest to camelCase frontend */
function transformManifest(data: {
  integration_type: string;
  display_name_key: string;
  summary_key: string;
  sync_direction: string;
  sync_direction_key: string;
  accessed_data: { label_key: string; description_key: string }[];
  not_accessed_data: { label_key: string; description_key: string }[];
  data_flow_description_key: string;
  learn_more_content_key: string;
}): IntegrationManifestFrontend {
  return {
    integrationType: data.integration_type,
    displayNameKey: data.display_name_key,
    summaryKey: data.summary_key,
    syncDirection: data.sync_direction,
    syncDirectionKey: data.sync_direction_key,
    accessedData: data.accessed_data.map((f) => ({
      labelKey: f.label_key,
      descriptionKey: f.description_key,
    })),
    notAccessedData: data.not_accessed_data.map((f) => ({
      labelKey: f.label_key,
      descriptionKey: f.description_key,
    })),
    dataFlowDescriptionKey: data.data_flow_description_key,
    learnMoreContentKey: data.learn_more_content_key,
  };
}

export interface UseIntegrationManifestReturn {
  manifest: IntegrationManifestFrontend | null;
  isLoading: boolean;
  error: string | null;
}

export interface UseIntegrationManifestsReturn {
  manifests: IntegrationManifestFrontend[];
  isLoading: boolean;
  error: string | null;
}

/**
 * Fetch manifest for a single integration type
 */
export function useIntegrationManifest(
  integrationType: string
): UseIntegrationManifestReturn {
  const [manifest, setManifest] = useState<IntegrationManifestFrontend | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchManifest = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await window.kg.invoke(
        'kg:privacy:getIntegrationManifest',
        {
          integration_type: integrationType,
        }
      );
      if (result?.success && result.data) {
        setManifest(transformManifest(result.data));
      } else {
        setError(result?.error || 'Failed to load integration manifest');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load integration manifest'
      );
    } finally {
      setIsLoading(false);
    }
  }, [integrationType]);

  useEffect(() => {
    fetchManifest();
  }, [fetchManifest]);

  return { manifest, isLoading, error };
}

/**
 * Fetch all integration manifests
 */
export function useIntegrationManifests(): UseIntegrationManifestsReturn {
  const [manifests, setManifests] = useState<IntegrationManifestFrontend[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchManifests = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await window.kg.invoke(
        'kg:privacy:getIntegrationManifests'
      );
      if (result?.success && result.data) {
        setManifests(result.data.map(transformManifest));
      } else {
        setError(result?.error || 'Failed to load integration manifests');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load integration manifests'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchManifests();
  }, [fetchManifests]);

  return { manifests, isLoading, error };
}
