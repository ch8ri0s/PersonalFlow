// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Context Menu
 *
 * Right-click context menu for graph nodes.
 * Provides actions like viewing details, navigating to entity, editing, and deleting.
 */

import React, { useEffect } from 'react';
import { Eye, ExternalLink, Edit, Trash2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useTranslation, type EntityNodeData } from '../../hooks';

export interface EntityContextMenuProps {
  x: number;
  y: number;
  entity: EntityNodeData;
  onClose: () => void;
  onViewDetails: () => void;
  onNavigate: () => void;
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

  useEffect(() => {
    const handleClick = () => onClose();
    const handleEscape = (e: KeyboardEvent) => e.key === 'Escape' && onClose();

    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  return (
    <div
      className="fixed z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-1 min-w-[200px]"
      style={{ left: x, top: y }}
      onClick={(e) => e.stopPropagation()}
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

      <ContextMenuItem onClick={onNavigate}>
        <ExternalLink className="h-4 w-4" />
        {tGraphMode('contextMenu.openIn', { type: entity.entityType })}
      </ContextMenuItem>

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
