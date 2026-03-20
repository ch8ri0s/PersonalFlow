// SPDX-License-Identifier: EUPL-1.2
/**
 * useNeighborCount — defers 500ms then fetches relation counts for each
 * node in parallel, calling onUpdate for each result.
 */

import { useEffect, useRef } from 'react';
import { logger } from '../../utils/logger';

export function useNeighborCount(
  nodeIds: string[],
  onUpdate: (id: string, count: number) => void
): void {
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  // Serialize to a stable string so the timer only restarts when the actual
  // set of node IDs changes, not when the caller constructs a new array
  // instance on every render (which would reset the 500ms debounce each time).
  const nodeIdsKey = nodeIds.join(',');

  useEffect(() => {
    if (!nodeIdsKey) return;

    const ids = nodeIdsKey.split(',');
    const timer = setTimeout(() => {
      const promises = ids.map(async (nodeId) => {
        try {
          const result = await window.kg.invoke('kg:relation:query', {
            from_entity_id: nodeId,
          });
          const relations = result.success
            ? Array.isArray(result.data)
              ? result.data
              : []
            : [];
          onUpdateRef.current(nodeId, relations.length);
        } catch (err) {
          logger.error('useNeighborCount: query failed for node', {
            nodeId,
            error: err instanceof Error ? err.message : String(err),
          });
          onUpdateRef.current(nodeId, 0);
        }
      });

      Promise.all(promises).catch(() => {
        // Individual errors already handled above
      });
    }, 500);

    return () => clearTimeout(timer);
  }, [nodeIdsKey]);
}
