// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Context Menu
 *
 * Right-click context menu for graph nodes.
 * Provides actions like viewing details, navigating to entity, editing, and deleting.
 * A `role="menu"` that takes focus on open; Escape closes only the menu and
 * restores focus (Story 86.10).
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
}) => {
  const { tGraphMode } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  // Focus on open and on re-target, close on focus-out or an outside click,
  // and Escape closes only the menu and restores focus (Story 86.10).
  useContextMenuDismiss(
    ref,
    onClose,
    `${entity.entityId ?? entity.label}@${x},${y}`
  );

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={entity.label}
      className="fixed z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-1 min-w-[200px]"
      style={{ left: x, top: y }}
    >
      {/* Header */}
      <div className="px-3 py-2 text-sm font-semibold border-b">
        {entity.label}
      </div>

      {/* Actions */}
      <ContextMenuItem onClick={onViewDetails}>
        <Eye className="h-4 w-4" />
        {tGraphMode('contextMenu.viewDetails')}
      </ContextMenuItem>

      {onNavigate && (
        <ContextMenuItem onClick={onNavigate}>
          <ExternalLink className="h-4 w-4" />
          {tGraphMode('contextMenu.openIn', { type: entity.entityType })}
        </ContextMenuItem>
      )}

      {onEdit && (
        <ContextMenuItem onClick={onEdit}>
          <Edit className="h-4 w-4" />
          {tGraphMode('contextMenu.edit')}
        </ContextMenuItem>
      )}

      {onDelete && (
        <>
          <div className="border-t my-1" />
          <ContextMenuItem
            onClick={onDelete}
            className="text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="h-4 w-4" />
            {tGraphMode('contextMenu.delete')}
          </ContextMenuItem>
        </>
      )}
    </div>
  );
};

interface ContextMenuItemProps {
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}

const ContextMenuItem: React.FC<ContextMenuItemProps> = ({
  onClick,
  disabled,
  children,
  className = '',
}) => (
  <button
    role="menuitem"
    className={cn(
      'w-full px-3 py-2 text-sm text-left hover:bg-accent hover:text-accent-foreground flex items-center gap-2 transition-colors',
      disabled && 'opacity-50 cursor-not-allowed',
      className
    )}
    onClick={disabled ? undefined : onClick}
    disabled={disabled}
  >
    {children}
  </button>
);
