// SPDX-License-Identifier: EUPL-1.2
/**
 * useFocusedNetworkSeed — "select a contact, quickly see their company +
 * coworkers" (graphMode.centerEntityId). Fetches a single 2-hop network
 * (contact -> company -> coworkers) and shapes it into the same
 * SigmaNodeAttributes[] seed shape useGraphSeed produces, so
 * KnowledgeGraphView can swap seed sources transparently. Seed-to-seed
 * edges are populated afterwards by useExpandCollapseGraph's existing
 * batch-relation fetch — this hook only needs to supply the right node set.
 *
 * While an entity is focused it also refetches on `kg:change` (Story 86.5),
 * exactly like `useGraphSeed`: the result is stamped `refresh`, and a failed
 * refresh keeps the network on screen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { logger } from '../../utils/logger';
import { relationDirectClient } from '../../ipc/clients';
import {
  isEquivalentSeed,
  sigmaNodeSize,
  sigmaNodeColor,
} from './useGraphSeed';
import type { SeedOrigin, SigmaNodeAttributes } from './useGraphSeed';
import { useGraphChangeRefresh } from './useGraphChangeRefresh';
import type { NetworkResponse } from './useExpandCollapseGraph.helpers';

/** 2 hops: contact (depth 0) -> company (depth 1) -> coworkers (depth 2). */
const FOCUS_DEPTH = 2;
/** Concentric ring radius by depth — center, 1-hop, 2-hop (and beyond, capped). */
const RING_RADIUS = [0, 45, 90];

function toFocusedNode(
  node: NetworkResponse['nodes'][number],
  index: number,
  totalAtDepth: number
): SigmaNodeAttributes {
  const radius = RING_RADIUS[Math.min(node.depth, RING_RADIUS.length - 1)];
  const angle = (2 * Math.PI * index) / Math.max(totalAtDepth, 1);
  return {
    id: node.entity.id,
    label:
      node.entity.name || `${node.entity.type} ${node.entity.id.slice(0, 8)}`,
    x: radius * Math.cos(angle),
    y: radius * Math.sin(angle),
    size: sigmaNodeSize(node.entity.type),
    color: sigmaNodeColor(node.entity.type),
    entityType: node.entity.type,
    isSeed: true,
    hiddenNeighborCount: 0,
  };
}

/** Groups nodes by depth, preserving arrival order within each depth. */
function groupByDepth(
  nodes: NetworkResponse['nodes']
): Map<number, NetworkResponse['nodes']> {
  const byDepth = new Map<number, NetworkResponse['nodes']>();
  for (const node of nodes) {
    const list = byDepth.get(node.depth) ?? [];
    list.push(node);
    byDepth.set(node.depth, list);
  }
  return byDepth;
}

export interface UseFocusedNetworkSeedResult {
  seedNodes: SigmaNodeAttributes[];
  /** How `seedNodes` was produced — see `SeedOrigin` (Story 86.5). */
  seedOrigin: SeedOrigin;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useFocusedNetworkSeed(
  entityId: string | null
): UseFocusedNetworkSeedResult {
  const [seedNodes, setSeedNodes] = useState<SigmaNodeAttributes[]>([]);
  const [seedOrigin, setSeedOrigin] = useState<SeedOrigin>('load');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * Sequence number of the most recently STARTED fetch: a refresh for one
   * entity must never land over the load of the next one (Story 86.5).
   */
  const requestSeqRef = useRef(0);
  /** The network on screen, read when a refresh lands. */
  const shownRef = useRef(seedNodes);
  shownRef.current = seedNodes;

  const fetchFocused = useCallback(
    async (origin: SeedOrigin) => {
      const requestId = ++requestSeqRef.current;
      const isStale = () => requestId !== requestSeqRef.current;
      if (!entityId) {
        setSeedNodes([]);
        setSeedOrigin('load');
        setError(null);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      if (origin === 'load') setError(null);
      try {
        const result = await relationDirectClient.network(
          entityId,
          FOCUS_DEPTH
        );
        if (!result.success || !result.data) {
          throw new Error(result.error || 'Failed to load focused network');
        }
        if (isStale()) return;
        const network = result.data as NetworkResponse;
        const byDepth = groupByDepth(network.nodes);
        const nodes: SigmaNodeAttributes[] = [];
        for (const depthNodes of byDepth.values()) {
          depthNodes.forEach((node, i) =>
            nodes.push(toFocusedNode(node, i, depthNodes.length))
          );
        }
        setError(null);
        // An equivalent refresh keeps the network on screen (Story 86.5).
        if (origin === 'refresh' && isEquivalentSeed(shownRef.current, nodes))
          return;
        setSeedNodes(nodes);
        setSeedOrigin(origin);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load focused network';
        logger.error('useFocusedNetworkSeed: fetch failed', {
          error: message,
          entityId,
          origin,
        });
        // A failed refresh keeps the network that is on screen (Story 86.5).
        if (isStale() || origin === 'refresh') return;
        setError(message);
        setSeedNodes([]);
        setSeedOrigin('load');
      } finally {
        if (!isStale()) setIsLoading(false);
      }
    },
    [entityId]
  );

  const refresh = useCallback(() => {
    fetchFocused('refresh');
  }, [fetchFocused]);
  const trackLoad = useGraphChangeRefresh(entityId !== null, refresh);
  const refetch = useCallback(() => {
    const load = fetchFocused('load');
    trackLoad(load);
    return load;
  }, [fetchFocused, trackLoad]);

  useEffect(() => {
    trackLoad(fetchFocused('load'));
  }, [fetchFocused, trackLoad]);

  return { seedNodes, seedOrigin, isLoading, error, refetch };
}
