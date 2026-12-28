// SPDX-License-Identifier: EUPL-1.2
/**
 * useConnectionDegrees - Hook for exploring 2nd and 3rd degree connections
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * Provides:
 * - Connection degree statistics (1st, 2nd, 3rd degree counts)
 * - Paginated connection lists with "via" intermediary info
 * - Loading and error states
 */

import { useState, useCallback } from 'react';
import { searchClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

/**
 * Connection degree statistics
 */
export interface ConnectionDegreeStats {
  degree1: number;
  degree2: number;
  degree3: number;
}

/**
 * Entity in a connection
 */
export interface ConnectionEntity {
  id: string;
  entityType: string;
  properties: Record<string, unknown>;
  displayName?: string;
}

/**
 * A connection with via intermediary info
 */
export interface DegreeConnection {
  entity: ConnectionEntity;
  degree: 1 | 2 | 3;
  viaEntities: ConnectionEntity[];
  viaRelations: string[];
}

/**
 * Paginated connection result
 */
export interface ConnectionListResult {
  connections: DegreeConnection[];
  total: number;
  hasMore: boolean;
}

/**
 * Return type for useConnectionDegrees hook
 */
export interface UseConnectionDegreesReturn {
  /** Connection degree statistics */
  stats: ConnectionDegreeStats | null;
  /** Whether stats are loading */
  isLoadingStats: boolean;
  /** Error loading stats */
  statsError: string | null;
  /** Fetch connection degree stats */
  fetchStats: (entityId: string) => Promise<void>;

  /** Current connection list */
  connections: DegreeConnection[];
  /** Total connections at current degree */
  totalConnections: number;
  /** Whether more connections are available */
  hasMore: boolean;
  /** Whether connections are loading */
  isLoadingConnections: boolean;
  /** Error loading connections */
  connectionsError: string | null;
  /** Current degree being viewed */
  currentDegree: 2 | 3 | null;

  /** Fetch connections at a specific degree */
  fetchConnections: (
    entityId: string,
    degree: 2 | 3,
    options?: { limit?: number; offset?: number }
  ) => Promise<void>;
  /** Load more connections (pagination) */
  loadMore: () => Promise<void>;
  /** Clear connection results */
  clearConnections: () => void;
}

/**
 * Entity as the backend sends it. The backend Entity carries `type` and
 * `name` (the typed IPC client deep-camelCases keys, so `type` stays `type`);
 * `entityType` is accepted for older payloads.
 */
export interface BackendConnectionEntity {
  id: string;
  type?: string;
  entityType?: string;
  name?: string | null;
  properties?: Record<string, unknown> | null;
}

function stringProp(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Transform backend entity to the display-ready ConnectionEntity shape.
 * Output keeps `entityType` so components stay unchanged.
 */
export function transformEntity(
  entity: BackendConnectionEntity
): ConnectionEntity {
  const properties = entity.properties ?? {};
  const entityType = entity.type ?? entity.entityType ?? '';
  const name = stringProp(entity.name);
  let displayName: string;

  if (entityType === 'Contact') {
    const fullName =
      `${stringProp(properties.first_name)} ${stringProp(properties.last_name)}`.trim();
    displayName = fullName || name || 'Unknown Contact';
  } else if (entityType === 'Company') {
    displayName = stringProp(properties.name) || name || 'Unknown Company';
  } else {
    displayName = stringProp(properties.name) || name || entityType;
  }

  return { id: entity.id, entityType, properties, displayName };
}

/**
 * Hook for exploring 2nd and 3rd degree connections
 *
 * @example
 * ```tsx
 * const {
 *   stats,
 *   isLoadingStats,
 *   fetchStats,
 *   connections,
 *   fetchConnections,
 *   loadMore,
 *   hasMore
 * } = useConnectionDegrees();
 *
 * useEffect(() => {
 *   fetchStats(contactId);
 * }, [contactId, fetchStats]);
 *
 * const handleViewSecondDegree = () => {
 *   fetchConnections(contactId, 2);
 * };
 * ```
 */
export function useConnectionDegrees(): UseConnectionDegreesReturn {
  // Stats state
  const [stats, setStats] = useState<ConnectionDegreeStats | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Connections state
  const [connections, setConnections] = useState<DegreeConnection[]>([]);
  const [totalConnections, setTotalConnections] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingConnections, setIsLoadingConnections] = useState(false);
  const [connectionsError, setConnectionsError] = useState<string | null>(null);
  const [currentDegree, setCurrentDegree] = useState<2 | 3 | null>(null);

  // Pagination state
  const [currentEntityId, setCurrentEntityId] = useState<string | null>(null);
  const [currentOffset, setCurrentOffset] = useState(0);
  const [currentLimit] = useState(20);

  /**
   * Fetch connection degree statistics
   */
  const fetchStats = useCallback(async (entityId: string) => {
    setIsLoadingStats(true);
    setStatsError(null);

    try {
      logger.debug('Fetching connection degrees', { entityId });

      const response = await searchClient.getConnectionDegrees({
        entity_id: entityId,
      });

      if (response.success && response.data) {
        setStats(response.data);
        logger.debug('Connection degrees fetched', {
          entityId,
          stats: response.data,
        });
      } else {
        const errorMsg = response.error || 'Failed to fetch connection degrees';
        setStatsError(errorMsg);
        logger.error('Failed to fetch connection degrees', {
          error: response.error,
        });
      }
    } catch (err) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : 'Failed to fetch connection degrees';
      setStatsError(errorMsg);
      logger.error('Connection degrees fetch error', err as Error);
    } finally {
      setIsLoadingStats(false);
    }
  }, []);

  /**
   * Fetch connections at a specific degree
   */
  const fetchConnections = useCallback(
    async (
      entityId: string,
      degree: 2 | 3,
      options?: { limit?: number; offset?: number }
    ) => {
      const limit = options?.limit ?? currentLimit;
      const offset = options?.offset ?? 0;

      setIsLoadingConnections(true);
      setConnectionsError(null);
      setCurrentEntityId(entityId);
      setCurrentDegree(degree);
      setCurrentOffset(offset);

      // If starting fresh (offset=0), clear existing connections
      if (offset === 0) {
        setConnections([]);
      }

      try {
        logger.debug('Fetching connections by degree', {
          entityId,
          degree,
          limit,
          offset,
        });

        const response = await searchClient.getConnectionsByDegree({
          entity_id: entityId,
          degree,
          limit,
          offset,
        });

        if (response.success && response.data) {
          const {
            connections: newConnections,
            total,
            hasMore: more,
          } = response.data;

          // Transform backend format to frontend format
          const transformedConnections: DegreeConnection[] = newConnections.map(
            (conn: {
              entity: BackendConnectionEntity;
              degree: 1 | 2 | 3;
              viaEntities: BackendConnectionEntity[];
              viaRelations: string[];
            }) => ({
              entity: transformEntity(conn.entity),
              degree: conn.degree,
              viaEntities: conn.viaEntities.map(transformEntity),
              viaRelations: conn.viaRelations,
            })
          );

          if (offset === 0) {
            setConnections(transformedConnections);
          } else {
            setConnections((prev) => [...prev, ...transformedConnections]);
          }

          setTotalConnections(total);
          setHasMore(more);

          logger.debug('Connections fetched', {
            degree,
            count: transformedConnections.length,
            total,
            hasMore: more,
          });
        } else {
          const errorMsg = response.error || 'Failed to fetch connections';
          setConnectionsError(errorMsg);
          logger.error('Failed to fetch connections', {
            error: response.error,
          });
        }
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : 'Failed to fetch connections';
        setConnectionsError(errorMsg);
        logger.error('Connection fetch error', err as Error);
      } finally {
        setIsLoadingConnections(false);
      }
    },
    [currentLimit]
  );

  /**
   * Load more connections (pagination)
   */
  const loadMore = useCallback(async () => {
    if (
      !currentEntityId ||
      currentDegree === null ||
      !hasMore ||
      isLoadingConnections
    ) {
      return;
    }

    const newOffset = currentOffset + currentLimit;
    await fetchConnections(currentEntityId, currentDegree, {
      limit: currentLimit,
      offset: newOffset,
    });
    setCurrentOffset(newOffset);
  }, [
    currentEntityId,
    currentDegree,
    hasMore,
    isLoadingConnections,
    currentOffset,
    currentLimit,
    fetchConnections,
  ]);

  /**
   * Clear connection results
   */
  const clearConnections = useCallback(() => {
    setConnections([]);
    setTotalConnections(0);
    setHasMore(false);
    setConnectionsError(null);
    setCurrentDegree(null);
    setCurrentOffset(0);
  }, []);

  return {
    // Stats
    stats,
    isLoadingStats,
    statsError,
    fetchStats,

    // Connections
    connections,
    totalConnections,
    hasMore,
    isLoadingConnections,
    connectionsError,
    currentDegree,
    fetchConnections,
    loadMore,
    clearConnections,
  };
}

export default useConnectionDegrees;
