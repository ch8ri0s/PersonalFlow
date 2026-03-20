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

import React, { useEffect } from 'react';
import type Graph from 'graphology';

export interface SigmaEventHandlersProps {
  graph: Graph;
  onNodeClick?: (nodeId: string) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onNodeRightClick?: (
    nodeId: string,
    position: { x: number; y: number }
  ) => void;
  onPaneClick?: () => void;
  onUndo?: () => void;
}

export const SigmaEventHandlers: React.FC<SigmaEventHandlersProps> = ({
  onUndo,
  onPaneClick,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!onUndo) return;

      const isMac = navigator.platform.toUpperCase().includes('MAC');
      const isUndoCombo = isMac
        ? e.metaKey && e.key === 'z'
        : e.ctrlKey && e.key === 'z';

      if (isUndoCombo && !e.shiftKey) {
        e.preventDefault();
        onUndo();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onUndo]);

  // Phase 2: sigma.on('clickStage') will call onPaneClick directly.
  // For now, pane click is wired via ReactFlowGraph's onPaneClick prop.
  // We store onPaneClick in the component to be used when Sigma is wired.
  useEffect(() => {
    // Placeholder: in Phase 2, register sigma.on('clickStage', onPaneClick)
    void onPaneClick;
  }, [onPaneClick]);

  // Renderless component
  return null;
};
