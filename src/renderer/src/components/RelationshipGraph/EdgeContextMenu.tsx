// SPDX-License-Identifier: EUPL-1.2
/**
 * Edge Context Menu (inferred connections)
 *
 * Right-click menu for a dashed inferred co-attendance edge. Shows the evidence
 * inline (visible text, not tooltip-only — screen-reader accessible per the
 * accessibility no-go) and offers Confirm / Dismiss actions.
 */

import React, { useEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useTranslation } from '../../hooks';

export interface EdgeContextMenuProps {
  x: number;
  y: number;
  evidence: string;
  onClose: () => void;
  onConfirm: () => void;
  onDismiss: () => void;
}

export const EdgeContextMenu: React.FC<EdgeContextMenuProps> = ({
  x,
  y,
  evidence,
  onClose,
  onConfirm,
  onDismiss,
}) => {
  const { tGraphMode } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Close on a click outside the menu. Clicks inside are ignored via a
    // `contains` check rather than `stopPropagation` on the menu element, so
    // the non-interactive container needs no click handler (a11y).
    const handleClick = (e: MouseEvent) => {
      if (e.target instanceof Node && !ref.current?.contains(e.target)) {
        onClose();
      }
    };
    const handleEscape = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('click', handleClick);
    document.addEventListener('keydown', handleEscape);
    // Move focus into the menu so keyboard users land on the actions.
    ref.current?.focus();
    return () => {
      document.removeEventListener('click', handleClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      aria-label={tGraphMode('contextMenu.inferredLabel')}
      className="fixed z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-1 min-w-[220px] max-w-[280px]"
      style={{ left: x, top: y }}
    >
      <div className="px-3 py-2 text-sm font-semibold border-b">
        {tGraphMode('contextMenu.inferredLabel')}
      </div>

      {/* Evidence — visible, not tooltip-only (a11y no-go) */}
      <p className="px-3 py-2 text-xs text-muted-foreground whitespace-pre-line">
        {evidence}
      </p>

      <div className="border-t my-1" />

      <EdgeMenuItem onClick={onConfirm}>
        <Check className="h-4 w-4" />
        {tGraphMode('contextMenu.confirmInference')}
      </EdgeMenuItem>

      <EdgeMenuItem
        onClick={onDismiss}
        className="text-destructive hover:bg-destructive/10"
      >
        <X className="h-4 w-4" />
        {tGraphMode('contextMenu.dismissInference')}
      </EdgeMenuItem>
    </div>
  );
};

interface EdgeMenuItemProps {
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}

const EdgeMenuItem: React.FC<EdgeMenuItemProps> = ({
  onClick,
  children,
  className = '',
}) => (
  <button
    role="menuitem"
    className={cn(
      'w-full px-3 py-2 text-sm text-left hover:bg-accent hover:text-accent-foreground flex items-center gap-2 transition-colors',
      className
    )}
    onClick={onClick}
  >
    {children}
  </button>
);
