// SPDX-License-Identifier: EUPL-1.2
/**
 * The graph canvas's two right-click menus: the entity menu and the
 * inferred-edge Confirm/Dismiss menu (DW-331).
 *
 * Render-only. `SigmaGraphCanvas` keeps the menu state and the handlers; this
 * component only decides which menu is open and wires its props.
 */
import React from 'react';
import { EntityContextMenu } from './EntityContextMenu';
import type { EntityContextMenuProps } from './EntityContextMenu';
import { EdgeContextMenu } from './EdgeContextMenu';
import type { UseSigmaInferredEdgesResult } from './hooks/useSigmaInferredEdges';

/** An open entity menu: where it opened and for which node. */
export interface EntityMenuState {
  x: number;
  y: number;
  entity: EntityContextMenuProps['entity'];
}

/** An open inferred-edge menu, as the inferred-edges hook holds it. */
export type InferredEdgeMenuState = NonNullable<
  UseSigmaInferredEdgesResult['edgeMenu']
>;

export interface SigmaContextMenusProps {
  entityMenu: EntityMenuState | null;
  onEntityMenuClose: () => void;
  onViewDetails: () => void;
  /** Absent for a node with no navigate target (DW-244). */
  onNavigate?: () => void;
  edgeMenu: InferredEdgeMenuState | null;
  onEdgeMenuClose: () => void;
  onEdgeConfirm: () => void;
  onEdgeDismiss: () => void;
  /** Focus target when the element focused before the open is gone (DW-247). */
  getFocusFallback: () => HTMLElement | null;
}

export const SigmaContextMenus: React.FC<SigmaContextMenusProps> = ({
  entityMenu,
  onEntityMenuClose,
  onViewDetails,
  onNavigate,
  edgeMenu,
  onEdgeMenuClose,
  onEdgeConfirm,
  onEdgeDismiss,
  getFocusFallback,
}) => (
  <>
    {entityMenu && (
      <EntityContextMenu
        x={entityMenu.x}
        y={entityMenu.y}
        entity={entityMenu.entity}
        onClose={onEntityMenuClose}
        onViewDetails={onViewDetails}
        onNavigate={onNavigate}
        getFocusFallback={getFocusFallback}
      />
    )}
    {edgeMenu && (
      <EdgeContextMenu
        x={edgeMenu.x}
        y={edgeMenu.y}
        evidence={edgeMenu.ref.evidence}
        onClose={onEdgeMenuClose}
        onConfirm={onEdgeConfirm}
        onDismiss={onEdgeDismiss}
        getFocusFallback={getFocusFallback}
      />
    )}
  </>
);
