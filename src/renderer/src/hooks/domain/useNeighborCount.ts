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

  useEffect(() => {
    if (nodeIds.length === 0) return;

    const timer = setTimeout(() => {
      const promises = nodeIds.map(async (nodeId) => {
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
  }, [nodeIds]);
}
