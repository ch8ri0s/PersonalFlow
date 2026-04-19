// SPDX-License-Identifier: EUPL-1.2
/**
 * useConnectionPath - Hook for finding paths between entities in Knowledge Graph
 *
 * Story 3.5: Traverse Knowledge Graph for Connections
 *
 * Provides connection path finding with:
 * - Bidirectional traversal (finds paths through both incoming and outgoing relations)
 * - Shortest path algorithm (BFS)
 * - Path visualization data (entity IDs and relation types)
 * - Performance monitoring
 */

import { useState, useCallback } from 'react';
import { searchClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

/**
 * A relation in the path
 */
export interface PathRelation {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  relationType: string;
  properties?: Record<string, unknown>;
}

/**
 * Result from path finding operation
 */
export interface ConnectionPathResult {
  /** Whether a path was found */
  found: boolean;
  /** Entity IDs in the path (ordered from source to target) */
  path: string[];
  /** Relations connecting the entities */
  relations: PathRelation[];
  /** Degree of separation (number of relations) */
  degreeOfSeparation: number;
}

/**
 * Return type for useConnectionPath hook
 */
export interface UseConnectionPathReturn {
  /** Path finding result (null if not yet searched) */
  result: ConnectionPathResult | null;
  /** Whether search is in progress */
  isSearching: boolean;
  /** Error message if search failed */
  error: string | null;
  /** Search performance in ms */
  searchDurationMs: number | null;
  /** Find path between two entities */
  findPath: (
    fromEntityId: string,
    toEntityId: string,
    maxDepth?: number
  ) => Promise<void>;
  /** Clear path result */
  clearResult: () => void;
}

/**
 * Transform snake_case relation to camelCase
 */
function transformRelation(relation: {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, unknown>;
}): PathRelation {
  return {
    id: relation.id,
    fromEntityId: relation.from_entity_id,
    toEntityId: relation.to_entity_id,
    relationType: relation.relation_type,
    properties: relation.properties,
  };
}

/**
 * Hook for finding connection paths in the Knowledge Graph
 *
 * @example
 * ```tsx
 * const { result, isSearching, error, findPath } = useConnectionPath();
 *
 * const handleFindConnection = () => {
 *   findPath(contact1Id, contact2Id, 3);
 * };
 *
 * if (result?.found) {
 *   console.log(`Connected via ${result.degreeOfSeparation} degrees`);
 *   console.log('Path:', result.path);
 * }
 * ```
 */
export function useConnectionPath(): UseConnectionPathReturn {
  // State
  const [result, setResult] = useState<ConnectionPathResult | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchDurationMs, setSearchDurationMs] = useState<number | null>(null);

  /**
   * Find path between two entities
   *
   * @param fromEntityId - Source entity UUID
   * @param toEntityId - Target entity UUID
   * @param maxDepth - Maximum path length (default: 3)
   */
  const findPath = useCallback(
    async (fromEntityId: string, toEntityId: string, maxDepth: number = 3) => {
      // Validate inputs
      if (!fromEntityId || !toEntityId) {
        setError('Both source and target entities are required');
        return;
      }

      // Handle same entity case
      if (fromEntityId === toEntityId) {
        setResult({
          found: true,
          path: [fromEntityId],
          relations: [],
          degreeOfSeparation: 0,
        });
        setError(null);
        setSearchDurationMs(0);
        return;
      }

      setIsSearching(true);
      setError(null);
      const startTime = performance.now();

      try {
        logger.debug('Finding path between entities', {
          fromEntityId,
          toEntityId,
          maxDepth,
        });

        const response = await searchClient.findPath({
          from_entity_id: fromEntityId,
          to_entity_id: toEntityId,
          max_depth: maxDepth,
        });

        const duration = performance.now() - startTime;
        setSearchDurationMs(duration);

        if (response.success && response.data) {
          const { found, path, relations } = response.data;

          // Transform relations to camelCase
          const transformedRelations = relations.map(transformRelation);

          const pathResult: ConnectionPathResult = {
            found,
            path,
            relations: transformedRelations,
            degreeOfSeparation: transformedRelations.length,
          };

          setResult(pathResult);
          setError(null);

          logger.debug('Path finding completed', {
            found,
            pathLength: path.length,
            degreeOfSeparation: transformedRelations.length,
            durationMs: duration,
          });
        } else {
          setError(response.error || 'Path finding failed');
          setResult(null);
          logger.error('Path finding failed', { error: response.error });
        }
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : 'Path finding failed';
        setError(errorMessage);
        setResult(null);
        logger.error('Path finding exception', err as Error);
      } finally {
        setIsSearching(false);
      }
    },
    []
  );

  /**
   * Clear path result
   */
  const clearResult = useCallback(() => {
    setResult(null);
    setError(null);
    setSearchDurationMs(null);
  }, []);

  return {
    result,
    isSearching,
    error,
    searchDurationMs,
    findPath,
    clearResult,
  };
}

export default useConnectionPath;
