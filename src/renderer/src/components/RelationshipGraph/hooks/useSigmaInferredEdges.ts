// SPDX-License-Identifier: EUPL-1.2
/**
 * Wires the (framework-agnostic) inferred-connections feature into the Sigma
 * canvas: fetches a selected contact's suggestions, syncs them into the
 * graphology graph as dashed overlay edges, exposes a DOM contextmenu binder for
 * right-click hit-testing, and Confirm/Dismiss actions. Kept out of
 * SigmaGraphCanvas to keep that component within size limits.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type Sigma from 'sigma';
import type { MultiGraph } from 'graphology';
import { logger } from '../../../utils/logger';
import { kgRelationClient } from '../../../ipc/clients';
import { useInferredConnections } from './useInferredConnections';
import {
  syncInferredEdges,
  createInferredEdgeContextMenuHandler,
  type InferredEdgeRef,
} from '../inferredSigmaEdges';

interface EdgeMenuState {
  x: number;
  y: number;
  ref: InferredEdgeRef;
}

export interface UseSigmaInferredEdgesResult {
  /** Set the focal contact (or `null`) whose suggestions are overlaid. */
  selectContact: (id: string | null) => void;
  /** Clear focal contact + close the menu (e.g. on pane click). */
  clear: () => void;
  edgeMenu: EdgeMenuState | null;
  closeEdgeMenu: () => void;
  handleConfirm: () => void;
  handleDismiss: () => void;
  /**
   * Bind a DOM `contextmenu` listener on the Sigma container for right-click
   * hit-testing of inferred edges. Returns an unbind function for cleanup.
   */
  attachContextMenu: (container: HTMLElement, renderer: Sigma) => () => void;
}

export function useSigmaInferredEdges(params: {
  graph: MultiGraph;
  sigmaRef: RefObject<Sigma | null>;
  hasSeedNodes: boolean;
}): UseSigmaInferredEdgesResult {
  const { graph, sigmaRef, hasSeedNodes } = params;
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    null
  );
  const [edgeMenu, setEdgeMenu] = useState<EdgeMenuState | null>(null);
  const inferredRefsRef = useRef<InferredEdgeRef[]>([]);
  const { connections, refetch } = useInferredConnections(
    selectedContactId ?? undefined
  );

  // Sync suggestions into the graph when they change, then refresh the overlay.
  // `undefined` connections (loading / flag off / no selection) clears them.
  useEffect(() => {
    if (!hasSeedNodes) return;
    inferredRefsRef.current = syncInferredEdges(
      graph,
      connections ?? [],
      selectedContactId ?? ''
    );
    sigmaRef.current?.refresh();
  }, [connections, selectedContactId, hasSeedNodes, graph, sigmaRef]);

  const closeEdgeMenu = useCallback(() => setEdgeMenu(null), []);

  const selectContact = useCallback((id: string | null) => {
    setSelectedContactId(id);
    setEdgeMenu(null);
  }, []);

  const clear = useCallback(() => {
    setSelectedContactId(null);
    setEdgeMenu(null);
  }, []);

  /** Drop a resolved suggestion from the overlay + refs, then re-query. */
  const dropAndRefetch = useCallback(
    (ref: InferredEdgeRef) => {
      if (graph.hasEdge(ref.key)) graph.dropEdge(ref.key);
      inferredRefsRef.current = inferredRefsRef.current.filter(
        (r) => r.key !== ref.key
      );
      sigmaRef.current?.refresh();
      refetch();
    },
    [graph, sigmaRef, refetch]
  );

  const handleConfirm = useCallback(() => {
    if (!edgeMenu) return;
    const { ref } = edgeMenu;
    setEdgeMenu(null);
    void kgRelationClient
      .promoteInferred({
        fromEntityId: ref.source,
        toEntityId: ref.target,
        signalType: ref.signalType,
        confidence: ref.confidence,
        evidence: ref.evidence,
      })
      .catch((err: unknown) => {
        logger.error('Failed to confirm inferred connection', {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => dropAndRefetch(ref));
  }, [edgeMenu, dropAndRefetch]);

  const handleDismiss = useCallback(() => {
    if (!edgeMenu) return;
    const { ref } = edgeMenu;
    setEdgeMenu(null);
    void kgRelationClient
      .dismissInferred({
        fromEntityId: ref.source,
        toEntityId: ref.target,
        signalType: ref.signalType,
      })
      .catch((err: unknown) => {
        logger.error('Failed to dismiss inferred connection', {
          error: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => dropAndRefetch(ref));
  }, [edgeMenu, dropAndRefetch]);

  const attachContextMenu = useCallback(
    (container: HTMLElement, renderer: Sigma) => {
      const handler = createInferredEdgeContextMenuHandler({
        container,
        graph,
        graphToViewport: (coords) => renderer.graphToViewport(coords),
        refsRef: inferredRefsRef,
        onHit: (ref, clientPos) =>
          setEdgeMenu({ x: clientPos.x, y: clientPos.y, ref }),
      });
      container.addEventListener('contextmenu', handler);
      return () => container.removeEventListener('contextmenu', handler);
    },
    [graph]
  );

  return {
    selectContact,
    clear,
    edgeMenu,
    closeEdgeMenu,
    handleConfirm,
    handleDismiss,
    attachContextMenu,
  };
}
