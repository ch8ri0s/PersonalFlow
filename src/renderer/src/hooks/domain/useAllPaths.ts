// SPDX-License-Identifier: EUPL-1.2
/**
 * useAllPaths - Hook for finding all paths between two entities
 *
 * Story 3.7: View Relationship Chain Between Entities (AC #3)
 *
 * Provides functionality to find multiple paths between entities,
 * supporting the alternate paths UI requirement.
 */

import { useState, useCallback, useMemo } from 'react';
import { entityDirectClient, searchClient } from '../../ipc/clients';
import type {
  PathEntity,
  PathRelation,
} from '../../components/shared/ConnectionPath';
import { truncateId } from '../../utils/formatId';

/**
 * Single path with entities and relations
 */
export interface PathData {
  path: string[];
  relations: Array<{
    id: string;
    from_entity_id: string;
    to_entity_id: string;
    relation_type: string;
    properties?: Record<string, unknown>;
  }>;
}

/**
 * Result from findAllPaths API
 */
interface FindAllPathsResponse {
  success: boolean;
  data?: {
    paths: PathData[];
    found: boolean;
    totalPathsFound: number;
  };
  error?: string;
}

/**
 * Options for the useAllPaths hook
 */
export interface UseAllPathsOptions {
  /** Maximum path depth (default: 6) */
  maxDepth?: number;
  /** Maximum number of paths to return (default: 5) */
  maxPaths?: number;
}

/**
 * Return type for useAllPaths hook
 */
export interface UseAllPathsResult {
  /** All paths found between entities */
  allPaths: PathData[];
  /** Currently selected path index */
  selectedPathIndex: number;
  /** Total number of paths found */
  totalPathsFound: number;
  /** Whether paths were found */
  found: boolean;
  /** Loading state */
  isLoading: boolean;
  /** Error message if any */
  error: string | null;
  /** Current path's entities (resolved from entity IDs) */
  entities: PathEntity[];
  /** Current path's relations (transformed for display) */
  relations: PathRelation[];
  /** Degree of separation for current path */
  degreeOfSeparation: number;
  /** Search for paths between two entities */
  searchPaths: (fromEntityId: string, toEntityId: string) => Promise<void>;
  /** Select a specific path by index */
  selectPath: (index: number) => void;
  /** Clear all results */
  clear: () => void;
}

/**
 * Resolve entity IDs to full entity objects
 */
const resolveEntities = async (entityIds: string[]): Promise<PathEntity[]> => {
  if (entityIds.length === 0) return [];

  try {
    const result = await entityDirectClient.getBatch({ ids: entityIds });

    if (!result.success || !result.data) {
      return entityIds.map((id) => ({
        id,
        type: 'Unknown',
        name: 'Unknown',
      }));
    }

    // Create a map for quick lookup
    const entityMap = new Map<string, PathEntity>();
    for (const entity of result.data) {
      const props = entity.properties || {};
      let name = 'Unknown';

      // Extract name based on entity type
      if (entity.entity_type === 'Contact') {
        const firstName = props.first_name || props.firstName || '';
        const lastName = props.last_name || props.lastName || '';
        name = `${firstName} ${lastName}`.trim() || 'Unknown Contact';
      } else if (entity.entity_type === 'Company') {
        name = props.name || 'Unknown Company';
      } else {
        name = props.name || props.title || truncateId(entity.id);
      }

      entityMap.set(entity.id, {
        id: entity.id,
        type: entity.entity_type,
        name,
        properties: props,
      });
    }

    // Return entities in the order of entityIds
    return entityIds.map(
      (id) =>
        entityMap.get(id) || {
          id,
          type: 'Unknown',
          name: 'Unknown',
        }
    );
  } catch {
    return entityIds.map((id) => ({
      id,
      type: 'Unknown',
      name: 'Unknown',
    }));
  }
};

/**
 * Transform backend relations to display format
 */
const transformRelations = (
  relations: PathData['relations']
): PathRelation[] => {
  return relations.map((rel) => ({
    id: rel.id,
    fromEntityId: rel.from_entity_id,
    toEntityId: rel.to_entity_id,
    relationType: rel.relation_type,
    properties: rel.properties,
  }));
};

