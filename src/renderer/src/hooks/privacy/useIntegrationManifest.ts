// SPDX-License-Identifier: EUPL-1.2
/**
 * useIntegrationManifest - Hook for fetching integration data access manifests
 * Story 6-5: View Integration Data Access Descriptions
 *
 * Fetches manifest data from the typed IPC client (already camelCase).
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { privacyClient } from '../../ipc/clients';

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

function isDataAccessField(value: unknown): value is DataAccessFieldFrontend {
  if (!value || typeof value !== 'object') return false;
  const field = value as Record<string, unknown>;
  return (
    typeof field.labelKey === 'string' &&
    typeof field.descriptionKey === 'string'
  );
}

/**
 * A disclosure that lists nothing discloses nothing: an empty list is as
 * malformed as a missing one (`[].every(...)` alone would accept it). Every
 * real manifest names what it reads and what it never touches.
 */
function isDataAccessFieldList(
  value: unknown
): value is DataAccessFieldFrontend[] {
  return (
    Array.isArray(value) && value.length > 0 && value.every(isDataAccessField)
  );
}

/** Runtime guard: disclosure must never authorize from malformed IPC data. */
function isIntegrationManifest(
  value: unknown
): value is IntegrationManifestFrontend {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as Record<string, unknown>;
  return (
    typeof manifest.integrationType === 'string' &&
    typeof manifest.displayNameKey === 'string' &&
    typeof manifest.summaryKey === 'string' &&
    typeof manifest.syncDirection === 'string' &&
    typeof manifest.syncDirectionKey === 'string' &&
    isDataAccessFieldList(manifest.accessedData) &&
    isDataAccessFieldList(manifest.notAccessedData) &&
    typeof manifest.dataFlowDescriptionKey === 'string' &&
    typeof manifest.learnMoreContentKey === 'string'
  );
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
  const [loadedIntegrationType, setLoadedIntegrationType] = useState<
    string | null
  >(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const fetchManifest = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const result = await privacyClient.getIntegrationManifest({
        integrationType,
      });
      if (requestId !== requestIdRef.current) return;
      if (
        result?.success &&
        isIntegrationManifest(result.data) &&
        result.data.integrationType === integrationType
      ) {
        setManifest(result.data);
        setLoadedIntegrationType(integrationType);
      } else {
        setManifest(null);
        setLoadedIntegrationType(integrationType);
        setError(result?.error || 'Failed to load integration manifest');
      }
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setManifest(null);
      setLoadedIntegrationType(integrationType);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load integration manifest'
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [integrationType]);

  useEffect(() => {
    fetchManifest();
  }, [fetchManifest]);

  const isCurrent = loadedIntegrationType === integrationType;
  return {
    manifest: isCurrent ? manifest : null,
    isLoading: isLoading || !isCurrent,
    error: isCurrent ? error : null,
  };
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
      const result = await privacyClient.getIntegrationManifests();
      if (result?.success && Array.isArray(result.data)) {
        const validManifests = result.data.filter(isIntegrationManifest);
        if (validManifests.length !== result.data.length) {
          setError('Failed to load integration manifests');
          return;
        }
        setManifests(validManifests);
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
