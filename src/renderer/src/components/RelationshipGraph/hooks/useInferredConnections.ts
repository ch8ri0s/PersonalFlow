// SPDX-License-Identifier: EUPL-1.2
/**
 * useInferredConnections
 *
 * Fetches ephemeral inferred co-attendance connections for a focal contact,
 * gated behind the `experimental.inferredConnections` flag. Returns the raw
 * connections (three-state: `undefined` while loading/disabled, `[]` when none)
 * plus a pure mapper to turn them into dashed GraphEdges.
 *
 * Privacy: this only fetches; the IPC layer keeps titles/names out of logs.
 */

import { useEffect, useState, useCallback } from 'react';
import { kgRelationClient, settingsDirectClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';
import type { InferredConnection } from '../../../ipc/operations/relationOperations';
import type { GraphData, GraphEdge, GraphNode } from '../types';

export const INFERRED_CONNECTIONS_FLAG = 'experimental.inferredConnections';
/** Edge `type` used to distinguish inferred edges for styling/filtering. */
export const INFERRED_EDGE_TYPE = 'inferred_co_attendance';

export interface UseInferredConnectionsResult {
  /** `undefined` while loading or when disabled; `[]` when loaded with none. */
  connections: InferredConnection[] | undefined;
  loading: boolean;
  /** Re-run the inference query (e.g. after a promote/dismiss). */
  refetch: () => void;
}

/** Read the experimental flag defensively via the direct settings client. */
async function readFlag(): Promise<boolean> {
  try {
    const result = await settingsDirectClient.get(INFERRED_CONNECTIONS_FLAG);
    if (!result?.success) return false;
    return result.data?.value === true;
  } catch {
    return false;
  }
}

/**
 * Map inferred connections into dashed GraphEdges anchored on the focal contact.
 * Pure — safe to unit test. The caller is responsible for ensuring the `to`
 * nodes exist in the graph (inferred endpoints are otherwise-unconnected
 * contacts).
 */
export function inferredConnectionsToEdges(
  connections: InferredConnection[]
): GraphEdge[] {
  return connections.map((c) => ({
    id: `inferred-${c.fromEntityId}-${c.toEntityId}`,
    source: c.fromEntityId,
    target: c.toEntityId,
    type: INFERRED_EDGE_TYPE,
    label: c.evidence,
    strength: c.confidence,
    data: {
      inferred: {
        signalType: c.signalType,
        confidence: c.confidence,
        evidence: c.evidence,
        sharedMeetingCount: c.breakdown.coAttendance.sharedMeetingCount,
        organizerLink: c.breakdown.coAttendance.organizerLink,
        recurringLink: c.breakdown.coAttendance.recurringLink,
      },
    },
  }));
}

/** Entity ids of the non-focal endpoints (nodes that may need to be added). */
export function inferredEndpointIds(
  connections: InferredConnection[],
  focalId: string
): string[] {
  const ids = new Set<string>();
  for (const c of connections) {
    const other = c.fromEntityId === focalId ? c.toEntityId : c.fromEntityId;
    if (other) ids.add(other);
  }
  return [...ids];
}

/**
 * Fold inferred connections into a base graph: append dashed inferred edges and
 * stub Contact nodes for any endpoint not already present. Pure — the caller
 * supplies `resolveName` (e.g. from a batched entity lookup); unknown names fall
 * back to a short id. Edges whose endpoints already share a base edge are
 * skipped (defensive — the backend already excludes already-related pairs).
 */
export function mergeInferredConnections(
  base: GraphData,
  connections: InferredConnection[],
  focalId: string,
  resolveName: (id: string) => string | undefined
): GraphData {
  if (connections.length === 0) return base;

  const nodeIds = new Set(base.nodes.map((n) => n.id));
  const existingPairs = new Set(
    base.edges.map((e) =>
      e.source < e.target
        ? `${e.source}|${e.target}`
        : `${e.target}|${e.source}`
    )
  );

  const inferredEdges = inferredConnectionsToEdges(connections).filter((e) => {
    const key =
      e.source < e.target
        ? `${e.source}|${e.target}`
        : `${e.target}|${e.source}`;
    return !existingPairs.has(key);
  });

  const newNodes: GraphNode[] = [];
  for (const id of inferredEndpointIds(connections, focalId)) {
    if (nodeIds.has(id)) continue;
    nodeIds.add(id);
    newNodes.push({
      id,
      label: resolveName(id) ?? id.slice(0, 8),
      type: 'contact',
      data: { metadata: { isInferred: true } },
    });
  }

  return {
    nodes: [...base.nodes, ...newNodes],
    edges: [...base.edges, ...inferredEdges],
  };
}

export function useInferredConnections(
  contactId: string | undefined,
  refreshTrigger?: number
): UseInferredConnectionsResult {
  const [connections, setConnections] = useState<
    InferredConnection[] | undefined
  >(undefined);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const refetch = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let stale = false;
    if (!contactId) {
      setConnections(undefined);
      return;
    }

    const run = async () => {
      setLoading(true);
      setConnections(undefined);
      try {
        const enabled = await readFlag();
        if (!enabled) {
          if (!stale) setConnections(undefined);
          return;
        }
        const result = await kgRelationClient.inferConnections({ contactId });
        if (stale) return;
        setConnections(result.success && result.data ? result.data : []);
      } catch (error) {
        logger.error('Failed to load inferred connections', {
          error: error instanceof Error ? error.message : String(error),
        });
        if (!stale) setConnections([]);
      } finally {
        if (!stale) setLoading(false);
      }
    };

    run();
    return () => {
      stale = true;
    };
  }, [contactId, tick, refreshTrigger]);

  return { connections, loading, refetch };
}
