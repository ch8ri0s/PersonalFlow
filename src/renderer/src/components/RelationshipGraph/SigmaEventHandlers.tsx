// SPDX-License-Identifier: EUPL-1.2
/**
 * SigmaEventHandlers — renderless component that registers keyboard and
 * graph event listeners.
 *
 * Phase 1 (POC): keyboard listeners (Meta+Z / Ctrl+Z for undo).
 * Phase 2 will add sigma.on('clickNode') etc. once Sigma canvas is wired.
 *
 * Double-click and right-click are wired via ReactFlowGraph event props
 * in Phase 1 since Sigma canvas is not yet active.
 */

import React, { useEffect, useRef } from 'react';
import type Graph from 'graphology';

export interface SigmaEventHandlersProps {
  graph: Graph;
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  // Phase 2: onNodeRightClick and onPaneClick will be wired to sigma events
  onNodeRightClick?: (
    nodeId: string,
    position: { x: number; y: number }
  ) => void;
  onPaneClick?: () => void;
  onUndo?: () => void;
}

export const SigmaEventHandlers: React.FC<SigmaEventHandlersProps> = ({
  onUndo,
}) => {
  // Stable ref so the listener is registered once and always calls the latest onUndo.
  // Same pattern as useNeighborCount's onUpdateRef — avoids re-registering on every
  // expand (lastExpansion changes → handleUndo gets a new reference → onUndo changes).
  const onUndoRef = useRef(onUndo);
  onUndoRef.current = onUndo;

  useEffect(() => {
    const platform =
      (navigator as Navigator & { userAgentData?: { platform: string } })
        .userAgentData?.platform ?? navigator.platform;
    const isMac = platform.toUpperCase().includes('MAC');

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!onUndoRef.current) return;
      const isUndoCombo = isMac
        ? e.metaKey && e.key === 'z'
        : e.ctrlKey && e.key === 'z';
      if (isUndoCombo && !e.shiftKey) {
        e.preventDefault();
        onUndoRef.current();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []); // Empty deps — listener is stable; onUndo is always current via ref

  // Phase 2: sigma.on('clickStage', onPaneClick) and sigma.on('clickNode', ...) go here

  // Renderless component
  return null;
};
