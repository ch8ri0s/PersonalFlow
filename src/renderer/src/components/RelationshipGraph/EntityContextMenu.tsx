// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Context Menu
 *
 * Right-click context menu for graph nodes.
 * Provides actions like viewing details, navigating to entity, editing, and deleting.
 * The positioned wrapper holds the header; the inner `role="menu"` holds only
 * items and separators. Focus lands on the first item, the arrow keys, Home
 * and End move between items, and Escape or an item action closes the menu
 * and restores focus (Story 86.10, DW-246/247).
 */

import React, { useRef } from 'react';
import { Eye, ExternalLink, Edit, Trash2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useTranslation, type EntityNodeData } from '../../hooks';
import { useContextMenuDismiss } from './useContextMenuDismiss';

export interface EntityContextMenuProps {
  x: number;
  y: number;
  entity: EntityNodeData;
  onClose: () => void;
  onViewDetails: () => void;
  /** Omitted when navigation would do nothing (an orphan Email/Phone). */
  onNavigate?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Focus target when the element focused before the open is gone. */
  getFocusFallback?: () => HTMLElement | null;
}

export const EntityContextMenu: React.FC<EntityContextMenuProps> = ({
  x,
  y,
  entity,
  onClose,
  onViewDetails,
  onNavigate,
  onEdit,
  onDelete,
  getFocusFallback,
}) => {
  const { tGraphMode } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const { restoreFocus } = useContextMenuDismiss(
    ref,
    onClose,
    `${entity.entityId ?? entity.label}@${x},${y}`,
    getFocusFallback
  );
  /** An item runs its action, then focus returns to where it was. */
  const run = (action: () => void) => () => {
    action();
    restoreFocus();
  };

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="fixed z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-1 min-w-[200px]"
      style={{ left: x, top: y }}
    >
      {/* Header — outside the menu, which holds only items */}
      <div className="px-3 py-2 text-sm font-semibold border-b">
        {entity.label}
      </div>

      <div role="menu" aria-label={entity.label}>
        <ContextMenuItem onClick={run(onViewDetails)}>
          <Eye className="h-4 w-4" />
          {tGraphMode('contextMenu.viewDetails')}
        </ContextMenuItem>

        {onNavigate && (
          <ContextMenuItem onClick={run(onNavigate)}>
            <ExternalLink className="h-4 w-4" />
            {tGraphMode('contextMenu.openIn', { type: entity.entityType })}
          </ContextMenuItem>
        )}

        {onEdit && (
          <ContextMenuItem onClick={run(onEdit)}>
            <Edit className="h-4 w-4" />
            {tGraphMode('contextMenu.edit')}
          </ContextMenuItem>
        )}

        {onDelete && (
          <>
            <div role="separator" className="border-t my-1" />
            <ContextMenuItem
              onClick={run(onDelete)}
              className="text-destructive hover:bg-destructive/10"
            >
              <Trash2 className="h-4 w-4" />
              {tGraphMode('contextMenu.delete')}
            </ContextMenuItem>
          </>
        )}
      </div>
    </div>
  );
};

interface ContextMenuItemProps {
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}

const ContextMenuItem: React.FC<ContextMenuItemProps> = ({
  onClick,
  children,
  className = '',
}) => (
  <button
    role="menuitem"
    tabIndex={-1}
    className={cn(
      'w-full px-3 py-2 text-sm text-left hover:bg-accent hover:text-accent-foreground flex items-center gap-2 transition-colors',
      className
    )}
    onClick={onClick}
  >
    {children}
  </button>
);