/**
 * Hook for finding and displaying all paths between entities
 */
export const useAllPaths = (
  options: UseAllPathsOptions = {}
): UseAllPathsResult => {
  const { maxDepth = 6, maxPaths = 5 } = options;

  const [allPaths, setAllPaths] = useState<PathData[]>([]);
  const [selectedPathIndex, setSelectedPathIndex] = useState(0);
  const [totalPathsFound, setTotalPathsFound] = useState(0);
  const [found, setFound] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolvedEntities, setResolvedEntities] = useState<
    Map<number, PathEntity[]>
  >(new Map());

  /**
   * Search for all paths between two entities
   */
  const searchPaths = useCallback(
    async (fromEntityId: string, toEntityId: string): Promise<void> => {
      if (!fromEntityId || !toEntityId) {
        setError('Both entity IDs are required');
        return;
      }

      if (fromEntityId === toEntityId) {
        setError('Source and target entities must be different');
        return;
      }

      setIsLoading(true);
      setError(null);
      setAllPaths([]);
      setResolvedEntities(new Map());
      setSelectedPathIndex(0);

      try {
        const result = (await searchClient.findAllPaths({
          from_entity_id: fromEntityId,
          to_entity_id: toEntityId,
          max_depth: maxDepth,
          max_paths: maxPaths,
        })) as FindAllPathsResponse;

        if (!result.success) {
          setError(result.error || 'Failed to find paths');
          setFound(false);
          return;
        }

        const data = result.data;
        if (!data) {
          setError('No data returned from search');
          setFound(false);
          return;
        }

        setFound(data.found);
        setTotalPathsFound(data.totalPathsFound);
        setAllPaths(data.paths);

        // Resolve entities for the first path immediately
        if (data.paths.length > 0) {
          const firstPathEntities = await resolveEntities(data.paths[0].path);
          setResolvedEntities(new Map([[0, firstPathEntities]]));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
        setFound(false);
      } finally {
        setIsLoading(false);
      }
    },
    [maxDepth, maxPaths]
  );

  /**
   * Select a specific path by index and resolve its entities if needed
   */
  const selectPath = useCallback(
    async (index: number): Promise<void> => {
      if (index < 0 || index >= allPaths.length) return;

      setSelectedPathIndex(index);

      // Resolve entities for this path if not already resolved
      if (!resolvedEntities.has(index)) {
        try {
          const pathEntities = await resolveEntities(allPaths[index].path);
          setResolvedEntities((prev) => new Map(prev).set(index, pathEntities));
        } catch (_err) {
          // Entity resolution failed - use placeholder entities
          const placeholderEntities = allPaths[index].path.map((id) => ({
            id,
            type: 'Unknown',
            name: 'Unknown',
          }));
          setResolvedEntities((prev) =>
            new Map(prev).set(index, placeholderEntities)
          );
        }
      }
    },
    [allPaths, resolvedEntities]
  );

  /**
   * Clear all results
   */
  const clear = useCallback((): void => {
    setAllPaths([]);
    setSelectedPathIndex(0);
    setTotalPathsFound(0);
    setFound(false);
    setError(null);
    setResolvedEntities(new Map());
  }, []);

  // Get current path's entities
  const entities = useMemo((): PathEntity[] => {
    return resolvedEntities.get(selectedPathIndex) || [];
  }, [resolvedEntities, selectedPathIndex]);

  // Get current path's relations
  const relations = useMemo((): PathRelation[] => {
    if (selectedPathIndex >= allPaths.length) return [];
    return transformRelations(allPaths[selectedPathIndex].relations);
  }, [allPaths, selectedPathIndex]);

  // Calculate degree of separation for current path
  const degreeOfSeparation = useMemo((): number => {
    if (selectedPathIndex >= allPaths.length) return 0;
    return allPaths[selectedPathIndex].relations.length;
  }, [allPaths, selectedPathIndex]);

  return {
    allPaths,
    selectedPathIndex,
    totalPathsFound,
    found,
    isLoading,
    error,
    entities,
    relations,
    degreeOfSeparation,
    searchPaths,
    selectPath,
    clear,
  };
};

export default useAllPaths;
